// ============================================================
// PedaClic — Phase 71 : règles Firestore du suivi de séance
// ------------------------------------------------------------
// Sur le Mac, depuis le dossier du projet (Java requis) :
//   npx firebase emulators:exec --only firestore --project demo-pedaclic \
//     "node scripts/tests-phase71/regles-suivi.test.mjs"
// Projet fictif, base locale effacée : aucune donnée réelle.
// Les messages PERMISSION_DENIED sont normaux : ils viennent des refus attendus.
// ============================================================
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';

const env = await initializeTestEnvironment({
  projectId: 'demo-pedaclic', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
});
const ID = 'g1_2026-12-27_offline:x1';
const doc = (extra = {}) => ({
  groupeId: 'g1', date: '2026-12-27', eleveId: 'offline:x1', eleveNom: 'Awa TEST', profId: 'prof1',
  materielNonAmene: true, updatedAt: new Date(), ...extra,
});
async function base(avecSuivi = false) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await db.doc('users/prof1').set({ role: 'prof', profValide: true });
    await db.doc('users/prof2').set({ role: 'prof', profValide: true });
    await db.doc('users/attente').set({ role: 'prof', createdAt: new Date() });
    await db.doc('users/admin').set({ role: 'admin' });
    await db.doc('users/eleve1').set({ role: 'eleve' });
    await db.doc('users/parent1').set({ role: 'parent' });
    await db.doc('groupes_prof/g1').set({ profId: 'prof1' });
    await db.doc('groupes_prof/gAtt').set({ profId: 'attente' });
    // L'élève est membre de la classe, le parent lui est rattaché
    await db.doc('membres_groupe/g1_eleve1').set({ groupeId: 'g1', eleveId: 'eleve1' });
    await db.doc('parents_groupes/parent1_g1').set({ parentId: 'parent1', groupeId: 'g1' });
    await db.doc('parents_eleves/parent1_eleve1').set({ parentId: 'parent1', eleveId: 'eleve1' });
    if (avecSuivi) {
      await db.doc(`suivi_seance/${ID}`).set(doc());
      await db.doc('suivi_seance/g1_2026-12-27_eleve1').set(doc({ eleveId: 'eleve1' }));
    }
  });
}
const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
/** Même écriture que l'application : setDoc avec fusion */
const ecrire = (uid, data, id = ID) => db(uid).doc(`suivi_seance/${id}`).set(data, { merge: true });
/** Même requête que l'application (getSuivisJour) */
const lister = (uid, profId = uid) => db(uid).collection('suivi_seance')
  .where('groupeId', '==', 'g1').where('date', '==', '2026-12-27').where('profId', '==', profId).get();

let ok = 0, ko = 0;
async function test(nom, avecSuivi, fn) {
  await base(avecSuivi);
  try { await fn(); ok++; console.log('  ✔', nom); } catch (e) { ko++; console.log('  ✘', nom, '\n     ', e.message.split('\n')[0]); }
}

await test('Le professeur enregistre un suivi dans sa classe', false, () => assertSucceeds(ecrire('prof1', doc())));
await test('… puis le complète (observation, travail)', true, () =>
  assertSucceeds(ecrire('prof1', doc({ observation: 'Participe bien', tonaliteObservation: 'positive', travailNonFait: true }))));
await test('… et le relit (requête de l’application)', true, () => assertSucceeds(lister('prof1')));
await test('… et l’import peut vérifier les suivis de la classe', true, () =>
  assertSucceeds(db('prof1').collection('suivi_seance').where('groupeId', '==', 'g1').where('profId', '==', 'prof1').get()));
await test('L’admin lit un suivi', true, () => assertSucceeds(db('admin').doc(`suivi_seance/${ID}`).get()));

await test('Refus : autre professeur, écriture dans la classe', false, () => assertFails(ecrire('prof2', doc({ profId: 'prof2' }))));
await test('Refus : se faire passer pour un collègue', false, () => assertFails(ecrire('prof2', doc())));
await test('Refus : autre professeur, reprise d’un suivi existant', true, () => assertFails(ecrire('prof2', doc({ profId: 'prof2' }))));
await test('Refus : autre professeur, lecture', true, () => assertFails(lister('prof2', 'prof1')));
await test('Refus : professeur non validé', false, () =>
  assertFails(ecrire('attente', doc({ groupeId: 'gAtt', profId: 'attente' }), 'gAtt_2026-12-27_offline:x1')));
await test('Refus : élève, lecture de son propre suivi et écriture', true, async () => {
  await assertFails(db('eleve1').doc('suivi_seance/g1_2026-12-27_eleve1').get());
  await assertFails(ecrire('eleve1', doc({ eleveId: 'eleve1', profId: 'eleve1' }), 'g1_2026-12-27_eleve1'));
});
await test('Refus : parent', true, () => assertFails(db('parent1').doc('suivi_seance/g1_2026-12-27_eleve1').get()));
await test('Refus : visiteur non connecté', true, () => assertFails(db(null).doc(`suivi_seance/${ID}`).get()));
await test('Refus : identifiant qui ne correspond pas à l’élève', false, () => assertFails(ecrire('prof1', doc(), 'autre')));
await test('Refus : champ inconnu, texte trop long, mauvais type', false, async () => {
  await assertFails(ecrire('prof1', doc({ role: 'admin' })));
  await assertFails(ecrire('prof1', doc({ observation: 'x'.repeat(1001) })));
  await assertFails(ecrire('prof1', doc({ materielNonAmene: 'oui' })));
});
console.log(`\n${ok} réussi(s), ${ko} échec(s)`);
await env.cleanup();
process.exit(ko ? 1 : 0);
