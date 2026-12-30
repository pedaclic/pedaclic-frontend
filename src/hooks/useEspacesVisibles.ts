// PedaClic — Phase 80 : espaces affichés sur l'accueil.
// En cas d'échec réseau : liste vide, l'accueil s'affiche quand même.
import { useEffect, useState } from 'react';
import { getEspacesVisibles } from '../services/espacesService';
import type { Espace } from '../types/espaces.types';

export function useEspacesVisibles(): Espace[] {
  const [espaces, setEspaces] = useState<Espace[]>([]);
  useEffect(() => {
    let annule = false;
    getEspacesVisibles()
      .then((e) => { if (!annule) setEspaces(e); })
      .catch((err) => console.warn('[Espaces] Accueil sans espaces :', err));
    return () => { annule = true; };
  }, []);
  return espaces;
}
