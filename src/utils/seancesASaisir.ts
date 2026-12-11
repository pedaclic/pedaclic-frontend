// ============================================================
// PedaClic — Phase 64 : séances « À saisir » d'un cahier
// ------------------------------------------------------------
// Logique PURE (aucun appel Firestore) : à partir de l'emploi du
// temps du professeur et des séances déjà enregistrées, liste ce
// qu'il reste à mettre à jour dans UN cahier :
//
//   1) créneaux passés SANS séance : un cours de l'emploi du temps
//      de cette classe, déjà terminé, qui n'a aucune séance ;
//   2) séances « Planifié » dont la date (et l'heure de fin) est
//      passée : elles attendent d'être clôturées
//      (Réalisé / Reporté / Annulé).
//
// Les règles d'appariement sont EXACTEMENT celles du bandeau
// « Aujourd'hui » (EdtAujourdhui, Phases 52 et 55) :
//   • trouverCahierPourCreneau   → créneau ↔ cahier ;
//   • creneauValideLe            → créneaux datés (pas de fausse
//                                  alerte après un changement d'horaire) ;
//   • associerSeancesAuxCreneaux → créneau ↔ séance du même jour.
// Toute séance existante, quel que soit son statut (y compris
// « Annulé »), compte comme saisie pour son créneau.
// ============================================================

import type { CahierTextes, EntreeCahier } from '../types/cahierTextes.types';
import type { CreneauContexte } from '../types/emploiDuTemps.types';
import { JOURS_SEMAINE } from '../types/emploiDuTemps.types';
import { creneauValideLe, cleDate } from './emploiDuTempsUtils';
import { cleJourEntree, trouverCahierPourCreneau, associerSeancesAuxCreneaux } from './liensSeances';

/** Un cours passé pour lequel aucune séance n'a été saisie */
export interface CreneauManquant {
  /** Clé unique : `${cle du créneau}@${date}` */
  cle: string;
  /** Date du cours « YYYY-MM-DD » (pré-remplit la nouvelle séance) */
  date: string;
  heureDebut: string;
  heureFin: string;
  salle: string;
  activite: string;
}

/** Résultat du calcul pour un cahier */
export interface ResultatASaisir {
  creneauxManquants: CreneauManquant[];
  planifieesEchues: EntreeCahier[];
  /** Somme des deux listes (badge / compteur) */
  total: number;
}

export const RESULTAT_VIDE: ResultatASaisir = { creneauxManquants: [], planifieesEchues: [], total: 0 };

/** Heure locale « HH:mm » (comparable aux heures des créneaux) */
function heureCourante(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Premier jour suivi pour un cahier (clé « YYYY-MM-DD ») :
 * le plus tardif entre la rentrée (1er jour du mois de rentrée de
 * l'année scolaire du cahier) et le jour de création du cahier.
 * → aucun cours antérieur à la création du cahier n'est réclamé.
 */
export function debutSuivi(cahier: Pick<CahierTextes, 'anneeScolaire' | 'createdAt'>, moisRentree: number): string {
  const anneeDebut = Number(String(cahier.anneeScolaire).slice(0, 4));
  const rentree = Number.isFinite(anneeDebut)
    ? cleDate(new Date(anneeDebut, Math.max(1, Math.min(12, moisRentree)) - 1, 1))
    : '';
  const creation = cahier.createdAt?.toDate ? cleDate(cahier.createdAt.toDate()) : '';
  return rentree > creation ? rentree : creation; // comparaison lexicographique = chronologique
}

/** Créneaux de l'emploi du temps qui appartiennent à CE cahier */
export function creneauxDuCahier(
  cahier: CahierTextes,
  cahiersProf: CahierTextes[],
  creneaux: CreneauContexte[],
): CreneauContexte[] {
  // La liste complète des cahiers du professeur est nécessaire pour que
  // l'appariement soit identique au bandeau (même classe + matière dans
  // deux établissements, groupes…). À défaut, on se limite à ce cahier.
  const liste = cahiersProf.some(c => c.id === cahier.id) ? cahiersProf : [...cahiersProf, cahier];
  return creneaux.filter(c => trouverCahierPourCreneau(liste, {
    classe: c.classe, matiere: c.matiere, groupeId: c.groupeId, etablissementId: c.etablissementId,
  })?.id === cahier.id);
}

/**
 * Calcule les séances à mettre à jour d'un cahier.
 * @param debut       premier jour suivi « YYYY-MM-DD » (voir debutSuivi)
 * @param maintenant  instant de référence (paramètre pour les tests)
 */
export function calculerSeancesASaisir(params: {
  creneaux: CreneauContexte[];   // créneaux DÉJÀ filtrés pour ce cahier
  entrees: EntreeCahier[];       // séances du cahier (au moins sur la période)
  debut: string;
  maintenant?: Date;
  /** Phase 65 — true si la date est sans cours (férié, vacances, grève…) */
  estSansCours?: (cle: string) => boolean;
}): ResultatASaisir {
  const { creneaux, entrees, debut } = params;
  const maintenant = params.maintenant ?? new Date();
  const aujourdhui = cleDate(maintenant);
  const heure = heureCourante(maintenant);

  // ── 1. Séances regroupées par jour (même clé que l'éditeur) ──
  const parJour = new Map<string, EntreeCahier[]>();
  entrees.forEach(e => {
    const k = cleJourEntree(e);
    if (k) parJour.set(k, [...(parJour.get(k) ?? []), e]);
  });

  // ── 2. Créneaux passés sans séance, jour par jour ──
  const creneauxManquants: CreneauManquant[] = [];
  if (creneaux.length > 0 && debut && debut <= aujourdhui) {
    const [a, m, j] = debut.split('-').map(Number);
    const jourCourant = new Date(a, m - 1, j);
    // Garde-fou : 400 jours au maximum (une année scolaire)
    for (let i = 0; i < 400; i++) {
      const cle = cleDate(jourCourant);
      if (cle > aujourdhui) break;
      const idx = jourCourant.getDay(); // 0 = dimanche (aucun cours)
      // Phase 65 : jour férié, vacances ou jour sans cours → rien n'est réclamé
      if (idx >= 1 && idx <= 6 && !(params.estSansCours?.(cle))) {
        const jour = JOURS_SEMAINE[idx - 1].valeur;
        // Cours de ce jour, valables à cette date, et TERMINÉS
        const duJour = creneaux.filter(c =>
          c.jour === jour &&
          creneauValideLe(c, cle) &&
          (cle < aujourdhui || c.heureFin <= heure)
        );
        if (duJour.length > 0) {
          const associes = associerSeancesAuxCreneaux(duJour, parJour.get(cle) ?? []);
          duJour.forEach(c => {
            if (!associes.has(c.cle)) {
              creneauxManquants.push({
                cle: `${c.cle}@${cle}`, date: cle,
                heureDebut: c.heureDebut, heureFin: c.heureFin,
                salle: c.salle ?? '', activite: c.activite ?? '',
              });
            }
          });
        }
      }
      jourCourant.setDate(jourCourant.getDate() + 1);
    }
  }

  // ── 3. Séances planifiées dont l'échéance est passée ──
  const planifieesEchues = entrees
    .filter(e => {
      if (e.statut !== 'planifie') return false;
      const k = cleJourEntree(e);
      if (!k) return false;
      // Toute séance planifiée échue compte, même antérieure au début du suivi
      return k < aujourdhui || (k === aujourdhui && !!e.heureFin && e.heureFin <= heure);
    })
    .sort((x, y) => cleJourEntree(x).localeCompare(cleJourEntree(y)) || (x.heureDebut ?? '').localeCompare(y.heureDebut ?? ''));

  return {
    creneauxManquants,
    planifieesEchues,
    total: creneauxManquants.length + planifieesEchues.length,
  };
}
