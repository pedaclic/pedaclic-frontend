/**
 * ============================================================================
 * PedaClic — Phase 67 : Types des ÉVALUATIONS SURVEILLÉES
 * ============================================================================
 * Collections Firestore (voir PLAN-PHASE67-EVALUATION-SURVEILLEE.md § 4) :
 *
 *   evaluations_surveillees/{sessionId}                    → SessionEvaluation
 *     ├─ sujet/contenu                                     → SujetEvaluation   (SANS corrigé)
 *     ├─ cle/correspondances                               → CleCorrespondances (backend seul)
 *     └─ participants/{eleveId}                            → ParticipantEvaluation
 *          └─ evenements/{autoId}                          → EvenementSurveillance
 *
 * Le résultat final est écrit par le BACKEND dans `quiz_results_v2`
 * (collection existante), complété des champs `evaluationId`, `modeEvaluation`.
 *
 * Placement : src/types/evaluationSurveillee.types.ts
 * ============================================================================
 */

import type { Timestamp } from 'firebase/firestore';
import type { JustificationQCM, MediaSupport, ReponseEleve, TypeQuestion } from './quiz-advanced';
import type { DetailJustification } from '../utils/justificationQcm';

/* ─────────────────────────────────────────────────────────────
   Noms des collections (une seule source de vérité)
   ───────────────────────────────────────────────────────────── */
export const COL_EVALUATIONS = 'evaluations_surveillees';
export const SOUS_COL_SUJET = 'sujet';
export const DOC_SUJET = 'contenu';
export const SOUS_COL_CLE = 'cle';
export const DOC_CLE = 'correspondances';
export const SOUS_COL_PARTICIPANTS = 'participants';
export const SOUS_COL_EVENEMENTS = 'evenements';

/* ─────────────────────────────────────────────────────────────
   Réglages par défaut (décisions validées le 18/12/2026)
   ───────────────────────────────────────────────────────────── */
/** Seuil d'avertissements par défaut avant remise automatique. */
export const SEUIL_SORTIES_DEFAUT = 3;
/** Marge (minutes) après l'échéance pour vider la file hors-ligne (règles Firestore). */
export const MARGE_HORS_LIGNE_MIN = 2;
/** Intervalle du battement de présence (ms). */
export const INTERVALLE_PRESENCE_MS = 45_000;
/** Au-delà de ce délai sans signal, l'élève est affiché « déconnecté » (ms). */
export const SEUIL_DECONNEXION_MS = 75_000;
/** Une absence plus courte n'est pas comptée (notification, clavier) (ms). */
export const TOLERANCE_SORTIE_MS = 2_000;
/** Types de questions exclus d'une évaluation surveillée (décision D). */
export const TYPES_EXCLUS: TypeQuestion[] = ['enregistrement_vocal'];

/* ─────────────────────────────────────────────────────────────
   SESSION — evaluations_surveillees/{sessionId}
   ───────────────────────────────────────────────────────────── */

/** État enregistré. « En cours » est DÉDUIT de l'heure (debutLe ≤ maintenant < finLe). */
export type EtatSession = 'programmee' | 'cloturee' | 'annulee';

/** État affiché (calculé côté client). */
export type PhaseSession = 'a_venir' | 'en_cours' | 'terminee' | 'annulee';

/** ★ 19/12/2026 — 'creation_echouee' : création interrompue après l'heure d'ouverture. */
export type MotifCloture = 'manuelle' | 'echeance' | 'creation_echouee';

export type EtatCorrection =
  | 'non_demarree'
  | 'en_cours'
  | 'terminee'
  | 'partielle'
  | 'erreur';

export interface OptionsSurveillance {
  melangerQuestions: boolean;
  melangerOptions: boolean;
  pleinEcran: boolean;
  collageAutorise: boolean;
  /** 0 = avertissements illimités (journal seulement). */
  seuilSorties: number;
  afficherCorrectionApresCloture: boolean;
  notifierEleves: boolean;
}

/** Écrit UNIQUEMENT par le backend (firebase-admin). */
export interface SuiviCorrection {
  etat: EtatCorrection;
  nbCorriges: number;
  /** ★ Étape 6 */
  nbAbsents?: number;
  /** ★ Étape 6 — élèves qui composaient encore lors de la dernière correction. */
  nbEnCours?: number;
  derniereTentativeLe?: Timestamp | null;
  message?: string;
}

export interface SessionEvaluation {
  id: string;
  profId: string;
  profNom: string;
  titre: string;
  /** Format existant "<nature>:<id>" — ici toujours "avance:<id>". */
  quizRef: string;
  quizId: string;
  disciplineId: string;
  disciplineNom: string;
  /** Après retrait des types exclus. */
  nbQuestions: number;
  pointsMax: number;
  groupeIds: string[];
  groupeNoms: Record<string, string>;
  /** Liste FIGÉE de tous les élèves ciblés (classes + individuels) : lue par les règles. */
  eleveIds: string[];
  eleveIdsIndividuels: string[];
  debutLe: Timestamp;
  finLe: Timestamp;
  /** null = pas de durée individuelle (seul le créneau compte). */
  dureeMinutes: number | null;
  options: OptionsSurveillance;
  etat: EtatSession;
  clotureLe?: Timestamp | null;
  motifCloture?: MotifCloture | null;
  correction?: SuiviCorrection;
  creeLe: Timestamp;
  modifieLe?: Timestamp;
}

/* ─────────────────────────────────────────────────────────────
   SUJET SANS CORRIGÉ — …/sujet/contenu
   Tous les identifiants de choix sont NEUTRES (c1, c2…) : un identifiant
   d'origine comme « opt_1 » pourrait trahir la bonne réponse.
   ───────────────────────────────────────────────────────────── */

export interface ChoixSujet {
  id: string;     // identifiant neutre
  texte: string;  // HTML autorisé (déjà présent dans le quiz source)
}

interface QuestionSujetBase {
  id: string;
  type: TypeQuestion;
  enonce: string;
  points: number;
  imageURL?: string;
  media?: MediaSupport;
  /** ★ Phase 69 — QCM à réponse justifiée (réglage sans aucun élément de corrigé). */
  justification?: JustificationQCM;
}

export type QuestionSujet =
  | (QuestionSujetBase & { type: 'qcm_unique' | 'qcm_multiple'; choix: ChoixSujet[] })
  | (QuestionSujetBase & { type: 'vrai_faux'; affirmation: string })
  | (QuestionSujetBase & { type: 'reponse_courte'; question: string })
  | (QuestionSujetBase & { type: 'texte_a_completer'; phrase: string; nbBlancs: number })
  | (QuestionSujetBase & { type: 'texte_trous_menu'; phrase: string;
      /** Un menu par trou. ★ Objets et non string[][] : Firestore refuse les tableaux imbriqués. */
      menus: { choix: string[] }[] })
  | (QuestionSujetBase & {
      type: 'drag_drop' | 'ordre_chronologique';
      consigneOrdre: string;
      /** Ordre de départ mélangé, identifiants neutres. */
      items: ChoixSujet[];
    })
  | (QuestionSujetBase & { type: 'mise_en_relation'; gauche: ChoixSujet[]; droite: ChoixSujet[] })
  | (QuestionSujetBase & { type: 'essai'; nombreMotsMin?: number; nombreMotsMax?: number });

export interface SujetEvaluation {
  questions: QuestionSujet[];
  creeLe: Timestamp;
}

/* ─────────────────────────────────────────────────────────────
   CLÉ DE CORRESPONDANCE — …/cle/correspondances
   Illisible côté client (règle `allow read: if false`). Le backend s'en sert
   pour traduire les identifiants neutres vers ceux du quiz source.
   ───────────────────────────────────────────────────────────── */

/** { questionId: { idNeutre: idOrigine } } */
export type CleCorrespondances = Record<string, Record<string, string>>;

export interface DocumentCle {
  correspondances: CleCorrespondances;
  /** ★ Étape 6 — corrigé figé à la création (lu par le serveur seul). */
  quizCorrige?: { titre: string; noteMinimale: number; questions: unknown[] };
  creeLe: Timestamp;
}

/* ─────────────────────────────────────────────────────────────
   PARTICIPANT — …/participants/{eleveId}
   ───────────────────────────────────────────────────────────── */

export type EtatParticipant = 'en_attente' | 'en_cours' | 'termine' | 'interrompu' | 'absent';

/** Motifs posés par l'élève (son navigateur). */
export type MotifFinEleve = 'soumission' | 'echeance' | 'seuil_sorties';
/** Motifs posés par le professeur. */
export type MotifFinProf = 'fin_forcee' | 'cloture_globale';
export type MotifFin = MotifFinEleve | MotifFinProf;

/**
 * ★ Étape 6 — état de la copie, écrit par le serveur :
 *   corrigee   : corrigée automatiquement, aucune réponse écrite → note visible par l'élève
 *   a_revoir   : réponses écrites (courtes, à compléter, essais) à relire par le correcteur
 *   validee    : relue et validée par le correcteur → note visible par l'élève
 *   sans_copie : élève absent (n'a jamais commencé)
 *   erreur     : échec passager, nouvelle tentative automatique
 */
export type EtatCorrectionParticipant = 'corrigee' | 'a_revoir' | 'validee' | 'sans_copie' | 'erreur';

export interface CorrectionParticipant {
  etat: EtatCorrectionParticipant;
  resultatId?: string;
  note20?: number;
  corrigeLe?: Timestamp;
  message?: string;
}

/**
 * ★ Étape 6 — Résultat d'une copie : quiz_results_v2/{sessionId}_{eleveId}
 * (format existant des quiz avancés, complété). Écrit UNIQUEMENT par le serveur.
 */
export interface DetailCopie {
  questionId: string;
  type: TypeQuestion;
  pointsObtenus: number;
  pointsMax: number;
  isCorrect: boolean;
  isPartiel?: boolean;
  correctionManuelleRequise?: boolean;
  /** Réponse écrite non vide : à relire par le correcteur. */
  aRelire?: boolean;
  /** Points fixés par le correcteur. */
  revuParCorrecteur?: boolean;
  commentaireProf?: string;
  /** ★ Phase 69 — points répartis entre le choix et la justification. */
  justification?: DetailJustification;
}

export interface ResultatCopie {
  quizId: string;
  quizTitre: string;
  userId: string;
  eleveNom: string;
  groupeNom: string | null;
  /** Réponses avec les identifiants D'ORIGINE du quiz (traduits par le serveur). */
  reponses: ReponseEleve[];
  detailsParQuestion: DetailCopie[];
  score: number;
  scoreMax: number;
  note20: number;
  reussi: boolean;
  correctionManuelle: boolean;
  tempsEcoule: number;
  evaluationId: string;
  modeEvaluation: 'surveillee';
  motifFin: MotifFin | null;
  nbSorties: number;
  nbCollages: number;
  revueRequise: boolean;
  /** true : note définitive, visible par l'élève. */
  revueValidee: boolean;
  revue?: { revuLe?: Timestamp; revuPar?: string; revuParNom?: string };
  datePassage?: Timestamp;
}

/** Revue envoyée au serveur : { questionId: { points, commentaire } }. */
export type RevueQuestions = Record<string, {
  points?: number;
  commentaire?: string;
  /** ★ Phase 69 — QCM justifié : deux notes, additionnées par le serveur. */
  pointsChoix?: number;
  pointsJustification?: number;
}>;

export interface ParticipantEvaluation {
  /** = identifiant du document */
  eleveId: string;
  eleveNom: string;
  groupeId: string | null;
  groupeNom: string | null;
  etat: EtatParticipant;
  motifFin?: MotifFin | null;
  /** Heure SERVEUR du clic « Commencer » (serverTimestamp, vérifiée par les règles). */
  demarreLe?: Timestamp | null;
  /**
   * Minutes ajoutées par le professeur (0 à 120). L'échéance n'est PAS stockée :
   * échéance = min(demarreLe + dureeMinutes, finLe) + prolongationMinutes,
   * calculée à l'heure serveur par les règles (voir echeanceParticipant()).
   */
  prolongationMinutes: number;
  /** Identifiants des questions dans l'ordre présenté (figé au démarrage). */
  ordreQuestions?: string[];
  /** { questionId: [idsNeutres dans l'ordre présenté] } (figé au démarrage). */
  ordreChoix?: Record<string, string[]>;
  /**
   * Réponses, avec les identifiants NEUTRES du sujet.
   * Mises à jour champ par champ : `reponses.<questionId>`.
   */
  reponses?: Record<string, ReponseEleve>;
  questionCourante?: number;
  nbRepondues?: number;
  nbSorties: number;
  derniereSortieLe?: Timestamp | null;
  nbCollages: number;
  derniereActivite?: Timestamp | null;
  appareil?: 'mobile' | 'ordinateur';
  termineLe?: Timestamp | null;
  interrompuPar?: string | null;
  /** Écrit UNIQUEMENT par le backend. */
  correction?: CorrectionParticipant;
}

/* ─────────────────────────────────────────────────────────────
   ÉVÉNEMENT DE SURVEILLANCE — …/participants/{eleveId}/evenements/{autoId}
   ───────────────────────────────────────────────────────────── */

export type TypeEvenement =
  | 'onglet_cache'
  | 'perte_focus'
  | 'sortie_plein_ecran'
  | 'collage'
  | 'reconnexion';

export interface EvenementSurveillance {
  id?: string;
  type: TypeEvenement;
  /** Heure SERVEUR à la réception (serverTimestamp). */
  survenuLe: Timestamp;
  /** Heure locale de l'appareil (l'événement a pu attendre hors-ligne). */
  heureClient: Timestamp;
  dureeAbsenceSec: number | null;
  /** false pour « collage » et « reconnexion » : ne comptent pas dans le seuil. */
  compteDansSeuil: boolean;
}

/* ─────────────────────────────────────────────────────────────
   Échéance d'un participant (même formule que les règles Firestore)
   Retourne un nombre de millisecondes (heure serveur), ou null si non démarré.
   ───────────────────────────────────────────────────────────── */
export function echeanceParticipant(
  session: Pick<SessionEvaluation, 'finLe' | 'dureeMinutes'>,
  participant: Pick<ParticipantEvaluation, 'demarreLe' | 'prolongationMinutes'>
): number | null {
  if (!participant.demarreLe) return null;
  const prolongMs = (participant.prolongationMinutes || 0) * 60_000;
  const finCreneau = session.finLe.toMillis();
  const finDuree =
    session.dureeMinutes == null
      ? finCreneau
      : participant.demarreLe.toMillis() + session.dureeMinutes * 60_000;
  return Math.min(finDuree, finCreneau) + prolongMs;
}
