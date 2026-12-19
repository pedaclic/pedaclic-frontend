/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 5) : règles PURES de la salle de contrôle
 * ============================================================================
 * Sans Firebase : testé par scripts/tests-phase67/test-etape5.mjs.
 *   • calculerProlongations() : nouvelles minutes par élève (plafond 120)
 *   • verifierModification()  : contrôles avant de modifier une évaluation
 *
 * Placement : src/utils/controleEvaluation.ts
 * ============================================================================
 */

/** Prolongation maximale par élève (minutes) — même plafond que les règles Firestore. */
export const PROLONGATION_MAX = 120;

/** Champs utiles d'un participant (évite d'importer les types Firestore). */
interface ParticipantProlongeable {
  eleveId: string;
  etat: string;
  prolongationMinutes?: number;
}

/**
 * Ajoute `minutes` aux élèves en attente ou en cours, plafonné à PROLONGATION_MAX.
 * Les élèves qui ont remis, ont été arrêtés ou sont absents ne sont pas concernés.
 * @returns maj (élèves à modifier) et plafonnes (déjà au maximum)
 */
export function calculerProlongations(
  participants: ParticipantProlongeable[],
  minutes: number
): { maj: { eleveId: string; prolongationMinutes: number }[]; plafonnes: number } {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > PROLONGATION_MAX) {
    throw new Error(`Durée invalide (1 à ${PROLONGATION_MAX} minutes).`);
  }
  const maj: { eleveId: string; prolongationMinutes: number }[] = [];
  let plafonnes = 0;
  for (const p of participants) {
    if (p.etat !== 'en_cours' && p.etat !== 'en_attente') continue;
    const actuel = p.prolongationMinutes || 0;
    const nouveau = Math.min(PROLONGATION_MAX, actuel + minutes);
    if (nouveau === actuel) plafonnes++;
    else maj.push({ eleveId: p.eleveId, prolongationMinutes: nouveau });
  }
  return { maj, plafonnes };
}

export interface ModificationSession {
  titre: string;
  debut: Date;
  fin: Date;
  /** null = pas de durée individuelle (seul le créneau compte). */
  dureeMinutes: number | null;
  /** 0 = avertissements illimités. */
  seuilSorties: number;
  /** Prévenir les élèves du nouvel horaire. */
  notifier: boolean;
}

/** Contrôles (messages en français) ; null si tout est correct. `maintenant` en ms. */
export function verifierModification(m: ModificationSession, maintenant = Date.now()): string | null {
  if (!m.titre.trim()) return 'Indiquez le titre affiché aux élèves.';
  if (isNaN(m.debut.getTime()) || isNaN(m.fin.getTime())) return "Dates d'ouverture et de fermeture invalides.";
  if (m.fin <= m.debut) return "La fermeture doit être après l'ouverture.";
  if (m.fin.getTime() <= maintenant) return 'La fermeture est déjà passée.';
  if (m.dureeMinutes !== null) {
    if (!Number.isInteger(m.dureeMinutes) || m.dureeMinutes < 1 || m.dureeMinutes > 600)
      return 'La durée par élève doit être un nombre entier de minutes (1 à 600).';
    if (m.dureeMinutes * 60_000 > m.fin.getTime() - m.debut.getTime())
      return 'La durée par élève dépasse la longueur du créneau.';
  }
  if (!Number.isInteger(m.seuilSorties) || m.seuilSorties < 0 || m.seuilSorties > 20)
    return "Le seuil d'avertissements doit être compris entre 0 (illimité) et 20.";
  return null;
}
