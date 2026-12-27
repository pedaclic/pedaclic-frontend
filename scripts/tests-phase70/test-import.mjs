// ============================================================
// PedaClic — Phase 70 : tests de l'import Google Sheets
// ------------------------------------------------------------
// Usage : node scripts/tests-phase70/test-import.mjs
// Aucun réseau, aucune donnée réelle : élèves fictifs, et une petite base
// en mémoire remplace Firestore. Vérifie la lecture des deux structures de
// feuilles (5e C et 4e A), le rapprochement, l'écriture, le retrait en cas
// de panne et l'annulation.
// ============================================================
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sortie = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pc70-')), 'm.mjs');

// ── Firestore en mémoire (le strict nécessaire au service) ──
const FAUX = {
  'firebase/firestore': `
    const B = globalThis.__base = { docs: new Map(), n: 0, echecAuLot: 0, lots: 0 };
    export class Timestamp { constructor(d){this.d=d} static now(){return new Timestamp(new Date())} static fromDate(d){return new Timestamp(d)} toDate(){return this.d} }
    export const collection = (_, ...c) => c.join('/');
    export const where = (champ, _op, v) => ({ champ, v });
    export const query = (c, ...f) => ({ c, f });
    export const getDocs = async (q) => {
      const c = q.c ?? q, f = q.f ?? [];
      if (globalThis.__refus?.[c]) throw Object.assign(new Error('refus '+c), { code: globalThis.__refus[c] });
      const docs = [...B.docs].filter(([k, v]) => k.startsWith(c+'/') && !k.slice(c.length+1).includes('/') && f.every(x => v[x.champ] === x.v))
        .map(([k, v]) => ({ id: k.split('/').pop(), data: () => structuredClone(v) }));
      return { docs };
    };
    export const doc = (a, c, id) => id ? { path: c+'/'+id, id } : { path: a+'/auto'+(++B.n), id: 'auto'+B.n };
    export const increment = (v) => ({ op:'inc', v });
    export const arrayUnion = (...v) => ({ op:'union', v });
    export const deleteField = () => ({ op:'del' });
    export const getDoc = async (r) => ({ exists: () => B.docs.has(r.path), data: () => structuredClone(B.docs.get(r.path)) });
    function maj(d, chemin, v) {
      const c = chemin.split('.'); const f = c.pop(); let o = d;
      for (const k of c) o = o[k] ??= {};
      if (v?.op === 'inc') o[f] = (o[f]||0)+v.v; else if (v?.op === 'union') o[f] = [...(o[f]||[]), ...v.v];
      else if (v?.op === 'del') delete o[f]; else o[f] = v;
    }
    export const writeBatch = () => { const ops=[]; return {
      set:(r,v)=>ops.push(()=>B.docs.set(r.path,v)), delete:(r)=>ops.push(()=>B.docs.delete(r.path)),
      update:(r,v)=>ops.push(()=>{ if(!B.docs.has(r.path)) throw new Error('absent '+r.path); for(const k in v) maj(B.docs.get(r.path),k,v[k]); }),
      commit: async()=>{ if(++B.lots===B.echecAuLot) throw new Error('panne simulée'); ops.forEach(f=>f()); } }; };`,
  './limitesService': `
    export const demanderJeton = async (d) => { globalThis.__jetons.push(d.eleveId); return globalThis.__basique ? 'j'+globalThis.__jetons.length : null; };
    export const consommerJeton = () => {};`,
  './profGroupeService': 'export const invaliderCacheStatsEleves = () => {};',
  './feuillesNotesService': `import { getDocs } from 'firebase/firestore';
    export const getFeuillesByGroupe = async () => (await getDocs('feuilles_notes')).docs.map(d => ({ id: d.id, ...d.data() }));`,
  './inscriptionDirecteService': `import { getDocs } from 'firebase/firestore';
    export const getAllInscriptionsGroupe = async () => (await getDocs('inscriptions_groupe')).docs.map(d => ({ id: d.id, ...d.data() }));`,
  '../firebase': 'export const db = {};',
};
globalThis.__jetons = [];
await build({
  stdin: {
    contents: `export * from './src/utils/importTableur'; export * from './src/utils/periodesNotes'; export * from './src/utils/annulationImport';
               export * from './src/services/importSheetsService';`,
    resolveDir: racine, loader: 'ts',
  },
  plugins: [{ name: 'faux', setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (FAUX[a.path] ? { path: a.path, namespace: 'faux' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'faux' }, (a) => ({ contents: FAUX[a.path], loader: 'js' }));
  } }],
  bundle: true, format: 'esm', platform: 'node', outfile: sortie,
});
const m = await import(pathToFileURL(sortie).href);

let ok = 0, ko = 0;
async function test(nom, fn) {
  try { await fn(); ok++; console.log('  ✔', nom); } catch (e) { ko++; console.log('  ✘', nom, '\n     ', e.message); }
}

// ── Feuilles fictives, mêmes structures que les vraies ──
const T = (l) => l.map((x) => x.join('\t')).join('\n');
const bloc = ['D1', 'D2', 'D3', 'M.D.', 'Comp', 'MG', 'Rang'];
const v7 = Array(7).fill('');
const CINQC = T([
  ['Informations Élève', '', 'Orthographe', ...v7.slice(1), 'TSQ', ...v7.slice(1), 'Rédaction', ...v7.slice(1), 'Synthèse Générale', '', '', ''],
  ['Prénoms', 'NOM', ...bloc, ...bloc, ...bloc, 'M.D.', 'Comp', 'MG', 'Rang'],
  ['Awa', 'TEST', '8,00', '', '', '8,00', '', '8,00', '34', '15,00', '', '', '15,00', '', '15,00', '10', ...v7, '11,50', '12', '11,50', '21'],
  ['Moussa Bara', 'ESSAI', '0,00', '', '', '0,00', '', '0,00', '76', '10,50', '', '', '10,50', '', '10,50', '55', ...v7, '5,25', '', '5,25', '24'],
  ['Khady', 'DIOP FICTIF', '', '', '', '', '', '', '76', '', ...v7.slice(1), ...v7, '', '', '', ''],
  Array(27).fill(''),
]);
const QUATREA = T([
  ['LYCÉE FICTIF — ÉVALUATION 4e A', ...Array(9).fill('')],
  ['Année scolaire : 2026-2027  |  Effectif : 2 élèves', ...Array(9).fill('')],
  Array(10).fill(''),
  ['Prénom', 'Nom', 'D1', 'D2', 'D3', 'MD', 'Comp', 'MG', 'Rang', 'Évolution'],
  ['Awa', 'TEST', '4,75', '10,25', '', '7,50', '', '3,75', '2', 'En hausse'],
  ['Omar', 'ESSAI', 'AJ', '13', '', '13', '14', '13,5', '1', 'En baisse'],
]);

console.log('\n── Lecture ──');
await test('5e C : élèves, trois blocs, synthèse et épreuves vides écartées', () => {
  const a = m.analyserTableau(CINQC);
  assert.deepEqual(a.eleves.map((e) => e.nomComplet), ['Awa TEST', 'Moussa Bara ESSAI', 'Khady DIOP FICTIF']);
  assert.deepEqual(a.sections.map((s) => [s.titre, s.epreuves.map((e) => [e.libelle, e.nbValeurs])]),
    [['Orthographe', [['Devoir 1', 2]]], ['TSQ', [['Devoir 1', 2]]]]);
  assert.deepEqual(Object.values(a.eleves[0].notes), [8, 15]);
  assert.deepEqual(Object.values(a.eleves[1].notes), [0, 10.5]);
  assert.deepEqual(a.eleves[2].notes, {});       // cellule vide ≠ 0
  assert.ok(a.colonnesIgnorees.includes('Rang'));
});
await test('4e A : lignes de titre ignorées, D1/D2/Comp lus, AJ = absence', () => {
  const a = m.analyserTableau(QUATREA);
  assert.equal(a.eleves.length, 2);
  assert.deepEqual(a.sections[0].epreuves.map((e) => e.libelle), ['Devoir 1', 'Devoir 2', 'Composition']);
  assert.equal(a.sections[0].epreuves[2].type, 'composition');
  assert.deepEqual(Object.values(a.eleves[1].absences), ['absent_justifie']);
});
await test('CSV : virgule décimale entre guillemets, même résultat qu’un collage', () => {
  const csv = CINQC.split('\n').map((l) => l.split('\t').map((c) => (c.includes(',') ? `"${c}"` : c)).join(',')).join('\r\n');
  assert.deepEqual(m.analyserTableau('\uFEFF' + csv), m.analyserTableau(CINQC));
});
await test('Onglet liste : IEN, date et lieu de naissance ne sortent jamais', () => {
  const a = m.analyserTableau(T([['Liste des élèves', '', '', '', '', '', ''], ['N°', 'IEN', 'Prénom', 'Nom', 'Sexe', 'Date naissance', 'Lieu naissance'],
    ['10', 'XX99', 'Awa', 'TEST', 'F', '01/01/2010', 'VILLEFICTIVE']]));
  assert.equal(a.eleves[0].nomComplet, 'Awa TEST');
  assert.equal(a.eleves[0].sexe, 'F');
  assert.ok(!/XX99|2010|VILLEFICTIVE/.test(JSON.stringify(a)));
});
await test('Note illisible ou hors barème : signalée, jamais corrigée en silence', () => {
  const a = m.analyserTableau('Prénom\tNom\tD1\tD2\nAwa\tTEST\t25\tabs');
  assert.deepEqual(a.eleves[0].notes, {});
  assert.match(a.alertes.join(), /25.*abs/);
});
await test('Ligne « Moyenne » écartée, notes sans nom signalées, formule neutralisée', () => {
  const a = m.analyserTableau('Prénom\tNom\tD1\n=Awa\tTEST\t10\nMoyenne\t\t10\n\t\t12');
  assert.deepEqual(a.eleves.map((e) => e.nomComplet), ['Awa TEST']);
  assert.match(a.alertes.join(), /sans nom/);
});
await test('Nom et prénoms dans une seule colonne', () => {
  assert.equal(m.analyserTableau('Nom et prénoms\tD1\nTEST Awa Marie\t10').eleves[0].nomComplet, 'Awa Marie TEST');
});
await test('Texte sans titres : refus expliqué', () => assert.throws(() => m.analyserTableau('Awa\tTEST\t12'), /titres/));

console.log('\n── Rapprochement ──');
const e = (n) => ({ ligne: 1, nomComplet: n, notes: {}, absences: {} });
const ins = (id, n, statut = 'actif') => ({ eleveId: id, eleveNom: n, statut });
const choix = (el, li) => m.rapprocher(el.map(e), li).map((r) => r.choix);
await test('Même nom (casse, accents, ordre) → relié ; inconnu → nouveau', () =>
  assert.deepEqual(choix(['Awa TÉST', 'Omar ESSAI'], [ins('u1', 'test awa')]), ['u1', 'nouveau']));
await test('Homonymes, noms voisins, élève retiré → à décider', () => {
  assert.deepEqual(choix(['Awa TEST', 'Awa TEST'], []), [null, null]);
  assert.deepEqual(choix(['Awa TEST'], [ins('a', 'Awa TEST'), ins('b', 'Awa TEST')]), [null]);
  assert.deepEqual(choix(['Mohamed ESSAI'], [ins('a', 'Mouhamed ESSAI')]), [null]);
  assert.deepEqual(choix(['Awa Marie TEST'], [ins('a', 'Awa TEST')]), [null]);
  assert.deepEqual(choix(['Awa TEST'], [ins('a', 'Awa TEST', 'retire')]), [null]);
});
await test('Frères et sœurs : prénoms différents → nouveaux', () =>
  assert.deepEqual(choix(['Fatou TEST', 'Moussa TEST'], [ins('a', 'Awa TEST')]), ['nouveau', 'nouveau']));

console.log('\n── Enregistrement ──');
const B = globalThis.__base;
const groupe = { id: 'g', nom: '5e C', matiereId: 'fr', matiereNom: 'Français', anneeScolaire: '2026-2027' };
const semestre = { type: 'semestrielle', ...m.getPeriodeDates('semestrielle', 2026, 0) };
const depart = (basique = false) => {
  B.docs.clear(); globalThis.__refus = {}; B.lots = 0; B.echecAuLot = 0; globalThis.__jetons = []; globalThis.__basique = basique;
  B.docs.set('groupes_prof/g', { nombreInscrits: 1 });
  B.docs.set('inscriptions_groupe/deja', { eleveId: 'u1', eleveNom: 'Awa TEST' });
};
const photo = () => JSON.stringify([...B.docs].map(([k, v]) => { const { updatedAt, ...r } = structuredClone(v); return [k, r]; }).sort());
const col = (c) => [...B.docs].filter(([k]) => k.startsWith(c)).map(([, v]) => v);
const demande = (a, relies = {}, existantes = {}) => ({
  groupe, profId: 'p', profNom: 'Prof', periode: semestre,
  eleves: a.eleves.map((x) => ({ ...x, ...(relies[x.nomComplet] ? { eleveId: relies[x.nomComplet] } : {}) })),
  feuilles: a.sections.map((s) => ({ section: s, titre: s.titre, existante: existantes[s.titre] })),
});
await test('Élèves + feuilles : notes rattachées au bon élève, compteur juste', async () => {
  depart();
  const b = await m.importerDepuisTableur(demande(m.analyserTableau(CINQC), { 'Awa TEST': 'u1' }));
  assert.equal(B.docs.get('groupes_prof/g').nombreInscrits, 3);
  const f = col('feuilles_notes');
  assert.equal(f.length, 2);
  assert.deepEqual(f[0].notes.u1, { e1: 8 });
  const moussa = col('inscriptions').find((i) => i.eleveNom === 'Moussa Bara ESSAI');
  assert.ok(moussa.isOffline && moussa.eleveId.startsWith('offline:'));
  assert.deepEqual([f[0].notes[moussa.eleveId], f[1].notes[moussa.eleveId]], [{ e1: 0 }, { e1: 10.5 }]);
  assert.equal(b.nbNotes, 4);
});
const annuler = (b, forces = []) => m.annulerImportEnregistre('g', 'p', b.importId, new Set(forces));
await test('Annulation : la base redevient identique', async () => {
  depart(); const avant = photo();
  await annuler(await m.importerDepuisTableur(demande(m.analyserTableau(CINQC), { 'Awa TEST': 'u1' })));
  assert.equal(photo(), avant);
});
const GRAND = 'Prénom\tNom\tD1\n' + Array.from({ length: 81 }, (_, i) => `Prenom${String.fromCharCode(97 + (i / 26 | 0), 97 + i % 26)}\tFICTIF\t${i % 21}`).join('\n');
await test('81 élèves : identifiants tous différents, un seul appel au serveur', async () => {
  depart(); await m.importerDepuisTableur(demande(m.analyserTableau(GRAND)));
  assert.equal(new Set(col('inscriptions').map((i) => i.eleveId)).size, 82);
  assert.equal(B.docs.get('groupes_prof/g').nombreInscrits, 82);
  assert.equal(globalThis.__jetons.length, 1);
});
await test('Panne à chaque étape possible : aucun reste', async () => {
  for (let n = 1; n <= 6; n++) {
    depart(); const avant = photo(); B.echecAuLot = n;
    await assert.rejects(m.importerDepuisTableur(demande(m.analyserTableau(GRAND))), /panne/);
    assert.equal(photo(), avant, `reste après une panne au lot ${n}`);
  }
});
await test('Classe Basique : un jeton par élève, pour l’élève réellement inscrit', async () => {
  depart(true); await m.importerDepuisTableur(demande(m.analyserTableau(CINQC)));
  assert.deepEqual(globalThis.__jetons, col('inscriptions').slice(1).map((i) => i.eleveId));
});
await test('Second import (D2 ajouté) : complète, n’écrase rien, annulable', async () => {
  depart();
  B.docs.set('feuilles_notes/f', { eleveIds: ['u1'], evaluations: [{ id: 'e1', libelle: 'Devoir 1', type: 'devoir' }], notes: { u1: { e1: 9 } }, absences: {} });
  const avant = photo();
  const a = m.analyserTableau('Prénom\tNom\tD1\tD2\nAwa\tTEST\t8\t12\nOmar\tESSAI\t7\t');
  const b = await m.importerDepuisTableur(demande(a, { 'Awa TEST': 'u1' }, { 'Évaluations': { id: 'f' } }));
  const f = B.docs.get('feuilles_notes/f');
  assert.equal(f.evaluations.length, 2);
  assert.deepEqual(f.notes.u1, { e1: 9, [f.evaluations[1].id]: 12 });
  assert.equal(b.conflits.length, 1);
  assert.equal(b.conflits[0].nom, 'Awa TEST');
  await annuler(b);
  // L'objet « imports » vide laissé par l'annulation n'a aucun effet
  assert.equal(photo().replace(',"imports":{}', ''), avant);
});

console.log('\n── Annulation tardive ──');
const idDe = (nom) => col('inscriptions').find((i) => i.eleveNom === nom)?.eleveId;
const importer = async () => { depart(); return m.importerDepuisTableur(demande(m.analyserTableau(CINQC), { 'Awa TEST': 'u1' })); };
await test('Liste : date, élèves, notes ; vide après annulation', async () => {
  const b = await importer();
  const [i] = await m.getImportsRecents('g');
  assert.deepEqual([i.importId, i.nbEleves, i.nbNotes, i.titres], [b.importId, 2, 4, ['Orthographe', 'TSQ']]);
  await annuler(b);
  assert.deepEqual(await m.getImportsRecents('g'), []);
});
for (const [nom, saisir] of [
  ['absence', (id) => B.docs.set('absences_groupe/a', { groupeId: 'g', profId: 'p', eleveIdsAbsents: [id] })],
  ['retard par séance', (id) => B.docs.set('absences_groupe/a', { groupeId: 'g', profId: 'p', eleveIdsAbsents: [], seancesRetardsPar: { s: [id] } })],
  ['observation', (id) => B.docs.set(`groupes_prof/g/observations/${id}`, { texte: 'Participe bien' })],
  ['suivi de séance', (id) => B.docs.set('suivi_seance/s', { groupeId: 'g', profId: 'p', eleveId: id })],
  ['note corrigée', (id) => { col('feuilles_notes')[0].notes[id].e1 = 11; }],
  ['compétence', (id) => { col('feuilles_notes')[0].competences = { [id]: { e1: { lire: 'acquis' } } }; }],
  ['note dans une autre feuille', (id) => B.docs.set('feuilles_notes/z', { titre: 'Oral', evaluations: [{ id: 'e1' }], notes: { [id]: { e1: 9 } } })],
]) {
  await test(`Élève avec ${nom} : conservé en entier, les autres retirés`, async () => {
    const b = await importer();
    const id = idDe('Moussa Bara ESSAI');
    saisir(id);
    const avant = structuredClone(col('feuilles_notes').map((f) => f.notes[id]));
    const plan = await annuler(b);
    assert.equal(plan.proteges.length, 1);
    assert.ok(idDe('Moussa Bara ESSAI') && !idDe('Khady DIOP FICTIF'));
    assert.deepEqual(col('feuilles_notes').map((f) => f.notes[id]), avant);
    assert.equal(col('feuilles_notes')[0].notes.u1?.e1, undefined);
    assert.equal(B.docs.get('groupes_prof/g').nombreInscrits, 2);
    // Accord explicite ensuite : il est retiré à son tour
    await annuler(b, [id]);
    assert.equal(idDe('Moussa Bara ESSAI'), undefined);
    assert.equal(B.docs.get('groupes_prof/g').nombreInscrits, 1);
    assert.ok(!col('feuilles_notes').some((f) => f.titre !== 'Oral'), 'feuilles importées vides supprimées');
  });
}
await test('Élève déjà dans la classe : note corrigée gardée, note intacte retirée', async () => {
  const b = await importer();
  col('feuilles_notes')[0].notes.u1.e1 = 9;
  const plan = await annuler(b);
  assert.equal(plan.nbNotesModifiees, 1);
  assert.ok(idDe('Awa TEST'));
  assert.deepEqual(col('feuilles_notes').map((f) => f.notes.u1), [{ e1: 9 }]);
});
await test('Lecture impossible : rien n’est retiré ; suivi sans règle : toléré', async () => {
  const b = await importer(); const avant = photo();
  globalThis.__refus = { absences_groupe: 'unavailable' };
  await assert.rejects(annuler(b));
  assert.equal(photo(), avant);
  globalThis.__refus = { suivi_seance: 'permission-denied' };
  await annuler(b);
  assert.equal(col('feuilles_notes').length, 0);
});
await test('Panne pendant l’annulation : relancer termine le travail', async () => {
  for (let n = 1; n <= 3; n++) {
    depart(); const avant = photo();
    const b = await m.importerDepuisTableur(demande(m.analyserTableau(CINQC), { 'Awa TEST': 'u1' }));
    B.lots = 0; B.echecAuLot = n;
    await assert.rejects(annuler(b), /panne/);
    await annuler(b);
    assert.equal(photo(), avant, `reste après une panne au lot ${n}`);
  }
});
await test('Deux imports : annuler le second laisse le premier intact', async () => {
  await importer(); const avant = photo();
  const [cle] = [...B.docs].find(([k]) => k.startsWith('feuilles_notes'));
  const a = m.analyserTableau('Prénom\tNom\tD1\tD2\nMoussa Bara\tESSAI\t0\t14');
  const b2 = await m.importerDepuisTableur(demande(a, { 'Moussa Bara ESSAI': idDe('Moussa Bara ESSAI') }, { 'Évaluations': { id: cle.split('/')[1] } }));
  assert.equal(b2.nbNotes, 1);
  await annuler(b2);
  assert.equal(photo(), avant);
});
await test('Classe d’avant cette version : aucun import proposé', () =>
  assert.deepEqual(m.listerImports([{ eleveId: 'offline:x' }], [{ evaluations: [] }]), []));

console.log('\n── Périodes ──');
await test('Périodes : dates inchangées, libellé « 2e » corrigé', () => {
  const s = m.getPeriodeDates('semestrielle', 2026, 1);
  assert.deepEqual([s.label, s.debut.getMonth(), s.fin.getMonth(), s.fin.getDate()], ['2e semestre', 2, 7, 31]);
  assert.equal(m.getPeriodeDates('mensuelle', 2026, 4).label, 'Janvier 2027');
});

console.log(`\n${ok} réussi(s), ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
