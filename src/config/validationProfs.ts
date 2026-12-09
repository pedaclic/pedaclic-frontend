/**
 * ============================================================================
 * VALIDATION DES COMPTES PROFESSEURS — règle partagée (audit 09/12/2026)
 * ============================================================================
 * DOIT rester identique à `profEnAttente()` dans firestore.rules et
 * storage.rules. Un compte professeur est EN ATTENTE de validation si :
 *   • profValide === false (écrit par l'application à l'inscription) ;
 *   • OU profValide est absent ET le compte a été créé à partir du
 *     09/12/2026 (inscription via une ancienne version de l'application
 *     restée en cache PWA, qui n'écrivait pas encore le champ).
 * Les comptes antérieurs à cette date, sans le champ, sont validés.
 * ============================================================================
 */

/** Mise en place de la validation : 9 décembre 2026, 00:00 UTC (= Dakar). */
export const DATE_VALIDATION_PROFS = new Date(Date.UTC(2026, 11, 9));

/**
 * Le compte professeur est-il en attente de validation ?
 * @param profValide  Valeur brute du champ users.profValide (peut être absente)
 * @param createdAt   Date de création du compte (null si inconnue)
 */
export function profEstEnAttente(
  profValide: unknown,
  createdAt: Date | null | undefined
): boolean {
  if (profValide === false) return true;
  if (profValide === true) return false;
  return !!createdAt && createdAt.getTime() >= DATE_VALIDATION_PROFS.getTime();
}
