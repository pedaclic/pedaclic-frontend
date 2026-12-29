// ============================================================
// PedaClic — Phase 78 : période affichée dans la feuille de suivi
// ------------------------------------------------------------
// « Jour », « Semaine » et « Mois » se calculent autour de la DATE DE
// L'APPEL choisie par le professeur, et non d'aujourd'hui :
//   21/12/2026 → le 21 ; du lundi 21 au dimanche 27 ; tout décembre.
// Calculs en UTC à midi : aucun décalage de jour, quel que soit le fuseau.
// Tests : node scripts/tests-phase78/test-bilan.mjs
// ============================================================

export type PeriodeSuivi = 'jour' | 'semaine' | 'mois';

const enDate = (iso: string): Date => new Date(`${iso}T12:00:00Z`);
const enIso = (d: Date): string => d.toISOString().slice(0, 10);
const formater = (d: Date, options: Intl.DateTimeFormatOptions): string =>
  d.toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' });

/** 2026-12-21 → « lundi 21 décembre 2026 » */
export const jourEnClair = (iso: string): string =>
  formater(enDate(iso), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function bornesSuivi(periode: PeriodeSuivi, date: string): { debut: string; fin: string; label: string } {
  const d = enDate(date);
  if (periode === 'jour') return { debut: date, fin: date, label: jourEnClair(date) };

  if (periode === 'mois') {
    const an = d.getUTCFullYear();
    const mois = d.getUTCMonth();
    return {
      debut: enIso(new Date(Date.UTC(an, mois, 1, 12))),
      fin: enIso(new Date(Date.UTC(an, mois + 1, 0, 12))),
      label: formater(d, { month: 'long', year: 'numeric' }),
    };
  }

  // Semaine du lundi au dimanche
  const depuisLundi = (d.getUTCDay() + 6) % 7;
  const lundi = new Date(d);
  lundi.setUTCDate(d.getUTCDate() - depuisLundi);
  const dimanche = new Date(lundi);
  dimanche.setUTCDate(lundi.getUTCDate() + 6);
  const memeMois = lundi.getUTCMonth() === dimanche.getUTCMonth();
  return {
    debut: enIso(lundi),
    fin: enIso(dimanche),
    label: `semaine du ${formater(lundi, memeMois ? { day: 'numeric' } : { day: 'numeric', month: 'long' })} au ${
      formater(dimanche, { day: 'numeric', month: 'long', year: 'numeric' })}`,
  };
}
