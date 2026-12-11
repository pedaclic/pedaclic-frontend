// ============================================================
// PedaClic — Phase 64 : hooks du filtre « À saisir »
// ------------------------------------------------------------
//   • useSeancesASaisir   : détail d'UN cahier (CahierDetailPage)
//   • useCompteursASaisir : badge par cahier (CahierTextesPage)
//
// SÉCURITÉ : uniquement des LECTURES déjà autorisées par les règles
// Firestore actuelles, et toujours filtrées sur le professeur
// connecté (profId == uid) :
//   - emplois_du_temps_prof  (profId + anneeScolaire)  → même requête que le bandeau ;
//   - cahiers_textes         (profId + anneeScolaire)  → même requête que la liste ;
//   - entrees_cahier         (cahierId + profId + date) → même requête que le bandeau.
// Aucune écriture ici : les mises à jour passent par les fonctions
// existantes (updateEntree / éditeur de séance).
// Les hooks ne font RIEN si `actif` est faux (cahier d'un collègue,
// cahier partagé consulté, administrateur…).
// ============================================================

import { useEffect, useMemo, useState } from 'react';
import { subscribeEmploisProfAnnee } from '../services/emploiDuTempsService';
import { subscribeToCahiers, getEntreesCahierPeriode } from '../services/cahierTextesService';
import type { CahierTextes, EntreeCahier } from '../types/cahierTextes.types';
import type { EmploiDuTempsProf } from '../types/emploiDuTemps.types';
import { aplatirCreneaux } from '../utils/emploiDuTempsUtils';
import { useAnneesScolaires } from './useAnneesScolaires';
import {
  calculerSeancesASaisir, creneauxDuCahier, debutSuivi,
  RESULTAT_VIDE, type ResultatASaisir,
} from '../utils/seancesASaisir';
// Phase 65 — jours fériés, vacances et jours sans cours exclus du calcul
import { subscribeCalendrierNational, subscribeJoursSansCoursProf } from '../services/joursSansCoursService';
import type { JourNational, JourSansCours } from '../types/joursSansCours.types';
import { filtreSansCours } from '../utils/joursSansCours';
import { cleJourEntree, lundiDeSemaine } from '../utils/liensSeances';
import { cleDate } from '../utils/emploiDuTempsUtils';

/** Rafraîchit « maintenant » toutes les 5 min (un cours qui se termine entre dans la liste) */
function useMaintenant(actif: boolean): Date {
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => {
    if (!actif) return;
    const id = window.setInterval(() => setMaintenant(new Date()), 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [actif]);
  return maintenant;
}

/** Emplois du temps personnels du professeur pour une année */
function useEmploisProf(profId: string | undefined, annee: string | undefined, actif: boolean) {
  const [emplois, setEmplois] = useState<EmploiDuTempsProf[] | null>(null);
  useEffect(() => {
    if (!actif || !profId || !annee) { setEmplois(null); return; }
    // Erreur silencieuse : le filtre est une aide, il ne bloque jamais la page
    const unsub = subscribeEmploisProfAnnee(profId, annee, setEmplois, () => setEmplois([]));
    return () => unsub();
  }, [profId, annee, actif]);
  return emplois;
}

// ─────────────────────────────────────────────────────────────
// 0. JOURS SANS COURS (Phase 65)
//    Calendrier national de l'année + jours déclarés par le professeur.
//    `charge` passe à true quand les deux sources ont répondu.
// ─────────────────────────────────────────────────────────────
export function useJoursSansCours(profId: string | undefined, annee: string | undefined, actif = true) {
  const [national, setNational] = useState<JourNational[] | null>(null);
  const [perso, setPerso] = useState<JourSansCours[] | null>(null);
  useEffect(() => {
    if (!actif || !annee) { setNational(null); return; }
    return subscribeCalendrierNational(annee, setNational);
  }, [annee, actif]);
  useEffect(() => {
    if (!actif || !profId) { setPerso(null); return; }
    return subscribeJoursSansCoursProf(profId, setPerso);
  }, [profId, actif]);
  return {
    national: national ?? [],
    perso: perso ?? [],
    charge: national !== null && perso !== null,
  };
}

// ─────────────────────────────────────────────────────────────
// 1. DÉTAIL D'UN CAHIER
//    Les séances sont celles DÉJÀ chargées par la page (temps réel) :
//    aucune requête supplémentaire sur entrees_cahier.
// ─────────────────────────────────────────────────────────────
export function useSeancesASaisir(params: {
  cahier: CahierTextes | null;
  entrees: EntreeCahier[];
  actif: boolean; // true uniquement pour le propriétaire du cahier
}): { resultat: ResultatASaisir; chargement: boolean } {
  const { cahier, entrees, actif } = params;
  const { config } = useAnneesScolaires();
  const maintenant = useMaintenant(actif);
  const profId = cahier?.profId;
  const annee = cahier?.anneeScolaire;

  const emplois = useEmploisProf(profId, annee, actif);
  const jours = useJoursSansCours(profId, annee, actif);

  // Cahiers du professeur (même année) : appariement identique au bandeau
  const [cahiersProf, setCahiersProf] = useState<CahierTextes[] | null>(null);
  useEffect(() => {
    if (!actif || !profId || !annee) { setCahiersProf(null); return; }
    const unsub = subscribeToCahiers(profId, annee, setCahiersProf, () => setCahiersProf([]));
    return () => unsub();
  }, [profId, annee, actif]);

  const resultat = useMemo(() => {
    if (!actif || !cahier || !emplois || !cahiersProf || !jours.charge) return RESULTAT_VIDE;
    const creneaux = creneauxDuCahier(cahier, cahiersProf, aplatirCreneaux(emplois));
    return calculerSeancesASaisir({
      creneaux, entrees, debut: debutSuivi(cahier, config.moisRentree), maintenant,
      estSansCours: filtreSansCours(
        { cahierId: cahier.id, etablissementId: cahier.etablissementId ?? null },
        jours.national, jours.perso,
      ),
    });
  }, [actif, cahier, emplois, cahiersProf, entrees, config.moisRentree, maintenant, jours.charge, jours.national, jours.perso]);

  return { resultat, chargement: actif && (!emplois || !cahiersProf || !jours.charge) };
}

// ─────────────────────────────────────────────────────────────
// 2. COMPTEURS POUR LA LISTE DES CAHIERS
//    Une lecture (getDocs) par cahier de l'année en cours ayant au
//    moins un créneau — comme le bandeau « Aujourd'hui ».
// ─────────────────────────────────────────────────────────────
export function useCompteursASaisir(params: {
  profId: string | undefined;
  annee: string;
  cahiers: CahierTextes[];
}): {
  compteurs: Map<string, number>;
  /** Phase 65 — séances non saisies de la SEMAINE PRÉCÉDENTE, par cahier (rappel) */
  semainePrecedente: Map<string, number>;
  chargement: boolean;
} {
  const { profId, annee, cahiers } = params;
  const { config } = useAnneesScolaires();
  const actif = !!profId && !!annee;
  const maintenant = useMaintenant(actif);
  const emplois = useEmploisProf(profId, annee, actif);
  const jours = useJoursSansCours(profId, annee, actif);

  // Cahiers concernés : les MIENS, de l'année en cours, non archivés
  const cahiersAnnee = useMemo(
    () => cahiers.filter(c => c.profId === profId && c.anneeScolaire === annee && !(c.isArchived ?? false)),
    [cahiers, profId, annee]
  );
  // Clé stable : on ne relit Firestore que si la liste des cahiers change
  const cleCahiers = cahiersAnnee.map(c => c.id).sort().join('|');

  const [compteurs, setCompteurs] = useState<Map<string, number>>(new Map());
  const [semainePrecedente, setSemainePrecedente] = useState<Map<string, number>>(new Map());
  const [chargement, setChargement] = useState(false);

  useEffect(() => {
    if (!actif || !emplois || !jours.charge) return;
    const creneaux = aplatirCreneaux(emplois);
    // Cahier → ses créneaux (les cahiers sans cours ne sont pas interrogés)
    const cibles = cahiersAnnee
      .map(c => ({ cahier: c, creneaux: creneauxDuCahier(c, cahiersAnnee, creneaux) }))
      .filter(x => x.creneaux.length > 0);
    if (cibles.length === 0) { setCompteurs(new Map()); setSemainePrecedente(new Map()); return; }

    // Phase 65 — bornes de la semaine précédente (lundi → samedi soir)
    const lundiPrec = lundiDeSemaine(-1, maintenant);
    const finPrec = new Date(lundiPrec); finPrec.setDate(finPrec.getDate() + 5); finPrec.setHours(23, 59, 0, 0);
    const cleLundiPrec = cleDate(lundiPrec);

    let annule = false;
    setChargement(true);
    Promise.all(cibles.map(async ({ cahier, creneaux: crx }) => {
      const debut = debutSuivi(cahier, config.moisRentree);
      const [a, m, j] = debut.split('-').map(Number);
      // Marge d'un jour de chaque côté : les séances sont stockées à minuit UTC
      const de = new Date(a, m - 1, j - 1);
      const a2 = new Date(maintenant); a2.setDate(a2.getDate() + 1);
      try {
        const entrees = await getEntreesCahierPeriode(cahier.id, cahier.profId, de, a2);
        const estSansCours = filtreSansCours(
          { cahierId: cahier.id, etablissementId: cahier.etablissementId ?? null },
          jours.national, jours.perso,
        );
        const total = calculerSeancesASaisir({ creneaux: crx, entrees, debut, maintenant, estSansCours }).total;
        // Semaine précédente : même calcul, arrêté au samedi soir et démarré au lundi
        const prec = calculerSeancesASaisir({
          creneaux: crx, entrees, maintenant: finPrec, estSansCours,
          debut: debut > cleLundiPrec ? debut : cleLundiPrec,
        });
        const nbPrec = prec.creneauxManquants.length +
          prec.planifieesEchues.filter(e => cleJourEntree(e) >= cleLundiPrec).length;
        return [cahier.id, total, nbPrec] as const;
      } catch {
        return [cahier.id, 0, 0] as const; // un cahier en erreur ne bloque pas les autres
      }
    })).then(res => {
      if (annule) return;
      setCompteurs(new Map(res.map(([id, n]) => [id, n])));
      setSemainePrecedente(new Map(res.map(([id, , p]) => [id, p])));
      setChargement(false);
    });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif, emplois, cleCahiers, config.moisRentree, maintenant, jours.charge, jours.national, jours.perso]);

  return { compteurs, semainePrecedente, chargement };
}
