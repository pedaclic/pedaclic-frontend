// ============================================================
// PedaClic — Phase 65 : jours sans cours (logique PURE)
// ------------------------------------------------------------
// Dit si une date (« YYYY-MM-DD ») est sans cours pour un cours donné
// (cahier + établissement), d'après le calendrier national et les
// jours déclarés par le professeur. Bornes incluses ; les clés se
// comparent comme des chaînes (ordre lexicographique = chronologique).
// ============================================================

import type { ContexteCours, JourNational, JourSansCours } from '../types/joursSansCours.types';

/** Le jour du professeur s'applique-t-il à ce cours ? */
function concerne(j: JourSansCours, ctx: ContexteCours): boolean {
  if (j.portee === 'tous') return true;
  if (j.portee === 'etablissement') return !!j.etablissementId && j.etablissementId === ctx.etablissementId;
  if (j.portee === 'cahier') return !!j.cahierId && j.cahierId === ctx.cahierId;
  return false;
}

/**
 * Libellé du motif si la date est sans cours pour ce contexte, sinon null.
 * Le calendrier national passe en premier (jour férié, vacances).
 */
export function motifSansCours(
  cle: string,
  ctx: ContexteCours,
  national: JourNational[],
  perso: JourSansCours[],
): string | null {
  const n = national.find(j => j.du <= cle && cle <= j.au);
  if (n) return n.libelle;
  const p = perso.find(j => j.du <= cle && cle <= j.au && concerne(j, ctx));
  if (p) return p.libelle?.trim() || p.motif;
  return null;
}

/** Prédicat prêt à l'emploi pour calculerSeancesASaisir */
export function filtreSansCours(
  ctx: ContexteCours,
  national: JourNational[],
  perso: JourSansCours[],
): (cle: string) => boolean {
  if (national.length === 0 && perso.length === 0) return () => false;
  return cle => motifSansCours(cle, ctx, national, perso) !== null;
}
