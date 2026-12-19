// ============================================================
// PedaClic — Phase 67 : évaluations surveillées en direct
// ------------------------------------------------------------
//   EVALUATION_SURVEILLEE_ACTIVE
//     false → fonction visible par l'ADMINISTRATEUR et par les
//             PROFESSEURS TESTEURS listés ci-dessous ;
//     true  → visible par tous les professeurs.
//
// ⚠️ Passer à true seulement quand les étapes 4 (surveillance),
//    5 (salle de contrôle) et 6 (correction serveur) sont en ligne :
//    sinon les copies remises ne seraient pas notées.
// ============================================================

import { hacherGraine } from '../utils/melangeDeterministe';

export const EVALUATION_SURVEILLEE_ACTIVE = false;

/**
 * Professeurs testeurs (pendant le développement).
 * Le dépôt et le code du site sont PUBLICS : on ne stocke pas les adresses
 * e-mail en clair, seulement leur EMPREINTE :
 *     hacherGraine('phase67:' + email en minuscules)
 * Pour ajouter un testeur, calculer l'empreinte dans la console du navigateur
 * (voir INTEGRATION-PHASE67.md) ou demander à l'assistant.
 */
const EMPREINTES_TESTEURS: number[] = [
  749376552, // testeuse 1 (19/12/2026)
];

function estTesteur(email?: string | null): boolean {
  if (!email) return false;
  return EMPREINTES_TESTEURS.includes(hacherGraine(`phase67:${email.trim().toLowerCase()}`));
}

/** La fonction est-elle visible pour cet utilisateur ? */
export function evaluationsSurveilleesVisibles(role?: string | null, email?: string | null): boolean {
  if (role === 'admin') return true;
  if (role !== 'prof') return false;
  return EVALUATION_SURVEILLEE_ACTIVE || estTesteur(email);
}
