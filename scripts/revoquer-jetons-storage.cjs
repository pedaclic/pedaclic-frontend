#!/usr/bin/env node
// ============================================================
// PedaClic — Révocation des jetons publics Firebase Storage (déc. 2026)
// ------------------------------------------------------------
// POURQUOI ?
//   Chaque URL obtenue par getDownloadURL() contient un jeton
//   (?alt=media&token=…) qui CONTOURNE storage.rules : n'importe qui
//   possédant l'URL ouvre le fichier, même déconnecté.
//   Ce script supprime ces jetons sur les dossiers sensibles : les
//   anciennes URL deviennent inertes (403) ; l'application, elle, lit
//   désormais les fichiers via le SDK authentifié (getBlob).
//
// CE QUE FAIT LE SCRIPT
//   1. Storage : retire la métadonnée `firebaseStorageDownloadTokens`
//      des fichiers de ebooks/pdf, ebooks/html, ressources, cahiers
//      (pièces jointes des séances), quiz-media (supports de quiz) et
//      quiz-reponses-audio (réponses orales des élèves).
//   2. Firestore : retire le paramètre `token=` des champs `fichierURL`
//      (collections `ebooks` et `ressources`) et des `piecesJointes[].url`
//      (collection `entrees_cahier`) — simple nettoyage.
//   Les couvertures, aperçus et la médiathèque (publics) ne sont PAS touchés.
//
// PRÉREQUIS (une seule fois)
//   a) npm install --save-dev firebase-admin
//   b) Console Firebase → ⚙️ Paramètres du projet → Comptes de service →
//      « Générer une nouvelle clé privée » → enregistrer le fichier sous
//      scripts/serviceAccount.json (déjà ignoré par .gitignore — NE JAMAIS
//      le committer ni le partager).
//
// UTILISATION
//   node scripts/revoquer-jetons-storage.cjs              → SIMULATION (rien n'est modifié)
//   node scripts/revoquer-jetons-storage.cjs --appliquer  → révocation réelle
//
//   ⚠️ À lancer APRÈS le déploiement du nouveau code (sinon les élèves
//   encore sur l'ancienne version perdent l'accès aux fichiers).
// ============================================================

'use strict';

const fs = require('fs');
const path = require('path');

// --- Dossiers Storage dont les jetons doivent disparaître ---
// quiz-media : supports audio/vidéo des questions de quiz ;
// quiz-reponses-audio : réponses orales enregistrées par les élèves.
// (Les URL de ces deux dossiers, rangées dans les quiz et les résultats,
//  ne sont pas réécrites dans Firestore : jeton révoqué = lien inerte, et
//  l'application ignore le jeton à la lecture.)
const DOSSIERS_PROTEGES = [
  'ebooks/pdf/',
  'ebooks/html/',
  'ressources/',
  'cahiers/',
  'quiz-media/',
  'quiz-reponses-audio/',
];
// --- Collections Firestore dont on nettoie le champ fichierURL ---
const COLLECTIONS = ['ebooks', 'ressources'];

const APPLIQUER = process.argv.includes('--appliquer');
const RACINE = path.resolve(__dirname, '..');

// ---------- 1. Chargement de firebase-admin ----------
// API MODULAIRE (firebase-admin v10+) : depuis la v14, l'ancienne écriture
// `admin.credential.cert(...)` / `admin.storage()` n'existe plus.
let initializeApp, cert, getStorage, getFirestore;
try {
  ({ initializeApp, cert } = require('firebase-admin/app'));
  ({ getStorage } = require('firebase-admin/storage'));
  ({ getFirestore } = require('firebase-admin/firestore'));
} catch {
  console.error('❌ firebase-admin est introuvable. Installez-le :\n   npm install --save-dev firebase-admin');
  process.exit(1);
}

// ---------- 2. Clé du compte de service ----------
const cheminCle =
  process.env.GOOGLE_APPLICATION_CREDENTIALS ||
  path.join(__dirname, 'serviceAccount.json');
if (!fs.existsSync(cheminCle)) {
  console.error(`❌ Clé de compte de service introuvable : ${cheminCle}`);
  console.error('   Téléchargez-la depuis la Console Firebase (Paramètres → Comptes de service).');
  process.exit(1);
}

// ---------- 3. Nom du bucket (lu dans .env) ----------
function lireBucket() {
  const fichierEnv = path.join(RACINE, '.env');
  if (fs.existsSync(fichierEnv)) {
    const ligne = fs
      .readFileSync(fichierEnv, 'utf8')
      .split('\n')
      .find((l) => l.startsWith('VITE_FIREBASE_STORAGE_BUCKET='));
    if (ligne) return ligne.split('=')[1].trim().replace(/^["']|["']$/g, '');
  }
  return null;
}
const bucketNom = lireBucket();
if (!bucketNom) {
  console.error('❌ VITE_FIREBASE_STORAGE_BUCKET absent du fichier .env');
  process.exit(1);
}

initializeApp({
  credential: cert(require(path.resolve(cheminCle))),
  storageBucket: bucketNom,
});
const bucket = getStorage().bucket();
const db = getFirestore();

/** Retire le paramètre token=… d'une URL Firebase Storage. */
function urlSansJeton(url) {
  try {
    const u = new URL(url);
    if (!u.searchParams.has('token')) return url;
    u.searchParams.delete('token');
    return u.toString();
  } catch {
    return url; // URL invalide : on ne touche à rien
  }
}

async function revoquerStorage() {
  let total = 0;
  let avecJeton = 0;
  for (const prefixe of DOSSIERS_PROTEGES) {
    const [fichiers] = await bucket.getFiles({ prefix: prefixe });
    for (const fichier of fichiers) {
      if (fichier.name.endsWith('/')) continue; // pseudo-dossier
      total++;
      const [meta] = await fichier.getMetadata();
      const jetons = meta.metadata && meta.metadata.firebaseStorageDownloadTokens;
      if (!jetons) continue;
      avecJeton++;
      console.log(`${APPLIQUER ? '🔒 Révoqué' : '🔎 À révoquer'} : ${fichier.name}`);
      if (APPLIQUER) {
        // Une valeur null supprime la clé de métadonnée personnalisée.
        await fichier.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
      }
    }
  }
  console.log(`\nStorage : ${avecJeton} fichier(s) avec jeton sur ${total} examiné(s).`);
}

async function nettoyerFirestore() {
  let modifies = 0;
  for (const nom of COLLECTIONS) {
    const snap = await db.collection(nom).get();
    for (const docSnap of snap.docs) {
      const url = docSnap.get('fichierURL');
      if (typeof url !== 'string' || !url.includes('token=')) continue;
      modifies++;
      if (APPLIQUER) await docSnap.ref.update({ fichierURL: urlSansJeton(url) });
    }
  }
  console.log(`Firestore : ${modifies} champ(s) fichierURL ${APPLIQUER ? 'nettoyé(s)' : 'à nettoyer'}.`);

  // --- Séances du cahier de textes : tableau piecesJointes[{ url, … }] ---
  let seances = 0;
  const snapSeances = await db.collection('entrees_cahier').get();
  for (const docSnap of snapSeances.docs) {
    const pieces = docSnap.get('piecesJointes');
    if (!Array.isArray(pieces)) continue;
    const aNettoyer = pieces.some((p) => p && typeof p.url === 'string' && p.url.includes('token='));
    if (!aNettoyer) continue;
    seances++;
    if (APPLIQUER) {
      // On réécrit le tableau entier : seules les URL changent, le reste est conservé.
      const nettoyees = pieces.map((p) =>
        p && typeof p.url === 'string' ? { ...p, url: urlSansJeton(p.url) } : p
      );
      await docSnap.ref.update({ piecesJointes: nettoyees });
    }
  }
  console.log(`Firestore : ${seances} séance(s) avec pièces jointes ${APPLIQUER ? 'nettoyée(s)' : 'à nettoyer'}.`);
}

(async () => {
  console.log(`\n=== Révocation des jetons Storage — bucket ${bucketNom} ===`);
  console.log(APPLIQUER ? 'MODE : APPLICATION RÉELLE\n' : 'MODE : SIMULATION (ajoutez --appliquer pour exécuter)\n');
  await revoquerStorage();
  await nettoyerFirestore();
  console.log(APPLIQUER
    ? '\n✅ Terminé. Testez une ancienne URL en navigation privée : elle doit renvoyer une erreur 403.'
    : '\nℹ️ Simulation terminée — aucune modification effectuée.');
  process.exit(0);
})().catch((err) => {
  console.error('❌ Erreur :', err);
  process.exit(1);
});
