// Phase 78 — node scripts/tests-phase78/test-bilan.mjs (aucun accès réseau)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const lire = (chemin) => readFileSync(new URL(`../../src/${chemin}`, import.meta.url), 'utf8');
const importer = (code) => import('data:text/javascript,' + encodeURIComponent(
  ts.transpileModule(code, { compilerOptions: { module: 'ESNext', target: 'ES2020' } }).outputText));
const { preparerPeriode, bilanEleve, periodeBilan, bornesAnnee, phraseEvolution, messageFamille, lienMail } = await importer(lire('utils/bilanFamille.ts'));
const { bornesSuivi } = await importer(lire('utils/periodeSuivi.ts'));
// Le VRAI calcul des moyennes (onglet Notes), isolé de Firestore
const service = lire('services/feuillesNotesService.ts');
const debut = service.indexOf('export function buildLignesNotes');
const { buildLignesNotes } = await importer(service.slice(debut, service.indexOf('/** Met à jour les compétences définies', debut)));

let n = 0;
const test = (nom, f) => { try { f(); n++; } catch (e) { console.error(`❌ ${nom}`); throw e; } };

const eleves = [{ eleveId: 'a', eleveNom: 'Awa Diop' }, { eleveId: 'b', eleveNom: 'Bara Sy' }];
const annee = bornesAnnee('2026-2027');
const ev = (id, libelle = id, plus = {}) => ({ id, libelle, coefficient: 1, type: 'devoir', ...plus });
const feuille = (titre, notes, evaluations, plus = {}) => ({
  id: titre, titre, matiereNom: 'Français', periodeLabel: '1er trimestre', evaluations, notes,
  dateDebut: new Date(2026, 8, 1), dateFin: new Date(2026, 10, 30), ...plus,
});
const bilan = (d, id = 'a', periode = annee, classe = { matiereId: 'fr', matiereNom: 'Français' }) =>
  bilanEleve(preparerPeriode({ feuilles: [], appels: [], suivis: [], quiz: {}, manquantes: [], ...d }, periode, eleves, classe, buildLignesNotes), id);
const suivi = (date, plus) => ({ id: date, groupeId: 'g', eleveId: 'a', date, ...plus });
const quiz = (quizId, note, date, plus = {}) => ({ quizId, titre: `Quiz ${quizId}`, note, date, instant: Date.parse(date), disciplineId: 'fr', ...plus });
const ids = (b) => b.conseils.map((c) => c.id);
const D = [ev('e1', 'Devoir 1'), ev('e2', 'Devoir 2')];

test('élève sans aucune donnée : rien d’inventé', () => {
  const b = bilan({});
  assert.equal(b.evolution, 'inconnue');
  assert.equal(b.discipline, 'rien');
  assert.deepEqual([b.rubriques, b.lacunes, b.conseils, b.quiz], [[], [], [], null]);
});
test('progrès, baisse, stabilité', () => {
  const de = (x, y) => bilan({ feuilles: [feuille('Rédaction', { a: { e1: x, e2: y } }, D)] });
  assert.equal(de(8, 12).evolution, 'progres');
  assert.equal(de(8, 12).ecart, 4);
  assert.equal(de(14, 9).evolution, 'baisse');
  assert.equal(de(11, 11.5).evolution, 'stable');
  assert.match(phraseEvolution(de(8, 12)), /4 points au-dessus/);
  assert.match(phraseEvolution(de(11, 10)), /1 point au-dessous/);
});
test('rubriques jamais comparées entre elles', () => {
  // 16 en orthographe puis 8 en rédaction : ce n'est PAS une baisse
  const b = bilan({ feuilles: [feuille('Orthographe', { a: { e1: 16 } }, [D[0]]), feuille('Rédaction', { a: { e1: 8 } }, [D[0]])] });
  assert.equal(b.evolution, 'inconnue');
});
test('même rubrique suivie d’un trimestre à l’autre, lacune surmontée retirée', () => {
  const t2 = { id: 't2', periodeLabel: '2e trimestre', dateDebut: new Date(2026, 11, 1), dateFin: new Date(2027, 1, 28) };
  const b = bilan({ feuilles: [feuille('Orthographe', { a: { e1: 13 } }, [D[0]], t2), feuille('Orthographe', { a: { e1: 6 } }, [D[0]])] });
  assert.equal(b.evolution, 'progres');
  assert.deepEqual(b.lacunes, []);
  assert.deepEqual(b.rubriques.map((r) => r.nom), ['Orthographe, 1er trimestre', 'Orthographe, 2e trimestre']);
});
test('lacunes : rubrique et épreuve parlante, pas « Devoir 1 »', () => {
  const b = bilan({ feuilles: [feuille('TSQ', { a: { e1: 7, e2: 5 } }, [ev('e1', 'Devoir n°1'), ev('e2', 'Accord du participe')])] });
  assert.deepEqual(b.lacunes.map((l) => l.libelle), ['Accord du participe', 'TSQ']);
});
test('moyennes identiques à celles de l’onglet Notes, et moyenne de classe', () => {
  const f = feuille('Notes', { a: { e1: 8, c: 12 }, b: { e1: 14, c: 16 } }, [ev('e1'), ev('c', 'Composition', { type: 'composition' })]);
  const attendu = buildLignesNotes(f, eleves)[0].moyenneGenerale;
  const r = bilan({ feuilles: [f] }).rubriques[0];
  assert.equal(r.moyenne, attendu);
  assert.equal(r.moyenneClasse, 12.5);
});
test('absence non justifiée : 0 signalé, mais ni baisse ni lacune', () => {
  const b = bilan({ feuilles: [feuille('Rédaction', { a: { e1: 13 } }, D, { absences: { a: { e2: 'absent_non_justifie' } } })] });
  assert.equal(b.rubriques[0].moyenne, 6.5);
  assert.equal(b.rubriques[0].nbZerosAbsence, 1);
  assert.equal(b.evolution, 'inconnue');
  assert.deepEqual(b.lacunes, []);
});
test('évaluation exclue de la moyenne ignorée', () => {
  const b = bilan({ feuilles: [feuille('Notes', { a: { e1: 12, e2: 2 } }, [D[0], { ...D[1], exclueDeMoyenne: true }])] });
  assert.equal(b.evolution, 'inconnue');
  assert.equal(b.rubriques[0].moyenne, 12);
});
test('compétence non acquise, puis acquise', () => {
  const c = { competencesDef: [{ id: 'ec', libelle: 'Écrire' }] };
  const avec = (s2) => bilan({ feuilles: [feuille('N', { a: { e1: 12, e2: 12 } }, D, { ...c, competences: { a: { e1: { ec: 'non_acquis' }, ...(s2 && { e2: { ec: s2 } }) } } })] });
  assert.deepEqual(avec().lacunes, [{ libelle: 'Écrire', source: 'compétence' }]);
  assert.deepEqual(avec('acquis').lacunes, []);
});
test('quiz : dernier essai retenu, autres disciplines à part', () => {
  const b = bilan({ quiz: { a: [
    quiz('q1', 5, '2026-10-01'), quiz('q1', 15, '2026-10-09'), quiz('q2', 6, '2026-11-01'),
    quiz('m', 3, '2026-11-02', { disciplineId: 'maths', disciplineNom: 'Mathématiques' }),
  ] } });
  assert.equal(b.quiz.nb, 2);
  assert.equal(b.nbQuizAutres, 1);
  assert.deepEqual(b.lacunes.map((l) => l.libelle), ['Quiz q2']);
});
test('discipline : observations, neutre sans texte ignorée, autre élève ignoré', () => {
  const b = bilan({ suivis: [
    suivi('2026-10-05', { tonaliteObservation: 'neutre', observation: '' }),
    suivi('2026-10-06', { tonaliteObservation: 'negative', observation: 'Bavarde sans arrêt', materielNonAmene: true }),
    suivi('2026-10-07', { tonaliteObservation: 'positive', observation: 'Bonne participation' }),
    { ...suivi('2026-10-08', { tonaliteObservation: 'negative', observation: 'Insolent' }), eleveId: 'b' },
  ] });
  assert.equal(b.discipline, 'surveiller');
  assert.deepEqual(b.observations.map((o) => o.date), ['2026-10-07', '2026-10-06']);
  assert.deepEqual(ids(b), ['bavardage', 'materiel', 'feliciter']);
});
test('remarque neutre : conseil si elle décrit un problème, pas si elle décrit un mieux', () => {
  const avec = (observation) => ids(bilan({ suivis: [suivi('2026-10-06', { observation })] }));
  assert.deepEqual(avec('Bavardage'), ['bavardage']);
  assert.deepEqual(avec('Bavarde moins, en progrès'), []);
  assert.deepEqual(avec('A bien récité sa leçon'), []);
  assert.deepEqual(avec('N’apprend pas ses leçons'), ['lecons']);
});
test('remarque négative hors thème : renvoi à la date', () => {
  assert.match(bilan({ suivis: [suivi('2026-10-06', { observation: 'Sort sans permission', tonaliteObservation: 'negative' })] }).conseils[0].texte, /06\/10\/2026/);
});
test('appels : comptés par séance, comme la feuille de suivi', () => {
  const b = bilan({ appels: [
    { date: '2026-10-01', eleveIdsAbsents: ['a'], seancesAbsentsPar: { s1: ['a'], s2: ['a', 'b'] } },
    { date: '2026-10-02', eleveIdsAbsents: ['a'] },
    { date: '2026-10-03', eleveIdsAbsents: [], eleveIdsExclus: ['a'], exclusionsDetails: { a: { dureeJours: 1, motif: 'Bagarre' } } },
  ] });
  assert.equal(b.absences.length, 3);
  assert.deepEqual(b.exclusions, [{ date: '2026-10-03', motif: 'Bagarre' }]);
  assert.equal(b.discipline, 'preoccupant');
});
test('périodes : bornes, et date de l’évaluation prioritaire', () => {
  const auj = new Date(2026, 11, 29);
  assert.deepEqual([annee.debut, annee.fin], ['2026-09-01', '2027-08-31']);
  assert.equal(periodeBilan('mois', '2026-2027', auj).debut, '2026-11-29');
  assert.equal(periodeBilan('trimestre', '2026-2027', new Date(2026, 9, 5)).debut, '2026-09-01');
  const f = feuille('N', { a: { e1: 5, e2: 15 } }, [ev('e1', 'e1', { date: '2026-09-20' }), ev('e2', 'e2', { date: '2026-12-10' })], { dateFin: new Date(2027, 0, 31) });
  assert.equal(bilan({ feuilles: [f] }, 'a', periodeBilan('mois', '2026-2027', auj)).rubriques[0].moyenne, 15);
});
test('données de discipline illisibles : pas de « Rien à signaler »', () => {
  const b = bilan({ disciplineIllisible: true, feuilles: [feuille('N', { a: { e1: 14, e2: 14 } }, D)] });
  assert.equal(b.discipline, 'inconnu');
  assert.deepEqual(b.conseils, []);
});
test('élève sans difficulté : garder le rythme', () => {
  assert.deepEqual(ids(bilan({ feuilles: [feuille('N', { a: { e1: 14, e2: 14 } }, D)] })), ['maintenir']);
});
test('feuille de suivi : période calée sur la date de l’appel', () => {
  const b = (p, d) => { const { debut, fin } = bornesSuivi(p, d); return [debut, fin]; };
  assert.deepEqual(b('jour', '2026-12-21'), ['2026-12-21', '2026-12-21']);
  assert.deepEqual(b('semaine', '2026-12-21'), ['2026-12-21', '2026-12-27']); // lundi
  assert.deepEqual(b('semaine', '2026-12-27'), ['2026-12-21', '2026-12-27']); // dimanche
  assert.deepEqual(b('semaine', '2027-01-01'), ['2026-12-28', '2027-01-03']); // à cheval sur deux années
  assert.deepEqual(b('mois', '2027-02-10'), ['2027-02-01', '2027-02-28']);
  assert.equal(bornesSuivi('semaine', '2026-12-21').label, 'semaine du 21 au 27 décembre 2026');
});
test('e-mail : contenu retenu seulement, lien correctement encodé', () => {
  const b = bilan({ suivis: [suivi('2026-10-06', { observation: 'Bavarde & rit', tonaliteObservation: 'negative' })] });
  const m = messageFamille({ nom: 'Awa DIOP', classe: '5e C', matiere: 'Français', profNom: 'M. Sow', periode: annee, bilan: b, conseils: ['Conseil gardé'], mot: 'À bientôt', manquantes: [] });
  assert.match(m.corps, /06\/10\/2026 : Bavarde & rit/);
  assert.match(m.corps, /- Conseil gardé/);
  assert.ok(!m.corps.includes(b.conseils[0].texte));
  const lien = lienMail(' p@x.sn ', m.objet, m.corps);
  assert.ok(lien.startsWith('mailto:p@x.sn?subject='));
  const u = new URL(lien);
  assert.equal(u.searchParams.get('body'), m.corps.replace(/\n/g, '\r\n'));
  // Une adresse ne peut pas ajouter de destinataire caché
  assert.ok(!lienMail('p@x.sn?bcc=z@z.sn', 'o', 'c').includes('?bcc='));
});
console.log(`✅ Phase 78 : ${n} vérifications réussies`);
