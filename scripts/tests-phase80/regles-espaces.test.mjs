// ============================================================
// PedaClic — Phase 80 : tests des règles des espaces thématiques
// Lancement (sur le Mac) : npm run test:regles80
// Aucune donnée réelle : projet « demo-pedaclic », base locale.
// ============================================================
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';

const env = await initializeTestEnvironment({
  projectId: 'demo-pedaclic',
  firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
});
await env.clearFirestore();
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await db.doc('users/admin').set({ role: 'admin' });
  await db.doc('users/eleve').set({ role: 'eleve' });
  await db.doc('users/prof').set({ role: 'prof', profValide: true, isPremium: true });
  for (const etat of ['visible', 'brouillon', 'masque', 'archive']) {
    await db.doc(`espaces/${etat}`).set({ nom: etat, etat });
    await db.doc(`espaces/${etat}/contenus/publie`).set({ titre: 'x', etat: 'publie', acces: 'libre' });
  }
  await db.doc('espaces/visible/contenus/brouillon').set({ titre: 'x', etat: 'brouillon', acces: 'libre' });
  await db.doc('espaces/visible/contenus/payant').set({ titre: 'x', etat: 'publie', acces: 'payant' });
});

const visiteur = env.unauthenticatedContext().firestore();
const en = (uid) => env.authenticatedContext(uid).firestore();
const publics = (db, id) => db.collection(`espaces/${id}/contenus`).where('etat', '==', 'publie').where('acces', '==', 'libre').get();
let ok = 0, ko = 0;
const test = async (nom, promesse) => { try { await promesse; ok++; console.log('✅', nom); } catch (e) { ko++; console.log('❌', nom, '—', e.message); } };

for (const [nom, db] of [['visiteur', visiteur], ['élève', en('eleve')], ['professeur', en('prof')]]) {
  await test(`${nom} : lit un espace visible`, assertSucceeds(db.doc('espaces/visible').get()));
  await test(`${nom} : liste les espaces visibles`, assertSucceeds(db.collection('espaces').where('etat', '==', 'visible').get()));
  await test(`${nom} : ne liste pas tous les espaces`, assertFails(db.collection('espaces').get()));
  await test(`${nom} : liste les contenus publiés`, assertSucceeds(publics(db, 'visible')));
  await test(`${nom} : ne lit pas un contenu en brouillon`, assertFails(db.doc('espaces/visible/contenus/brouillon').get()));
  await test(`${nom} : ne lit pas un contenu payant`, assertFails(db.doc('espaces/visible/contenus/payant').get()));
  for (const etat of ['brouillon', 'masque', 'archive']) {
    await test(`${nom} : espace ${etat} fermé`, assertFails(db.doc(`espaces/${etat}`).get()));
    await test(`${nom} : contenus d'un espace ${etat} fermés`, assertFails(publics(db, etat)));
  }
  await test(`${nom} : ne crée pas d'espace`, assertFails(db.doc('espaces/pirate').set({ etat: 'visible' })));
  await test(`${nom} : ne modifie pas un contenu`, assertFails(db.doc('espaces/visible/contenus/publie').update({ titre: 'y' })));
  await test(`${nom} : ne supprime pas un contenu`, assertFails(db.doc('espaces/visible/contenus/publie').delete()));
}
const admin = en('admin');
await test('admin : liste tous les espaces', assertSucceeds(admin.collection('espaces').get()));
await test('admin : liste tous les contenus', assertSucceeds(admin.collection('espaces/brouillon/contenus').get()));
await test('admin : vérifie une adresse libre', assertSucceeds(admin.doc('espaces/inconnu').get()));
await test('admin : crée un espace', assertSucceeds(admin.doc('espaces/neuf').set({ etat: 'brouillon' })));
await test('admin : supprime un contenu', assertSucceeds(admin.doc('espaces/visible/contenus/brouillon').delete()));
console.log(`\n${ok} réussis, ${ko} en échec`);
await env.cleanup();
process.exit(ko ? 1 : 0);
