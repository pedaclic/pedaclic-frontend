// ============================================================
// PedaClic — Phase 67 : évaluations surveillées en direct
// ------------------------------------------------------------
//   EVALUATION_SURVEILLEE_ACTIVE
//     false → fonction visible par l'ADMINISTRATEUR et par les
//             PROFESSEURS TESTEURS listés ci-dessous ;
//     true  → ouverte à tous les professeurs (★ 19/12/2026, après
//             validation des étapes 1 à 6 en conditions réelles) :
//       • PROGRAMMER une évaluation : professeurs Premium actifs
//         (même condition que la règle Firestore isProfPremiumActif) ;
//       • CONSULTER ses évaluations, copies et salle de contrôle :
//         tout professeur (un abonnement expiré ne fait pas perdre
//         l'accès aux copies déjà remises).
//   Retour en arrière : remettre false et redéployer (les évaluations
//   existantes sont conservées).
// ============================================================

import { hacherGraine } from '../utils/melangeDeterministe';

export const EVALUATION_SURVEILLEE_ACTIVE = true;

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

/**
 * Peut-il PROGRAMMER une nouvelle évaluation ? (bouton sur les quiz, page de création)
 * Professeur Premium actif — `isPremium` du contexte d'authentification tient déjà
 * compte de la date de fin d'abonnement — ou administrateur.
 */
export function peutProgrammerEvaluation(
  role?: string | null,
  email?: string | null,
  isPremium?: boolean | null
): boolean {
  if (role === 'admin') return true;
  return evaluationsSurveilleesVisibles(role, email) && isPremium === true;
}
