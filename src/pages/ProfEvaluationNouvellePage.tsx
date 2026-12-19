/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 2) : NOUVELLE ÉVALUATION SURVEILLÉE
 * ============================================================================
 * Route : /prof/evaluations/nouvelle?quiz=avance:<quizId>
 * Maquette : « Enseignant — Configuration de l'évaluation »
 *
 * ① Participants (classes entières + élèves précis)
 * ② Créneau (ouverture / fermeture + durée par élève facultative)
 * ③ Surveillance (seuil d'avertissements, mélanges, plein écran, collage…)
 *
 * Le sujet SANS corrigé est fabriqué dans ce navigateur (construireSujet) ;
 * voir evaluationSurveilleeService.creerEvaluation().
 *
 * Placement : src/pages/ProfEvaluationNouvellePage.tsx
 * ============================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Info } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { getQuizAvance, updateQuizAvance } from '../services/quizAdvancedService';
import {
  chargerClassesEtEleves,
  calculerElevesCibles,
  creerEvaluation,
  type ClasseAvecEleves,
} from '../services/evaluationSurveilleeService';
import { construireSujet } from '../utils/sujetSansCorrige';
import { SEUIL_SORTIES_DEFAUT } from '../types/evaluationSurveillee.types';
import { evaluationsSurveilleesVisibles, peutProgrammerEvaluation } from '../config/phase67';
import { SelecteurParticipants } from '../components/evaluation/prof/SelecteurParticipants';
import type { QuizAvance } from '../types/quiz-advanced';
import '../styles/EvaluationSurveillee.css';

/* ── Outils de dates pour <input type="datetime-local"> (heure locale) ── */
const versChampDate = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** Prochaine heure pleine (ouverture proposée par défaut). */
const prochaineHeure = (): Date => {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
};

const ProfEvaluationNouvellePage: React.FC = () => {
  const { currentUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  // Référence du quiz : "avance:<id>" (format PedaClic "<nature>:<id>")
  const quizRef = params.get('quiz') || '';
  const quizId = quizRef.startsWith('avance:') ? quizRef.slice('avance:'.length) : '';

  // States — chargement
  const [quiz, setQuiz] = useState<QuizAvance | null>(null);
  const [classes, setClasses] = useState<ClasseAvecEleves[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // States — formulaire
  const debutParDefaut = useMemo(prochaineHeure, []);
  const [titre, setTitre] = useState('');
  const [groupeIds, setGroupeIds] = useState<string[]>([]);
  const [individuels, setIndividuels] = useState<string[]>([]);
  const [debut, setDebut] = useState(versChampDate(debutParDefaut));
  const [fin, setFin] = useState(versChampDate(new Date(debutParDefaut.getTime() + 2 * 3_600_000)));
  const [dureeActive, setDureeActive] = useState(true);
  const [duree, setDuree] = useState('30');
  const [seuilActif, setSeuilActif] = useState(true);
  const [seuil, setSeuil] = useState(String(SEUIL_SORTIES_DEFAUT));
  const [melangerQuestions, setMelangerQuestions] = useState(true);
  const [melangerOptions, setMelangerOptions] = useState(true);
  const [pleinEcran, setPleinEcran] = useState(false);
  const [collageAutorise, setCollageAutorise] = useState(false);
  const [afficherCorrection, setAfficherCorrection] = useState(true);
  const [notifierEleves, setNotifierEleves] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [brouillonEnCours, setBrouillonEnCours] = useState(false);

  // Effects — chargement du quiz et des classes
  useEffect(() => {
    if (!currentUser?.uid) return;
    const charger = async () => {
      try {
        setLoading(true);
        if (!quizId) throw new Error('Aucun quiz avancé indiqué.');
        const [q, cl] = await Promise.all([getQuizAvance(quizId), chargerClassesEtEleves(currentUser.uid, currentUser.role === 'admin')]);
        if (!q) throw new Error('Quiz introuvable.');
        if (q.auteurId !== currentUser.uid && currentUser.role !== 'admin')
          throw new Error('Vous ne pouvez utiliser que vos propres quiz.');
        setQuiz(q);
        setClasses(cl);
        setTitre(q.titre || '');
        setMelangerQuestions(q.melangerQuestions ?? true);
        setMelangerOptions(q.melangerOptions ?? true);
        if (q.duree > 0) setDuree(String(q.duree));
      } catch (err: any) {
        setError(err?.message || 'Chargement impossible.');
      } finally {
        setLoading(false);
      }
    };
    charger();
  }, [currentUser?.uid, currentUser?.role, quizId]);

  // Données dérivées : aperçu du sujet (questions retenues / exclues)
  const apercu = useMemo(() => (quiz ? construireSujet(quiz) : null), [quiz]);
  const nbCibles = useMemo(
    () => calculerElevesCibles(classes, groupeIds, individuels).length,
    [classes, groupeIds, individuels]
  );

  // Handlers
  const repasserEnBrouillon = async () => {
    if (!quiz) return;
    try {
      setBrouillonEnCours(true);
      await updateQuizAvance(quiz.id, {}, { asDraft: true });
      setQuiz({ ...quiz, status: 'draft' });
      toast.success('Le quiz est repassé en brouillon : ses réponses ne sont plus lisibles par les élèves.');
    } catch (err: any) {
      toast.error(err?.message || 'Impossible de modifier le quiz.');
    } finally {
      setBrouillonEnCours(false);
    }
  };

  const programmer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quiz || !currentUser) return;
    try {
      setEnvoi(true);
      const id = await creerEvaluation({
        quiz,
        profId: currentUser.uid,
        profNom: currentUser.displayName || 'Professeur',
        titre,
        groupeIds,
        eleveIdsIndividuels: individuels,
        classes,
        debut: new Date(debut),
        fin: new Date(fin),
        dureeMinutes: dureeActive ? parseInt(duree, 10) : null,
        options: {
          melangerQuestions,
          melangerOptions,
          pleinEcran,
          collageAutorise,
          seuilSorties: seuilActif ? Math.max(1, parseInt(seuil, 10) || SEUIL_SORTIES_DEFAUT) : 0,
          afficherCorrectionApresCloture: afficherCorrection,
          notifierEleves,
        },
      });
      toast.success('Évaluation programmée.');
      navigate('/prof/evaluations', { state: { nouvelle: id } });
    } catch (err: any) {
      toast.error(err?.message || 'Création impossible.');
    } finally {
      setEnvoi(false);
    }
  };

  // Render states
  if (!evaluationsSurveilleesVisibles(currentUser?.role, currentUser?.email)) {
    return <div className="evs-page"><p>Cette fonction n'est pas encore disponible.</p></div>;
  }
  // ★ Ouverture 19/12/2026 — programmation réservée aux professeurs Premium actifs
  if (!peutProgrammerEvaluation(currentUser?.role, currentUser?.email, currentUser?.isPremium)) {
    return (
      <div className="evs-page">
        <p>La programmation d'évaluations surveillées est réservée aux professeurs Premium.</p>
        <Link to="/premium" className="evs-btn evs-btn--principal">Découvrir Premium</Link>
      </div>
    );
  }
  if (loading) return <div className="evs-page"><p>Chargement…</p></div>;
  if (error || !quiz || !apercu) {
    return (
      <div className="evs-page">
        <p className="evs-erreur">Erreur : {error}</p>
        <Link to="/prof/quiz">← Retour à mes quiz</Link>
      </div>
    );
  }

  return (
    <div className="evs-page">
      {/* ===== En-tête ===== */}
      <div className="evs-entete-ligne">
        <Link to="/prof/quiz" className="evs-retour">← Retour à mes quiz</Link>
        <Link to="/prof/evaluations" className="evs-retour">Mes évaluations surveillées</Link>
      </div>
      <h1 className="evs-titre-page">Nouvelle évaluation surveillée</h1>

      <form onSubmit={programmer} noValidate>
        {/* ===== Carte du quiz + alertes ===== */}
        <section className="evs-carte">
          <div className="evs-quiz-ligne">
            <strong className="evs-quiz-titre">{quiz.titre}</strong>
            <span className="evs-discret">
              Quiz avancé · {apercu.questions.length} question{apercu.questions.length > 1 ? 's' : ''} · {apercu.pointsMax} points
              {quiz.disciplineNom ? ` · ${quiz.disciplineNom}` : ''}
            </span>
          </div>

          {/* Alerte : quiz publié → corrigé lisible par les élèves */}
          {quiz.status !== 'draft' && (
            <div className="evs-alerte evs-alerte--attention" role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>
                Ce quiz est publié : ses réponses restent lisibles par les élèves qui y ont accès.
                Repassez-le en brouillon pour cette évaluation.
              </span>
              <button type="button" className="evs-btn evs-btn--attention" onClick={repasserEnBrouillon} disabled={brouillonEnCours}>
                {brouillonEnCours ? 'Modification…' : 'Repasser en brouillon'}
              </button>
            </div>
          )}

          {/* Information : questions retirées (enregistrement vocal) */}
          {apercu.exclues.length > 0 && (
            <div className="evs-alerte evs-alerte--info">
              <Info size={18} aria-hidden="true" />
              <span>
                {apercu.exclues.length} question{apercu.exclues.length > 1 ? 's' : ''} « enregistrement vocal »
                {apercu.exclues.length > 1 ? ' seront retirées' : ' sera retirée'} de l'épreuve.
              </span>
            </div>
          )}
          {apercu.questions.length === 0 && (
            <p className="evs-erreur">Ce quiz ne contient aucune question utilisable en évaluation surveillée.</p>
          )}

          <label className="evs-champ">
            Titre affiché aux élèves
            <input value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={120} required />
          </label>
        </section>

        <div className="evs-grille">
          {/* ===== ① Participants ===== */}
          <section className="evs-carte">
            <h2 className="evs-section">① Participants</h2>
            <SelecteurParticipants
              classes={classes}
              groupeIds={groupeIds}
              eleveIdsIndividuels={individuels}
              onChangeGroupes={setGroupeIds}
              onChangeIndividuels={setIndividuels}
            />
          </section>

          <div className="evs-colonne">
            {/* ===== ② Créneau ===== */}
            <section className="evs-carte">
              <h2 className="evs-section">② Créneau</h2>
              <div className="evs-deux-champs">
                <label className="evs-champ">
                  Ouverture
                  <input type="datetime-local" value={debut} onChange={(e) => setDebut(e.target.value)} required />
                </label>
                <label className="evs-champ">
                  Fermeture
                  <input type="datetime-local" value={fin} onChange={(e) => setFin(e.target.value)} required />
                </label>
              </div>
              <div className="evs-case">
                <input id="evs-duree-active" type="checkbox" checked={dureeActive} onChange={(e) => setDureeActive(e.target.checked)} />
                <label htmlFor="evs-duree-active">Durée limitée par élève :</label>
                <input
                  className="evs-nombre"
                  type="number" min={1} max={600}
                  aria-label="Durée en minutes"
                  value={duree}
                  disabled={!dureeActive}
                  onChange={(e) => setDuree(e.target.value)}
                />
                <span>min après « Commencer »</span>
              </div>
              <p className="evs-aide">L'épreuve s'arrête au plus tard à la fermeture du créneau, à l'heure du serveur.</p>
            </section>

            {/* ===== ③ Surveillance ===== */}
            <section className="evs-carte">
              <h2 className="evs-section">③ Surveillance</h2>
              <fieldset className="evs-groupe">
                <legend>Sorties de fenêtre</legend>
                <div className="evs-case">
                  <input id="evs-seuil-oui" type="radio" name="seuil" checked={seuilActif} onChange={() => setSeuilActif(true)} />
                  <label htmlFor="evs-seuil-oui">Remise automatique au</label>
                  <input
                    className="evs-nombre"
                    type="number" min={1} max={20}
                    aria-label="Nombre d'avertissements"
                    value={seuil}
                    disabled={!seuilActif}
                    onChange={(e) => setSeuil(e.target.value)}
                  />
                  <span>e avertissement</span>
                </div>
                <label className="evs-case">
                  <input type="radio" name="seuil" checked={!seuilActif} onChange={() => setSeuilActif(false)} />
                  <span>Avertissements illimités (journal seulement)</span>
                </label>
              </fieldset>
              <hr className="evs-separateur" />
              <label className="evs-case"><input type="checkbox" checked={melangerQuestions} onChange={(e) => setMelangerQuestions(e.target.checked)} /><span>Mélanger l'ordre des questions</span></label>
              <label className="evs-case"><input type="checkbox" checked={melangerOptions} onChange={(e) => setMelangerOptions(e.target.checked)} /><span>Mélanger l'ordre des choix</span></label>
              <label className="evs-case"><input type="checkbox" checked={pleinEcran} onChange={(e) => setPleinEcran(e.target.checked)} /><span>Demander le plein écran <span className="evs-discret">(ignoré si le téléphone ne le permet pas)</span></span></label>
              <label className="evs-case"><input type="checkbox" checked={collageAutorise} onChange={(e) => setCollageAutorise(e.target.checked)} /><span>Autoriser le collage dans les réponses longues</span></label>
              <label className="evs-case"><input type="checkbox" checked={afficherCorrection} onChange={(e) => setAfficherCorrection(e.target.checked)} /><span>Montrer la correction aux élèves après la clôture</span></label>
              <label className="evs-case"><input type="checkbox" checked={notifierEleves} onChange={(e) => setNotifierEleves(e.target.checked)} /><span>Prévenir les élèves par notification</span></label>
              <p className="evs-alerte evs-alerte--douce">
                Ces protections sont dissuasives : elles signalent les écarts à l'enseignant, elles ne peuvent pas tout empêcher.
              </p>
            </section>
          </div>
        </div>

        {/* ===== Actions ===== */}
        {/* Barre d'actions toujours visible en bas de l'écran (position: sticky) */}
        <div className="evs-actions">
          <span className="evs-actions-resume" aria-live="polite">
            <strong>{nbCibles} élève{nbCibles > 1 ? 's' : ''}</strong> ciblé{nbCibles > 1 ? 's' : ''}
          </span>
          <Link to="/prof/quiz" className="evs-btn evs-btn--secondaire">Annuler</Link>
          <button
            type="submit"
            className="evs-btn evs-btn--principal"
            disabled={envoi || nbCibles === 0 || apercu.questions.length === 0}
          >
            {envoi ? 'Programmation…' : 'Programmer l\'évaluation'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ProfEvaluationNouvellePage;
