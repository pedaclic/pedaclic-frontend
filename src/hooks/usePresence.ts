/**
 * PedaClic — Phase 67 (étape 4) : battement de présence
 * Toutes les 45 s, signale « en ligne » au professeur — seulement si aucune
 * autre écriture (réponse, navigation…) n'est partie depuis 30 s : économie de
 * données et d'écritures Firestore.
 * Placement : src/hooks/usePresence.ts
 */
import { useEffect } from 'react';
import { enregistrerPresence, msDepuisDerniereEcriture } from '../services/evaluationEleveService';
import { INTERVALLE_PRESENCE_MS } from '../types/evaluationSurveillee.types';

export function usePresence(sid: string, uid: string, actif: boolean): void {
  useEffect(() => {
    if (!actif) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible' && msDepuisDerniereEcriture() > 30_000) {
        enregistrerPresence(sid, uid);
      }
    }, INTERVALLE_PRESENCE_MS);
    return () => window.clearInterval(t);
  }, [sid, uid, actif]);
}
