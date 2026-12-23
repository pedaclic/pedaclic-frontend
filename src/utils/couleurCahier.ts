// ============================================================
// PedaClic — Couleur AFFICHÉE d'un cahier (charte Tissage et Cahier)
// ------------------------------------------------------------
// Les cahiers gardent en base la couleur choisie par le professeur
// (COULEURS_CAHIER). Ici, on la remplace seulement À L'ÉCRAN par la
// teinte correspondante de la nouvelle charte : aucune donnée n'est
// modifiée, et une couleur inconnue est affichée telle quelle.
// ============================================================

const TEINTES: Record<string, string> = {
  '#2563eb': '#1e2470', // Bleu   → indigo PedaClic
  '#7c3aed': '#66408f', // Violet → aubergine
  '#059669': '#0b6b57', // Vert   → vert profond
  '#16a34a': '#2e7d4f', // Vert vif (rubriques) → vert feuille
  '#d97706': '#b97a10', // Ambre  → ocre
  '#dc2626': '#9c3848', // Rouge  → brique
  '#0891b2': '#1c6f8c', // Cyan   → bleu canard
  '#db2777': '#a83a72', // Rose   → rose foncé
  '#65a30d': '#5c7a1f', // Lime   → olive
};

/** Teinte de la charte pour une couleur de cahier enregistrée */
export function couleurCahier(couleur: string | undefined): string {
  if (!couleur) return '#1e2470';
  return TEINTES[couleur.toLowerCase()] ?? couleur;
}
