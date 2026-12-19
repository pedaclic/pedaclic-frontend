/**
 * PedaClic — ★ 19/12/2026 : liens internes sûrs (notifications)
 * Un lien de notification (lienAction) est saisi par un professeur ou
 * l'admin. On ne suit que les chemins INTERNES au site : « /eleve/… ».
 * Refusés : « //site », « /\site », « https://… », « javascript: »,
 * barres obliques inverses et caractères de contrôle (redirections
 * ouvertes, dont la faille React Router CVE-2025-68470).
 * Placement : src/utils/lienInterne.ts
 */
export function estLienInterneSur(lien: unknown): lien is string {
  if (typeof lien !== 'string' || lien.length === 0 || lien.length > 500) return false;
  if (!lien.startsWith('/') || lien.startsWith('//')) return false;
  if (lien.includes('\\')) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(lien)) return false;
  return true;
}
