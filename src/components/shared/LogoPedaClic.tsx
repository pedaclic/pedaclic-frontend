// ============================================================
// PedaClic — Logo « cahier relié » (charte Tissage et Cahier)
// Un cahier dont la tranche porte deux losanges tissés.
// `variante="clair"` : pour les fonds indigo (pied de page).
// ============================================================

import React from 'react';

interface Props {
  /** Hauteur en pixels (largeur proportionnelle) */
  taille?: number;
  variante?: 'normal' | 'clair';
  className?: string;
}

const LogoPedaClic: React.FC<Props> = ({ taille = 34, variante = 'normal', className }) => {
  const clair = variante === 'clair';
  const couverture = clair ? '#ffffff' : '#1e2470';
  const couture = clair ? '#1e2470' : '#ffffff';
  const losange = clair ? '#1e2470' : '#f2b544';
  return (
    <svg
      className={className}
      width={(taille * 30) / 36}
      height={taille}
      viewBox="0 0 30 36"
      aria-hidden="true" /* le nom « PedaClic » est écrit à côté */
    >
      <rect width="30" height="36" rx="3" fill={couverture} />
      <path d="M6 3L10.5 9L6 15L1.5 9Z M6 21L10.5 27L6 33L1.5 27Z" fill={losange} />
      <path d="M12 0V36" stroke={couture} strokeWidth="1.5" />
    </svg>
  );
};

export default LogoPedaClic;
