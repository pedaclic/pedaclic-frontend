/**
 * PedaClic — Phase 67 (étape 3) : carte « Évaluation surveillée » du tableau de bord élève
 * N'affiche rien si l'élève n'a aucune évaluation à venir ou en cours.
 * Placement : src/components/evaluation/eleve/CarteEvaluationEnCours.tsx
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMesEvaluations } from '../../../hooks/useMesEvaluations';
import { formaterDuree } from '../../../utils/horlogeServeur';
import '../../../styles/EvaluationSurveilleeEleve.css';

export const CarteEvaluationEnCours: React.FC<{ uid?: string }> = ({ uid }) => {
  const evaluations = useMesEvaluations(uid);
  const [maintenant, setMaintenant] = useState(Date.now());
  useEffect(() => {
    if (evaluations.length === 0) return;
    const t = window.setInterval(() => setMaintenant(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [evaluations.length]);

  if (evaluations.length === 0) return null;

  return (
    <div className="evse-cartes-dashboard">
      {evaluations.map(({ session, participant }) => {
        const debut = session.debutLe.toMillis();
        const ouverte = maintenant >= debut;
        const enCours = participant?.etat === 'en_cours';
        return (
          <section key={session.id} className="evse-carte-dashboard" aria-label={`Évaluation surveillée : ${session.titre}`}>
            <span className="evse-pastille-titre">👁 ÉVALUATION SURVEILLÉE</span>
            <strong className="evse-carte-dashboard-titre">{session.titre}</strong>
            <span className="evse-aide">{session.profNom}{session.disciplineNom ? ` · ${session.disciplineNom}` : ''}</span>
            <span className="evse-carte-dashboard-temps">
              {enCours
                ? 'Épreuve commencée — reprenez-la sans attendre'
                : ouverte
                  ? `Ouverte jusqu'à ${session.finLe.toDate().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                  : `Ouvre dans ${formaterDuree(debut - maintenant)}`}
            </span>
            <Link to={`/eleve/evaluations/${session.id}`} className="evse-btn evse-btn--principal">
              {enCours ? 'Reprendre l\'épreuve' : 'Entrer dans la salle'}
            </Link>
          </section>
        );
      })}
    </div>
  );
};

export default CarteEvaluationEnCours;
