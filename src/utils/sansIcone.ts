// ============================================================
// PedaClic — sansIcone : retire l'icône (émoji) placée au début
// ou à la fin d'un texte produit par un service ou déjà enregistré.
// Affichage uniquement : la donnée d'origine n'est pas modifiée.
//   sansIcone('📈 Progression en SVT') → 'Progression en SVT'
// ============================================================
const PICTO = '(?:\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic})*)';
const DEBUT = new RegExp(`^\\s*${PICTO}+\\s*`, 'u');
const FIN = new RegExp(`\\s*${PICTO}+\\s*$`, 'u');

export function sansIcone(texte: string): string {
  return texte.replace(DEBUT, '').replace(FIN, '');
}
