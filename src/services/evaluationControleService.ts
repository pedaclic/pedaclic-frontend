/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 5) : ACTIONS DE LA SALLE DE CONTRÔLE (professeur)
 * ============================================================================
 * Toutes ces écritures sont autorisées par les règles Firestore existantes
 * (bloc « participants », branche (3) PROFESSEUR, et mise à jour de la session
 * avant l'ouverture) :
 *   • arreterCopies()            : fin forcée d'un ou plusieurs élèves
 *   • arreterPourTous()          : fin forcée de tous + clôture de la session
 *   • prolonger()                : minutes ajoutées (0 à 120 par élève)
 *   • modifierAvantOuverture()   : titre, créneau, durée, seuil — avant l'ouverture
 *   • ecouterEvenements()        : journal d'un élève, en direct
 * Le navigateur de l'élève réagit seul (écoute de sa fiche) : écran de fin,
 * nouveau compte à rebours. Les copies arrêtées sont corrigées par le serveur.
 *
 * Placement : src/services/evaluationControleService.ts
 * ============================================================================
 */

import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { creerNotification } from './notificationService';
import { cloturerEvaluation } from './evaluationSurveilleeService';
import { lancerCorrection } from './evaluationCopiesService';
import {
  PROLONGATION_MAX,
  calculerProlongations,
  verifierModification,
  type ModificationSession,
} from '../utils/controleEvaluation';

export { PROLONGATION_MAX, verifierModification };
export type { ModificationSession };
import {
  COL_EVALUATIONS,
  SOUS_COL_EVENEMENTS,
  SOUS_COL_PARTICIPANTS,
  type EvenementSurveillance,
  type ParticipantEvaluation,
  type SessionEvaluation,
} from '../types/evaluationSurveillee.types';

/** Écritures par lot (limite Firestore : 500). */
const TAILLE_LOT = 400;

const refParticipant = (sid: string, eleveId: string) =>
  doc(db, COL_EVALUATIONS, sid, SOUS_COL_PARTICIPANTS, eleveId);

/** Applique une mise à jour à plusieurs élèves, par lots. */
async function ecrireParLots(sid: string, maj: { eleveId: string; donnees: Record<string, unknown> }[]): Promise<void> {
  for (let i = 0; i < maj.length; i += TAILLE_LOT) {
    const lot = writeBatch(db);
    maj.slice(i, i + TAILLE_LOT).forEach((m) => lot.update(refParticipant(sid, m.eleveId), m.donnees));
    await lot.commit();
  }
}

/* ─────────────────────────────────────────────────────────────
   Fin forcée
   ───────────────────────────────────────────────────────────── */

/**
 * Met fin à la composition des élèves indiqués (seuls ceux « en cours » sont
 * concernés). Leurs réponses déjà enregistrées sont conservées et corrigées.
 * @returns nombre de copies arrêtées
 */
export async function arreterCopies(
  sid: string,
  participants: ParticipantEvaluation[],
  profUid: string,
  motif: 'fin_forcee' | 'cloture_globale' = 'fin_forcee'
): Promise<number> {
  const cibles = participants.filter((p) => p.etat === 'en_cours');
  await ecrireParLots(
    sid,
    cibles.map((p) => ({
      eleveId: p.eleveId,
      donnees: { etat: 'interrompu', motifFin: motif, termineLe: serverTimestamp(), interrompuPar: profUid },
    }))
  );
  // Correction immédiate des copies arrêtées (sinon le serveur le fait dans les 5 minutes)
  if (cibles.length > 0) lancerCorrection(sid).catch((e) => console.warn('[contrôle] correction différée :', e));
  return cibles.length;
}

/**
 * Arrête l'évaluation pour tous : copies en cours arrêtées, puis session clôturée
 * (les élèves qui n'ont pas commencé ne peuvent plus entrer ; ils seront « absents »).
 */
export async function arreterPourTous(
  sid: string,
  participants: ParticipantEvaluation[],
  profUid: string
): Promise<number> {
  const n = await arreterCopies(sid, participants, profUid, 'cloture_globale');
  await cloturerEvaluation(sid, 'manuelle');
  lancerCorrection(sid).catch((e) => console.warn('[contrôle] correction différée :', e));
  return n;
}

/* ─────────────────────────────────────────────────────────────
   Prolongation
   ───────────────────────────────────────────────────────────── */

/**
 * Ajoute `minutes` au temps des élèves indiqués (en attente ou en cours),
 * plafonné à PROLONGATION_MAX au total. Peut dépasser la fermeture du créneau.
 * @returns { prolonges, plafonnes } — plafonnes : élèves déjà au maximum
 */
export async function prolonger(
  sid: string,
  participants: ParticipantEvaluation[],
  minutes: number
): Promise<{ prolonges: number; plafonnes: number }> {
  const r = calculerProlongations(participants, minutes);
  const maj = r.maj.map((m) => ({ eleveId: m.eleveId, donnees: { prolongationMinutes: m.prolongationMinutes } }));
  const plafonnes = r.plafonnes;
  await ecrireParLots(sid, maj);
  return { prolonges: maj.length, plafonnes };
}

/* ─────────────────────────────────────────────────────────────
   Modification avant l'ouverture
   ───────────────────────────────────────────────────────────── */

/**
 * Enregistre les changements (refusé par les règles une fois l'ouverture passée)
 * et prévient les élèves si demandé.
 */
export async function modifierAvantOuverture(session: SessionEvaluation, m: ModificationSession): Promise<void> {
  const erreur = verifierModification(m);
  if (erreur) throw new Error(erreur);
  if (Date.now() >= session.debutLe.toMillis()) {
    throw new Error("L'évaluation est déjà ouverte : son horaire ne peut plus être modifié.");
  }
  try {
    await updateDoc(doc(db, COL_EVALUATIONS, session.id), {
      titre: m.titre.trim(),
      debutLe: Timestamp.fromDate(m.debut),
      finLe: Timestamp.fromDate(m.fin),
      dureeMinutes: m.dureeMinutes,
      'options.seuilSorties': m.seuilSorties,
      modifieLe: serverTimestamp(),
    });
  } catch (e: any) {
    throw new Error(
      e?.code === 'permission-denied'
        ? "Modification refusée : l'évaluation est peut-être déjà ouverte."
        : 'Enregistrement impossible. Vérifiez la connexion et réessayez.'
    );
  }

  if (m.notifier) {
    const quand = m.debut.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const jusqua = m.fin.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const duree = m.dureeMinutes ? ` Durée : ${m.dureeMinutes} min.` : '';
    // Non bloquant : une notification manquée ne doit pas annuler la modification
    (async () => {
      for (let i = 0; i < session.eleveIds.length; i += 10) {
        await Promise.allSettled(
          session.eleveIds.slice(i, i + 10).map((eleveId) =>
            creerNotification({
              destinataireId: eleveId,
              destinataireRole: 'eleve',
              type: 'annonce',
              titre: `Évaluation modifiée : ${m.titre.trim()}`,
              message: `Nouvel horaire : ouverture ${quand} (jusqu'à ${jusqua}).${duree}`,
              lienAction: `/eleve/evaluations/${session.id}`,
              labelAction: "Voir l'évaluation",
              emetteurId: session.profId,
              emetteurNom: session.profNom,
              entiteId: session.id,
              entiteType: 'autre',
              canal: 'in_app',
            })
          )
        );
      }
    })().catch((e) => console.warn('[contrôle] notifications partielles :', e));
  }
}

/* ─────────────────────────────────────────────────────────────
   Journal d'un élève, en direct
   ───────────────────────────────────────────────────────────── */
export function ecouterEvenements(
  sid: string,
  eleveId: string,
  surChange: (liste: EvenementSurveillance[]) => void,
  surErreur: (e: Error) => void
): () => void {
  return onSnapshot(
    query(collection(db, COL_EVALUATIONS, sid, SOUS_COL_PARTICIPANTS, eleveId, SOUS_COL_EVENEMENTS), orderBy('survenuLe', 'asc')),
    (snap) => surChange(snap.docs.map((d) => ({ id: d.id, ...(d.data() as EvenementSurveillance) }))),
    surErreur
  );
}
