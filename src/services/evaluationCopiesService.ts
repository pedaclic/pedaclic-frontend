/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 6) : COPIES des évaluations surveillées (professeur)
 * ============================================================================
 * • Lecture : participants (en direct), résultat corrigé, journal de surveillance,
 *   quiz source (pour afficher les réponses en clair avec le corrigé).
 * • Écriture : AUCUNE note n'est écrite depuis le navigateur. La correction et la
 *   revue passent par le serveur Railway (le corrigé ne quitte jamais le serveur) :
 *     POST /api/evaluations/:sid/corriger
 *     POST /api/evaluations/:sid/copies/:eleveId/revue
 *
 * Placement : src/services/evaluationCopiesService.ts
 * ============================================================================
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { QuizAvance } from '../types/quiz-advanced';
import {
  COL_EVALUATIONS,
  SOUS_COL_EVENEMENTS,
  SOUS_COL_PARTICIPANTS,
  SOUS_COL_SUJET,
  DOC_SUJET,
  type EvenementSurveillance,
  type ParticipantEvaluation,
  type QuestionSujet,
  type ResultatCopie,
  type RevueQuestions,
  type SessionEvaluation,
} from '../types/evaluationSurveillee.types';

/** URL du backend Railway (même variable que les autres services). */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.pedaclic.sn';

/** Identifiant fixe du résultat d'une copie (même règle que le serveur). */
export const idResultatCopie = (sessionId: string, eleveId: string) => `${sessionId}_${eleveId}`;

/* ─────────────────────────────────────────────────────────────
   Lectures
   ───────────────────────────────────────────────────────────── */

/** Session, écoutée en direct (bilan de correction mis à jour par le serveur). */
export function ecouterSession(
  sessionId: string,
  surChange: (s: SessionEvaluation | null) => void,
  surErreur: (e: Error) => void
): () => void {
  return onSnapshot(
    doc(db, COL_EVALUATIONS, sessionId),
    (snap) => surChange(snap.exists() ? ({ id: snap.id, ...snap.data() } as SessionEvaluation) : null),
    surErreur
  );
}

/** Participants (copies), écoutés en direct, triés par nom. */
export function ecouterParticipants(
  sessionId: string,
  surChange: (liste: ParticipantEvaluation[]) => void,
  surErreur: (e: Error) => void
): () => void {
  return onSnapshot(
    collection(db, COL_EVALUATIONS, sessionId, SOUS_COL_PARTICIPANTS),
    (snap) => {
      const liste = snap.docs.map((d) => ({ ...(d.data() as ParticipantEvaluation), eleveId: d.id }));
      liste.sort((a, b) => (a.eleveNom || '').localeCompare(b.eleveNom || '', 'fr'));
      surChange(liste);
    },
    surErreur
  );
}

/** Résultat corrigé d'une copie (null tant que le serveur ne l'a pas écrit). */
export function ecouterResultat(
  sessionId: string,
  eleveId: string,
  surChange: (r: ResultatCopie | null) => void,
  surErreur: (e: Error) => void
): () => void {
  return onSnapshot(
    doc(db, 'quiz_results_v2', idResultatCopie(sessionId, eleveId)),
    (snap) => surChange(snap.exists() ? (snap.data() as ResultatCopie) : null),
    surErreur
  );
}

/** Journal de surveillance d'un élève (sorties, collages, reconnexions). */
export async function lireEvenements(sessionId: string, eleveId: string): Promise<EvenementSurveillance[]> {
  const snap = await getDocs(
    query(
      collection(db, COL_EVALUATIONS, sessionId, SOUS_COL_PARTICIPANTS, eleveId, SOUS_COL_EVENEMENTS),
      orderBy('survenuLe', 'asc')
    )
  );
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as EvenementSurveillance) }));
}

/** Sujet (énoncés, sans corrigé) : repli d'affichage si le quiz source a changé. */
export async function lireSujetProf(sessionId: string): Promise<QuestionSujet[]> {
  const snap = await getDoc(doc(db, COL_EVALUATIONS, sessionId, SOUS_COL_SUJET, DOC_SUJET));
  return snap.exists() ? ((snap.data().questions || []) as QuestionSujet[]) : [];
}

/** Quiz source (avec corrigé), lisible par son auteur et l'administrateur. */
export async function lireQuizSource(quizId: string): Promise<QuizAvance | null> {
  try {
    const snap = await getDoc(doc(db, 'quizzes_v2', quizId));
    return snap.exists() ? ({ id: snap.id, ...snap.data() } as QuizAvance) : null;
  } catch {
    return null; // supprimé ou illisible : l'écran affiche les réponses sans corrigé
  }
}

/* ─────────────────────────────────────────────────────────────
   Appels au serveur (jeton Firebase)
   ───────────────────────────────────────────────────────────── */

async function appelServeur<T>(chemin: string, corps: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Session expirée : reconnectez-vous.');
  const jeton = await user.getIdToken();
  let rep: Response;
  try {
    rep = await fetch(`${API_BASE_URL}${chemin}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}` },
      body: JSON.stringify(corps ?? {}),
    });
  } catch {
    throw new Error('Serveur injoignable. Vérifiez la connexion et réessayez.');
  }
  const donnees = await rep.json().catch(() => ({}));
  if (!rep.ok) throw new Error(donnees?.error || `Erreur du serveur (${rep.status}).`);
  return donnees as T;
}

export interface BilanCorrection {
  nbCorriges: number;
  nbDejaCorriges: number;
  nbAbsents: number;
  nbEnCours: number;
  nbErreurs: number;
  etat: 'terminee' | 'partielle' | 'erreur';
  cloturee: boolean;
}

/** Corrige les copies terminées (les copies déjà corrigées ne sont pas touchées). */
export function lancerCorrection(sessionId: string): Promise<BilanCorrection> {
  return appelServeur<BilanCorrection>(`/api/evaluations/${encodeURIComponent(sessionId)}/corriger`, {});
}

export interface RetourRevue {
  note20: number;
  score: number;
  scoreMax: number;
  revueValidee: boolean;
  correctionManuelle: boolean;
}

/**
 * Enregistre la revue du correcteur. `valider` = note définitive, montrée à l'élève
 * (refusé par le serveur tant qu'un essai n'a pas de points).
 */
export function enregistrerRevue(
  sessionId: string,
  eleveId: string,
  questions: RevueQuestions,
  valider: boolean
): Promise<RetourRevue> {
  return appelServeur<RetourRevue>(
    `/api/evaluations/${encodeURIComponent(sessionId)}/copies/${encodeURIComponent(eleveId)}/revue`,
    { questions, valider }
  );
}
