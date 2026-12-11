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

  // Cahiers du professeur (même année) : appariement identique au bandeau
  const [cahiersProf, setCahiersProf] = useState<CahierTextes[] | null>(null);
  useEffect(() => {
    if (!actif || !profId || !annee) { setCahiersProf(null); return; }
    const unsub = subscribeToCahiers(profId, annee, setCahiersProf, () => setCahiersProf([]));
    return () => unsub();
  }, [profId, annee, actif]);

  const resultat = useMemo(() => {
    if (!actif || !cahier || !emplois || !cahiersProf) return RESULTAT_VIDE;
    const creneaux = creneauxDuCahier(cahier, cahiersProf, aplatirCreneaux(emplois));
    return calculerSeancesASaisir({
      creneaux, entrees, debut: debutSuivi(cahier, config.moisRentree), maintenant,
    });
  }, [actif, cahier, emplois, cahiersProf, entrees, config.moisRentree, maintenant]);

  return { resultat, chargement: actif && (!emplois || !cahiersProf) };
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
}): { compteurs: Map<string, number>; chargement: boolean } {
  const { profId, annee, cahiers } = params;
  const { config } = useAnneesScolaires();
  const actif = !!profId && !!annee;
  const maintenant = useMaintenant(actif);
  const emplois = useEmploisProf(profId, annee, actif);

  // Cahiers concernés : les MIENS, de l'année en cours, non archivés
  const cahiersAnnee = useMemo(
    () => cahiers.filter(c => c.profId === profId && c.anneeScolaire === annee && !(c.isArchived ?? false)),
    [cahiers, profId, annee]
  );
  // Clé stable : on ne relit Firestore que si la liste des cahiers change
  const cleCahiers = cahiersAnnee.map(c => c.id).sort().join('|');

  const [compteurs, setCompteurs] = useState<Map<string, number>>(new Map());
  const [chargement, setChargement] = useState(false);

  useEffect(() => {
    if (!actif || !emplois) return;
    const creneaux = aplatirCreneaux(emplois);
    // Cahier → ses créneaux (les cahiers sans cours ne sont pas interrogés)
    const cibles = cahiersAnnee
      .map(c => ({ cahier: c, creneaux: creneauxDuCahier(c, cahiersAnnee, creneaux) }))
      .filter(x => x.creneaux.length > 0);
    if (cibles.length === 0) { setCompteurs(new Map()); return; }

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
        return [cahier.id, calculerSeancesASaisir({ creneaux: crx, entrees, debut, maintenant }).total] as const;
      } catch {
        return [cahier.id, 0] as const; // un cahier en erreur ne bloque pas les autres
      }
    })).then(paires => {
      if (annule) return;
      setCompteurs(new Map(paires));
      setChargement(false);
    });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif, emplois, cleCahiers, config.moisRentree, maintenant]);

  return { compteurs, chargement };
}
