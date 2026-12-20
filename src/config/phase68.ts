// ============================================================
// PedaClic — Phase 68 : Premium Professeurs (Basique / Mensuel / Annuel)
// ------------------------------------------------------------
//   PHASE68_ACTIVE
//     false → aucun changement visible : l'espace professeur, la page
//             Premium et le générateur fonctionnent comme avant.
//             Les formules prof_mensuel / prof_annuel existent déjà dans
//             la grille (src/types/premiumPlans.ts) : l'ADMINISTRATEUR peut
//             les attribuer depuis la gestion des utilisateurs pour les tests.
//     true  → nouvelle page Premium pour les professeurs, limites du plan
//             Basique, quota mensuel du générateur IA (étapes 4 à 6).
//   Retour en arrière : remettre false et redéployer (aucune donnée perdue).
//
//   Les limites elles-mêmes (matières, classes, quotas…) sont définies
//   à un seul endroit : LIMITES_PROF dans src/types/premiumPlans.ts.
//   Elles devront être recopiées À L'IDENTIQUE dans :
//     • les règles Firestore (étape 3) ;
//     • le serveur Railway, pour le quota IA (étape 2).
// ============================================================

export const PHASE68_ACTIVE = false;

/**
 * Les écrans Phase 68 sont-ils visibles pour cet utilisateur ?
 * Tant que PHASE68_ACTIVE vaut false, seul l'administrateur les voit
 * (pour la recette), comme pour la Phase 67.
 */
export function phase68Visible(role?: string | null): boolean {
  if (role === 'admin') return true;
  return PHASE68_ACTIVE && role === 'prof';
}
