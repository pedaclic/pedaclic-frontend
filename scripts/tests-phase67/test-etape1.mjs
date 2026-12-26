// ============================================================
// PedaClic — Phase 67, étape 1 : tests des modules purs
// ------------------------------------------------------------
// Usage : node scripts/tests-phase67/test-etape1.mjs
// Aucune dépendance réseau ; utilise le compilateur TypeScript du projet
// pour transpiler les modules en JavaScript dans un dossier temporaire.
//
// Vérifie :
//  1. le mélange déterministe (même graine → même ordre) ;
//  2. le sujet ne contient AUCUN champ de corrigé ni identifiant d'origine ;
//  3. aller-retour : bonnes réponses (ids neutres) → traduction → 20/20 ;
//     mauvaises réponses → 0 ; question vocale bien exclue.
// ============================================================
import ts from 'typescript';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const racine = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc67-'));
const fichiers = [
  'src/types/quiz-advanced.ts',
  'src/types/evaluationSurveillee.types.ts',
  'src/utils/melangeDeterministe.ts',
  'src/utils/correctionQuizAvance.ts',
  'src/utils/justificationQcm.ts', // ★ Phase 69 (importé par sujetSansCorrige)
  'src/utils/sujetSansCorrige.ts',
];
for (const f of fichiers) {
  const src = fs.readFileSync(path.join(racine, f), 'utf8');
  let js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  js = js.replace(/from '(\.\.?\/[^']+)'/g, (_m, p) => `from '${p}.mjs'`);
  const dest = path.join(tmp, f.replace(/\.ts$/, '.mjs'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, js);
}
const imp = (f) => import(pathToFileURL(path.join(tmp, f)).href);
const { melanger } = await imp('src/utils/melangeDeterministe.mjs');
const { corrigerQuiz } = await imp('src/utils/correctionQuizAvance.mjs');
const { construireSujet, traduireReponses } = await imp('src/utils/sujetSansCorrige.mjs');

let ok = 0;
const test = (nom, fn) => { fn(); ok++; console.log('  ✔', nom); };

// ---------- 1. Mélange déterministe ----------
test('même graine → même ordre ; graines différentes → ordres différents', () => {
  const t = Array.from({ length: 20 }, (_, i) => i);
  assert.deepEqual(melanger(t, 's1:e1'), melanger(t, 's1:e1'));
  assert.notDeepEqual(melanger(t, 's1:e1'), melanger(t, 's1:e2'));
  assert.deepEqual([...melanger(t, 'x')].sort((a, b) => a - b), t);
});

// ---------- Quiz d'exemple : tous les types ----------
const q = (id, type, points, typeData, ordre) => ({ id, type, enonce: `Énoncé ${id}`, explication: 'SECRET-EXPLICATION', difficulte: 'moyen', points, ordre, typeData });
const quiz = {
  id: 'quizTest', titre: 'Test', disciplineId: 'd', duree: 30, isPremium: false, noteMinimale: 10,
  melangerQuestions: true, melangerOptions: true, afficherCorrection: true, tentativesMax: 1, auteurId: 'prof', createdAt: new Date(),
  questions: [
    q('q1', 'qcm_unique', 2, { options: [{ id: 'opt_1', texte: 'Bon', isCorrect: true }, { id: 'opt_2', texte: 'Faux', isCorrect: false }, { id: 'opt_3', texte: 'Faux2', isCorrect: false }] }, 1),
    q('q2', 'qcm_multiple', 2, { scoringPartiel: true, options: [{ id: 'opt_1', texte: 'A', isCorrect: true }, { id: 'opt_2', texte: 'B', isCorrect: true }, { id: 'opt_3', texte: 'C', isCorrect: false }] }, 2),
    q('q3', 'drag_drop', 2, { consigneOrdre: 'Classez', items: [{ id: 'item_1', texte: 'Un', ordreCorrect: 1 }, { id: 'item_2', texte: 'Deux', ordreCorrect: 2 }, { id: 'item_3', texte: 'Trois', ordreCorrect: 3 }] }, 3),
    q('q4', 'mise_en_relation', 2, { paires: [{ id: 'pair_1', gauche: 'Kane', droite: "L'Aventure ambiguë" }, { id: 'pair_2', gauche: 'Laye', droite: "L'Enfant noir" }] }, 4),
    q('q5', 'vrai_faux', 2, { affirmation: 'Vrai ?', bonneReponse: true }, 5),
    q('q6', 'reponse_courte', 2, { question: 'Capitale ?', reponsesAcceptees: ['Dakar'] }, 6),
    q('q7', 'texte_a_completer', 2, { phrase: 'Le ___ est', blanks: [{ reponsesAcceptees: ['roman'] }] }, 7),
    q('q8', 'texte_trous_menu', 2, { phrase: 'Un ___', blanks: [{ reponsesAcceptees: ['conte'], distracteurs: ['poème', 'drame'] }] }, 8),
    q('q9', 'ordre_chronologique', 2, { consigneOrdre: 'Dates', items: [{ id: 'item_1', texte: '1960', ordreCorrect: 1 }, { id: 'item_2', texte: '2000', ordreCorrect: 2 }] }, 9),
    q('q10', 'essai', 2, { motsCles: [{ mot: 'négritude', poids: 1, obligatoire: false }], correctionMode: 'mots_cles', reponseModele: 'SECRET-MODELE' }, 10),
    q('q11', 'enregistrement_vocal', 2, { consigne: 'Lisez', dureeMaxSecondes: 60, reponseModele: 'SECRET-VOCAL' }, 11),
  ],
};
const copieAvant = JSON.stringify(quiz);
const { questions, cle, exclues, pointsMax } = construireSujet(quiz);

// ---------- 2. Aucun corrigé dans le sujet ----------
test('le sujet ne contient aucun champ de corrigé', () => {
  const texte = JSON.stringify(questions);
  for (const interdit of ['isCorrect', 'ordreCorrect', 'bonneReponse', 'reponsesAcceptees', 'motsCles', 'reponseModele', 'explication', 'SECRET', 'distracteurs', 'scoringPartiel', 'typeData', 'paires']) {
    assert.ok(!texte.includes(interdit), `champ interdit trouvé : ${interdit}`);
  }
});
test("aucun identifiant d'origine de choix (opt_, item_, pair_) dans le sujet", () => {
  assert.ok(!/opt_|item_|pair_/.test(JSON.stringify(questions)));
});
test('question vocale exclue, points recalculés, quiz source non modifié', () => {
  assert.equal(exclues.length, 1); assert.equal(exclues[0].id, 'q11');
  assert.equal(questions.length, 10); assert.equal(pointsMax, 20);
  assert.equal(JSON.stringify(quiz), copieAvant);
});

// ---------- 3. Aller-retour ----------
const inverse = (qid) => Object.fromEntries(Object.entries(cle[qid]).map(([n, o]) => [o, n]));
const bonnes = {
  q1: { questionId: 'q1', type: 'qcm_unique', selectedOptionId: inverse('q1').opt_1 },
  q2: { questionId: 'q2', type: 'qcm_multiple', selectedOptionIds: [inverse('q2').opt_1, inverse('q2').opt_2] },
  q3: { questionId: 'q3', type: 'drag_drop', ordrePropose: ['item_1', 'item_2', 'item_3'].map((x) => inverse('q3')[x]) },
  q4: { questionId: 'q4', type: 'mise_en_relation', relationsProposees: Object.fromEntries(['pair_1', 'pair_2'].map((p) => {
        const g = Object.keys(cle.q4).find((k) => k.startsWith('g') && cle.q4[k] === p);
        const d = Object.keys(cle.q4).find((k) => k.startsWith('d') && cle.q4[k] === p);
        return [g, d]; })) },
  q5: { questionId: 'q5', type: 'vrai_faux', valueBool: true },
  q6: { questionId: 'q6', type: 'reponse_courte', reponseCourte: ' dakar ' },
  q7: { questionId: 'q7', type: 'texte_a_completer', remplissages: ['Roman'] },
  q8: { questionId: 'q8', type: 'texte_trous_menu', remplissages: ['conte'] },
  q9: { questionId: 'q9', type: 'ordre_chronologique', ordrePropose: ['item_1', 'item_2'].map((x) => inverse('q9')[x]) },
  q10: { questionId: 'q10', type: 'essai', texteReponse: 'La négritude chez Senghor' },
};
const quizSansVocal = { ...quiz, questions: quiz.questions.filter((x) => x.type !== 'enregistrement_vocal') };
test('bonnes réponses en ids neutres → traduction → 20/20', () => {
  const r = corrigerQuiz(JSON.parse(JSON.stringify(quizSansVocal)), traduireReponses(bonnes, cle));
  assert.equal(r.scoreMax, 20); assert.equal(r.score, 20);
});
test('sans traduction, les ids neutres ne donnent pas les points (preuve que la clé est nécessaire)', () => {
  const r = corrigerQuiz(JSON.parse(JSON.stringify(quizSansVocal)), Object.values(bonnes));
  assert.ok(r.score < 20);
});
test('aucune réponse → 0', () => {
  const r = corrigerQuiz(JSON.parse(JSON.stringify(quizSansVocal)), traduireReponses({}, cle));
  assert.equal(r.score, 0);
});
test('le menu des trous contient la bonne réponse et les distracteurs', () => {
  const q8 = questions.find((x) => x.id === 'q8');
  assert.deepEqual([...q8.menus[0].choix].sort(), ['conte', 'drame', 'poème']);
});

// ---------- 4. Champs vides (cause de l'échec du 19/12/2026) ----------
test('aucune valeur undefined dans le sujet ni la clé (média avec champs vides)', () => {
  const avecMedia = { ...quiz, questions: [
    { ...quiz.questions[0], imageURL: undefined, media: { type: 'audio', source: 'externe', url: 'https://x/a.mp3', titre: undefined, transcription: undefined } },
    { ...quiz.questions[1], typeData: { ...quiz.questions[1].typeData, options: [{ id: 'o1', texte: undefined, isCorrect: true }, { id: 'o2', texte: 'B', isCorrect: false }] } },
  ] };
  const r = construireSujet(avecMedia);
  const contientUndefined = (v) => v === undefined || (v && typeof v === 'object' && Object.values(v).some(contientUndefined));
  assert.equal(contientUndefined(r.questions), false);
  assert.equal(contientUndefined(r.cle), false);
  assert.equal(r.questions[0].media.url, 'https://x/a.mp3');
});

// ---------- 5. Tableaux imbriqués (« invalid-argument », 19/12/2026) ----------
test('aucun tableau directement dans un tableau (refusé par Firestore)', () => {
  const r = construireSujet(quiz);
  const imbrique = (v) => Array.isArray(v)
    ? v.some((x) => Array.isArray(x) || imbrique(x))
    : !!(v && typeof v === 'object' && Object.values(v).some(imbrique));
  assert.equal(imbrique(r.questions), false);
  assert.equal(imbrique(r.cle), false);
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n✅ ${ok} tests réussis`);
