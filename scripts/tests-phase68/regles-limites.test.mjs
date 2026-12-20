// ============================================================
// PedaClic — Phase 68, étape 3c : tests des règles Firestore
// (limites des formules professeurs, jetons de création)
// ------------------------------------------------------------
// Lancement (sur le Mac, depuis le dossier du projet) :
//   npm i -D --legacy-peer-deps @firebase/rules-unit-testing@5
//   npx firebase emulators:exec --only firestore --project demo-pedaclic \
//     "node scripts/tests-phase68/regles-limites.test.mjs"
// L'émulateur Firestore demande Java (JDK 11 ou plus récent).
// Aucune donnée réelle : projet « demo-pedaclic », base locale effacée à chaque test.
// ============================================================

import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';

const env = await initializeTestEnvironment({
  projectId: 'demo-pedaclic',
  firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
});

// ── Données de départ ───────────────────────────────────────
const FUTUR = new Date(Date.now() + 30 * 864e5);
const PASSE = new Date(Date.now() - 864e5);
const DANS_10_MIN = new Date(Date.now() + 10 * 60e3);
const prof = (extra = {}) => ({ role: 'prof', email: 'p@x.sn', profValide: true, ...extra });

async function semer(fn) {
  await env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
}

async function base() {
  await env.clearFirestore();
  await semer(async (db) => {
    await db.doc('users/admin').set({ role: 'admin', email: 'a@x.sn' });
    await db.doc('users/profBas').set(prof({ isPremium: false }));
    await db.doc('users/profMen').set(prof({ isPremium: true, subscriptionEnd: FUTUR, subscriptionPlan: 'prof_mensuel' }));
    await db.doc('users/profAnn').set(prof({ isPremium: true, subscriptionEnd: FUTUR, subscriptionPlan: 'prof_annuel' }));
    await db.doc('users/profHist').set(prof({ isPremium: true, subscriptionPlan: 'illimite_1an' })); // sans date de fin
    await db.doc('users/eleve1').set({ role: 'eleve', email: 'e1@x.sn' });
    await db.doc('users/eleve2').set({ role: 'eleve', email: 'e2@x.sn' });
    // Classe d'un prof Basique et classe d'un prof Annuel
    await db.doc('groupes_prof/gBas').set({ profId: 'profBas', nom: '4e B', matiereNom: 'Français', codeInvitation: 'BAS123', statut: 'actif', nombreInscrits: 7 });
    await db.doc('groupes_prof/gAnn').set({ profId: 'profAnn', nom: '3e A', matiereNom: 'Français', codeInvitation: 'ANN123', statut: 'actif', nombreInscrits: 30 });
  });
}

const jeton = (id, data) => semer((db) => db.doc(`jetons_creation/${id}`).set({ expireLe: DANS_10_MIN, ...data }));
const en = (uid) => env.authenticatedContext(uid).firestore();
const quiz = (n, opts = 4, extra = {}) => ({
  profId: 'profBas', titre: 'Q', groupeId: null, status: 'draft', isPremium: false,
  questions: Array.from({ length: n }, (_, i) => ({ id: `q${i}`, question: 'x', options: Array(opts).fill('o'), reponseCorrecte: 0 })),
  ...extra,
});

// Création + consommation du jeton dans le même lot
async function creerAvecJeton(db, chemin, data, jetonId) {
  const lot = db.batch();
  lot.set(db.doc(chemin), data);
  if (jetonId) lot.delete(db.doc(`jetons_creation/${jetonId}`));
  return lot.commit();
}

// ── Mini-harnais ────────────────────────────────────────────
let ok = 0, ko = 0;
async function test(nom, fn) {
  await base();
  try { await fn(); ok++; console.log('  ✔', nom); }
  catch (e) { ko++; console.log('  ✘', nom, '\n     ', e.message.split('\n')[0]); }
}

console.log('\n── Classes ──');
await test('Basique : classe sans jeton → refusée', () =>
  assertFails(en('profBas').doc('groupes_prof/n1').set({ profId: 'profBas', matiereNom: 'Français' })));
await test('Basique : classe avec jeton de la bonne matière, consommé → acceptée', async () => {
  await jeton('profBas_classe', { demandeur: 'profBas', type: 'classe', matiere: 'Français' });
  await assertSucceeds(creerAvecJeton(en('profBas'), 'groupes_prof/n1', { profId: 'profBas', matiereNom: 'Français' }, 'profBas_classe'));
});
await test('Basique : jeton d\'une autre matière → refusée', async () => {
  await jeton('profBas_classe', { demandeur: 'profBas', type: 'classe', matiere: 'Français' });
  await assertFails(creerAvecJeton(en('profBas'), 'groupes_prof/n1', { profId: 'profBas', matiereNom: 'Latin' }, 'profBas_classe'));
});
await test('Basique : jeton NON supprimé dans le lot → refusée', async () => {
  await jeton('profBas_classe', { demandeur: 'profBas', type: 'classe', matiere: 'Français' });
  await assertFails(creerAvecJeton(en('profBas'), 'groupes_prof/n1', { profId: 'profBas', matiereNom: 'Français' }, null));
});
await test('Basique : jeton expiré → refusée', async () => {
  await jeton('profBas_classe', { demandeur: 'profBas', type: 'classe', matiere: 'Français', expireLe: PASSE });
  await assertFails(creerAvecJeton(en('profBas'), 'groupes_prof/n1', { profId: 'profBas', matiereNom: 'Français' }, 'profBas_classe'));
});
await test('Mensuel : classe sans jeton → refusée ; avec jeton → acceptée', async () => {
  await assertFails(en('profMen').doc('groupes_prof/n2').set({ profId: 'profMen', matiereNom: 'Latin' }));
  await jeton('profMen_classe', { demandeur: 'profMen', type: 'classe', matiere: 'Latin' });
  await assertSucceeds(creerAvecJeton(en('profMen'), 'groupes_prof/n2', { profId: 'profMen', matiereNom: 'Latin' }, 'profMen_classe'));
});
await test('Annuel et ancienne formule sans date de fin : sans jeton → acceptée', async () => {
  await assertSucceeds(en('profAnn').doc('groupes_prof/n3').set({ profId: 'profAnn', matiereNom: 'Grec' }));
  await assertSucceeds(en('profHist').doc('groupes_prof/n4').set({ profId: 'profHist', matiereNom: 'Grec' }));
});
await test('Basique : changer la matière de sa classe → refusé ; Annuel → accepté', async () => {
  await assertFails(en('profBas').doc('groupes_prof/gBas').update({ matiereNom: 'Latin' }));
  await assertSucceeds(en('profBas').doc('groupes_prof/gBas').update({ nom: '4e B bis' }));
  await assertSucceeds(en('profAnn').doc('groupes_prof/gAnn').update({ matiereNom: 'Latin' }));
});

console.log('\n── Jetons ──');
await test('Un navigateur ne fabrique pas de jeton', () =>
  assertFails(en('profBas').doc('jetons_creation/profBas_classe').set({ demandeur: 'profBas', type: 'classe', matiere: 'Français', expireLe: DANS_10_MIN })));
await test('Jeton d\'un autre professeur inutilisable', async () => {
  await jeton('profBas_classe', { demandeur: 'profMen', type: 'classe', matiere: 'Français' });
  await assertFails(creerAvecJeton(en('profBas'), 'groupes_prof/n1', { profId: 'profBas', matiereNom: 'Français' }, 'profBas_classe'));
});

console.log('\n── Cahiers et établissements ──');
await test('Élève : création d\'un cahier → refusée', () =>
  assertFails(en('eleve1').doc('cahiers_textes/c1').set({ profId: 'eleve1', matiere: 'Français' })));
await test('Basique : cahier avec jeton → accepté ; sans → refusé', async () => {
  await assertFails(en('profBas').doc('cahiers_textes/c1').set({ profId: 'profBas', matiere: 'Français' }));
  await jeton('profBas_cahier', { demandeur: 'profBas', type: 'cahier', matiere: 'Français' });
  await assertSucceeds(creerAvecJeton(en('profBas'), 'cahiers_textes/c1', { profId: 'profBas', matiere: 'Français' }, 'profBas_cahier'));
});
await test('Basique : établissement avec jeton → accepté ; sans → refusé', async () => {
  await assertFails(en('profBas').doc('etablissements_prof/e1').set({ profId: 'profBas', nom: 'Lycée' }));
  await jeton('profBas_etablissement', { demandeur: 'profBas', type: 'etablissement', matiere: null });
  await assertSucceeds(creerAvecJeton(en('profBas'), 'etablissements_prof/e1', { profId: 'profBas', nom: 'Lycée' }, 'profBas_etablissement'));
});

console.log('\n── Quiz ──');
await test('Basique : quiz sans jeton → refusé', () => assertFails(en('profBas').doc('quizzes/z1').set(quiz(5))));
await test('Basique : 10 questions avec jeton → accepté ; 11 → refusé ; 5 options → refusé', async () => {
  await jeton('profBas_quiz', { demandeur: 'profBas', type: 'quiz', matiere: null });
  await assertFails(creerAvecJeton(en('profBas'), 'quizzes/z1', quiz(11), 'profBas_quiz'));
  await assertFails(creerAvecJeton(en('profBas'), 'quizzes/z1', quiz(3, 5), 'profBas_quiz'));
  await assertSucceeds(creerAvecJeton(en('profBas'), 'quizzes/z1', quiz(10), 'profBas_quiz'));
});
await test('Basique : modifier son quiz jusqu\'à 12 questions → refusé', async () => {
  await semer((db) => db.doc('quizzes/z2').set(quiz(4)));
  await assertFails(en('profBas').doc('quizzes/z2').update({ questions: quiz(12).questions }));
  await assertSucceeds(en('profBas').doc('quizzes/z2').update({ titre: 'Nouveau titre' }));
});
await test('Basique : quiz IA d\'une génération décomptée → accepté (sans jeton)', async () => {
  await semer((db) => db.doc('quotas_ia/profBas').set({ mois: '2026-12', usage: 1, demandes: ['gen-abcdef12'] }));
  await assertSucceeds(en('profBas').doc('quizzes/ia_gen-abcdef12').set(quiz(10, 4, { source: 'ia_generator', idDemande: 'gen-abcdef12' })));
});
await test('Basique : quiz IA d\'une génération NON décomptée → refusé', async () => {
  await semer((db) => db.doc('quotas_ia/profBas').set({ mois: '2026-12', usage: 1, demandes: ['gen-abcdef12'] }));
  await assertFails(en('profBas').doc('quizzes/ia_gen-zzzzzz99').set(quiz(5, 4, { source: 'ia_generator', idDemande: 'gen-zzzzzz99' })));
  await assertFails(en('profBas').doc('quizzes/autreId').set(quiz(5, 4, { source: 'ia_generator', idDemande: 'gen-abcdef12' })));
});
await test('Mensuel : quiz de 25 questions sans jeton → accepté', () =>
  assertSucceeds(en('profMen').doc('quizzes/z3').set({ ...quiz(25), profId: 'profMen' })));

console.log('\n── Élèves d\'une classe Basique (8 au plus) ──');
const membre = (gid, eid, code) => ({ groupeId: gid, eleveId: eid, source: 'code', codeInvitation: code, dateAjout: new Date() });
const inscription = (gid, eid) => ({ groupeId: gid, eleveId: eid, eleveNom: 'É', eleveEmail: '', statut: 'actif', dateInscription: new Date() });
await test('Élève : adhésion par code à une classe Basique sans jeton → refusée', () =>
  assertFails(en('eleve1').doc('membres_groupe/gBas_eleve1').set(membre('gBas', 'eleve1', 'BAS123'))));
await test('Élève : parcours complet avec jeton (adhésion, puis inscription + compteur + jeton) → accepté', async () => {
  await jeton('eleve_gBas_eleve1', { demandeur: 'eleve1', type: 'eleve', groupeId: 'gBas', eleveId: 'eleve1' });
  const db = en('eleve1');
  await assertSucceeds(db.doc('membres_groupe/gBas_eleve1').set(membre('gBas', 'eleve1', 'BAS123')));
  const lot = db.batch();
  lot.set(db.doc('inscriptions_groupe/i1'), inscription('gBas', 'eleve1'));
  lot.update(db.doc('groupes_prof/gBas'), { nombreInscrits: 8, dateMiseAJour: new Date() });
  lot.delete(db.doc('jetons_creation/eleve_gBas_eleve1'));
  await assertSucceeds(lot.commit());
});
await test('Élève : inscription sans consommer le jeton → refusée', async () => {
  await jeton('eleve_gBas_eleve1', { demandeur: 'eleve1', type: 'eleve', groupeId: 'gBas', eleveId: 'eleve1' });
  await semer((db) => db.doc('membres_groupe/gBas_eleve1').set(membre('gBas', 'eleve1', 'BAS123')));
  await assertFails(en('eleve1').doc('inscriptions_groupe/i1').set(inscription('gBas', 'eleve1')));
});
await test('Élève : classe d\'un professeur Annuel, sans jeton → acceptée', async () => {
  const db = en('eleve2');
  await assertSucceeds(db.doc('membres_groupe/gAnn_eleve2').set(membre('gAnn', 'eleve2', 'ANN123')));
  await assertSucceeds(db.doc('inscriptions_groupe/i2').set(inscription('gAnn', 'eleve2')));
});
await test('Professeur Basique : élève sans compte, sans jeton → refusé ; avec → accepté', async () => {
  const db = en('profBas');
  await assertFails(db.doc('inscriptions_groupe/i3').set(inscription('gBas', 'offline:z1')));
  await jeton('eleve_gBas_offline:z1', { demandeur: 'profBas', type: 'eleve', groupeId: 'gBas', eleveId: 'offline:z1' });
  await assertSucceeds(creerAvecJeton(db, 'inscriptions_groupe/i3', inscription('gBas', 'offline:z1'), 'eleve_gBas_offline:z1'));
});
await test('Professeur Basique : réactivation d\'un élève suspendu sans jeton → refusée ; avec → acceptée', async () => {
  await semer((db) => db.doc('inscriptions_groupe/i4').set({ ...inscription('gBas', 'eleve2'), statut: 'suspendu' }));
  const db = en('profBas');
  await assertFails(db.doc('inscriptions_groupe/i4').update({ statut: 'actif' }));
  await assertSucceeds(db.doc('inscriptions_groupe/i4').update({ statut: 'suspendu', dateRetrait: new Date() }));
  await jeton('eleve_gBas_eleve2', { demandeur: 'profBas', type: 'eleve', groupeId: 'gBas', eleveId: 'eleve2' });
  const lot = db.batch();
  lot.update(db.doc('inscriptions_groupe/i4'), { statut: 'actif' });
  lot.delete(db.doc('jetons_creation/eleve_gBas_eleve2'));
  await assertSucceeds(lot.commit());
});

console.log('\n── Fonctions réservées à l\'Annuel ──');
await test('Cellule pédagogique : Mensuel refusé, Annuel accepté', async () => {
  await assertFails(en('profMen').doc('cellules/c1').set({ animateurId: 'profMen', membreIds: ['profMen'] }));
  await assertSucceeds(en('profAnn').doc('cellules/c2').set({ animateurId: 'profAnn', membreIds: ['profAnn'] }));
});

await env.cleanup();
console.log(`\n${ko === 0 ? '✅' : '❌'} ${ok} réussi(s), ${ko} échec(s)\n`);
process.exit(ko === 0 ? 0 : 1);
