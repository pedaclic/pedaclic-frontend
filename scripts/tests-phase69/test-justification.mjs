// ============================================================
// PedaClic — Phase 69 : tests du QCM à réponse justifiée
// ------------------------------------------------------------
// Usage : node scripts/tests-phase69/test-justification.mjs
// Aucune dépendance réseau. Vérifie :
//  1. entraînement : avec ou sans justification, les notes sont IDENTIQUES ;
//  2. sujet surveillé : réglage transmis, aucun élément de corrigé ;
//  3. aller-retour des explications (identifiants neutres → origine) ;
//  4. nettoyage : 500 caractères, choix abandonnés, valeurs inattendues ;
//  5. évaluation surveillée : répartition des points.
// ============================================================
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sortie = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pc69-')), 'modules.mjs');
await build({
  stdin: {
    contents: `export * from './src/utils/correctionQuizAvance';
               export * from './src/utils/sujetSansCorrige';
               export * from './src/utils/justificationQcm';`,
    resolveDir: racine, loader: 'ts',
  },
  bundle: true, format: 'esm', platform: 'node', outfile: sortie,
});
const m = await import(pathToFileURL(sortie).href);
let ok = 0;
const test = (nom, fn) => { fn(); ok++; console.log('  ✔', nom); };

const options = ['a', 'b', 'c', 'd'].map((x) => ({ id: `opt_${x}`, texte: x, isCorrect: x !== 'c' }));
const uniques = options.map((o) => ({ ...o, isCorrect: o.id === 'opt_a' }));
const q = (id, type, opts, justification) => ({
  id, type, enonce: id, explication: 'SECRET-EXPLICATION', difficulte: 'moyen', points: 3, ordre: 1,
  typeData: { options: opts, scoringPartiel: true }, ...(justification ? { justification } : {}),
});

test('entraînement : notes identiques avec ou sans justification (toutes les combinaisons)', () => {
  for (let masque = 0; masque < 16; masque++) {
    const ids = options.filter((_, i) => masque & (1 << i)).map((o) => o.id);
    for (const [type, opts, rep] of [
      ['qcm_multiple', options, { selectedOptionIds: ids }],
      ['qcm_unique', uniques, { selectedOptionId: ids[0] }],
    ]) {
      const r = { questionId: 'q', type, ...rep };
      const sans = m.corrigerQuiz({ questions: [q('q', type, opts)] }, [r]);
      for (const disposition of ['tableau', 'superpose']) {
        const avec = m.corrigerQuiz({ questions: [q('q', type, opts, { disposition, points: 1 })] },
          [m.nettoyerJustifications({ ...r, justification: 'x', justifications: { opt_a: 'y' } })]);
        assert.deepEqual(avec, sans);
      }
    }
  }
});

test('sujet : réglage transmis, aucun corrigé ; QCM ordinaire sans champ ajouté', () => {
  const { questions, cle } = m.construireSujet({ questions: [
    q('q1', 'qcm_multiple', options, { disposition: 'tableau', points: 1, note: 'SECRET-NOTE' }), q('q2', 'qcm_unique', uniques)] });
  assert.deepEqual(questions[0].justification, { disposition: 'tableau', points: 1 });
  assert.equal('justification' in questions[1], false);
  assert.doesNotMatch(JSON.stringify(questions), /SECRET|isCorrect|opt_/);
  // 3. aller-retour
  const neutre = Object.entries(cle.q1).find(([, o]) => o === 'opt_b')[0];
  const [r] = m.traduireReponses({ q1: { type: 'qcm_multiple', selectedOptionIds: [neutre], justifications: { [neutre]: 'Parce que' } } }, cle);
  assert.deepEqual([r.selectedOptionIds, r.justifications], [['opt_b'], { opt_b: 'Parce que' }]);
});

test('nettoyage : 500 caractères, choix abandonnés, valeurs inattendues, réponse ordinaire intacte', () => {
  const n = m.nettoyerJustifications({ questionId: 'q', type: 'qcm_multiple', selectedOptionIds: ['a', 'b'],
    justifications: { a: 'x'.repeat(900), b: '  ', c: 'abandonné' } });
  assert.deepEqual([Object.keys(n.justifications), n.justifications.a.length], [['a'], 500]);
  assert.equal(m.justificationRemplie({ type: 'qcm_unique', justification: 'sans choix' }), false);
  assert.equal(m.justificationRemplie({ type: 'qcm_unique', selectedOptionId: 'a', justification: { html: 1 } }), false);
  const ordinaire = { questionId: 'q', type: 'qcm_unique', selectedOptionId: 'a' };
  assert.equal(m.nettoyerJustifications(ordinaire), ordinaire);
});

test('surveillée : 3 points = choix sur 2 + justification sur 1', () => {
  const question = q('q', 'qcm_multiple', options, { disposition: 'superpose', points: 1 });
  const rep = { questionId: 'q', type: 'qcm_multiple', selectedOptionIds: ['opt_a', 'opt_b'], justification: 'Texte' };
  const [d] = m.corrigerQuiz({ questions: [question] }, [rep]).details;
  const r = m.repartirPoints(d, question, rep);
  assert.deepEqual(r.justification, { pointsChoix: 1.33, pointsChoixMax: 2, pointsJustification: null, pointsJustificationMax: 1 });
  assert.equal(r.correctionManuelleRequise, true);
  assert.equal(m.repartirPoints(d, { ...question, justification: undefined }, rep), d); // inchangé
  assert.equal(m.pointsJustification(2, { points: 9 }), 2); // jamais plus que la question
});

console.log(`\n✅ ${ok} tests réussis`);
