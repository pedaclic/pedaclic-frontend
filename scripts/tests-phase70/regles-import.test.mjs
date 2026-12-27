// ============================================================
// PedaClic — Phase 70 : les règles Firestore acceptent-elles l'import ?
// ------------------------------------------------------------
// Sur le Mac, depuis le dossier du projet (Java requis, comme en Phase 68) :
//   npx firebase emulators:exec --only firestore --project demo-pedaclic \
//     "node scripts/tests-phase70/regles-import.test.mjs"
// Projet fictif, base locale effacée : aucune donnée réelle.
// ============================================================
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';

const env = await initializeTestEnvironment({
  projectId: 'demo-pedaclic', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
});
const FUTUR = new Date(Date.now() + 30 * 864e5);
const prof = (x) => ({ role: 'prof', email: 'p@x.sn', profValide: true, ...x });
async function base() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await db.doc('users/profBas').set(prof({ isPremium: false }));
    await db.doc('users/profMen').set(prof({ isPremium: true, subscriptionEnd: FUTUR, subscriptionPlan: 'prof_mensuel' }));
    await db.doc('groupes_prof/gBas').set({ profId: 'profBas', nombreInscrits: 0 });
    await db.doc('groupes_prof/gMen').set({ profId: 'profMen', nombreInscrits: 0 });
  });
}
/** Même lot que importSheetsService : 20 inscriptions + le compteur */
function lot(uid, groupeId, n = 20) {
  const db = env.authenticatedContext(uid).firestore();
  const b = db.batch();
  for (let i = 0; i < n; i++) {
    b.set(db.collection('inscriptions_groupe').doc(`i${i}`), {
      groupeId, eleveId: `offline:x${i}`, eleveNom: `Eleve ${i}`, eleveEmail: '', profId: uid,
      dateInscription: new Date(), statut: 'actif', sourceInscription: 'offline', isOffline: true,
    });
  }
  b.update(db.doc(`groupes_prof/${groupeId}`), { nombreInscrits: n });
  return b.commit();
}
let ok = 0, ko = 0;
async function test(nom, fn) {
  await base();
  try { await fn(); ok++; console.log('  ✔', nom); } catch (e) { ko++; console.log('  ✘', nom, '\n     ', e.message.split('\n')[0]); }
}
await test('Mensuel : lot de 20 inscriptions dans SA classe → accepté', () => assertSucceeds(lot('profMen', 'gMen')));
await test('Lot dans la classe d’un AUTRE professeur → refusé', () => assertFails(lot('profMen', 'gBas')));
await test('Basique sans jeton → refusé', () => assertFails(lot('profBas', 'gBas', 1)));
await test('Annulation : suppression de 20 inscriptions → acceptée', async () => {
  await lot('profMen', 'gMen');
  const db = env.authenticatedContext('profMen').firestore();
  const b = db.batch();
  for (let i = 0; i < 20; i++) b.delete(db.doc(`inscriptions_groupe/i${i}`));
  b.update(db.doc('groupes_prof/gMen'), { nombreInscrits: 0 });
  await assertSucceeds(b.commit());
});
await test('Feuille de notes : création, ajout d’une note, suppression → acceptés', async () => {
  const ref = env.authenticatedContext('profMen').firestore().doc('feuilles_notes/f');
  await assertSucceeds(ref.set({ profId: 'profMen', groupeId: 'gMen', evaluations: [], notes: {} }));
  await assertSucceeds(ref.update({ 'notes.offline:x1.e1': 12 }));
  await assertSucceeds(ref.delete());
});
await test('Annulation tardive : lectures de contrôle autorisées dans SA classe', async () => {
  const db = env.authenticatedContext('profMen').firestore();
  const duProf = (c) => db.collection(c).where('groupeId', '==', 'gMen').where('profId', '==', 'profMen').get();
  await assertSucceeds(duProf('absences_groupe'));
  await assertSucceeds(db.collection('groupes_prof/gMen/observations').get());
});
await test('Journal d’import : écrit, puis effacé avec les notes', async () => {
  const ref = env.authenticatedContext('profMen').firestore().doc('feuilles_notes/f2');
  await assertSucceeds(ref.set({ profId: 'profMen', groupeId: 'gMen', evaluations: [], notes: {}, imports: { imp1: { le: 1, cree: true, valeurs: [], evalIds: [] } } }));
  await assertSucceeds(ref.update({ imports: {}, eleveIds: [] }));
});
console.log(`\n${ok} réussi(s), ${ko} échec(s)`);
await env.cleanup();
process.exit(ko ? 1 : 0);
