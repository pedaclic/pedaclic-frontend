/**
 * PedaClic — Phase 67 (étape 3) : hook d'horloge serveur
 * Renvoie l'heure « serveur » estimée, rafraîchie chaque seconde.
 * Placement : src/hooks/useHorlogeServeur.ts
 */
import { useCallback, useEffect, useState } from 'react';
import { mesurerDecalage } from '../utils/horlogeServeur';

export function useHorlogeServeur() {
  const [decalage, setDecalage] = useState(0);
  const [maintenant, setMaintenant] = useState(() => Date.now());

  // Mesure initiale (en-tête HTTP « Date »)
  useEffect(() => {
    let actif = true;
    mesurerDecalage().then((d) => { if (actif) setDecalage(d); });
    return () => { actif = false; };
  }, []);

  // Tic chaque seconde
  useEffect(() => {
    const t = window.setInterval(() => setMaintenant(Date.now() + decalage), 1000);
    setMaintenant(Date.now() + decalage);
    return () => window.clearInterval(t);
  }, [decalage]);

  /** Affinage : heure serveur connue (ms) au moment local `heureLocale` (ms). */
  const recaler = useCallback((heureServeur: number, heureLocale: number) => {
    setDecalage(heureServeur - heureLocale);
  }, []);

  return { maintenant, decalage, recaler };
}
