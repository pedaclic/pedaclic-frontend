/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 2) : MES ÉVALUATIONS SURVEILLÉES
 * ============================================================================
 * Route : /prof/evaluations
 * Liste des évaluations du professeur, regroupées : en cours / à venir /
 * terminées / annulées. Une évaluation à venir peut être annulée.
 * « Copies et notes » (étape 6) ; la salle de contrôle (suivi en direct) arrive à l'étape 5.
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
  cloturerEvaluation,
  listerEvaluationsProf,
  phaseSession,
} from '../services/evaluationSurveilleeService';
import type { PhaseSession, SessionEvaluation } from '../types/evaluationSurveillee.types';
import { evaluationsSurveilleesVisibles } from '../config/phase67';
import { lancerCorrection } from '../services/evaluationCopiesService';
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
  const [aCloturer, setACloturer] = useState<string | null>(null);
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

  // ★ 19/12/2026 — Clôture immédiate d'une évaluation ouverte (en attendant la salle de contrôle)
  const confirmerCloture = async (id: string) => {
    try {
      await cloturerEvaluation(id, 'manuelle');
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, etat: 'cloturee' } : s)));
      toast.success('Évaluation clôturée : elle n\'est plus proposée aux élèves.');
      // ★ Étape 6 — correction immédiate (sinon le serveur la fait dans les 5 minutes)
      lancerCorrection(id).catch((e) => console.warn('[évaluation] correction différée :', e));
    } catch {
      toast.error('Clôture impossible. Réessayez.');
    } finally {
      setACloturer(null);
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
        Pour programmer une évaluation, ouvrez « Mes quiz » et cliquez sur le bouton « Évaluation surveillée » d'un quiz avancé.
      </p>

      {sessions.length === 0 && (
        <section className="evs-carte"><p>Aucune évaluation pour le moment.</p></section>
      )}

      {/* ===== Groupes par phase ===== */}
      {GROUPES.filter((g) => parPhase[g.phase].length > 0).map((g) => (
        <section key={g.phase} className="evs-groupe-liste">
          <h2 className="evs-section">{g.titre} <span className="evs-discret">({parPhase[g.phase].length})</span></h2>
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

                  {/* Actions : annulation possible avant l'ouverture */}
                  {phase === 'a_venir' && (
                    <div className="evs-carte-actions">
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
                  {/* Actions : clôture immédiate pendant l'ouverture */}
                  {phase === 'en_cours' && (
                    <div className="evs-carte-actions">
                      {aCloturer === s.id ? (
                        <>
                          <span>Clôturer maintenant ? Les élèves ne pourront plus entrer.</span>
                          <button type="button" className="evs-btn evs-btn--danger" onClick={() => confirmerCloture(s.id)}>Oui, clôturer</button>
                          <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => setACloturer(null)}>Non</button>
                        </>
                      ) : (
                        <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => setACloturer(s.id)}>Clôturer maintenant</button>
                      )}
                    </div>
                  )}
                  {/* ★ Étape 6 — copies, notes et revue des réponses écrites */}
                  {(phase === 'en_cours' || phase === 'terminee') && (
                    <div className="evs-carte-actions">
                      <Link className="evs-btn evs-btn--principal" to={`/prof/evaluations/${s.id}/copies`}>
                        Copies et notes
                      </Link>
                      {s.correction?.etat === 'terminee' && <span className="evs-aide">Correction terminée</span>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};

export default ProfEvaluationsPage;
