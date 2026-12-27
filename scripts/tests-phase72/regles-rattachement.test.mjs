// ============================================================
// PedaClic — Phase 72 : règles Firestore et rattachement des comptes
// ------------------------------------------------------------
// Sur le Mac, depuis le dossier du projet (Java requis) :
//   npx firebase emulators:exec --only firestore --project demo-pedaclic \
//     "node scripts/tests-phase72/regles-rattachement.test.mjs"
// Les messages PERMISSION_DENIED sont normaux : ils viennent des refus attendus.
// ============================================================
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';

const env = await initializeTestEnvironment({
  projectId: 'demo-pedaclic', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
});
const FUTUR = new Date(Date.now() + 30 * 864e5);
const F = 'offline:f1';
const suivi = (id, d) => ({ groupeId: 'g', date: d, eleveId: id, eleveNom: 'Awa TEST', profId: 'prof', materielNonAmene: true, updatedAt: new Date() });
const jour = (i) => `2026-11-${String(i + 1).padStart(2, '0')}`;
async function base() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    const p = { role: 'prof', profValide: true, isPremium: true, subscriptionEnd: FUTUR, subscriptionPlan: 'prof_annuel' };
    await db.doc('users/prof').set(p);
    await db.doc('users/autre').set(p);
    await db.doc('users/eleve').set({ role: 'eleve' });
    await db.doc('groupes_prof/g').set({ profId: 'prof', nombreInscrits: 2 });
    await db.doc('membres_groupe/g_eleve').set({ groupeId: 'g', eleveId: 'eleve' });
    await db.doc('inscriptions_groupe/f').set({ groupeId: 'g', eleveId: F, eleveNom: 'Awa TEST', statut: 'actif' });
    await db.doc('inscriptions_groupe/c').set({ groupeId: 'g', eleveId: 'eleve', eleveNom: 'awa', statut: 'actif' });
    await db.doc('feuilles_notes/n').set({ profId: 'prof', groupeId: 'g', evaluations: [], notes: { [F]: { e1: 8 } } });
    await db.doc(`groupes_prof/g/observations/${F}`).set({ texte: 'Progresse' });
    for (let i = 0; i < 9; i++) {
      await db.doc(`absences_groupe/a${i}`).set({ groupeId: 'g', profId: 'prof', eleveIdsAbsents: [F] });
      await db.doc(`suivi_seance/g_${jour(i)}_${F}`).set(suivi(F, jour(i)));
    }
  });
}
const db = (uid) => env.authenticatedContext(uid).firestore();
/** Un lot aussi chargé que dans l'application : 20 opérations mélangées */
function deplacer(uid) {
  const d = db(uid);
  const lot = d.batch();
  lot.update(d.doc('feuilles_notes/n'), { notes: { eleve: { e1: 8 } } });
  lot.set(d.doc('groupes_prof/g/observations/eleve'), { texte: 'Progresse' });
  lot.delete(d.doc(`groupes_prof/g/observations/${F}`));
  for (let i = 0; i < 9; i++) {
    lot.update(d.doc(`absences_groupe/a${i}`), { eleveIdsAbsents: ['eleve'] });
    lot.set(d.doc(`suivi_seance/g_${jour(i)}_eleve`), suivi('eleve', jour(i)));
    lot.delete(d.doc(`suivi_seance/g_${jour(i)}_${F}`));
  }
  return lot.commit();
}
function finir(uid) {
  const d = db(uid);
  const lot = d.batch();
  lot.update(d.doc('inscriptions_groupe/c'), { eleveNom: 'Awa TEST', nomAvantRattachement: 'awa', rattacheLe: 1 });
  lot.delete(d.doc('inscriptions_groupe/f'));
  lot.update(d.doc('groupes_prof/g'), { nombreInscrits: 1 });
  return lot.commit();
}
let ok = 0, ko = 0;
async function test(nom, fn) {
  await base();
  try { await fn(); ok++; console.log('  ✔', nom); } catch (e) { ko++; console.log('  ✘', nom, '\n     ', e.message.split('\n')[0]); }
}
await test('Le professeur déplace notes, appels, suivis et observation', () => assertSucceeds(deplacer('prof')));
await test('… puis relie le compte et retire la fiche', () => assertSucceeds(finir('prof')));
await test('… et note « autre élève »', () => assertSucceeds(db('prof').doc('inscriptions_groupe/c').update({ pasRattacher: [F] })));
await test('Le professeur détache : nouvelle fiche et compte marqué', () => {
  const d = db('prof');
  const lot = d.batch();
  lot.set(d.doc('inscriptions_groupe/f2'), { groupeId: 'g', eleveId: 'offline:f2', eleveNom: 'Awa TEST', profId: 'prof', statut: 'actif' });
  lot.update(d.doc('inscriptions_groupe/c'), { detachementVers: 'offline:f2' });
  lot.update(d.doc('groupes_prof/g'), { nombreInscrits: 3 });
  return assertSucceeds(lot.commit());
});
await test('Refus : l’élève se rattache lui-même', () => assertFails(finir('eleve')));
await test('Refus : l’élève prend les notes de la fiche', () => assertFails(db('eleve').doc('feuilles_notes/n').update({ notes: { eleve: { e1: 20 } } })));
await test('Refus : l’élève lit la fiche ou l’observation', async () => {
  await assertFails(db('eleve').doc('inscriptions_groupe/f').get());
  await assertFails(db('eleve').doc(`groupes_prof/g/observations/${F}`).get());
});
await test('Refus : un autre professeur', async () => { await assertFails(deplacer('autre')); await assertFails(finir('autre')); });
console.log(`\n${ok} réussi(s), ${ko} échec(s)`);
await env.cleanup();
process.exit(ko ? 1 : 0);
