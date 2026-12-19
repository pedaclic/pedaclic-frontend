/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 3) : ÉCRAN DE PASSAGE de l'élève
 * ============================================================================
 * Maquette : « Élève — Écran de passage ».
 *  • barre fixe : chronomètre (heure serveur), question X / N, progression,
 *    état de la sauvegarde (« Enregistré » / « En attente d'envoi ») ;
 *  • bannière hors-ligne ;
 *  • une question à la fois, grille de navigation, Précédente / Suivante ;
 *  • « Terminer l'épreuve » avec confirmation ;
 *  • remise automatique à l'échéance.
 *
 * Sauvegarde : chaque choix est écrit tout de suite ; la saisie de texte est
 * regroupée (0,8 s). Rien n'est attendu : hors-ligne, Firestore garde les
 * écritures en file et les envoie au retour du réseau.
 *
 * Placement : src/components/evaluation/eleve/EcranPassage.tsx
 * ============================================================================
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReponseEleve } from '../../../types/quiz-advanced';
import type {
  MotifFinEleve,
  ParticipantEvaluation,
  QuestionSujet,
  SessionEvaluation,
  SujetEvaluation,
} from '../../../types/evaluationSurveillee.types';
import { enregistrerPosition, enregistrerReponse } from '../../../services/evaluationEleveService';
import { formaterDuree } from '../../../utils/horlogeServeur';
import { QuestionSurveillee, reponseDonnee } from './QuestionSurveillee';

interface EcranPassageProps {
  session: SessionEvaluation;
  sujet: SujetEvaluation;
  participant: ParticipantEvaluation;
  uid: string;
  /** Heure serveur estimée (ms). */
  maintenant: number;
  /** Échéance individuelle (ms, heure serveur). */
  echeance: number;
  enAttenteEnvoi: boolean;
  enLigne: boolean;
  onRemettre: (motif: MotifFinEleve) => void;
  onRefus: (e: Error) => void;
}

const DELAI_TEXTE_MS = 800;

export const EcranPassage: React.FC<EcranPassageProps> = ({
  session,
  sujet,
  participant,
  uid,
  maintenant,
  echeance,
  enAttenteEnvoi,
  enLigne,
  onRemettre,
  onRefus,
}) => {
  /* ── Questions dans l'ordre figé de l'élève ── */
  const questions: QuestionSujet[] = useMemo(() => {
    const parId = new Map(sujet.questions.map((q) => [q.id, q]));
    const ordre = participant.ordreQuestions?.length ? participant.ordreQuestions : sujet.questions.map((q) => q.id);
    return ordre.map((id) => parId.get(id)).filter((q): q is QuestionSujet => Boolean(q));
  }, [sujet, participant.ordreQuestions]);

  // States — réponses locales (source de l'affichage), question courante, confirmation
  const [reponses, setReponses] = useState<Record<string, ReponseEleve>>(() => participant.reponses || {});
  const [index, setIndex] = useState(() => Math.min(participant.questionCourante || 0, Math.max(0, questions.length - 1)));
  const [confirmer, setConfirmer] = useState(false);

  // Écritures de texte en attente (regroupement des frappes)
  const enAttente = useRef<Record<string, { timer: number; reponse: ReponseEleve }>>({});
  const remise = useRef(false);
  const reponsesRef = useRef(reponses);
  reponsesRef.current = reponses;
  const indexRef = useRef(index);
  indexRef.current = index;

  const compter = (r: Record<string, ReponseEleve>) => Object.values(r).filter(reponseDonnee).length;

  const ecrire = useCallback(
    (qid: string, rep: ReponseEleve) =>
      enregistrerReponse(session.id, uid, qid, rep, { nbRepondues: compter(reponsesRef.current), questionCourante: indexRef.current }, onRefus),
    [session.id, uid, onRefus]
  );

  /** Envoie immédiatement toutes les saisies de texte en attente. */
  const viderFile = useCallback(() => {
    Object.entries(enAttente.current).forEach(([qid, { timer, reponse }]) => {
      window.clearTimeout(timer);
      ecrire(qid, reponse);
    });
    enAttente.current = {};
  }, [ecrire]);

  // En quittant l'écran (fin forcée, rechargement…) : rien ne se perd
  useEffect(() => () => viderFile(), [viderFile]);

  // Handlers
  const surReponse = (qid: string) => (rep: ReponseEleve, differe?: boolean) => {
    const suivant = { ...reponsesRef.current, [qid]: rep };
    reponsesRef.current = suivant;
    setReponses(suivant);
    const prec = enAttente.current[qid];
    if (prec) window.clearTimeout(prec.timer);
    if (differe) {
      const timer = window.setTimeout(() => { delete enAttente.current[qid]; ecrire(qid, rep); }, DELAI_TEXTE_MS);
      enAttente.current[qid] = { timer, reponse: rep };
    } else {
      delete enAttente.current[qid];
      ecrire(qid, rep);
    }
  };

  const allerA = (i: number) => {
    if (i < 0 || i >= questions.length || i === index) return;
    viderFile();
    setIndex(i);
    indexRef.current = i;
    enregistrerPosition(session.id, uid, i, onRefus);
    window.scrollTo({ top: 0 });
  };

  const terminer = useCallback((motif: MotifFinEleve) => {
    if (remise.current) return;
    remise.current = true;
    viderFile();
    onRemettre(motif);
  }, [viderFile, onRemettre]);

  // Remise automatique à l'échéance (heure serveur)
  const restant = echeance - maintenant;
  useEffect(() => {
    if (restant <= 0) terminer('echeance');
  }, [restant, terminer]);

  // Données d'affichage
  const nbRepondues = compter(reponses);
  const q = questions[index];
  const pourcent = questions.length ? Math.round(((index + 1) / questions.length) * 100) : 0;
  const urgent = restant <= 5 * 60_000;
  const sansReponse = questions.length - nbRepondues;

  if (!q) return <p className="evse-centre">Ce sujet ne contient aucune question.</p>;

  return (
    <div className="evse-passage">
      {/* ===== Barre fixe : chrono, position, sauvegarde ===== */}
      <header className="evse-barre">
        <div className="evse-barre-ligne">
          <span className={`evse-chrono${urgent ? ' evse-chrono--urgent' : ''}`} role="timer" aria-label="Temps restant">
            ⏱ {formaterDuree(restant)}
          </span>
          <span className="evse-position">Question {index + 1} / {questions.length}</span>
        </div>
        <span className="evse-progression" aria-hidden="true"><span style={{ width: `${pourcent}%` }} /></span>
        <div className={`evse-sauvegarde${enAttenteEnvoi ? ' evse-sauvegarde--attente' : ''}`} aria-live="polite">
          {enAttenteEnvoi ? '⏳ Réponses en attente d\'envoi' : `✔ Enregistré · ${nbRepondues} réponse${nbRepondues > 1 ? 's' : ''}`}
        </div>
      </header>

      {/* ===== Bannière hors-ligne ===== */}
      {!enLigne && (
        <div className="evse-hors-ligne" role="status">
          Connexion perdue. Continuez : vos réponses seront envoyées dès le retour du réseau.
        </div>
      )}

      {/* ===== Question courante ===== */}
      <main className="evse-zone">
        <QuestionSurveillee
          key={q.id}
          question={q}
          numero={index + 1}
          ordre={participant.ordreChoix?.[q.id]}
          reponse={reponses[q.id]}
          onReponse={surReponse(q.id)}
          collageAutorise={session.options.collageAutorise}
        />
      </main>

      {/* ===== Navigation ===== */}
      <footer className="evse-pied">
        <nav className="evse-grille" aria-label="Aller à une question">
          {questions.map((qq, i) => {
            const faite = reponseDonnee(reponses[qq.id]);
            return (
              <button
                key={qq.id}
                type="button"
                className={`evse-case${faite ? ' evse-case--faite' : ''}${i === index ? ' evse-case--courante' : ''}`}
                aria-label={`Question ${i + 1}${faite ? ', répondue' : ', sans réponse'}`}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => allerA(i)}
              >
                {i + 1}
              </button>
            );
          })}
        </nav>
        <div className="evse-nav">
          <button type="button" className="evse-btn evse-btn--secondaire" disabled={index === 0} onClick={() => allerA(index - 1)}>◀ Précédente</button>
          {index < questions.length - 1 ? (
            <button type="button" className="evse-btn evse-btn--principal" onClick={() => allerA(index + 1)}>Suivante ▶</button>
          ) : (
            <button type="button" className="evse-btn evse-btn--principal" onClick={() => setConfirmer(true)}>Terminer</button>
          )}
        </div>
        <button type="button" className="evse-lien-danger" onClick={() => setConfirmer(true)}>Terminer l'épreuve</button>
      </footer>

      {/* ===== Confirmation de remise ===== */}
      {confirmer && (
        <div className="evse-voile" role="presentation">
          <div className="evse-modale" role="alertdialog" aria-modal="true" aria-labelledby="evse-titre-remise">
            <h2 id="evse-titre-remise">Remettre votre copie ?</h2>
            <p>
              {sansReponse > 0
                ? `Il reste ${sansReponse} question${sansReponse > 1 ? 's' : ''} sans réponse.`
                : 'Vous avez répondu à toutes les questions.'}{' '}
              Après la remise, vous ne pourrez plus modifier vos réponses.
            </p>
            <div className="evse-modale-actions">
              <button type="button" className="evse-btn evse-btn--secondaire" onClick={() => setConfirmer(false)}>Continuer l'épreuve</button>
              <button type="button" className="evse-btn evse-btn--principal" onClick={() => terminer('soumission')}>Remettre ma copie</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EcranPassage;
