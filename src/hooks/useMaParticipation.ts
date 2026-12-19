/**
 * PedaClic — Phase 67 (étape 3) : écoute en direct de la session et de MA copie
 * Placement : src/hooks/useMaParticipation.ts
 */
import { useEffect, useState } from 'react';
import { ecouterParticipation, ecouterSession } from '../services/evaluationEleveService';
import type { ParticipantEvaluation, SessionEvaluation } from '../types/evaluationSurveillee.types';

export function useMaParticipation(sid: string | undefined, uid: string | undefined) {
  const [session, setSession] = useState<SessionEvaluation | null>(null);
  const [participant, setParticipant] = useState<ParticipantEvaluation | null>(null);
  const [enAttenteEnvoi, setEnAttenteEnvoi] = useState(false);
  const [chargeSession, setChargeSession] = useState(false);
  const [chargeParticipant, setChargeParticipant] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (!sid || !uid) return;
    const arret1 = ecouterSession(
      sid,
      (s) => { setSession(s); setChargeSession(true); },
      () => { setErreur('Évaluation introuvable ou non accessible.'); setChargeSession(true); }
    );
    const arret2 = ecouterParticipation(
      sid,
      uid,
      (e) => { setParticipant(e.participant); setEnAttenteEnvoi(e.enAttenteEnvoi); setChargeParticipant(true); },
      () => { setErreur('Vous ne figurez pas parmi les participants de cette évaluation.'); setChargeParticipant(true); }
    );
    return () => { arret1(); arret2(); };
  }, [sid, uid]);

  return { session, participant, enAttenteEnvoi, charge: chargeSession && chargeParticipant, erreur };
}
