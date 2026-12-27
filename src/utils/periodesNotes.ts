// ============================================================
// PedaClic — Périodes des feuilles de notes (logique PURE)
// ------------------------------------------------------------
// Extrait de FeuillesNotesManager.tsx (Phase 70) pour être partagé
// avec l'import Google Sheets : une même période donne partout les
// mêmes dates et le même libellé.
// ============================================================
import type { PeriodeType } from '../types/feuillesNotes.types';

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août',
  'Septembre', 'Octobre', 'Novembre', 'Décembre'];

/** 1 → « 1er », 2 → « 2e » (avant : « 2er trimestre ») */
const ordinal = (n: number) => (n === 1 ? '1er' : `${n}e`);

/**
 * Dates et libellé d'une période.
 * @param annee année de la rentrée (2026 pour « 2026-2027 »)
 * @param index rang de la période, à partir de 0
 */
export function getPeriodeDates(type: PeriodeType, annee: number, index: number): { debut: Date; fin: Date; label: string } {
  const pas = type === 'mensuelle' ? 1 : type === 'trimestrielle' ? 3 : 6;
  const debut = new Date(annee, 8 + index * pas, 1);          // septembre = mois 8
  const fin = new Date(annee, 8 + (index + 1) * pas, 0);      // dernier jour de la période
  const label =
    type === 'mensuelle' ? `${MOIS[debut.getMonth()]} ${debut.getFullYear()}`
      : type === 'trimestrielle' ? `${ordinal(index + 1)} trimestre`
        : `${ordinal(index + 1)} semestre`;
  return { debut, fin, label };
}

/** Nombre de périodes proposées dans l'année scolaire */
export const NB_PERIODES: Record<PeriodeType, number> = { mensuelle: 10, trimestrielle: 3, semestrielle: 2 };
