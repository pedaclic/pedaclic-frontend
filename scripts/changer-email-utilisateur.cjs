#!/usr/bin/env node
// ============================================================
// PedaClic — Changement d'adresse email d'un utilisateur (déc. 2026)
// ------------------------------------------------------------
// POURQUOI ?
//   L'email d'un compte existe en TROIS endroits :
//     1. Firebase Authentication  → c'est LUI qui sert à la connexion ;
//     2. Firestore users/{uid}.email → affiché dans le tableau de bord admin ;
//     3. Firestore inscriptions_groupe.eleveEmail → COPIE figée au moment de
//        l'inscription en classe, affichée côté professeur.
//   Modifier uniquement users/{uid} dans la console Firestore laisse (1) et
//   (3) sur l'ancienne adresse : l'élève ne peut plus se connecter avec la
//   nouvelle, et le prof voit toujours l'ancienne.
//   Le SDK client ne peut pas modifier l'email d'AUTRUI dans Authentication :
//   il faut le SDK Admin (compte de service), d'où ce script.
//
// CE QUE FAIT LE SCRIPT (dans cet ordre)
//   a) Retrouve le compte (par ancien email OU par UID) dans Authentication.
//   b) Vérifie que la nouvelle adresse n'appartient à AUCUN autre compte
//      (Authentication et Firestore) — sinon arrêt sans rien modifier.
//   c) Met à jour l'email dans Authentication (mot de passe, UID, rôle,
//      Premium, classes, résultats : INCHANGÉS ; état « email vérifié »
//      conservé tel quel pour ne pas bloquer la connexion).
//   d) Met à jour users/{uid}.email puis toutes les inscriptions_groupe
//      de l'élève (champ eleveEmail), par lots.
//   Aucun champ n'est ajouté ni supprimé : les règles Firestore et les
//   écrans existants ne sont pas affectés.
//
// PRÉREQUIS (une seule fois, identiques à revoquer-jetons-storage.cjs)
//   - firebase-admin installé (déjà dans devDependencies) ;
//   - clé de compte de service dans scripts/serviceAccount.json
//     (ignorée par .gitignore — NE JAMAIS la committer ni la partager).
//
// UTILISATION
//   node scripts/changer-email-utilisateur.cjs <ancien-email|uid> <nouvel-email>
//        → SIMULATION : affiche ce qui serait modifié, ne modifie rien
//   node scripts/changer-email-utilisateur.cjs <ancien-email|uid> <nouvel-email> --appliquer
//        → modification réelle
// ============================================================

'use strict';

const fs = require('fs');
const path = require('path');

// ---------- 0. Arguments ----------
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const APPLIQUER = process.argv.includes('--appliquer');
if (args.length !== 2) {
  console.error('Usage : node scripts/changer-email-utilisateur.cjs <ancien-email|uid> <nouvel-email> [--appliquer]');
  process.exit(1);
}
const identifiant = args[0].trim();
const nouvelEmail = args[1].trim().toLowerCase(); // convention PedaClic : emails en minuscules
// Contrôle de format volontairement simple (Authentication revalide de son côté)
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nouvelEmail)) {
  console.error(`❌ Nouvel email invalide : "${nouvelEmail}"`);
  process.exit(1);
}

// ---------- 1. firebase-admin (API modulaire v10+) ----------
let initializeApp, cert, getAuth, getFirestore;
try {
  ({ initializeApp, cert } = require('firebase-admin/app'));
  ({ getAuth } = require('firebase-admin/auth'));
  ({ getFirestore } = require('firebase-admin/firestore'));
} catch {
  console.error('❌ firebase-admin est introuvable. Installez-le :\n   npm install --save-dev firebase-admin');
  process.exit(1);
}

// ---------- 2. Clé du compte de service ----------
const cheminCle =
  process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, 'serviceAccount.json');
if (!fs.existsSync(cheminCle)) {
  console.error(`❌ Clé de compte de service introuvable : ${cheminCle}`);
  console.error('   Console Firebase → Paramètres du projet → Comptes de service → « Générer une nouvelle clé privée ».');
  process.exit(1);
}
initializeApp({ credential: cert(require(path.resolve(cheminCle))) });
const auth = getAuth();
const db = getFirestore();

const COL_USERS = 'users';
const COL_INSCRIPTIONS = 'inscriptions_groupe';
const TAILLE_LOT = 400; // < 500 (limite d'un batch Firestore)

/** Renvoie l'utilisateur Auth portant cet email, ou null s'il n'existe pas. */
async function utilisateurParEmail(email) {
  try {
    return await auth.getUserByEmail(email);
  } catch (e) {
    if (e.code === 'auth/user-not-found') return null;
    throw e;
  }
}

async function main() {
  console.log(APPLIQUER ? '⚙️  MODE APPLICATION — les modifications seront écrites.\n'
                        : '🔎 MODE SIMULATION — rien ne sera modifié (ajoutez --appliquer).\n');

  // ---------- a) Compte ciblé ----------
  let cible;
  if (identifiant.includes('@')) {
    cible = await utilisateurParEmail(identifiant.toLowerCase());
    if (!cible) {
      console.error(`❌ Aucun compte Authentication avec l'email "${identifiant}".`);
      console.error("   Astuce : relancez avec l'UID de l'élève (visible dans Firestore users/{uid}).");
      process.exit(1);
    }
  } else {
    cible = await auth.getUser(identifiant); // lève une erreur claire si UID inconnu
  }
  const uid = cible.uid;
  const userRef = db.collection(COL_USERS).doc(uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    console.error(`❌ Document Firestore users/${uid} introuvable — arrêt par prudence.`);
    process.exit(1);
  }
  const userData = userSnap.data();
  console.log(`Compte        : ${userData.displayName || '(sans nom)'} — rôle ${userData.role} — UID ${uid}`);
  console.log(`Auth (actuel) : ${cible.email}  (vérifié : ${cible.emailVerified ? 'oui' : 'non'})`);
  console.log(`Firestore     : ${userData.email}`);
  console.log(`Nouvel email  : ${nouvelEmail}\n`);

  // ---------- b) Unicité de la nouvelle adresse ----------
  const autreAuth = await utilisateurParEmail(nouvelEmail);
  if (autreAuth && autreAuth.uid !== uid) {
    console.error(`❌ "${nouvelEmail}" est déjà utilisé par un AUTRE compte Authentication (UID ${autreAuth.uid}). Arrêt.`);
    process.exit(1);
  }
  const autresDocs = await db.collection(COL_USERS).where('email', '==', nouvelEmail).get();
  const conflits = autresDocs.docs.filter((d) => d.id !== uid);
  if (conflits.length) {
    console.error(`❌ "${nouvelEmail}" figure déjà sur d'autres documents users : ${conflits.map((d) => d.id).join(', ')}. Arrêt.`);
    process.exit(1);
  }

  // ---------- Inventaire des écritures ----------
  const authAJour = (cible.email || '').toLowerCase() === nouvelEmail;
  const firestoreAJour = (userData.email || '').toLowerCase() === nouvelEmail;
  const inscSnap = await db.collection(COL_INSCRIPTIONS).where('eleveId', '==', uid).get();
  const inscAMettreAJour = inscSnap.docs.filter((d) => (d.data().eleveEmail || '').toLowerCase() !== nouvelEmail);

  console.log(`1. Authentication             : ${authAJour ? 'déjà à jour' : `${cible.email} → ${nouvelEmail}`}`);
  console.log(`2. users/${uid}.email : ${firestoreAJour ? 'déjà à jour' : `${userData.email} → ${nouvelEmail}`}`);
  console.log(`3. inscriptions_groupe        : ${inscAMettreAJour.length} / ${inscSnap.size} à mettre à jour`);
  inscAMettreAJour.forEach((d) =>
    console.log(`     - ${d.id} (groupe ${d.data().groupeId}) : ${d.data().eleveEmail || '(vide)'} → ${nouvelEmail}`));

  if (authAJour && firestoreAJour && inscAMettreAJour.length === 0) {
    console.log('\n✅ Tout est déjà cohérent : rien à faire.');
    return;
  }
  if (!APPLIQUER) {
    console.log('\nSimulation terminée. Relancez avec --appliquer pour effectuer ces modifications.');
    return;
  }

  // ---------- c) Authentication EN PREMIER ----------
  //   S'il échoue (adresse prise entre-temps, format refusé…), Firestore
  //   n'est pas touché : aucune incohérence supplémentaire n'est créée.
  if (!authAJour) {
    await auth.updateUser(uid, { email: nouvelEmail, emailVerified: cible.emailVerified });
    console.log('\n✓ Authentication mis à jour');
  }

  // ---------- d) Firestore ----------
  const ecritures = [];
  if (!firestoreAJour) ecritures.push((b) => b.update(userRef, { email: nouvelEmail }));
  inscAMettreAJour.forEach((d) => ecritures.push((b) => b.update(d.ref, { eleveEmail: nouvelEmail })));
  for (let i = 0; i < ecritures.length; i += TAILLE_LOT) {
    const batch = db.batch();
    ecritures.slice(i, i + TAILLE_LOT).forEach((f) => f(batch));
    await batch.commit();
  }
  console.log(`✓ Firestore mis à jour (${ecritures.length} document(s))`);
  console.log(`\n✅ Terminé. L'utilisateur se connecte désormais avec ${nouvelEmail} et son mot de passe habituel.`);
}

main().catch((e) => {
  console.error('❌ Erreur :', e.code || '', e.message);
  process.exit(1);
});
