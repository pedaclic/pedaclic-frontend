/**
 * PedaClic — Phase 67 (étape 3) : ÉCRANS DE FIN (maquette « Élève — Fin »)
 * Un écran, plusieurs messages selon le motif. Tant que des réponses attendent
 * le réseau : « Envoi de vos dernières réponses… ne fermez pas l'application ».
 * Placement : src/components/evaluation/eleve/EcranFin.tsx
 */
import React from 'react';
import { Link } from 'react-router-dom';

export type MotifEcranFin =
  | 'soumission' | 'echeance' | 'seuil_sorties'     // posés par l'élève
  | 'fin_forcee' | 'cloture_globale'                 // posés par le professeur
  | 'absent' | 'ferme' | 'annulee';                  // évaluation non passée

interface EcranFinProps {
  motif: MotifEcranFin;
  titre: string;
  nbRepondues: number;
  nbQuestions: number;
  enAttenteEnvoi: boolean;
}

const MESSAGES: Record<MotifEcranFin, { icone: string; titre: string; texte: string }> = {
  soumission:      { icone: '✔', titre: 'Copie remise', texte: 'Vos réponses ont été enregistrées.' },
  echeance:        { icone: '⏱', titre: 'Temps écoulé', texte: 'Vos réponses ont été remises automatiquement.' },
  seuil_sorties:   { icone: '⚠', titre: 'Copie remise automatiquement', texte: 'Le nombre maximal d\'avertissements a été atteint. Vos réponses déjà enregistrées seront corrigées.' },
  fin_forcee:      { icone: '🔒', titre: 'L\'enseignant a mis fin à cette évaluation', texte: 'Vos réponses déjà enregistrées sont conservées et seront corrigées.' },
  cloture_globale: { icone: '🔒', titre: 'L\'enseignant a mis fin à cette évaluation', texte: 'Vos réponses déjà enregistrées sont conservées et seront corrigées.' },
  absent:          { icone: '—', titre: 'Évaluation terminée', texte: 'Vous n\'avez pas commencé cette évaluation.' },
  ferme:           { icone: '—', titre: 'Évaluation fermée', texte: 'Le créneau de cette évaluation est terminé.' },
  annulee:         { icone: '—', titre: 'Évaluation annulée', texte: 'Votre professeur a annulé cette évaluation.' },
};

export const EcranFin: React.FC<EcranFinProps> = ({ motif, titre, nbRepondues, nbQuestions, enAttenteEnvoi }) => {
  const m = MESSAGES[motif];
  const aParticipe = !['absent', 'ferme', 'annulee'].includes(motif);
  return (
    <div className="evse-fin">
      <div className="evse-fin-icone" aria-hidden="true">{m.icone}</div>
      <h1 className="evse-titre">{m.titre}</h1>
      <p>{m.texte}</p>

      {/* Envoi en cours : ne pas fermer l'application */}
      {aParticipe && enAttenteEnvoi && (
        <p className="evse-alerte-envoi" role="status">⏳ Envoi de vos dernières réponses… ne fermez pas l'application.</p>
      )}

      {aParticipe && (
        <section className="evse-carte evse-fin-resume">
          <div><span>Évaluation</span><strong>{titre}</strong></div>
          <div><span>Réponses enregistrées</span><strong>{nbRepondues} / {nbQuestions}</strong></div>
        </section>
      )}
      {aParticipe && (
        <p className="evse-info">Votre note apparaîtra dans « Mon suivi » dès que votre professeur aura terminé la correction (vous serez prévenu).</p>
      )}

      <div className="evse-espace" />
      <Link to="/eleve/dashboard" className="evse-btn evse-btn--principal evse-btn--large">Retour au tableau de bord</Link>
    </div>
  );
};

export default EcranFin;
