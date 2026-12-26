/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 6) : UNE COPIE — lecture, revue, validation
 * ============================================================================
 * Route : /prof/evaluations/:sessionId/copies/:eleveId
 * • Chaque question : réponse de l'élève en clair, corrigé, points obtenus.
 * • Revue du correcteur : points modifiables sur toutes les questions ;
 *   commentaire sur les réponses écrites (courtes, textes à compléter, essais).
 * • « Enregistrer » garde la copie en brouillon (l'élève ne voit rien) ;
 *   « Valider la copie » rend la note définitive et prévient l'élève.
 * • Journal de surveillance (sorties, collages, reconnexions).
 * Les notes sont écrites par le SERVEUR (route /revue), jamais par le navigateur.
 *
 * Placement : src/pages/ProfEvaluationCopiePage.tsx
 * ============================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  ecouterParticipants,
  ecouterResultat,
  ecouterSession,
  enregistrerRevue,
  lireEvenements,
  lireQuizSource,
  lireSujetProf,
} from '../services/evaluationCopiesService';
import ReponseEnClair from '../components/evaluation/prof/ReponseEnClair';
import { libelleEtatEleve, LIBELLE_CORRECTION, noteFr } from './ProfEvaluationCopiesPage';
import { htmlRiche } from '../utils/htmlSur';
import { TYPE_QUESTION_LABELS, type QuestionAvancee, type QuizAvance } from '../types/quiz-advanced';
import type {
  EvenementSurveillance,
  ParticipantEvaluation,
  QuestionSujet,
  ResultatCopie,
  RevueQuestions,
  SessionEvaluation,
} from '../types/evaluationSurveillee.types';
import { evaluationsSurveilleesVisibles } from '../config/phase67';
import '../styles/EvaluationSurveillee.css';

/** Questions dont la réponse est écrite par l'élève : commentaire proposé. */
const TYPES_ECRITS = ['reponse_courte', 'texte_a_completer', 'essai'];

const LIBELLE_EVENEMENT: Record<string, string> = {
  onglet_cache: "A quitté l'onglet ou l'application",
  perte_focus: 'A quitté la fenêtre',
  sortie_plein_ecran: 'Est sorti du plein écran',
  collage: 'A tenté de coller du texte',
  reconnexion: 'Reconnexion après une coupure',
};

/** Saisie du correcteur pour une question (texte brut des champs). */
/** ★ Phase 69 — QCM justifié : `points` = note du CHOIX, `justif` = note de l'explication. */
interface Saisie { points: string; commentaire: string; justif?: string }

const nombre = (v?: string) => Number((v ?? '').trim().replace(',', '.'));

const heure = (t?: { toMillis?: () => number } | null) =>
  t?.toMillis ? new Date(t.toMillis()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
const duree = (s: number) => `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;

const ProfEvaluationCopiePage: React.FC = () => {
  const { sessionId = '', eleveId = '' } = useParams<{ sessionId: string; eleveId: string }>();
  const { currentUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  // State
  const [session, setSession] = useState<SessionEvaluation | null>(null);
  const [quiz, setQuiz] = useState<QuizAvance | null>(null);
  const [sujet, setSujet] = useState<QuestionSujet[]>([]);
  const [resultat, setResultat] = useState<ResultatCopie | null | undefined>(undefined);
  const [participants, setParticipants] = useState<ParticipantEvaluation[]>([]);
  const [evenements, setEvenements] = useState<EvenementSurveillance[]>([]);
  const [saisie, setSaisie] = useState<Record<string, Saisie>>({});
  const [modifie, setModifie] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  // Effects — session (en direct), puis quiz source et sujet (une fois)
  useEffect(() => {
    return ecouterSession(sessionId, setSession, (e) => setErreur(e.message || 'Lecture impossible.'));
  }, [sessionId]);

  const quizId = session?.quizId;
  useEffect(() => {
    if (!quizId) return;
    let actif = true;
    Promise.all([lireQuizSource(quizId), lireSujetProf(sessionId).catch(() => [])]).then(([q, sj]) => {
      if (!actif) return;
      setQuiz(q);
      setSujet(sj);
    });
    return () => { actif = false; };
  }, [quizId, sessionId]);

  // Effects — résultat et liste des copies, en direct ; journal de l'élève
  useEffect(() => {
    const surErreur = (e: Error) => setErreur(e.message || 'Lecture impossible.');
    const a = ecouterResultat(sessionId, eleveId, setResultat, surErreur);
    const b = ecouterParticipants(sessionId, setParticipants, surErreur);
    lireEvenements(sessionId, eleveId).then(setEvenements).catch(() => setEvenements([]));
    setModifie(false);
    return () => { a(); b(); };
  }, [sessionId, eleveId]);

  // Saisie initialisée depuis le résultat (sans écraser une saisie en cours)
  useEffect(() => {
    if (!resultat || modifie) return;
    const init: Record<string, Saisie> = {};
    resultat.detailsParQuestion.forEach((d) => {
      init[d.questionId] = d.justification
        ? {
            points: String(d.justification.pointsChoix),
            justif: d.justification.pointsJustification === null ? '' : String(d.justification.pointsJustification),
            commentaire: d.commentaireProf || '',
          }
        : { points: String(d.pointsObtenus), commentaire: d.commentaireProf || '' };
    });
    setSaisie(init);
  }, [resultat, modifie]);

  // Données dérivées
  const questionParId = useMemo(() => new Map((quiz?.questions || []).map((q) => [q.id, q as QuestionAvancee])), [quiz]);
  const sujetParId = useMemo(() => new Map(sujet.map((q) => [q.id, q])), [sujet]);
  const reponseParId = useMemo(() => new Map((resultat?.reponses || []).map((r) => [r.questionId, r])), [resultat]);
  const participant = participants.find((p) => p.eleveId === eleveId);
  const copies = participants.filter((p) => p.correction?.resultatId);
  const rang = copies.findIndex((p) => p.eleveId === eleveId);

  /** Total recalculé en direct d'après la saisie. */
  const totalSaisi = useMemo(() => {
    if (!resultat) return null;
    let score = 0;
    for (const d of resultat.detailsParQuestion) {
      const v = Number((saisie[d.questionId]?.points ?? '').replace(',', '.'));
      if (d.justification) {
        // ★ Phase 69 — choix + justification (vide = pas encore notée, compte 0)
        const j = nombre(saisie[d.questionId]?.justif);
        score += (Number.isFinite(v) ? v : d.justification.pointsChoix) + (Number.isFinite(j) ? j : 0);
        continue;
      }
      score += Number.isFinite(v) ? v : d.pointsObtenus;
    }
    return resultat.scoreMax > 0 ? Math.round((score / resultat.scoreMax) * 2000) / 100 : 0;
  }, [resultat, saisie]);

  // Handlers
  const changer = (qid: string, champ: keyof Saisie, valeur: string) => {
    setSaisie((s) => ({ ...s, [qid]: { ...s[qid], [champ]: valeur } }));
    setModifie(true);
  };

  /** Ne transmet que ce qui a changé ; contrôle les points avant l'envoi. */
  const preparerRevue = (valider: boolean): RevueQuestions | null => {
    if (!resultat) return null;
    const revue: RevueQuestions = {};
    for (const [i, d] of resultat.detailsParQuestion.entries()) {
      const s = saisie[d.questionId];
      if (!s) continue;
      const entree: RevueQuestions[string] = {};
      // ★ Phase 69 — QCM justifié : deux notes contrôlées séparément
      if (d.justification) {
        const j = d.justification;
        const c = nombre(s.points);
        if (s.points.trim() === '' || !Number.isFinite(c) || c < 0 || c > j.pointsChoixMax) {
          toast.error(`Question ${i + 1} : points du choix invalides (entre 0 et ${j.pointsChoixMax}).`);
          return null;
        }
        if (c !== j.pointsChoix) entree.pointsChoix = c;
        const brutJ = (s.justif ?? '').trim();
        if (brutJ === '') {
          if (valider || j.pointsJustification !== null) {
            toast.error(`Question ${i + 1} : notez la justification (entre 0 et ${j.pointsJustificationMax}).`);
            return null;
          }
        } else {
          const pj = nombre(brutJ);
          if (!Number.isFinite(pj) || pj < 0 || pj > j.pointsJustificationMax) {
            toast.error(`Question ${i + 1} : points de la justification invalides (entre 0 et ${j.pointsJustificationMax}).`);
            return null;
          }
          if (pj !== j.pointsJustification) entree.pointsJustification = pj;
        }
        if (s.commentaire.trim() !== (d.commentaireProf || '')) entree.commentaire = s.commentaire.trim();
        if (Object.keys(entree).length) revue[d.questionId] = entree;
        continue;
      }
      const brut = s.points.trim().replace(',', '.');
      const pts = Number(brut);
      if (brut === '' || !Number.isFinite(pts) || pts < 0 || pts > d.pointsMax) {
        toast.error(`Points invalides (entre 0 et ${d.pointsMax}).`);
        return null;
      }
      if (pts !== d.pointsObtenus || d.correctionManuelleRequise) entree.points = pts;
      if (s.commentaire.trim() !== (d.commentaireProf || '')) entree.commentaire = s.commentaire.trim();
      if (Object.keys(entree).length) revue[d.questionId] = entree;
    }
    return revue;
  };

  const envoyer = async (valider: boolean) => {
    const revue = preparerRevue(valider);
    if (!revue) return;
    setEnvoi(true);
    try {
      const r = await enregistrerRevue(sessionId, eleveId, revue, valider);
      setModifie(false);
      toast.success(
        r.revueValidee
          ? `Copie validée : ${noteFr(r.note20)}/20. L'élève est prévenu.`
          : `Enregistré (${noteFr(r.note20)}/20, non visible par l'élève).`
      );
      // Copie suivante à relire, s'il y en a une
      if (valider && !resultat?.revueValidee) {
        const suivante = copies.slice(rang + 1).find((p) => p.correction?.etat === 'a_revoir');
        if (suivante) navigate(`/prof/evaluations/${sessionId}/copies/${suivante.eleveId}`);
      }
    } catch (e: any) {
      toast.error(e?.message || 'Enregistrement impossible.');
    } finally {
      setEnvoi(false);
    }
  };

  // Render states
  if (!evaluationsSurveilleesVisibles(currentUser?.role, currentUser?.email)) {
    return <div className="evs-page"><p>Cette fonction n'est pas encore disponible.</p></div>;
  }
  if (erreur) return <div className="evs-page"><p className="evs-erreur">Erreur : {erreur}</p></div>;
  if (resultat === undefined) return <div className="evs-page"><p>Chargement…</p></div>;
  if (resultat === null) {
    return (
      <div className="evs-page">
        <Link to={`/prof/evaluations/${sessionId}/copies`} className="evs-retour">← Copies et notes</Link>
        <p className="evs-erreur">Cette copie n'est pas encore corrigée.</p>
      </div>
    );
  }

  const validee = resultat.revueValidee;

  return (
    <div className="evs-page evs-page--copie">
      {/* ===== Navigation ===== */}
      <div className="evs-entete-ligne">
        <Link to={`/prof/evaluations/${sessionId}/copies`} className="evs-retour">← Copies et notes</Link>
        <div className="evs-nav-copies">
          {rang > 0 && (
            <Link className="evs-retour" to={`/prof/evaluations/${sessionId}/copies/${copies[rang - 1].eleveId}`}>‹ Copie précédente</Link>
          )}
          {rang >= 0 && <span className="evs-aide">{rang + 1} / {copies.length}</span>}
          {rang >= 0 && rang < copies.length - 1 && (
            <Link className="evs-retour" to={`/prof/evaluations/${sessionId}/copies/${copies[rang + 1].eleveId}`}>Copie suivante ›</Link>
          )}
        </div>
      </div>

      {/* ===== En-tête de la copie ===== */}
      <section className="evs-carte evs-copie-entete">
        <div>
          <h1 className="evs-titre-page">{resultat.eleveNom || participant?.eleveNom || 'Élève'}</h1>
          <p className="evs-chapeau">
            {resultat.groupeNom || '—'} · {session?.titre || resultat.quizTitre}
          </p>
          <p className="evs-aide">
            {participant ? libelleEtatEleve(participant) : ''} · durée {duree(resultat.tempsEcoule || 0)} ·{' '}
            {resultat.nbSorties || 0} avertissement(s) · {resultat.nbCollages || 0} tentative(s) de collage
          </p>
        </div>
        <div className="evs-copie-note">
          <span className="evs-copie-note-valeur">{noteFr(modifie ? totalSaisi ?? resultat.note20 : resultat.note20)}</span>
          <span>/20</span>
          <span className={`evs-etat-corr evs-etat-corr--${validee ? (resultat.revueRequise ? 'validee' : 'corrigee') : 'a_revoir'}`}>
            {validee ? LIBELLE_CORRECTION[resultat.revueRequise ? 'validee' : 'corrigee'] : 'À relire — non visible par l\'élève'}
          </span>
        </div>
      </section>

      {!quiz && (
        <p className="evs-aide">Le quiz source est introuvable : les corrigés ne peuvent pas être affichés.</p>
      )}

      {/* ===== Questions ===== */}
      <ol className="evs-copie-questions">
        {resultat.detailsParQuestion.map((d, i) => {
          const q = questionParId.get(d.questionId) || null;
          const enonce = q?.enonce ?? sujetParId.get(d.questionId)?.enonce ?? '';
          const ecrit = TYPES_ECRITS.includes(d.type) || Boolean(d.justification);
          const s = saisie[d.questionId] || { points: '', commentaire: '' };
          const aNoter = d.correctionManuelleRequise;
          return (
            <li key={d.questionId} className={`evs-carte evs-copie-question${d.aRelire && !d.revuParCorrecteur ? ' evs-copie-question--a-relire' : ''}`}>
              <div className="evs-copie-question-haut">
                <span className="evs-copie-numero">Question {i + 1}</span>
                <span className="evs-aide">{TYPE_QUESTION_LABELS[d.type] || d.type}{d.justification ? ', réponse justifiée' : ''}</span>
                {aNoter && <span className="evs-etat-corr evs-etat-corr--a_revoir">{d.justification ? 'Justification à noter' : 'À noter'}</span>}
                {!aNoter && d.aRelire && !d.revuParCorrecteur && <span className="evs-etat-corr evs-etat-corr--a_revoir">À relire</span>}
                {d.revuParCorrecteur && <span className="evs-etat-corr evs-etat-corr--validee">Revue</span>}
              </div>
              <div className="evs-copie-enonce" dangerouslySetInnerHTML={{ __html: htmlRiche(enonce) }} />

              <ReponseEnClair question={q} reponse={reponseParId.get(d.questionId)} />

              {/* Revue du correcteur */}
              <div className="evs-copie-revue">
                {/* ★ Phase 69 — QCM justifié : note du choix (calculée) + note de l'explication */}
                {d.justification ? (
                  <div className="qj-notes">
                    <label className="evs-copie-points">
                      Choix (calculé)
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={d.justification.pointsChoixMax}
                        step="any"
                        value={s.points}
                        onChange={(e) => changer(d.questionId, 'points', e.target.value)}
                      />
                      <span>/ {noteFr(d.justification.pointsChoixMax)}</span>
                    </label>
                    <label className="evs-copie-points">
                      Justification
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={d.justification.pointsJustificationMax}
                        step={0.25}
                        value={s.justif ?? ''}
                        placeholder="à noter"
                        onChange={(e) => changer(d.questionId, 'justif', e.target.value)}
                        aria-invalid={(s.justif ?? '') === '' ? true : undefined}
                      />
                      <span>/ {noteFr(d.justification.pointsJustificationMax)}</span>
                    </label>
                    <span className="qj-notes__total">
                      Total : {noteFr(Math.round(((nombre(s.points) || 0) + (nombre(s.justif) || 0)) * 100) / 100)} / {noteFr(d.pointsMax)}
                    </span>
                  </div>
                ) : (
                <label className="evs-copie-points">
                  Points
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={d.pointsMax}
                    step={0.25}
                    value={s.points}
                    onChange={(e) => changer(d.questionId, 'points', e.target.value)}
                    aria-invalid={aNoter && s.points === String(d.pointsObtenus) ? true : undefined}
                  />
                  <span>/ {d.pointsMax}</span>
                </label>
                )}
                {(ecrit || s.commentaire) && (
                  <label className="evs-copie-commentaire">
                    Commentaire pour l'élève (facultatif)
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={s.commentaire}
                      onChange={(e) => changer(d.questionId, 'commentaire', e.target.value)}
                    />
                  </label>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* ===== Journal de surveillance ===== */}
      <section className="evs-carte">
        <h2 className="evs-carte-titre">Journal de surveillance</h2>
        {evenements.length === 0 ? (
          <p className="evs-aide">Aucun incident enregistré.</p>
        ) : (
          <ul className="evs-journal">
            {evenements.map((ev) => (
              <li key={ev.id}>
                <span className="evs-journal-heure">{heure(ev.survenuLe)}</span>
                <span>
                  {LIBELLE_EVENEMENT[ev.type] || ev.type}
                  {typeof ev.dureeAbsenceSec === 'number' && ev.dureeAbsenceSec > 0 ? ` (${ev.dureeAbsenceSec} s)` : ''}
                  {ev.compteDansSeuil ? ' — avertissement' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ===== Barre d'actions (collante) ===== */}
      <div className="evs-actions evs-actions--copie">
        <span className="evs-aide">
          {modifie ? `Modifications non enregistrées · ${noteFr(totalSaisi ?? undefined)}/20` : validee ? 'Note visible par l\'élève.' : 'Note non visible par l\'élève.'}
        </span>
        <div className="evs-carte-actions">
          {validee ? (
            <>
              <button type="button" className="evs-btn evs-btn--secondaire" disabled={envoi} onClick={() => envoyer(false)}>
                Retirer la validation
              </button>
              <button type="button" className="evs-btn evs-btn--principal" disabled={envoi || !modifie} onClick={() => envoyer(true)}>
                Enregistrer les modifications
              </button>
            </>
          ) : (
            <>
              <button type="button" className="evs-btn evs-btn--secondaire" disabled={envoi || !modifie} onClick={() => envoyer(false)}>
                Enregistrer
              </button>
              <button type="button" className="evs-btn evs-btn--principal" disabled={envoi} onClick={() => envoyer(true)}>
                Valider la copie
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProfEvaluationCopiePage;
