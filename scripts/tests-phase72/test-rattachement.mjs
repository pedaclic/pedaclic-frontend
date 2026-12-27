// ============================================================
// PedaClic — Phase 72 : tests du rattachement des comptes
// ------------------------------------------------------------
// Usage : node scripts/tests-phase72/test-rattachement.mjs
// Aucun réseau, élèves fictifs, petite base en mémoire à la place de Firestore.
// ============================================================
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sortie = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pc72-')), 'm.mjs');

// ── Firestore en mémoire (le strict nécessaire aux services) ──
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
    export const doc = (a, ...p) => p.length ? { path: p.join('/'), id: p[p.length-1] } : { path: a+'/auto'+(++B.n), id: 'auto'+B.n };
    export const increment = (v) => ({ op:'inc', v });
    export const arrayUnion = (...v) => ({ op:'union', v });
    export const updateDoc = async (r, v) => { const b = writeBatch(); b.update(r, v); await b.commit(); };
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
    contents: `export * from './src/utils/rattachement'; export * from './src/services/rattachementService';
               export { annulerImportEnregistre } from './src/services/importSheetsService';`,
    resolveDir: racine, loader: 'ts',
  },
  plugins: [{ name: 'faux', setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (FAUX[a.path] ? { path: a.path, namespace: 'faux' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'faux' }, (a) => ({ contents: FAUX[a.path], loader: 'js' }));
  } }],
  bundle: true, format: 'esm', platform: 'node', outfile: sortie,
});
const m = await import(pathToFileURL(sortie).href);
const B = globalThis.__base;

let ok = 0, ko = 0;
async function test(nom, fn) {
  try { await fn(); ok++; console.log('  ✔', nom); } catch (e) { ko++; console.log('  ✘', nom, '\n     ', e.message); }
}
const F = 'offline:f1';
const ins = (x) => ({ groupeId: 'g', statut: 'actif', eleveEmail: '', ...x });
const lire = (k) => structuredClone(B.docs.get(k));
const get = (k) => ({ id: k.split('/')[1], ...lire(k) });
function depart() {
  B.docs.clear(); B.lots = 0; B.echecAuLot = 0; globalThis.__refus = {}; globalThis.__basique = false; globalThis.__jetons = [];
  const d = {
    'groupes_prof/g': { nombreInscrits: 3 },
    'inscriptions_groupe/f': ins({ eleveId: F, eleveNom: 'Awa TEST', eleveSexe: 'F', remarque: 'Tuteur 77 000 00 00', importId: 'imp1' }),
    'inscriptions_groupe/c': ins({ eleveId: 'uidAwa', eleveNom: 'awa test', eleveEmail: 'awa@x.sn' }),
    'inscriptions_groupe/o': ins({ eleveId: 'offline:o', eleveNom: 'Omar ESSAI' }),
    'feuilles_notes/n': {
      titre: 'Orthographe', groupeId: 'g', eleveIds: [F, 'offline:o'], evaluations: [{ id: 'e1', libelle: 'Devoir 1' }, { id: 'e2', libelle: 'Devoir 2' }],
      notes: { [F]: { e1: 8 }, 'offline:o': { e1: 15 } }, absences: { [F]: { e2: 'absent_justifie' } }, competences: { [F]: { e1: { lire: 'acquis' } } },
      imports: { imp1: { le: 1, cree: false, evalIds: [], valeurs: [{ champ: 'notes', eleveId: F, evalId: 'e1', valeur: 8 }] } },
    },
    'absences_groupe/a': {
      groupeId: 'g', profId: 'p', date: '2026-12-01', eleveIdsAbsents: [F, 'offline:o'], eleveIdsRetards: [], seancesAbsentsPar: { s1: [F] },
    },
    'absences_groupe/b': { groupeId: 'g', profId: 'p', date: '2026-12-02', eleveIdsAbsents: [], eleveIdsRetards: [F], retardsDetails: { [F]: { minutes: 10 } } },
    'suivi_seance/x': { groupeId: 'g', profId: 'p', date: '2026-12-03', eleveId: F, eleveNom: 'Awa TEST', materielNonAmene: true, observation: 'Oubli' },
    [`groupes_prof/g/observations/${F}`]: { eleveId: F, texte: 'Progresse' },
  };
  for (const [k, v] of Object.entries(d)) B.docs.set(k, v);
}
const tout = () => JSON.stringify([...B.docs]);
const rattacher = (p = 'fiche') => m.rattacherCompte('g', 'p', get('inscriptions_groupe/f'), get('inscriptions_groupe/c'), p);

console.log('\n── Propositions ──');
const noms = (l) => m.proposerRattachements(l).map((p) => [p.fiche.id, p.comptes.map((c) => c.id), p.identique]);
await test('Même nom → proposé ; nom voisin → proposé, à vérifier ; autre nom → rien', () => {
  const f = ins({ id: 'f', eleveId: F, eleveNom: 'Mohamed TEST' });
  assert.deepEqual(noms([f, ins({ id: 'c', eleveId: 'u', eleveNom: 'TEST mohamed' })]), [['f', ['c'], true]]);
  assert.deepEqual(noms([f, ins({ id: 'c', eleveId: 'u', eleveNom: 'Mouhamed TEST' })]), [['f', ['c'], false]]);
  assert.deepEqual(noms([f, ins({ id: 'c', eleveId: 'u', eleveNom: 'Fatou TEST' })]), []);
});
await test('Déjà rattaché, refusé, suspendu → non proposé', () => {
  const f = ins({ id: 'f', eleveId: F, eleveNom: 'Awa TEST' });
  for (const x of [{ rattacheLe: 1 }, { pasRattacher: [F] }, { statut: 'suspendu' }]) {
    assert.deepEqual(noms([f, ins({ id: 'c', eleveId: 'u', eleveNom: 'Awa TEST', ...x })]), []);
  }
});

console.log('\n── Rattachement ──');
await test('Tout suit le compte, plus aucune trace de la fiche, camarades intacts', async () => {
  depart(); await rattacher();
  assert.ok(!tout().includes(F), 'identifiant de la fiche encore présent');
  const n = lire('feuilles_notes/n');
  assert.deepEqual([n.notes.uidAwa, n.absences.uidAwa, n.competences.uidAwa], [{ e1: 8 }, { e2: 'absent_justifie' }, { e1: { lire: 'acquis' } }]);
  assert.deepEqual(n.notes['offline:o'], { e1: 15 });
  assert.deepEqual(n.eleveIds, ['uidAwa', 'offline:o']);
  assert.deepEqual(lire('absences_groupe/a').eleveIdsAbsents, ['uidAwa', 'offline:o']);
  assert.deepEqual(lire('absences_groupe/a').seancesAbsentsPar, { s1: ['uidAwa'] });
  assert.deepEqual(lire('absences_groupe/b').retardsDetails, { uidAwa: { minutes: 10 } });
  assert.equal(lire('suivi_seance/g_2026-12-03_uidAwa').materielNonAmene, true);
  const c = lire('inscriptions_groupe/c');
  assert.deepEqual([c.eleveNom, c.eleveSexe, c.eleveEmail, c.eleveId], ['Awa TEST', 'F', 'awa@x.sn', 'uidAwa']);
  assert.equal(lire('groupes_prof/g').nombreInscrits, 2);
});
await test('Confidentialité : la remarque va dans l’observation du professeur, pas sur l’inscription', async () => {
  depart(); await rattacher();
  assert.ok(!JSON.stringify(lire('inscriptions_groupe/c')).includes('Tuteur'));
  assert.match(lire('groupes_prof/g/observations/uidAwa').texte, /Progresse[^]*Tuteur/);
});
await test('Notes en désaccord : signalées, puis choix du professeur respecté', async () => {
  for (const [p, attendu] of [['fiche', 8], ['compte', 12]]) {
    depart(); B.docs.get('feuilles_notes/n').notes.uidAwa = { e1: 12 };
    const a = await m.apercuRattachement('g', 'p', get('inscriptions_groupe/f'), get('inscriptions_groupe/c'));
    assert.deepEqual(a.conflits, [{ feuille: 'Orthographe', epreuve: 'Devoir 1', fiche: '8', compte: '12' }]);
    await rattacher(p);
    assert.equal(lire('feuilles_notes/n').notes.uidAwa.e1, attendu);
  }
});
await test('Une note et une absence pour le même devoir ne coexistent jamais', async () => {
  depart(); B.docs.get('feuilles_notes/n').notes.uidAwa = { e2: 14 };
  await rattacher('fiche');
  const n = lire('feuilles_notes/n');
  assert.equal(n.notes.uidAwa.e2, undefined);
  assert.equal(n.absences.uidAwa.e2, 'absent_justifie');
});
await test('Même jour des deux côtés : une seule liste d’appel, suivi réuni', async () => {
  depart();
  B.docs.get('absences_groupe/a').eleveIdsRetards = ['uidAwa'];
  B.docs.set('suivi_seance/g_2026-12-03_uidAwa', { groupeId: 'g', profId: 'p', date: '2026-12-03', eleveId: 'uidAwa', travailNonFait: true, materielNonAmene: false, observation: 'Bavarde' });
  await rattacher();
  const a = lire('absences_groupe/a');
  assert.deepEqual([a.eleveIdsAbsents.includes('uidAwa'), a.eleveIdsRetards], [true, []]);
  const s = lire('suivi_seance/g_2026-12-03_uidAwa');
  assert.deepEqual([s.materielNonAmene, s.travailNonFait, s.observation], [true, true, 'Oubli\nBavarde']);
});
await test('Aperçu : n’écrit rien', async () => {
  depart(); const avant = tout();
  const a = await m.apercuRattachement('g', 'p', get('inscriptions_groupe/f'), get('inscriptions_groupe/c'));
  assert.deepEqual([a.nbNotes, a.nbAppels, a.nbSuivis, a.observation], [1, 2, 1, true]);
  assert.equal(tout(), avant);
});
await test('Panne à chaque étape : relancer donne exactement le bon résultat', async () => {
  const net = () => JSON.stringify([...B.docs].map(([k, v]) => { const { updatedAt, rattacheLe, ...r } = structuredClone(v); return [k, r]; }).sort());
  depart(); for (let i = 0; i < 45; i++) B.docs.set(`absences_groupe/z${i}`, { groupeId: 'g', profId: 'p', eleveIdsAbsents: [F] });
  const debut = structuredClone([...B.docs]);
  await rattacher(); const attendu = net();
  for (let n = 1; n <= 4; n++) {
    B.docs.clear(); structuredClone(debut).forEach(([k, v]) => B.docs.set(k, v));
    B.lots = 0; B.echecAuLot = n;
    await assert.rejects(rattacher(), /panne/);
    assert.ok(B.docs.has('inscriptions_groupe/f'), 'la fiche doit rester jusqu’à la fin');
    await rattacher();
    assert.equal(net(), attendu, `différence après une panne au lot ${n}`);
  }
});
await test('Annuler l’import après rattachement : l’élève reste, la note importée part', async () => {
  depart(); await rattacher();
  await m.annulerImportEnregistre('g', 'p', 'imp1', new Set());
  assert.ok(B.docs.has('inscriptions_groupe/c'));
  assert.equal(lire('feuilles_notes/n').notes.uidAwa.e1, undefined);
});

console.log('\n── Détachement ──');
await test('Erreur corrigée : le compte n’a plus rien, une fiche a tout repris', async () => {
  depart(); await rattacher(); await m.detacherCompte('g', 'p', get('inscriptions_groupe/c'));
  const c = lire('inscriptions_groupe/c');
  assert.deepEqual([c.eleveNom, c.rattacheLe, c.detachementVers], ['awa test', undefined, undefined]);
  const [, f] = [...B.docs].find(([k, v]) => k.startsWith('inscriptions') && v.eleveNom === 'Awa TEST');
  assert.ok(f.eleveId.startsWith('offline:'));
  const n = lire('feuilles_notes/n');
  assert.equal(n.notes.uidAwa, undefined);
  assert.deepEqual(n.notes[f.eleveId], { e1: 8 });
  const reste = [...B.docs].filter(([k, v]) => k !== 'inscriptions_groupe/c' && (k + JSON.stringify(v)).includes('uidAwa'));
  assert.deepEqual(reste, []);
  assert.equal(lire('groupes_prof/g').nombreInscrits, 3);
  assert.deepEqual(m.proposerRattachements([get('inscriptions_groupe/c'), { id: 'z', ...f }]), []);
});
await test('Panne pendant le détachement : relancer ne crée pas une seconde fiche', async () => {
  for (let n = 1; n <= 3; n++) {
    depart(); await rattacher(); B.lots = 0; B.echecAuLot = n;
    await assert.rejects(m.detacherCompte('g', 'p', get('inscriptions_groupe/c')), /panne/);
    await m.detacherCompte('g', 'p', get('inscriptions_groupe/c'));
    assert.equal([...B.docs.keys()].filter((k) => k.startsWith('inscriptions_groupe')).length, 3);
    assert.equal(lire('groupes_prof/g').nombreInscrits, 3);
  }
});

console.log(`\n${ok} réussi(s), ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
