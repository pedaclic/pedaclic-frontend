/**
 * PedaClic — Phase 67 (étape 3) : évaluations surveillées de l'élève (tableau de bord)
 * Rechargées toutes les 2 minutes (pas d'écoute permanente : économie de données).
 * Placement : src/hooks/useMesEvaluations.ts
 */
import { useEffect, useState } from 'react';
import { listerMesEvaluations, type MaEvaluation } from '../services/evaluationEleveService';

export function useMesEvaluations(uid: string | undefined) {
  const [evaluations, setEvaluations] = useState<MaEvaluation[]>([]);

  useEffect(() => {
    if (!uid) return;
    let actif = true;
    const charger = () =>
      listerMesEvaluations(uid)
        .then((l) => { if (actif) setEvaluations(l); })
        .catch((e) => console.warn('[évaluations] liste indisponible :', e));
    charger();
    const t = window.setInterval(charger, 120_000);
    return () => { actif = false; window.clearInterval(t); };
  }, [uid]);

  // Seules les copies non remises intéressent le tableau de bord
  return evaluations.filter((e) => !e.participant || e.participant.etat === 'en_attente' || e.participant.etat === 'en_cours');
}
