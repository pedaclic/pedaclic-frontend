/**
 * ============================================================================
 * noteQuiz — notes sur 20 et seuil de réussite des quiz CLASSIQUES
 * ============================================================================
 * PHASE 75 (28/12/2026)
 *
 * `quiz_results.score` contient les POINTS obtenus (ex. 24 sur 30), pas une
 * note sur 20. Toute moyenne doit passer par noteSur20().
 * Les quiz avancés (quiz_results_v2) ont déjà leur champ `note20`.
 * ============================================================================
 */

/** Résultat tel qu'enregistré dans `quiz_results`. */
interface ResultatClassique {
  score?: number;
  totalPoints?: number;
  pourcentage?: number;
}

/** Note sur 20 d'un résultat de quiz classique (toujours entre 0 et 20). */
export function noteSur20(r: ResultatClassique): number {
  const score = Number(r.score) || 0;
  const total = Number(r.totalPoints) || 0;
  const note = total > 0
    ? (score / total) * 20
    // Anciens résultats sans total : pourcentage, sinon score déjà sur 20
    : typeof r.pourcentage === 'number' ? r.pourcentage / 5 : score;
  return Math.min(20, Math.max(0, note));
}

/**
 * Seuil de réussite en POURCENTAGE.
 *   • quiz d'un professeur (profId) : la note minimale est saisie sur 20
 *     → 10 devient 50 % ;
 *   • quiz de la plateforme (admin) : déjà saisie en %, inchangée ;
 *   • au-delà de 20, c'est forcément un pourcentage (quiz de professeur
 *     réenregistré depuis l'administration).
 */
export function seuilReussitePourcent(
  quiz: { noteMinimale?: number; profId?: string | null },
): number {
  const n = quiz.noteMinimale || 0;
  if (!n) return 50;
  return quiz.profId && n <= 20 ? n * 5 : n;
}
