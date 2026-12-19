/**
 * PedaClic — Phase 67 (étape 3) : SALLE D'ATTENTE (maquette « Élève — Salle d'attente »)
 * Compte à rebours à l'heure serveur, consignes, bouton « Commencer ».
 * Placement : src/components/evaluation/eleve/SalleAttente.tsx
 */
import React from 'react';
import { Link } from 'react-router-dom';
import type { SessionEvaluation } from '../../../types/evaluationSurveillee.types';
import { formaterDuree } from '../../../utils/horlogeServeur';

interface SalleAttenteProps {
  session: SessionEvaluation;
  maintenant: number;
  demarrageEnCours: boolean;
  messageDemarrage: string | null;
  onCommencer: () => void;
}

const heure = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export const SalleAttente: React.FC<SalleAttenteProps> = ({ session, maintenant, demarrageEnCours, messageDemarrage, onCommencer }) => {
  const debut = session.debutLe.toMillis();
  const fin = session.finLe.toMillis();
  const ouverte = maintenant >= debut;
  const seuil = session.options.seuilSorties;

  return (
    <div className="evse-attente">
      {/* ===== Titre ===== */}
      <div>
        <span className="evse-pastille-titre">ÉVALUATION SURVEILLÉE</span>
        <h1 className="evse-titre">{session.titre}</h1>
        <p className="evse-sous-titre">
          {session.profNom}{session.disciplineNom ? ` · ${session.disciplineNom}` : ''} · {session.nbQuestions} questions
          {session.dureeMinutes ? ` · ${session.dureeMinutes} minutes` : ''}
        </p>
      </div>

      {/* ===== Compte à rebours ===== */}
      <section className="evse-carte evse-compte">
        {ouverte ? (
          <>
            <div className="evse-aide">L'évaluation est ouverte jusqu'à</div>
            <div className="evse-compte-valeur">{heure(fin)}</div>
          </>
        ) : (
          <>
            <div className="evse-aide">Ouverture dans</div>
            <div className="evse-compte-valeur" role="timer">{formaterDuree(debut - maintenant)}</div>
          </>
        )}
        <div className="evse-aide">Créneau : {heure(debut)} – {heure(fin)} (heure du serveur)</div>
      </section>

      {/* ===== Consignes ===== */}
      <section className="evse-carte">
        <h2 className="evse-titre-section">Avant de commencer</h2>
        <ul className="evse-consignes">
          <li>
            Restez sur cette page. Quitter l'application est <strong>signalé à votre professeur</strong>
            {seuil > 0 ? ` (${seuil} avertissements au maximum, puis votre copie est remise).` : '.'}
          </li>
          <li>Vos réponses sont <strong>enregistrées à chaque clic</strong>, même si le réseau coupe.</li>
          <li>
            {session.dureeMinutes
              ? `Le chronomètre de ${session.dureeMinutes} minutes démarre quand vous appuyez sur « Commencer ».`
              : `L'épreuve se termine à ${heure(fin)}.`}
          </li>
          <li>Une seule participation est possible.</li>
          {session.options.pleinEcran && <li>L'épreuve s'affiche en plein écran si votre appareil le permet.</li>}
        </ul>
      </section>

      {messageDemarrage && <p className="evse-erreur" role="alert">{messageDemarrage}</p>}

      <div className="evse-espace" />
      <button
        type="button"
        className="evse-btn evse-btn--principal evse-btn--large"
        disabled={!ouverte || demarrageEnCours}
        onClick={onCommencer}
      >
        {demarrageEnCours ? 'Démarrage…' : ouverte ? 'Commencer' : `Commencer (à ${heure(debut)})`}
      </button>
      <Link to="/eleve/dashboard" className="evse-lien">Retour au tableau de bord</Link>
    </div>
  );
};

export default SalleAttente;
