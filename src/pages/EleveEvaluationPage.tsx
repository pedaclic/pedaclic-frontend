/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 3) : PAGE D'ÉVALUATION SURVEILLÉE (élève)
 * ============================================================================
 * Route : /eleve/evaluations/:sessionId   (EleveRoute, SANS <Layout> : plein écran)
 *
 *   en_attente  ──« Commencer »──►  en_cours  ──remise / échéance──►  termine
 *        │                              │
 *        └── créneau fermé / annulée    └── fin forcée (prof) / clôture  ──►  écran de fin
 *
 * Tout est écouté en direct (session + copie de l'élève) : une fin forcée par
 * le professeur verrouille l'écran immédiatement. Le verrouillage RÉEL est
 * fait par les règles Firestore (heure serveur).
 *
 * Placement : src/pages/EleveEvaluationPage.tsx
 * ============================================================================
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useHorlogeServeur } from '../hooks/useHorlogeServeur';
import { useMaParticipation } from '../hooks/useMaParticipation';
import { attendreEnvoi, demarrer, lireSujet, remettre } from '../services/evaluationEleveService';
import { echeanceParticipant, MARGE_HORS_LIGNE_MIN, type MotifFinEleve, type SujetEvaluation } from '../types/evaluationSurveillee.types';
import { SalleAttente } from '../components/evaluation/eleve/SalleAttente';
import { EcranPassage } from '../components/evaluation/eleve/EcranPassage';
import { EcranFin, type MotifEcranFin } from '../components/evaluation/eleve/EcranFin';
import '../styles/EvaluationSurveilleeEleve.css';

/** Message clair à partir d'une erreur Firestore. */
function messageErreur(e: any, contexte: 'demarrage' | 'ecriture'): string {
  const code = e?.code || '';
  if (code === 'permission-denied') {
    return contexte === 'demarrage'
      ? 'L\'évaluation n\'est pas encore ouverte (ou elle est fermée). Réessayez dans quelques secondes.'
      : 'Vos réponses ne sont plus acceptées : le temps est écoulé ou l\'évaluation a été arrêtée.';
  }
  if (code === 'unavailable' || !navigator.onLine) {
    return 'Connexion nécessaire pour commencer. Vérifiez votre réseau puis réessayez.';
  }
  return 'Une erreur est survenue. Réessayez.';
}

const EleveEvaluationPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const enLigne = useOnlineStatus();
  const { maintenant, recaler } = useHorlogeServeur();
  const { session, participant, enAttenteEnvoi, charge, erreur } = useMaParticipation(sessionId, uid);

  // States
  const [sujet, setSujet] = useState<SujetEvaluation | null>(null);
  const [demarrageEnCours, setDemarrageEnCours] = useState(false);
  const [messageDemarrage, setMessageDemarrage] = useState<string | null>(null);
  const [refusEcriture, setRefusEcriture] = useState<string | null>(null);
  const clicDemarrage = useRef<number | null>(null);

  // Effects — sujet chargé à la reprise (rechargement de page pendant l'épreuve)
  useEffect(() => {
    if (!sessionId || sujet || participant?.etat !== 'en_cours') return;
    lireSujet(sessionId).then(setSujet).catch(() => setMessageDemarrage('Impossible de charger le sujet. Vérifiez votre connexion.'));
  }, [sessionId, sujet, participant?.etat]);

  // Effects — recalage de l'horloge sur l'heure serveur du démarrage
  useEffect(() => {
    if (clicDemarrage.current && participant?.demarreLe && !enAttenteEnvoi) {
      recaler(participant.demarreLe.toMillis(), clicDemarrage.current);
      clicDemarrage.current = null;
    }
  }, [participant?.demarreLe, enAttenteEnvoi, recaler]);

  // Effects — fin d'épreuve : on attend l'envoi des dernières réponses
  const fini = participant && ['termine', 'interrompu', 'absent'].includes(participant.etat);
  useEffect(() => {
    if (fini) attendreEnvoi().catch(() => undefined);
  }, [fini]);

  // Handlers
  const commencer = async () => {
    if (!session || !uid) return;
    // Plein écran : doit être demandé PENDANT le clic (geste de l'utilisateur)
    if (session.options.pleinEcran && document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => undefined);
    }
    setDemarrageEnCours(true);
    setMessageDemarrage(null);
    try {
      const s = await lireSujet(session.id);
      setSujet(s);
      clicDemarrage.current = Date.now();
      await demarrer(session, s, uid);
    } catch (e) {
      setMessageDemarrage(messageErreur(e, 'demarrage'));
    } finally {
      setDemarrageEnCours(false);
    }
  };

  const surRefus = useCallback((e: Error) => setRefusEcriture(messageErreur(e, 'ecriture')), []);

  const surRemise = useCallback(
    (motif: MotifFinEleve) => { if (sessionId && uid) remettre(sessionId, uid, motif, surRefus); },
    [sessionId, uid, surRefus]
  );

  /* ═════════════ Rendu selon l'état ═════════════ */
  const cadre = (contenu: React.ReactNode) => <div className="evse-page">{contenu}</div>;

  if (erreur) {
    return cadre(
      <div className="evse-centre">
        <p className="evse-erreur">{erreur}</p>
        <Link to="/eleve/dashboard" className="evse-lien">Retour au tableau de bord</Link>
      </div>
    );
  }
  if (!charge) return cadre(<p className="evse-centre">Chargement…</p>);
  if (!session || !participant) {
    return cadre(
      <div className="evse-centre">
        {/* ★ 19/12/2026 — message distinct : session visible mais place de l'élève absente */}
        <p className="evse-erreur">
          {session
            ? "Cette évaluation n'a pas été préparée correctement. Prévenez votre professeur."
            : 'Évaluation introuvable.'}
        </p>
        <Link to="/eleve/dashboard" className="evse-lien">Retour au tableau de bord</Link>
      </div>
    );
  }

  const nbRepondues = participant.nbRepondues || 0;
  const fin = (motif: MotifEcranFin) =>
    cadre(<EcranFin motif={motif} titre={session.titre} nbRepondues={nbRepondues} nbQuestions={session.nbQuestions} enAttenteEnvoi={enAttenteEnvoi} />);

  // Copie déjà terminée
  if (participant.etat === 'termine') return fin((participant.motifFin as MotifEcranFin) || 'soumission');
  if (participant.etat === 'interrompu') return fin((participant.motifFin as MotifEcranFin) || 'fin_forcee');
  if (participant.etat === 'absent') return fin('absent');
  // Session arrêtée par le professeur ou annulée
  if (session.etat === 'annulee') return fin('annulee');
  if (session.etat === 'cloturee') return fin(participant.etat === 'en_cours' ? 'cloture_globale' : 'ferme');

  // En attente : salle d'attente, ou créneau fermé
  if (participant.etat === 'en_attente') {
    if (maintenant >= session.finLe.toMillis()) return fin('ferme');
    return cadre(
      <SalleAttente
        session={session}
        maintenant={maintenant}
        demarrageEnCours={demarrageEnCours}
        messageDemarrage={messageDemarrage}
        onCommencer={commencer}
      />
    );
  }

  // En cours
  const echeance = echeanceParticipant(session, participant) ?? session.finLe.toMillis();
  // Échéance dépassée depuis plus que la marge hors-ligne : les règles refuseraient toute
  // écriture → écran de fin direct, sans tentative de remise (le serveur finalisera la copie).
  if (maintenant > echeance + MARGE_HORS_LIGNE_MIN * 60_000) return fin('echeance');
  if (!sujet) return cadre(<p className="evse-centre">{messageDemarrage || 'Chargement du sujet…'}</p>);
  return (
    <div className="evse-page evse-page--passage">
      {refusEcriture && <div className="evse-refus" role="alert">{refusEcriture}</div>}
      <EcranPassage
        session={session}
        sujet={sujet}
        participant={participant}
        uid={uid!}
        maintenant={maintenant}
        echeance={echeance}
        enAttenteEnvoi={enAttenteEnvoi}
        enLigne={enLigne}
        onRemettre={surRemise}
        onRefus={surRefus}
      />
    </div>
  );
};

export default EleveEvaluationPage;
