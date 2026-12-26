/**
 * ============================================================================
 * PedaClic — Phase 69 : QCM À RÉPONSE JUSTIFIÉE (module PUR)
 * ============================================================================
 * L'élève choisit sa ou ses réponses PUIS explique son choix (500 caractères
 * au maximum). C'est un réglage FACULTATIF des deux QCM existants :
 *   question.justification absent → comportement strictement inchangé.
 *
 * Barème
 *   • Quiz d'entraînement : la note porte sur le choix seul (corrigerQuiz
 *     n'est pas modifiée, tous les points restent sur le choix).
 *   • Évaluation surveillée : une partie des points de la question est
 *     réservée à la justification, notée par le professeur
 *     (repartirPoints, appelée par le SERVEUR après corrigerQuiz).
 *
 * Aucun import de Firebase : ce fichier est embarqué dans le module de
 * correction du serveur Railway (scripts/phase67/generer-correction-backend.mjs).
 *
 * Placement : src/utils/justificationQcm.ts
 * ============================================================================
 */

import type {
  DetailQuestionResult,
  JustificationQCM,
  QuestionAvancee,
  ReponseEleve,
} from '../types/quiz-advanced';

/** Longueur maximale d'une explication (site ET serveur). */
export const LIMITE_JUSTIFICATION = 500;

const arrondi2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** Seuls les deux QCM peuvent être justifiés. */
export function estQcm(type: string): boolean {
  return type === 'qcm_unique' || type === 'qcm_multiple';
}

/** Réglage actif de la question, ou null (autre type, ou case décochée). */
export function justificationActive(
  q: Pick<QuestionAvancee, 'type'> & { justification?: JustificationQCM } | null | undefined
): JustificationQCM | null {
  return q && estQcm(q.type) && q.justification ? q.justification : null;
}

/** Points réservés à la justification, toujours entre 0 et les points de la question. */
export function pointsJustification(points: number, justification?: JustificationQCM | null): number {
  const p = Number(justification?.points) || 0;
  return arrondi2(Math.min(Math.max(0, p), Math.max(0, Number(points) || 0)));
}

/** Texte simple, 500 caractères au plus (une valeur inattendue devient vide). */
export function texteJustification(v: unknown): string {
  return typeof v === 'string' ? v.slice(0, LIMITE_JUSTIFICATION) : '';
}

/** Identifiants des options choisies par l'élève. */
export function optionsChoisies(r?: ReponseEleve): string[] {
  if (!r) return [];
  if (r.type === 'qcm_unique') return r.selectedOptionId ? [r.selectedOptionId] : [];
  return Array.isArray(r.selectedOptionIds) ? r.selectedOptionIds : [];
}

/**
 * Réponse prête à être enregistrée : ne garde que les explications des options
 * réellement choisies (l'élève a pu changer d'avis) et retire les textes vides.
 * Une réponse sans justification est renvoyée telle quelle.
 */
export function nettoyerJustifications(r: ReponseEleve): ReponseEleve {
  if (r.justification === undefined && r.justifications === undefined) return r;
  const { justification, justifications, ...reste } = r;
  const choisies = optionsChoisies(r);
  const parOption: Record<string, string> = {};
  if (justifications && typeof justifications === 'object') {
    for (const id of choisies) {
      const t = texteJustification(justifications[id]);
      if (t.trim()) parOption[id] = t;
    }
  }
  const globale = choisies.length ? texteJustification(justification) : '';
  return {
    ...reste,
    ...(globale.trim() ? { justification: globale } : {}),
    ...(Object.keys(parOption).length ? { justifications: parOption } : {}),
  };
}

/** L'élève a-t-il écrit au moins une explication pour une réponse choisie ? */
export function justificationRemplie(r?: ReponseEleve): boolean {
  if (!r) return false;
  const n = nettoyerJustifications(r);
  return Boolean(n.justification || n.justifications);
}

/** Détail d'une question dont les points sont répartis entre choix et justification. */
export interface DetailJustification {
  pointsChoix: number;
  pointsChoixMax: number;
  /** null = pas encore notée par le correcteur. */
  pointsJustification: number | null;
  pointsJustificationMax: number;
}

/**
 * ÉVALUATION SURVEILLÉE — répartit les points d'une question déjà corrigée.
 *   • le choix est ramené sur (points − points de justification) ;
 *   • une explication écrite attend la note du correcteur ;
 *   • sans explication : 0 point pour cette partie, rien à noter à la main.
 * Question sans justification notée : détail renvoyé à l'identique.
 */
export function repartirPoints(
  detail: DetailQuestionResult,
  question: QuestionAvancee | undefined,
  reponse: ReponseEleve | undefined
): DetailQuestionResult & { justification?: DetailJustification } {
  const reglage = justificationActive(question);
  const max = pointsJustification(detail.pointsMax, reglage);
  if (!reglage || max <= 0) return detail;

  const choixMax = arrondi2(detail.pointsMax - max);
  const part = detail.pointsMax > 0 ? detail.pointsObtenus / detail.pointsMax : 0;
  const pointsChoix = arrondi2(part * choixMax);
  const remplie = justificationRemplie(reponse);
  return {
    ...detail,
    pointsObtenus: pointsChoix,
    isCorrect: false,           // jamais « entièrement juste » sans justification notée
    isPartiel: pointsChoix > 0,
    correctionManuelleRequise: remplie,
    justification: {
      pointsChoix,
      pointsChoixMax: choixMax,
      pointsJustification: remplie ? null : 0,
      pointsJustificationMax: max,
    },
  };
}
