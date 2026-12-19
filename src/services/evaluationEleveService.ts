/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 3) : Service des ÉVALUATIONS SURVEILLÉES (élève)
 * ============================================================================
 *   • listerMesEvaluations()  : évaluations qui me ciblent, non terminées
 *   • ecouterSession() / ecouterParticipation() : temps réel (onSnapshot)
 *   • lireSujet()             : sujet SANS corrigé (lisible dès l'ouverture)
 *   • demarrer()              : clic « Commencer » (heure serveur, ordre figé)
 *   • enregistrerReponse()    : sauvegarde à chaque clic (file hors-ligne)
 *   • remettre()              : remise de la copie
 *
 * Écritures « sans attendre » : avec la persistance hors-ligne, une écriture
 * faite sans réseau n'aboutit qu'au retour du réseau. L'interface n'attend
 * donc JAMAIS la fin d'une écriture ; elle affiche « en attente d'envoi »
 * grâce à metadata.hasPendingWrites (voir useMaParticipation).
 *
 * Toutes les vérifications de temps et d'état sont faites par les RÈGLES
 * Firestore (bloc « ★ Phase 67 ») : ce service ne fait que proposer.
 *
 * Placement : src/services/evaluationEleveService.ts
 * ============================================================================
 */

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  where,
  orderBy,
  updateDoc,
  serverTimestamp,
  waitForPendingWrites,
  FieldPath,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { ReponseEleve } from '../types/quiz-advanced';
import {
  COL_EVALUATIONS,
  SOUS_COL_SUJET,
  DOC_SUJET,
  SOUS_COL_PARTICIPANTS,
  SOUS_COL_EVENEMENTS,
  type MotifFinEleve,
  type TypeEvenement,
  type ParticipantEvaluation,
  type SessionEvaluation,
  type SujetEvaluation,
} from '../types/evaluationSurveillee.types';
import { melanger, graineEleve } from '../utils/melangeDeterministe';

/* ─────────────────────────────────────────────────────────────
   Références
   ───────────────────────────────────────────────────────────── */
const refSession = (sid: string) => doc(db, COL_EVALUATIONS, sid);
const refParticipant = (sid: string, uid: string) => doc(db, COL_EVALUATIONS, sid, SOUS_COL_PARTICIPANTS, uid);

const versSession = (id: string, d: any): SessionEvaluation => ({ id, ...d });

/* ★ Étape 4 — heure (appareil) de la dernière écriture de l'élève :
   le battement de présence n'écrit que si rien n'est parti depuis 30 s. */
let derniereEcriture = 0;
const noterEcriture = () => { derniereEcriture = Date.now(); };
export const msDepuisDerniereEcriture = () => Date.now() - derniereEcriture;

/* ─────────────────────────────────────────────────────────────
   Liste pour le tableau de bord
   ───────────────────────────────────────────────────────────── */
export interface MaEvaluation {
  session: SessionEvaluation;
  participant: ParticipantEvaluation | null;
}

/** Évaluations programmées qui me ciblent et dont le créneau n'est pas fermé. */
export async function listerMesEvaluations(uid: string): Promise<MaEvaluation[]> {
  const snap = await getDocs(
    query(
      collection(db, COL_EVALUATIONS),
      where('eleveIds', 'array-contains', uid),
      where('etat', '==', 'programmee'),
      where('finLe', '>=', Timestamp.now()),
      orderBy('finLe', 'asc')
    )
  );
  return Promise.all(
    snap.docs.map(async (s) => {
      let participant: ParticipantEvaluation | null = null;
      try {
        const p = await getDoc(refParticipant(s.id, uid));
        participant = p.exists() ? (p.data() as ParticipantEvaluation) : null;
      } catch { /* lecture impossible : la carte s'affiche quand même */ }
      return { session: versSession(s.id, s.data()), participant };
    })
  );
}

/* ─────────────────────────────────────────────────────────────
   Écoutes en temps réel
   ───────────────────────────────────────────────────────────── */
export function ecouterSession(
  sid: string,
  surChangement: (s: SessionEvaluation | null) => void,
  surErreur: (e: Error) => void
): Unsubscribe {
  return onSnapshot(
    refSession(sid),
    (snap) => surChangement(snap.exists() ? versSession(snap.id, snap.data()) : null),
    surErreur
  );
}

export interface EtatParticipation {
  participant: ParticipantEvaluation | null;
  /** Des écritures attendent le réseau (réponses non encore envoyées). */
  enAttenteEnvoi: boolean;
}

export function ecouterParticipation(
  sid: string,
  uid: string,
  surChangement: (e: EtatParticipation) => void,
  surErreur: (e: Error) => void
): Unsubscribe {
  return onSnapshot(
    refParticipant(sid, uid),
    { includeMetadataChanges: true },
    (snap) =>
      surChangement({
        participant: snap.exists() ? (snap.data({ serverTimestamps: 'estimate' }) as ParticipantEvaluation) : null,
        enAttenteEnvoi: snap.metadata.hasPendingWrites,
      }),
    surErreur
  );
}

/* ─────────────────────────────────────────────────────────────
   Sujet
   ───────────────────────────────────────────────────────────── */
export async function lireSujet(sid: string): Promise<SujetEvaluation> {
  const snap = await getDoc(doc(db, COL_EVALUATIONS, sid, SOUS_COL_SUJET, DOC_SUJET));
  if (!snap.exists()) throw new Error('Sujet introuvable.');
  return snap.data() as SujetEvaluation;
}

/* ─────────────────────────────────────────────────────────────
   Démarrage : ordre des questions et des choix FIGÉ pour cet élève
   ───────────────────────────────────────────────────────────── */
export function calculerOrdres(
  session: SessionEvaluation,
  sujet: SujetEvaluation,
  uid: string
): { ordreQuestions: string[]; ordreChoix: Record<string, string[]> } {
  const ids = sujet.questions.map((q) => q.id);
  const ordreQuestions = session.options.melangerQuestions ? melanger(ids, graineEleve(session.id, uid)) : ids;

  const ordreChoix: Record<string, string[]> = {};
  for (const q of sujet.questions) {
    let liste: string[] | null = null;
    if (q.type === 'qcm_unique' || q.type === 'qcm_multiple') liste = q.choix.map((c) => c.id);
    else if (q.type === 'drag_drop' || q.type === 'ordre_chronologique') liste = q.items.map((c) => c.id);
    else if (q.type === 'mise_en_relation') liste = q.droite.map((c) => c.id);
    if (!liste) continue;
    // Les éléments à ordonner sont TOUJOURS mélangés par élève (l'ordre de départ ne doit rien révéler)
    const melangerIci = session.options.melangerOptions || q.type === 'drag_drop' || q.type === 'ordre_chronologique';
    ordreChoix[q.id] = melangerIci ? melanger(liste, graineEleve(session.id, uid, q.id)) : liste;
  }
  return { ordreQuestions, ordreChoix };
}

/** Clic « Commencer ». Les règles vérifient le créneau et imposent demarreLe = heure serveur. */
export async function demarrer(session: SessionEvaluation, sujet: SujetEvaluation, uid: string): Promise<void> {
  const { ordreQuestions, ordreChoix } = calculerOrdres(session, sujet, uid);
  const mobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  // Ici on ATTEND la réponse : sans réseau, l'élève ne peut pas démarrer (heure serveur exigée)
  await updateDoc(refParticipant(session.id, uid), {
    etat: 'en_cours',
    demarreLe: serverTimestamp(),
    ordreQuestions,
    ordreChoix,
    appareil: mobile ? 'mobile' : 'ordinateur',
    derniereActivite: serverTimestamp(), // ★ étape 4 : présence
  });
  noterEcriture();
}

/* ─────────────────────────────────────────────────────────────
   Sauvegarde d'une réponse (sans attendre)
   ───────────────────────────────────────────────────────────── */

/** Firestore refuse `undefined` : on retire les champs vides. */
function nettoyer(rep: ReponseEleve): ReponseEleve {
  return Object.fromEntries(Object.entries(rep).filter(([, v]) => v !== undefined)) as ReponseEleve;
}

export function enregistrerReponse(
  sid: string,
  uid: string,
  questionId: string,
  reponse: ReponseEleve,
  progression: { nbRepondues: number; questionCourante: number },
  surRefus: (e: Error) => void
): void {
  updateDoc(
    refParticipant(sid, uid),
    new FieldPath('reponses', questionId), nettoyer(reponse),
    'nbRepondues', progression.nbRepondues,
    'questionCourante', progression.questionCourante,
    'derniereActivite', serverTimestamp() // ★ étape 4 : chaque réponse vaut signal de présence
  ).catch(surRefus);
  noterEcriture();
}

/** Simple changement de question (progression visible par le professeur). */
export function enregistrerPosition(sid: string, uid: string, questionCourante: number, surRefus: (e: Error) => void): void {
  updateDoc(refParticipant(sid, uid), { questionCourante, derniereActivite: serverTimestamp() }).catch(surRefus);
  noterEcriture();
}

/* ─────────────────────────────────────────────────────────────
   ★ Étape 4 — SURVEILLANCE : incidents, collages, présence
   ───────────────────────────────────────────────────────────── */

/** Journal (création seule, horodaté par le serveur). Échec sans conséquence pour l'épreuve. */
function journaliser(sid: string, uid: string, type: TypeEvenement, dureeAbsenceSec: number | null, heureClient: number, compteDansSeuil: boolean) {
  addDoc(collection(refParticipant(sid, uid), SOUS_COL_EVENEMENTS), {
    type,
    survenuLe: serverTimestamp(),
    heureClient: Timestamp.fromMillis(heureClient),
    dureeAbsenceSec,
    compteDansSeuil,
  }).catch((e) => console.warn('[surveillance] journal non enregistré :', e));
}

/**
 * Sortie de fenêtre : journal + compteur (+1, ne peut que croître).
 * `remise` = seuil atteint : le compteur ET la remise partent dans la MÊME
 * écriture (la règle Firestore seuilRespecte() l'exige).
 */
export function enregistrerSortie(
  sid: string,
  uid: string,
  incident: { type: 'onglet_cache' | 'perte_focus' | 'sortie_plein_ecran'; dureeMs: number | null; debut: number },
  remise: boolean,
  surRefus: (e: Error) => void
): void {
  const dureeSec = incident.dureeMs === null ? null : Math.round(incident.dureeMs / 1000);
  journaliser(sid, uid, incident.type, dureeSec, incident.debut, true);
  updateDoc(refParticipant(sid, uid), {
    nbSorties: increment(1),
    derniereSortieLe: serverTimestamp(),
    derniereActivite: serverTimestamp(),
    ...(remise ? { etat: 'termine', motifFin: 'seuil_sorties', termineLe: serverTimestamp() } : {}),
  }).catch(surRefus);
  noterEcriture();
}

/** Tentative de collage bloquée : journal + compteur (ne compte PAS dans le seuil). */
export function enregistrerCollage(sid: string, uid: string): void {
  journaliser(sid, uid, 'collage', null, Date.now(), false);
  updateDoc(refParticipant(sid, uid), { nbCollages: increment(1), derniereActivite: serverTimestamp() })
    .catch((e) => console.warn('[surveillance] collage non compté :', e));
  noterEcriture();
}

/** Retour du réseau après une coupure (information pour le professeur). */
export function enregistrerReconnexion(sid: string, uid: string): void {
  journaliser(sid, uid, 'reconnexion', null, Date.now(), false);
}

/** Battement de présence : « en ligne » côté professeur. */
export function enregistrerPresence(sid: string, uid: string): void {
  updateDoc(refParticipant(sid, uid), { derniereActivite: serverTimestamp() })
    .catch(() => undefined); // échec silencieux : l'élève apparaîtra « déconnecté »
  noterEcriture();
}

/* ─────────────────────────────────────────────────────────────
   Remise de la copie
   ───────────────────────────────────────────────────────────── */
export function remettre(sid: string, uid: string, motif: MotifFinEleve, surRefus: (e: Error) => void): void {
  updateDoc(refParticipant(sid, uid), { etat: 'termine', motifFin: motif, termineLe: serverTimestamp() }).catch(surRefus);
  noterEcriture();
}

/** Attend l'envoi des écritures en file, au plus `delaiMs` (true si tout est parti). */
export async function attendreEnvoi(delaiMs = 10_000): Promise<boolean> {
  return Promise.race([
    waitForPendingWrites(db).then(() => true),
    new Promise<boolean>((r) => window.setTimeout(() => r(false), delaiMs)),
  ]);
}
