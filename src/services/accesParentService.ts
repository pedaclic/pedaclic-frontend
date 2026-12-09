/**
 * ============================================================================
 * ACCÈS PARENT VÉRIFIABLE — PedaClic (audit sécurité 09/12/2026, étape 3)
 * ============================================================================
 * PROBLÈME
 *   Les liens parent ↔ enfant (`liens_parent_enfant`) ont des identifiants
 *   aléatoires : une règle Firestore ne peut pas les retrouver. Les règles
 *   autorisaient donc TOUT parent à lire les profils, résultats de quiz,
 *   progressions et feuilles de notes de TOUS les élèves.
 *
 * SOLUTION (même principe que `membres_groupe`, Phase 61)
 *   Deux collections à identifiant DÉTERMINISTE, vérifiables par une règle :
 *     • parents_eleves/{parentId}_{eleveId}   — ce parent suit cet élève ;
 *     • parents_groupes/{parentId}_{groupeId} — un enfant de ce parent est
 *       membre de ce groupe (accès aux feuilles de notes de la classe).
 *   Les règles vérifient leur création :
 *     • parents_eleves  : le lien (lienId) existe, est actif et relie bien
 *                         ce parent à cet élève ;
 *     • parents_groupes : parents_eleves existe ET l'élève est membre du
 *                         groupe (membres_groupe/{groupeId}_{eleveId}).
 *
 * SYNCHRONISATION
 *   `synchroniserAccesParent()` est appelée au chargement de l'espace parent
 *   (getEnfantsLies) : elle crée les documents manquants pour les liens
 *   existants (migration automatique, sans action de l'admin) et pour les
 *   nouvelles classes des enfants. Idempotente et non bloquante.
 * ============================================================================
 */

import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';

const COL_PARENTS_ELEVES = 'parents_eleves';
const COL_PARENTS_GROUPES = 'parents_groupes';

/** Identifiant déterministe parent ↔ élève. */
export const idParentEleve = (parentId: string, eleveId: string): string =>
  `${parentId}_${eleveId}`;

/** Identifiant déterministe parent ↔ groupe. */
export const idParentGroupe = (parentId: string, groupeId: string): string =>
  `${parentId}_${groupeId}`;

/**
 * Enregistre l'accès du parent à un élève (si absent).
 * @param lienId  Document liens_parent_enfant qui justifie l'accès
 */
export async function enregistrerAccesEnfant(
  parentId: string,
  eleveId: string,
  lienId: string
): Promise<void> {
  const ref = doc(db, COL_PARENTS_ELEVES, idParentEleve(parentId, eleveId));
  const snap = await getDoc(ref);
  if (snap.exists()) return; // déjà en place : rien à écrire
  await setDoc(ref, {
    parentId,
    eleveId,
    lienId,
    dateCreation: serverTimestamp(),
  });
}

/**
 * Enregistre l'accès du parent aux feuilles de notes d'un groupe (si absent).
 * @param eleveId  Enfant membre du groupe (justifie l'accès)
 */
export async function enregistrerAccesGroupe(
  parentId: string,
  groupeId: string,
  eleveId: string
): Promise<void> {
  const ref = doc(db, COL_PARENTS_GROUPES, idParentGroupe(parentId, groupeId));
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  await setDoc(ref, {
    parentId,
    groupeId,
    eleveId,
    dateCreation: serverTimestamp(),
  });
}

/** Retire l'accès du parent à un élève (révocation du lien). Non bloquant. */
export async function retirerAccesEnfant(parentId: string, eleveId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, COL_PARENTS_ELEVES, idParentEleve(parentId, eleveId)));
  } catch (e) {
    console.warn('[accesParent] Retrait de l\'accès impossible :', e);
  }
}

/** Synchronisations déjà faites pendant cette session (évite des écritures répétées). */
const dejaSynchronise = new Set<string>();

/**
 * Crée les accès vérifiables manquants pour les liens actifs d'un parent :
 *   1. parents_eleves pour chaque enfant lié ;
 *   2. parents_groupes pour chaque classe active de chaque enfant.
 * Chaque étape est NON BLOQUANTE : un échec isolé (ex. appartenance
 * membres_groupe manquante) n'empêche pas l'affichage du reste.
 *
 * @param liens  Liens actifs du parent : { id, enfantId }
 */
export async function synchroniserAccesParent(
  parentId: string,
  liens: { id: string; enfantId: string }[]
): Promise<void> {
  const cle = `${parentId}:${liens.map((l) => l.id).sort().join(',')}`;
  if (dejaSynchronise.has(cle)) return;

  // 1. Accès aux enfants (prérequis des lectures suivantes)
  for (const lien of liens) {
    try {
      await enregistrerAccesEnfant(parentId, lien.enfantId, lien.id);
    } catch (e) {
      console.warn('[accesParent] Accès enfant non enregistré :', lien.enfantId, e);
    }
  }

  // 2. Accès aux classes des enfants (feuilles de notes, fiche de la classe)
  //    On part des INSCRIPTIONS actives de l'enfant (lisibles par le parent
  //    grâce à parents_eleves) : la fiche de la classe, elle, ne devient
  //    lisible qu'APRÈS la création de parents_groupes (audit lot 2, E1).
  for (const lien of liens) {
    try {
      const inscriptions = await getDocs(
        query(
          collection(db, 'inscriptions_groupe'),
          where('eleveId', '==', lien.enfantId),
          where('statut', '==', 'actif')
        )
      );
      const groupeIds = new Set(
        inscriptions.docs.map((d) => d.data().groupeId as string).filter(Boolean)
      );
      for (const groupeId of groupeIds) {
        try {
          await enregistrerAccesGroupe(parentId, groupeId, lien.enfantId);
        } catch (e) {
          console.warn('[accesParent] Accès classe non enregistré :', groupeId, e);
        }
      }
    } catch (e) {
      console.warn('[accesParent] Classes de l\'enfant illisibles :', lien.enfantId, e);
    }
  }

  dejaSynchronise.add(cle);
}
