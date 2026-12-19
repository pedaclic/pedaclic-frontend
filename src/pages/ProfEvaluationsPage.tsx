/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 2) : MES ÉVALUATIONS SURVEILLÉES
 * ============================================================================
 * Route : /prof/evaluations
 * Liste des évaluations du professeur, regroupées : en cours / à venir /
 * terminées / annulées. Une évaluation à venir peut être annulée.
 * « Salle de contrôle » (étape 5, suivi en direct) et « Copies et notes » (étape 6).
 * Les évaluations annulées sont repliées.
 *
 * Placement : src/pages/ProfEvaluationsPage.tsx
 * ============================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  annulerEvaluation,
  listerEvaluationsProf,
  phaseSession,
} from '../services/evaluationSurveilleeService';
import type { PhaseSession, SessionEvaluation } from '../types/evaluationSurveillee.types';
import { evaluationsSurveilleesVisibles, peutProgrammerEvaluation } from '../config/phase67';
import '../styles/EvaluationSurveillee.css';

/* Libellés et ordre d'affichage des groupes */
const GROUPES: { phase: PhaseSession; titre: string }[] = [
  { phase: 'en_cours', titre: 'En cours' },
  { phase: 'a_venir', titre: 'À venir' },
  { phase: 'terminee', titre: 'Terminées' },
  { phase: 'annulee', titre: 'Annulées' },
];
const LIBELLE_PHASE: Record<PhaseSession, string> = {
  en_cours: 'En cours',
  a_venir: 'À venir',
  terminee: 'Terminée',
  annulee: 'Annulée',
};

/** « jeu. 18 déc. 2026, 08:00 » */
const formaterDate = (ms: number) =>
  new Date(ms).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const ProfEvaluationsPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { toast } = useToast();

  // States
  const [sessions, setSessions] = useState<SessionEvaluation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aAnnuler, setAAnnuler] = useState<string | null>(null);
  const [maintenant, setMaintenant] = useState(Date.now());

  // Effects — chargement, puis rafraîchissement de la phase chaque minute
  useEffect(() => {
    if (!currentUser?.uid) return;
    listerEvaluationsProf(currentUser.uid)
      .then(setSessions)
      .catch((err) => setError(err?.message || 'Chargement impossible.'))
      .finally(() => setLoading(false));
  }, [currentUser?.uid]);

  useEffect(() => {
    const t = window.setInterval(() => setMaintenant(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const parPhase = useMemo(() => {
    const r: Record<PhaseSession, SessionEvaluation[]> = { en_cours: [], a_venir: [], terminee: [], annulee: [] };
    sessions.forEach((s) => r[phaseSession(s, maintenant)].push(s));
    r.a_venir.sort((a, b) => a.debutLe.toMillis() - b.debutLe.toMillis()); // la plus proche d'abord
    return r;
  }, [sessions, maintenant]);

  // Handlers
  const confirmerAnnulation = async (id: string) => {
    try {
      await annulerEvaluation(id);
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, etat: 'annulee' } : s)));
      toast.success('Évaluation annulée.');
    } catch (err: any) {
      toast.error('Annulation impossible : l\'évaluation est peut-être déjà ouverte.');
    } finally {
      setAAnnuler(null);
    }
  };

  // Render states
  if (!evaluationsSurveilleesVisibles(currentUser?.role, currentUser?.email)) {
    return <div className="evs-page"><p>Cette fonction n'est pas encore disponible.</p></div>;
  }
  if (loading) return <div className="evs-page"><p>Chargement…</p></div>;
  if (error) return <div className="evs-page"><p className="evs-erreur">Erreur : {error}</p></div>;

  return (
    <div className="evs-page">
      {/* ===== En-tête ===== */}
      <div className="evs-entete-ligne">
        <Link to="/prof/quiz" className="evs-retour">← Mes quiz</Link>
      </div>
      <h1 className="evs-titre-page">Évaluations surveillées</h1>
      <p className="evs-aide">
        {peutProgrammerEvaluation(currentUser?.role, currentUser?.email, currentUser?.isPremium)
          ? 'Pour programmer une évaluation, ouvrez « Mes quiz » et cliquez sur le bouton « Évaluation surveillée » d\'un quiz avancé.'
          : <>La programmation d'évaluations surveillées est réservée aux professeurs Premium (<Link to="/premium">découvrir Premium</Link>). Vos évaluations passées restent consultables ici.</>}
      </p>

      {sessions.length === 0 && (
        <section className="evs-carte"><p>Aucune évaluation pour le moment.</p></section>
      )}

      {/* ===== Groupes par phase ===== */}
      {/* ★ Étape 5 — les annulées sont repliées (cliquer sur le titre pour les voir) */}
      {GROUPES.filter((g) => parPhase[g.phase].length > 0).map((g) => {
        const liste = (
          <ul className="evs-cartes">
            {parPhase[g.phase].map((s) => {
              const phase = phaseSession(s, maintenant);
              return (
                <li key={s.id} className="evs-carte evs-carte-session">
                  <div className="evs-carte-haut">
                    <span className={`evs-badge evs-badge--${phase}`}>{LIBELLE_PHASE[phase]}</span>
                    <strong className="evs-carte-titre">{s.titre}</strong>
                  </div>
                  <div className="evs-discret">
                    {formaterDate(s.debutLe.toMillis())} → {formaterDate(s.finLe.toMillis())}
                    {s.dureeMinutes ? ` · ${s.dureeMinutes} min par élève` : ''}
                  </div>
                  <div className="evs-discret">
                    {s.eleveIds.length} élève{s.eleveIds.length > 1 ? 's' : ''} · {s.nbQuestions} questions · {s.pointsMax} points
                    {Object.values(s.groupeNoms || {}).length > 0 ? ` · ${Object.values(s.groupeNoms).join(', ')}` : ''}
                  </div>

                  {/* ★ Étape 5 — actions selon la phase (l'arrêt pour tous est dans la salle de contrôle) */}
                  {phase === 'a_venir' && (
                    <div className="evs-carte-actions">
                      <Link className="evs-btn evs-btn--principal" to={`/prof/evaluations/${s.id}`}>Salle de contrôle</Link>
                      {aAnnuler === s.id ? (
                        <>
                          <span>Annuler cette évaluation ?</span>
                          <button type="button" className="evs-btn evs-btn--danger" onClick={() => confirmerAnnulation(s.id)}>Oui, annuler</button>
                          <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => setAAnnuler(null)}>Non</button>
                        </>
                      ) : (
                        <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => setAAnnuler(s.id)}>Annuler l'évaluation</button>
                      )}
                    </div>
                  )}
                  {phase === 'en_cours' && (
                    <div className="evs-carte-actions">
                      <Link className="evs-btn evs-btn--principal" to={`/prof/evaluations/${s.id}`}>Salle de contrôle</Link>
                      <Link className="evs-btn evs-btn--secondaire" to={`/prof/evaluations/${s.id}/copies`}>Copies et notes</Link>
                    </div>
                  )}
                  {/* ★ Étape 6 — copies, notes et revue des réponses écrites */}
                  {phase === 'terminee' && (
                    <div className="evs-carte-actions">
                      <Link className="evs-btn evs-btn--principal" to={`/prof/evaluations/${s.id}/copies`}>Copies et notes</Link>
                      <Link className="evs-btn evs-btn--secondaire" to={`/prof/evaluations/${s.id}`}>Déroulement</Link>
                      {s.correction?.etat === 'terminee' && <span className="evs-aide">Correction terminée</span>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        );
        return g.phase === 'annulee' ? (
          <details key={g.phase} className="evs-groupe-liste evs-groupe-replie">
            <summary className="evs-section">{g.titre} <span className="evs-discret">({parPhase[g.phase].length})</span></summary>
            {liste}
          </details>
        ) : (
          <section key={g.phase} className="evs-groupe-liste">
            <h2 className="evs-section">{g.titre} <span className="evs-discret">({parPhase[g.phase].length})</span></h2>
            {liste}
          </section>
        );
      })}
    </div>
  );
};

export default ProfEvaluationsPage;
