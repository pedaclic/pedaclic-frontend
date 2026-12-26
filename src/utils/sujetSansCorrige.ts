/**
 * ============================================================================
 * PedaClic — Phase 67 : Sujet SANS corrigé + traduction des réponses
 * ============================================================================
 * 1) construireSujet(quiz)  — navigateur du PROFESSEUR, à la création :
 *      QuizAvance (avec corrigé)  →  { questions sans corrigé, clé, exclues }
 *    • retire isCorrect, ordreCorrect, bonneReponse, reponsesAcceptees,
 *      motsCles, reponseModele, explication… ;
 *    • remplace TOUS les identifiants de choix par des identifiants neutres
 *      (c1, c2… attribués APRÈS mélange) : « opt_1 » ou « item_1 » pourraient
 *      trahir la bonne réponse ;
 *    • retire les types exclus (enregistrement vocal).
 *    La clé (idNeutre → idOrigine) est stockée dans …/cle/correspondances,
 *    que seul le backend peut lire.
 *
 * 2) traduireReponses(reponses, cle) — BACKEND, avant corrigerQuiz :
 *      réponses en identifiants neutres  →  réponses en identifiants d'origine
 *    Ce fichier n'importe RIEN de Firebase : il est copié dans le backend.
 *
 * Placement : src/utils/sujetSansCorrige.ts
 * ============================================================================
 */

import type {
  QuizAvance,
  QuestionAvancee,
  ReponseEleve,
  QCMUniqueData,
  QCMMultipleData,
  DragDropData,
  MiseEnRelationData,
  TexteACompleterData,
  VraiFauxData,
  ReponseCourteData,
  TexteTrousMenuData,
  EssaiData,
} from '../types/quiz-advanced';
import type {
  ChoixSujet,
  CleCorrespondances,
  QuestionSujet,
} from '../types/evaluationSurveillee.types';
import { TYPES_EXCLUS } from '../types/evaluationSurveillee.types';
import { melanger } from './melangeDeterministe';
import { justificationActive, pointsJustification, texteJustification } from './justificationQcm';

export interface ResultatSujet {
  questions: QuestionSujet[];
  cle: CleCorrespondances;
  /** Questions retirées (types exclus) — affichées en avertissement au prof. */
  exclues: QuestionAvancee[];
  pointsMax: number;
}

/* ──────────────────────────────────────────────
   Outil : mélange une liste puis attribue des identifiants neutres.
   Renvoie les choix neutres + la table idNeutre → idOrigine.
   ────────────────────────────────────────────── */
function neutraliser(
  elements: { id: string; texte: string }[],
  prefixe: string
): { choix: ChoixSujet[]; table: Record<string, string> } {
  const melanges = melanger(elements);
  const table: Record<string, string> = {};
  const choix = melanges.map((el, i) => {
    const idNeutre = `${prefixe}${i + 1}`;
    table[idNeutre] = el.id;
    return { id: idNeutre, texte: el.texte };
  });
  return { choix, table };
}

/* ──────────────────────────────────────────────
   1) Construction du sujet
   ────────────────────────────────────────────── */
export function construireSujet(quiz: QuizAvance): ResultatSujet {
  const questions: QuestionSujet[] = [];
  const cle: CleCorrespondances = {};
  const exclues: QuestionAvancee[] = [];
  let pointsMax = 0;

  // Ordre de référence du quiz (le mélange par élève vient plus tard)
  const source = [...(quiz.questions || [])].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));

  for (const q of source) {
    if (TYPES_EXCLUS.includes(q.type)) {
      exclues.push(q);
      continue;
    }

    // Champs communs : jamais `explication`, jamais `typeData` brut
    const base = {
      id: q.id,
      enonce: q.enonce,
      points: q.points,
      ...(q.imageURL ? { imageURL: q.imageURL } : {}),
      ...(q.media ? { media: q.media } : {}),
    };

    switch (q.type) {
      case 'qcm_unique':
      case 'qcm_multiple': {
        const data = q.typeData as QCMUniqueData | QCMMultipleData;
        const { choix, table } = neutraliser(
          (data.options || []).map((o) => ({ id: o.id, texte: o.texte })),
          'c'
        );
        cle[q.id] = table;
        // ★ Phase 69 — réglage recopié champ par champ (jamais l'explication du professeur)
        const j = justificationActive(q);
        questions.push({
          ...base,
          type: q.type,
          choix,
          ...(j ? {
            justification: {
              disposition: j.disposition === 'superpose' ? 'superpose' as const : 'tableau' as const,
              points: pointsJustification(q.points, j),
            },
          } : {}),
        });
        break;
      }
      case 'vrai_faux': {
        const data = q.typeData as VraiFauxData;
        questions.push({ ...base, type: 'vrai_faux', affirmation: data.affirmation || '' });
        break;
      }
      case 'reponse_courte': {
        const data = q.typeData as ReponseCourteData;
        questions.push({ ...base, type: 'reponse_courte', question: data.question || '' });
        break;
      }
      case 'texte_a_completer': {
        const data = q.typeData as TexteACompleterData;
        questions.push({
          ...base,
          type: 'texte_a_completer',
          phrase: data.phrase || '',
          nbBlancs: (data.blanks || []).length,
        });
        break;
      }
      case 'texte_trous_menu': {
        const data = q.typeData as TexteTrousMenuData;
        // Même liste que le lecteur existant (réponses + distracteurs), mélangée,
        // sans indiquer laquelle est juste. La correction compare des TEXTES.
        // ★ 19/12/2026 — { choix: [...] } par trou : Firestore refuse un tableau
        //   placé directement dans un tableau (erreur « invalid-argument »).
        const menus = (data.blanks || []).map((b) => ({
          choix: melanger(Array.from(new Set([...(b.reponsesAcceptees || []), ...(b.distracteurs || [])].filter(Boolean)))),
        }));
        questions.push({ ...base, type: 'texte_trous_menu', phrase: data.phrase || '', menus });
        break;
      }
      case 'drag_drop':
      case 'ordre_chronologique': {
        const data = q.typeData as DragDropData;
        const { choix, table } = neutraliser(
          (data.items || []).map((it) => ({ id: it.id, texte: it.texte })),
          'i'
        );
        cle[q.id] = table;
        questions.push({ ...base, type: q.type, consigneOrdre: data.consigneOrdre || '', items: choix });
        break;
      }
      case 'mise_en_relation': {
        const data = q.typeData as MiseEnRelationData;
        const paires = data.paires || [];
        const g = neutraliser(paires.map((p) => ({ id: p.id, texte: p.gauche })), 'g');
        const d = neutraliser(paires.map((p) => ({ id: p.id, texte: p.droite })), 'd');
        cle[q.id] = { ...g.table, ...d.table };
        questions.push({ ...base, type: 'mise_en_relation', gauche: g.choix, droite: d.choix });
        break;
      }
      case 'essai': {
        const data = q.typeData as EssaiData;
        questions.push({
          ...base,
          type: 'essai',
          ...(data.nombreMotsMin ? { nombreMotsMin: data.nombreMotsMin } : {}),
          ...(data.nombreMotsMax ? { nombreMotsMax: data.nombreMotsMax } : {}),
        });
        break;
      }
      default:
        // Type inconnu (futur) : retiré par prudence plutôt qu'envoyé avec son corrigé
        exclues.push(q);
        continue;
    }
    pointsMax += q.points || 0;
  }

  // ★ 19/12/2026 — Firestore refuse toute valeur `undefined` (champ facultatif vide,
  //   ex. légende d'un média) : l'enregistrement ENTIER échouait. Nettoyage profond.
  return { questions: sansUndefined(questions), cle: sansUndefined(cle), exclues, pointsMax };
}

/** Copie sans aucune valeur `undefined` (objets et tableaux imbriqués). */
export function sansUndefined<T>(valeur: T): T {
  if (Array.isArray(valeur)) return valeur.map((v) => sansUndefined(v)) as unknown as T;
  if (valeur && typeof valeur === 'object' && !(valeur instanceof Date)) {
    const sortie: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valeur as Record<string, unknown>)) {
      if (v !== undefined) sortie[k] = sansUndefined(v);
    }
    return sortie as T;
  }
  return valeur;
}

/* ──────────────────────────────────────────────
   2) Traduction des réponses (backend, avant correction)
   Un identifiant inconnu est conservé tel quel (il sera compté faux).
   ────────────────────────────────────────────── */
export function traduireReponses(
  reponses: Record<string, ReponseEleve> | undefined,
  cle: CleCorrespondances
): ReponseEleve[] {
  const resultat: ReponseEleve[] = [];
  for (const [questionId, rep] of Object.entries(reponses || {})) {
    if (!rep) continue;
    const table = cle[questionId] || {};
    const t = (id: string) => table[id] ?? id;
    const copie: ReponseEleve = { ...rep, questionId };

    if (rep.selectedOptionId !== undefined) copie.selectedOptionId = t(rep.selectedOptionId);
    if (rep.selectedOptionIds) copie.selectedOptionIds = rep.selectedOptionIds.map(t);
    // ★ Phase 69 — explications : clés retraduites, textes bornés à 500 caractères
    if (rep.justification !== undefined) copie.justification = texteJustification(rep.justification);
    if (rep.justifications !== undefined) {
      copie.justifications = {};
      if (rep.justifications && typeof rep.justifications === 'object') {
        for (const [id, texte] of Object.entries(rep.justifications)) copie.justifications[t(id)] = texteJustification(texte);
      }
    }
    if (rep.ordrePropose) copie.ordrePropose = rep.ordrePropose.map(t);
    if (rep.relationsProposees) {
      const rel: Record<string, string> = {};
      for (const [g, d] of Object.entries(rep.relationsProposees)) rel[t(g)] = t(d);
      copie.relationsProposees = rel;
    }
    resultat.push(copie);
  }
  return resultat;
}
