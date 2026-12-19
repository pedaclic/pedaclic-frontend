/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 2) : Service des ÉVALUATIONS SURVEILLÉES (prof)
 * ============================================================================
 * Côté PROFESSEUR :
 *   • chargerClassesEtEleves()   : ses classes actives + leurs élèves inscrits
 *   • creerEvaluation()          : session → sujet sans corrigé + clé + participants
 *   • listerEvaluationsProf()    : ses évaluations (plus récentes d'abord)
 *   • annulerEvaluation()        : avant l'ouverture uniquement (état « annulee »)
 *   • phaseSession()             : à venir / en cours / terminée / annulée
 *
 * Sécurité (voir firestore.rules, bloc « ★ Phase 67 ») :
 *   • le corrigé ne quitte jamais le navigateur du professeur : le sujet est
 *     fabriqué ici par construireSujet() ; la clé des identifiants neutres
 *     n'est lisible par aucun client ;
 *   • les règles ne peuvent pas vérifier élève par élève que chaque élève
 *     ciblé appartient à une classe du professeur : c'est CE service qui le
 *     garantit (la liste vient de inscriptions_groupe des classes du prof).
 *
 * Placement : src/services/evaluationSurveilleeService.ts
 * ============================================================================
 */

import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  query,
  where,
  orderBy,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { QuizAvance } from '../types/quiz-advanced';
import {
  COL_EVALUATIONS,
  SOUS_COL_SUJET,
  DOC_SUJET,
  SOUS_COL_CLE,
  DOC_CLE,
  SOUS_COL_PARTICIPANTS,
  type MotifCloture,
  type OptionsSurveillance,
  type PhaseSession,
  type SessionEvaluation,
} from '../types/evaluationSurveillee.types';
import { construireSujet, sansUndefined } from '../utils/sujetSansCorrige';
import { getCiblesQuiz, type CibleQuiz } from './quizCibleService';
import { getElevesGroupe } from './profGroupeService';
import { creerNotification } from './notificationService';

/* ─────────────────────────────────────────────────────────────
   Types propres au formulaire
   ───────────────────────────────────────────────────────────── */

/** Un élève proposé dans le sélecteur (issu d'une inscription active). */
export interface EleveCiblable {
  eleveId: string;
  eleveNom: string;
  groupeId: string;
  groupeNom: string;
}

/** Une classe du professeur avec ses élèves inscrits. */
export interface ClasseAvecEleves extends CibleQuiz {
  eleves: EleveCiblable[];
}

export interface DonneesNouvelleEvaluation {
  quiz: QuizAvance;
  profId: string;
  profNom: string;
  titre: string;
  /** Classes cochées en entier. */
  groupeIds: string[];
  /** Élèves ajoutés un par un (hors classes cochées). */
  eleveIdsIndividuels: string[];
  /** Toutes les classes chargées (pour retrouver noms et élèves). */
  classes: ClasseAvecEleves[];
  debut: Date;
  fin: Date;
  dureeMinutes: number | null;
  options: OptionsSurveillance;
}

/** Nombre maximal d'élèves par évaluation (identique à la règle Firestore). */
export const MAX_ELEVES_PAR_EVALUATION = 500;
/** Écritures par lot (prudent vis-à-vis des lectures faites par les règles). */
const TAILLE_LOT = 20;

/* ─────────────────────────────────────────────────────────────
   Classes et élèves du professeur
   ───────────────────────────────────────────────────────────── */
/**
 * @param profId        professeur connecté
 * @param toutesClasses true pour l'ADMIN : toutes les classes actives de la
 *                      plateforme (tests et dépannage) ; sinon ses classes seules.
 */
export async function chargerClassesEtEleves(profId: string, toutesClasses = false): Promise<ClasseAvecEleves[]> {
  const classes = await getCiblesQuiz(toutesClasses ? undefined : { profId });
  return Promise.all(
    classes.map(async (c) => {
      let eleves: EleveCiblable[] = [];
      try {
        const inscriptions = await getElevesGroupe(c.id, 'actif');
        eleves = inscriptions
          .filter((i) => i.eleveId)
          .map((i) => ({ eleveId: i.eleveId, eleveNom: i.eleveNom || 'Élève', groupeId: c.id, groupeNom: c.nom }))
          .sort((a, b) => a.eleveNom.localeCompare(b.eleveNom, 'fr', { sensitivity: 'base' }));
      } catch (err) {
        console.warn('[évaluation] élèves indisponibles pour', c.nom, err);
      }
      return { ...c, eleves };
    })
  );
}

/**
 * Liste FINALE des élèves ciblés (sans doublon) : classes cochées + individuels.
 * Un élève présent dans plusieurs classes est rattaché à la première classe cochée.
 */
export function calculerElevesCibles(
  classes: ClasseAvecEleves[],
  groupeIds: string[],
  eleveIdsIndividuels: string[]
): EleveCiblable[] {
  const resultat = new Map<string, EleveCiblable>();
  for (const gid of groupeIds) {
    const classe = classes.find((c) => c.id === gid);
    classe?.eleves.forEach((e) => { if (!resultat.has(e.eleveId)) resultat.set(e.eleveId, e); });
  }
  const tous = classes.flatMap((c) => c.eleves);
  for (const id of eleveIdsIndividuels) {
    if (resultat.has(id)) continue;
    const e = tous.find((x) => x.eleveId === id);
    if (e) resultat.set(id, e);
  }
  return [...resultat.values()];
}

/* ─────────────────────────────────────────────────────────────
   Vérifications avant création (messages en français)
   ───────────────────────────────────────────────────────────── */
export function verifierDonnees(d: DonneesNouvelleEvaluation, nbEleves: number): string | null {
  if (!d.titre.trim()) return 'Indiquez le titre affiché aux élèves.';
  if (nbEleves === 0) return 'Choisissez au moins une classe ou un élève.';
  if (nbEleves > MAX_ELEVES_PAR_EVALUATION) return `${MAX_ELEVES_PAR_EVALUATION} élèves au maximum par évaluation.`;
  if (isNaN(d.debut.getTime()) || isNaN(d.fin.getTime())) return 'Dates d\'ouverture et de fermeture invalides.';
  if (d.fin <= d.debut) return 'La fermeture doit être après l\'ouverture.';
  if (d.fin.getTime() <= Date.now()) return 'La fermeture est déjà passée.';
  if (d.dureeMinutes !== null) {
    if (!Number.isInteger(d.dureeMinutes) || d.dureeMinutes < 1 || d.dureeMinutes > 600)
      return 'La durée par élève doit être un nombre entier de minutes (1 à 600).';
    if (d.dureeMinutes * 60_000 > d.fin.getTime() - d.debut.getTime())
      return 'La durée par élève dépasse la longueur du créneau.';
  }
  return null;
}

/* ─────────────────────────────────────────────────────────────
   Création
   Ordre imposé par les règles : (1) la session, PUIS (2) sujet + clé +
   participants (les règles lisent la session avec get(), qui ne voit pas
   un document créé dans la même écriture groupée).
   ───────────────────────────────────────────────────────────── */
export async function creerEvaluation(d: DonneesNouvelleEvaluation): Promise<string> {
  const eleves = calculerElevesCibles(d.classes, d.groupeIds, d.eleveIdsIndividuels);
  const erreur = verifierDonnees(d, eleves.length);
  if (erreur) throw new Error(erreur);

  // Sujet SANS corrigé, fabriqué dans le navigateur du professeur
  const { questions, cle, pointsMax } = construireSujet(d.quiz);
  if (questions.length === 0) throw new Error('Ce quiz ne contient aucune question utilisable en évaluation surveillée.');
  // ★ 19/12/2026 — un document Firestore est limité à 1 Mio : des images COLLÉES dans
  //   les énoncés (enregistrées en texte) peuvent le dépasser. Message clair plutôt qu'un échec.
  // (la clé, avec sa copie du corrigé, a une taille du même ordre : même contrôle)
  const tailleSujet = Math.max(
    new Blob([JSON.stringify(questions)]).size,
    new Blob([JSON.stringify(d.quiz.questions || [])]).size
  );
  if (tailleSujet > 900_000) {
    throw new Error(
      `Le sujet est trop volumineux (${Math.round(tailleSujet / 1024)} Ko, maximum ≈ 900 Ko), sans doute à cause ` +
      `d'images collées dans les énoncés. Remplacez-les par des images téléversées (bouton « Image » de la question).`
    );
  }

  const groupeNoms: Record<string, string> = {};
  d.groupeIds.forEach((gid) => {
    const c = d.classes.find((x) => x.id === gid);
    if (c) groupeNoms[gid] = c.nom;
  });

  // (1) Session
  const refSession = await addDoc(collection(db, COL_EVALUATIONS), {
    profId: d.profId,
    profNom: d.profNom,
    titre: d.titre.trim(),
    quizRef: `avance:${d.quiz.id}`,
    quizId: d.quiz.id,
    disciplineId: d.quiz.disciplineId || '',
    disciplineNom: d.quiz.disciplineNom || d.quiz.matiere || '',
    nbQuestions: questions.length,
    pointsMax,
    groupeIds: d.groupeIds,
    groupeNoms,
    eleveIds: eleves.map((e) => e.eleveId),
    eleveIdsIndividuels: d.eleveIdsIndividuels.filter((id) => eleves.some((e) => e.eleveId === id)),
    debutLe: Timestamp.fromDate(d.debut),
    finLe: Timestamp.fromDate(d.fin),
    dureeMinutes: d.dureeMinutes,
    options: d.options,
    etat: 'programmee',
    creeLe: serverTimestamp(),
  });

  try {
    // (2) Sujet + clé, puis participants par lots
    const ecritures: ((b: ReturnType<typeof writeBatch>) => void)[] = [
      (b) => b.set(doc(refSession, SOUS_COL_SUJET, DOC_SUJET), { questions, creeLe: serverTimestamp() }),
      // ★ Étape 6 — la clé contient aussi une COPIE FIGÉE du corrigé (questions
      //   retenues, avec leurs bonnes réponses) : le serveur corrige d'après le quiz
      //   tel qu'il était à la création, même si le professeur le modifie ensuite.
      //   Document illisible par tout navigateur (règle `read: if false`).
      (b) => b.set(doc(refSession, SOUS_COL_CLE, DOC_CLE), {
        correspondances: cle,
        quizCorrige: sansUndefined({
          titre: d.quiz.titre || '',
          noteMinimale: typeof d.quiz.noteMinimale === 'number' ? d.quiz.noteMinimale : 10,
          questions: (d.quiz.questions || []).filter((q) => questions.some((x) => x.id === q.id)),
        }),
        creeLe: serverTimestamp(),
      }),
      ...eleves.map((e) => (b: ReturnType<typeof writeBatch>) =>
        b.set(doc(refSession, SOUS_COL_PARTICIPANTS, e.eleveId), {
          eleveId: e.eleveId,
          eleveNom: e.eleveNom,
          groupeId: e.groupeId,
          groupeNom: e.groupeNom,
          etat: 'en_attente',
          nbSorties: 0,
          nbCollages: 0,
          prolongationMinutes: 0,
          nbRepondues: 0,
          questionCourante: 0,
        })
      ),
    ];
    for (let i = 0; i < ecritures.length; i += TAILLE_LOT) {
      const lot = writeBatch(db);
      ecritures.slice(i, i + TAILLE_LOT).forEach((ecrire) => ecrire(lot));
      await lot.commit();
    }
  } catch (err) {
    // Création incomplète : la session est annulée pour ne pas rester bancale.
    console.error('[évaluation] création incomplète, annulation :', err);
    const detail = (err as any)?.code || (err as any)?.message || 'inconnue';
    try {
      await updateDoc(refSession, { etat: 'annulee', modifieLe: serverTimestamp() });
    } catch {
      // ★ 19/12/2026 — Ouverture déjà passée : les règles refusent « annulee »
      //   mais acceptent la clôture. Sans elle, la session restait « En cours »
      //   sans participants, et l'élève lisait « Évaluation introuvable ».
      await cloturerEvaluation(refSession.id, 'creation_echouee').catch(() => {
        /* dernier recours : bouton « Clôturer maintenant » de la liste */
      });
    }
    throw new Error(`La création a échoué (cause : ${detail}). Rien n'a été envoyé aux élèves ; réessayez.`);
  }

  // (3) Notification aux élèves (étape 3) — jamais bloquante : la session existe déjà.
  //     Le serveur Railway relaie chaque notification vers les téléphones (push).
  if (d.options.notifierEleves) {
    notifierEleves(refSession.id, d, eleves.map((e) => e.eleveId)).catch((err) =>
      console.warn('[évaluation] notifications partiellement envoyées :', err)
    );
  }
  return refSession.id;
}

/** Une notification individuelle par élève (règle : un prof notifie des destinataires un par un). */
async function notifierEleves(sessionId: string, d: DonneesNouvelleEvaluation, eleveIds: string[]): Promise<void> {
  const quand = d.debut.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const jusqua = d.fin.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const duree = d.dureeMinutes ? ` Durée : ${d.dureeMinutes} min.` : '';
  for (let i = 0; i < eleveIds.length; i += 10) {
    await Promise.allSettled(
      eleveIds.slice(i, i + 10).map((eleveId) =>
        creerNotification({
          destinataireId: eleveId,
          destinataireRole: 'eleve',
          type: 'annonce',
          titre: `Évaluation surveillée : ${d.titre.trim()}`,
          message: `Ouverture ${quand} (jusqu'à ${jusqua}).${duree} Restez sur la page pendant l'épreuve.`,
          lienAction: `/eleve/evaluations/${sessionId}`,
          labelAction: "Voir l'évaluation",
          emetteurId: d.profId,
          emetteurNom: d.profNom,
          entiteId: sessionId,
          entiteType: 'autre',
          canal: 'in_app',
        })
      )
    );
  }
}

/* ─────────────────────────────────────────────────────────────
   Lecture et annulation
   ───────────────────────────────────────────────────────────── */
export async function listerEvaluationsProf(profId: string): Promise<SessionEvaluation[]> {
  const snap = await getDocs(
    query(collection(db, COL_EVALUATIONS), where('profId', '==', profId), orderBy('debutLe', 'desc'))
  );
  return snap.docs.map((s) => ({ id: s.id, ...(s.data() as Omit<SessionEvaluation, 'id'>) }));
}

/** Annulation possible tant que l'évaluation n'est pas ouverte (règle Firestore). */
export async function annulerEvaluation(sessionId: string): Promise<void> {
  await updateDoc(doc(db, COL_EVALUATIONS, sessionId), { etat: 'annulee', modifieLe: serverTimestamp() });
}

/**
 * Clôture immédiate (autorisée par les règles même après l'ouverture).
 * La session quitte la liste des élèves (requête sur etat == 'programmee').
 */
export async function cloturerEvaluation(sessionId: string, motif: MotifCloture = 'manuelle'): Promise<void> {
  await updateDoc(doc(db, COL_EVALUATIONS, sessionId), {
    etat: 'cloturee',
    clotureLe: serverTimestamp(),
    motifCloture: motif,
    modifieLe: serverTimestamp(),
  });
}

/** Phase affichée d'une session, à un instant donné (ms). */
export function phaseSession(s: Pick<SessionEvaluation, 'etat' | 'debutLe' | 'finLe'>, maintenant = Date.now()): PhaseSession {
  if (s.etat === 'annulee') return 'annulee';
  if (s.etat === 'cloturee') return 'terminee';
  if (maintenant < s.debutLe.toMillis()) return 'a_venir';
  if (maintenant < s.finLe.toMillis()) return 'en_cours';
  return 'terminee';
}
