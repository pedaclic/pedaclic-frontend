/**
 * ============================================================================
 * CODES D'INVITATION DES CLASSES — PedaClic (audit sécurité 09/12/2026, lot 2)
 * ============================================================================
 * PROBLÈME (faille E1)
 *   Le code d'invitation d'une classe était stocké dans groupes_prof, lisible
 *   par TOUT utilisateur connecté : un élève pouvait lister toutes les classes
 *   avec leurs codes, en rejoindre n'importe laquelle et lire ses notes.
 *
 * SOLUTION (même principe que codes_parent)
 *   • codes_invitation/{CODE} = { groupeId, profId, dateCreation } :
 *     lecture UNITAIRE seulement — il faut connaître le code exact ;
 *     aucune liste possible (règle `list` réservée à l'admin).
 *   • groupes_prof n'est plus lisible que par le prof, l'admin, les MEMBRES
 *     de la classe et leurs parents.
 *   • Rejoindre une classe : code → groupeId (ce document) → appartenance
 *     (membres_groupe, dont la règle vérifie le code, le statut et
 *     l'échéance) → lecture de la classe → inscription.
 *
 * Les codes existants sont recopiés par la migration admin (carte
 * « Maintenance ») et réparés automatiquement à l'ouverture des groupes
 * par le professeur (assurerCodesInvitation).
 * ============================================================================
 */

import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';

const COL_CODES = 'codes_invitation';

/** Le code est-il encore libre (aucune correspondance enregistrée) ? */
export async function codeInvitationLibre(code: string): Promise<boolean> {
  const snap = await getDoc(doc(db, COL_CODES, code));
  return !snap.exists();
}

/** Retrouve la classe correspondant à un code (null si inconnu). */
export async function resoudreCodeInvitation(code: string): Promise<string | null> {
  const snap = await getDoc(doc(db, COL_CODES, code));
  return snap.exists() ? (snap.data().groupeId as string) : null;
}

/**
 * Enregistre la correspondance code → classe (si absente).
 * La règle Firestore vérifie que le code est bien celui de la classe et que
 * l'auteur en est le professeur (ou l'admin).
 */
export async function enregistrerCodeInvitation(
  code: string,
  groupeId: string,
  profId: string
): Promise<void> {
  const ref = doc(db, COL_CODES, code);
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  await setDoc(ref, { groupeId, profId, dateCreation: new Date() });
}

/** Supprime une correspondance (ancien code après renouvellement). Non bloquant. */
export async function supprimerCodeInvitation(code: string | null | undefined): Promise<void> {
  if (!code) return;
  try {
    await deleteDoc(doc(db, COL_CODES, code));
  } catch (e) {
    console.warn('[codesInvitation] Ancien code non supprimé :', e);
  }
}

/** Réparations déjà tentées pendant la session (évite des lectures répétées). */
const dejaVerifies = new Set<string>();

/**
 * Auto-réparation, appelée à l'ouverture des groupes par le professeur :
 * crée la correspondance manquante de chaque code. Non bloquant.
 */
export async function assurerCodesInvitation(
  groupes: { id: string; codeInvitation?: string; profId?: string }[]
): Promise<void> {
  for (const g of groupes) {
    if (!g.codeInvitation || !g.profId || dejaVerifies.has(g.codeInvitation)) continue;
    dejaVerifies.add(g.codeInvitation);
    try {
      await enregistrerCodeInvitation(g.codeInvitation, g.id, g.profId);
    } catch (e) {
      console.warn('[codesInvitation] Correspondance non créée pour', g.id, e);
    }
  }
}
