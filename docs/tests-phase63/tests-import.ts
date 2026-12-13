// ============================================================
// PedaClic — Phase 63 : tests du moteur d'import (hors navigateur)
// Lancement : node docs/tests-phase63/lancer-tests.mjs
// Jamais inclus dans le site (dossier docs/, hors src/).
// ============================================================
import { readFileSync } from 'node:fs';
import { analyserHtml } from '../../src/services/importQuiz/analyserFichier';
import { convertirVersQuizAvance, variantesReponse } from '../../src/services/importQuiz/convertirVersQuizAvance';

// Extraction de remplacement (DOMParser n'existe pas dans Node) :
// scripts inline sans attribut src, titre du document.
function extraire(html: string) {
  const titre = /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  return { titre, scripts };
}

let echecs = 0;
const ok = (cond: boolean, nom: string, detail = '') => {
  console.log(`${cond ? '✅' : '❌'} ${nom}${detail ? ' — ' + detail : ''}`);
  if (!cond) echecs++;
};

/** Fichier piégé : une banque autour d'une question QCM valide. */
const piege = (banque: string, extra = '') =>
  `<html><head><title>Piège</title></head><body>${extra}<script>${banque}</script></body></html>`;
const QCM = "{ id: 'q1', type: 'qcm', instruction: 'Choisir', options: ['a','b'], correctIndex: 0 }";

async function main() {
  // ── 1. Fichier réel « Formes de phrases » ──────────────────
  const html = readFileSync(process.argv[2], 'utf8');
  const r = await analyserHtml(html, 'formes.html', extraire);
  ok(r.erreurs.length === 0, 'Fichier réel : aucune erreur', r.erreurs.join(' | '));
  ok(r.questions.length === 20, 'Fichier réel : 20 questions', String(r.questions.length));
  ok(r.nbParcours === 15, 'Fichier réel : 15 questions « parcours complet »', String(r.nbParcours));
  ok(r.modules.length === 5 && r.modules.every((m) => m.nbQuestions === 4), 'Fichier réel : 5 modules de 4 questions',
    r.modules.map((m) => `${m.libelle}:${m.nbQuestions}`).join(', '));

  const parType: Record<string, number> = {};
  r.questions.forEach((q) => (parType[q.type] = (parType[q.type] ?? 0) + 1));
  ok(JSON.stringify(parType) === JSON.stringify({ 'multi-qcm': 1, 'text-input': 6, 'word-order': 4, qcm: 6, matching: 1, 'word-select': 2 }),
    'Fichier réel : répartition des 6 mécanismes', JSON.stringify(parType));

  const { formData, avertissements } = convertirVersQuizAvance({
    titre: r.titre, questions: r.questions, modules: r.modules, selection: { kind: 'toutes' },
    disciplineId: 'disc-fr', groupeId: 'grp-A',
  });
  const natifs: Record<string, number> = {};
  formData.questions.forEach((q) => (natifs[q.type] = (natifs[q.type] ?? 0) + 1));
  ok(natifs.qcm_unique === 6 && natifs.qcm_multiple === 3 && natifs.reponse_courte === 6 &&
     natifs.drag_drop === 4 && natifs.mise_en_relation === 1, 'Conversion : types natifs attendus', JSON.stringify(natifs));
  ok(formData.status === 'draft' && formData.isPremium === false && formData.melangerOptions === false &&
     formData.groupeId === 'grp-A' && formData.disciplineId === 'disc-fr', 'Conversion : brouillon, non Premium, classe et discipline reprises');
  ok(avertissements.filter((a) => a.includes('piège')).length === 4, 'Conversion : 4 avertissements « étiquette piège »');
  ok(avertissements.filter((a) => a.includes('repérage')).length === 2, 'Conversion : 2 avertissements « repérage »');

  const q3 = formData.questions.find((q) => q.type === 'drag_drop' && q.enonce.includes('Écoute-le'))!;
  const items = (q3.typeData as any).items.map((i: any) => i.texte).join('|');
  ok(items === "Ne|l'|écoute|pas" && !q3.enonce.toLowerCase().includes('distracteur'),
    'q3 : étiquettes dans l’ordre, mention du piège retirée', items);

  const q11 = formData.questions.find((q) => q.type === 'reponse_courte' && (q.typeData as any).question.includes('stylo'))!;
  const acc = (q11.typeData as any).reponsesAcceptees.map((s: string) => s.toLowerCase());
  ok(["n'avez-vous ni stylo ni crayon ?", "n'avez-vous ni stylo ni crayon?", "n'avez-vous ni stylo ni crayon", 'n’avez-vous ni stylo ni crayon ?']
    .every((v) => acc.includes(v)), 'q11 : variantes ? / sans ? / apostrophe ’ acceptées', String(acc.length) + ' variantes');

  const q13 = formData.questions.find((q) => q.type === 'mise_en_relation')!;
  const paires = (q13.typeData as any).paires;
  ok(paires.length === 4 && paires[0].droite === "C'est intéressant.", 'q13 : paires correctes reconstruites');

  const parcours = convertirVersQuizAvance({ titre: r.titre, questions: r.questions, modules: r.modules, selection: { kind: 'parcours' } });
  ok(parcours.formData.questions.length === 15, 'Sélection « parcours complet » : 15 questions');
  const mod = convertirVersQuizAvance({ titre: r.titre, questions: r.questions, modules: r.modules, selection: { kind: 'module', cle: 'emphase' } });
  ok(mod.formData.questions.length === 4 && mod.formData.titre.endsWith('Phrase emphatique'), 'Sélection « module emphase » : 4 questions, titre complété', mod.formData.titre);

  const json = JSON.stringify(formData);
  ok(json.length < 900_000, 'Taille du document Firestore < 900 Ko', `${Math.round(json.length / 1024)} Ko`);

  // ── 2. Sécurité ─────────────────────────────────────────────
  const refuse = async (nom: string, h: string, attendu: RegExp) => {
    const rr = await analyserHtml(h, 'piege.html', extraire);
    const msg = rr.erreurs.join(' | ');
    ok(rr.questions.length === 0 && attendu.test(msg), nom, msg);
  };
  await refuse('T1 appel de fonction refusé', piege("const QUESTION_BANK = [ fetch('https://x') ];"), /non autorisé/);
  await refuse('T2 texte dynamique ${…} refusé', piege("const QUESTION_BANK = [ { id: 'q', instruction: `${alert(1)}` } ];"), /dynamique/);
  await refuse('T2b variable refusée', piege('const X = 1; const QUESTION_BANK = [ X ];'), /Identifier/);
  await refuse('T5 clé __proto__ refusée', piege(`const QUESTION_BANK = [ { __proto__: { isAdmin: true }, ...{} } ];`), /non autorisée/);
  await refuse('T5b clé "constructor" refusée', piege(`const QUESTION_BANK = [ { "constructor": 1 } ];`), /Clé non autorisée/);
  await refuse('T5c getter refusé', piege(`const QUESTION_BANK = [ { get id() { return 'x'; } } ];`), /Propriété non autorisée/);
  await refuse('T6 texte de 10 000 caractères refusé', piege(`const QUESTION_BANK = [ { id: '${'a'.repeat(10000)}' } ];`), /2 000/);
  await refuse('T6b 500+ questions refusées', piege(`const QUESTION_BANK = [ ${Array(501).fill(QCM).join(',')} ];`), /trop longue|maximum/);
  await refuse('T8 format non reconnu', piege('const AUTRE = [];'), /Format non reconnu/);
  await refuse('T8b indice hors bornes', piege("const QUESTION_BANK = [ { id: 'q1', type: 'qcm', instruction: 'x', options: ['a','b'], correctIndex: 5 } ];"), /hors des propositions/);
  await refuse('T8c associations incohérentes', piege("const QUESTION_BANK = [ { id: 'm', type: 'matching', instruction: 'x', leftItems: [{id:'L1',text:'a'},{id:'L2',text:'b'}], rightItems: [{id:'R1',text:'c'},{id:'R2',text:'d'}], correctPairs: { L1: 'R1', L2: 'R1' } } ];"), /incohérentes/);

  // Code exécutable AUTOUR de la banque : ignoré, jamais exécuté
  (globalThis as any).__execute = false;
  const avecCode = piege(`globalThis.__execute = true; function f(){ globalThis.__execute = true; } const QUESTION_BANK = [ ${QCM} ];`,
    `<script src="https://exemple.invalid/x.js"></script><img src=x onerror="globalThis.__execute=true">`);
  const r3 = await analyserHtml(avecCode, 'p.html', extraire);
  ok(r3.questions.length === 1 && (globalThis as any).__execute === false, 'T3 code et balises autour de la banque : rien n’est exécuté');

  // Champs forcés par le fichier : ignorés
  const force = piege(`const QUESTION_BANK = [ { id: 'q1', type: 'qcm', instruction: 'x', options: ['a','b'], correctIndex: 0, isPremium: true, groupeId: 'autre', auteurId: 'pirate', status: 'published' } ];`);
  const r4 = await analyserHtml(force, 'p.html', extraire);
  const c4 = convertirVersQuizAvance({ titre: r4.titre, questions: r4.questions, modules: r4.modules, selection: { kind: 'toutes' }, groupeId: 'grp-A' });
  const j4 = JSON.stringify(c4.formData);
  ok(!j4.includes('pirate') && !j4.includes('"autre"') && c4.formData.status === 'draft' && c4.formData.isPremium === false,
    'T7 champs isPremium / groupeId / auteurId / status du fichier ignorés');

  // Injection HTML : échappée dans tous les champs affichés en HTML
  const xss = '<img src=x onerror=alert(document.cookie)>';
  const inj = piege(`const QUESTION_BANK = [ { id: 'x', type: 'qcm', instruction: '${xss}', prompt: '${xss}', explanation: '${xss}', options: ['${xss}', '<script>alert(1)<\\/script>'], correctIndex: 0 }, { id: 'm', type: 'matching', instruction: 'x', leftItems: [{id:'L1',text:'${xss}'},{id:'L2',text:'b'}], rightItems: [{id:'R1',text:'${xss}'},{id:'R2',text:'d'}], correctPairs: { L1: 'R1', L2: 'R2' } } ];`);
  const r5 = await analyserHtml(inj, 'p.html', extraire);
  const j5 = JSON.stringify(convertirVersQuizAvance({ titre: r5.titre, questions: r5.questions, modules: r5.modules, selection: { kind: 'toutes' } }).formData);
  ok(r5.questions.length === 2 && !/<img|<script/i.test(j5) && j5.includes('&lt;img'), 'T4 balises importées échappées (aucune balise active)');

  ok(variantesReponse('Il n’a capturé qu’une perdrix.').includes("Il n'a capturé qu'une perdrix"), 'Variantes : apostrophe ’ normalisée, point final optionnel');

  // ── 3. Format « QUESTIONS » (NotebookLM) — Phase 63 bis ──────
  // Fichier réel : passer son chemin en 2e argument, sinon on cherche
  // le fichier du dépôt (docs/tests-phase63/Quiz_—_L_analyse_…html).
  const { readdirSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const dossier = dirname(process.argv[2]);
  const nlmNom = process.argv[3] || readdirSync(dossier).find((f) => /constituants/i.test(f));
  if (nlmNom) {
    const nlm = readFileSync(process.argv[3] ? nlmNom : join(dossier, nlmNom), 'utf8');
    const n = await analyserHtml(nlm, 'notebooklm.html', extraire);
    ok(n.erreurs.length === 0, 'NotebookLM réel : aucune erreur', n.erreurs.join(' | '));
    ok(n.questions.length === 15 && n.nbParcours === 15, 'NotebookLM réel : 15 questions, toutes dans le parcours', String(n.questions.length));
    ok(n.modules.length === 3 && n.modules.map((m) => m.libelle).join('|') === 'Série 1 · Fondamentaux|Série 2 · Découpage /|Série 3 · CP & Pièges',
      'NotebookLM réel : 3 séries → 3 modules avec leur libellé', n.modules.map((m) => `${m.libelle}:${m.nbQuestions}`).join(', '));
    ok(n.questions.every((q) => q.type === 'qcm'), 'NotebookLM réel : qcm et découpages convertis en QCM');
    const q6 = n.questions.find((q) => q.id === '6')!;
    ok(!!q6 && q6.options.length === 4 && q6.options[q6.bonnesReponses[0]] === 'Le marchand / vend des mangues.',
      'Découpage q6 : bonne réponse « Le marchand / vend des mangues. »', q6 ? q6.options.join(' ‖ ') : 'absente');
    const q1 = n.questions.find((q) => q.id === '1')!;
    ok(!!q1 && q1.explication.includes('Vérification : ') && q1.explication.includes('Découpage : GNS : Obligatoire'),
      'q1 : explication + vérification + blocs repris');
    const cn = convertirVersQuizAvance({ titre: n.titre, questions: n.questions, modules: n.modules, selection: { kind: 'toutes' },
      disciplineId: 'disc-fr', groupeId: 'grp-A' });
    ok(cn.formData.questions.length === 15 && cn.formData.questions.every((q) => q.type === 'qcm_unique') &&
       cn.formData.status === 'draft' && cn.formData.isPremium === false,
      'NotebookLM : 15 QCM natifs, brouillon, non Premium');
    const m2 = convertirVersQuizAvance({ titre: n.titre, questions: n.questions, modules: n.modules, selection: { kind: 'module', cle: 's2' } });
    ok(m2.formData.questions.length === 5, 'NotebookLM : sélection « Série 2 » = 5 questions (4 découpages + 1 QCM)');
  } else {
    ok(false, 'NotebookLM réel : fichier introuvable dans docs/tests-phase63/');
  }

  // Sécurité : mêmes protections que QUESTION_BANK
  const NQ = "{ id: 1, series: 's1', seriesLabel: 'S', type: 'qcm', prompt: 'P', instruction: 'I', options: ['a','b'], correctIndex: 0 }";
  await refuse('N1 QUESTIONS : appel de fonction refusé', piege(`const QUESTIONS = [ ${NQ}, alert(1) ];`), /non autorisé/);
  await refuse('N2 QUESTIONS : texte dynamique ${…} refusé', piege('const QUESTIONS = [ { id: 1, type: `qcm`, prompt: `${document.cookie}`, options: [`a`,`b`], correctIndex: 0 } ];'), /dynamique/);
  await refuse('N3 QUESTIONS : type inconnu signalé', piege("const QUESTIONS = [ { id: 9, type: 'dessin', prompt: 'P' } ];"), /non reconnu/);
  await refuse('N4 QUESTIONS : découpage incohérent signalé', piege("const QUESTIONS = [ { id: 7, type: 'decoupage', prompt: 'P', words: ['a','b'], correctSplitAfter: 5 } ];"), /Question « 7 » : découpage incohérent/);

  const nInj = await analyserHtml(piege(`const QUESTIONS = [ { id: 1, type: 'qcm', prompt: '${xss}', instruction: 'I', options: ['${xss}', 'b'], correctIndex: 0, explanation: '${xss}', proof: '${xss}', blocks: [{ role: '${xss}', text: 'x' }], isPremium: true, groupeId: 'autre', auteurId: 'pirate' } ];`), 'p.html', extraire);
  const jN = JSON.stringify(convertirVersQuizAvance({ titre: nInj.titre, questions: nInj.questions, modules: nInj.modules, selection: { kind: 'toutes' }, groupeId: 'grp-A' }).formData);
  ok(nInj.questions.length === 1 && !/<img|<script/i.test(jN) && jN.includes('&lt;img') && !jN.includes('pirate') && !jN.includes('"autre"'),
    'N5 QUESTIONS : balises échappées, champs forcés ignorés');

  (globalThis as any).__execute = false;
  const nCode = await analyserHtml(piege(`const QUESTIONS = [ ${NQ} ]; const state = (globalThis.__execute = true); function f(){ globalThis.__execute = true; }`), 'p.html', extraire);
  ok(nCode.questions.length === 1 && (globalThis as any).__execute === false, 'N6 QUESTIONS : code autour des données jamais exécuté');

  const deux = await analyserHtml(piege(`const QUESTIONS = [ ${NQ}, ${NQ.replace('id: 1', 'id: 2')} ]; const QUESTION_BANK = [ ${QCM} ];`), 'p.html', extraire);
  ok(deux.questions.length === 1 && deux.questions[0].id === 'q1', 'N7 QUESTION_BANK reste prioritaire sur QUESTIONS');

  const ancien = await analyserHtml(piege(`const QUESTION_BANK = [ ${QCM} ]; const QUESTIONS = QUESTION_BANK.map(x => x);`), 'p.html', extraire);
  ok(ancien.erreurs.length === 0 && ancien.questions.length === 1, 'N8 ancien format non affecté par une variable QUESTIONS non littérale');

  const longue = await analyserHtml(piege("const QUESTIONS = [ { id: 3, type: 'decoupage', prompt: 'P', words: ['a','b','c','d','e','f','g','h','i','j','k','l'], correctSplitAfter: 2 } ];"), 'p.html', extraire);
  ok(longue.erreurs.length === 0 && longue.questions[0]?.type === 'word-select' && longue.questions[0].bonnesReponses[0] === 2,
    'N9 découpage de 12 mots → sélection du mot avant la barre');

  console.log(echecs === 0 ? '\nTous les tests réussis.' : `\n${echecs} test(s) en échec.`);
  process.exit(echecs === 0 ? 0 : 1);
}
main();
