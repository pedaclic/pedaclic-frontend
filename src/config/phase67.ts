// ============================================================
// PedaClic — Phase 67 : évaluations surveillées en direct
// ------------------------------------------------------------
//   EVALUATION_SURVEILLEE_ACTIVE
//     false → fonction visible UNIQUEMENT par l'administrateur
//             (tests avec admin@pedaclic.sn pendant le développement) ;
//     true  → visible par tous les professeurs.
//
// ⚠️ Passer à true seulement quand les étapes 3 (passage élève),
//    5 (salle de contrôle) et 6 (correction serveur) sont en ligne :
//    sinon un professeur pourrait programmer une évaluation que ses
//    élèves ne peuvent pas encore passer.
// ============================================================

export const EVALUATION_SURVEILLEE_ACTIVE = false;

/** La fonction est-elle visible pour ce rôle ? */
export function evaluationsSurveilleesVisibles(role?: string | null): boolean {
  return EVALUATION_SURVEILLEE_ACTIVE ? role === 'prof' || role === 'admin' : role === 'admin';
}
