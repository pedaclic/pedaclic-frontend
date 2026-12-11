// ============================================================
// PedaClic — Phase 66 : magasin partagé des types de séance
// ------------------------------------------------------------
// Une seule écoute Firestore pour toute l'application :
//   • le catalogue commun (dès le premier usage) ;
//   • les réglages du professeur connecté (si rôle prof ou admin).
// Utilisable :
//   • dans les composants : hook useTypesSeance() ;
//   • hors React (export PDF…) : lireInfoType().
// Tant que rien n'est chargé, les types d'origine s'affichent :
// le comportement est alors IDENTIQUE à celui d'avant la Phase 66.
// ============================================================

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '../hooks/useAuth';
import { subscribeCatalogueTypes, subscribeTypesProf } from '../services/typesSeanceService';
import type { CatalogueTypesAdmin, TypesSeanceProf, TypeSeanceEffectif } from '../types/typesSeance.types';
import type { TypeInfo } from '../types/cahierTextes.types';
import { catalogueCommun, typesPerso, infoType } from './typesSeance';

interface Etat {
  admin: CatalogueTypesAdmin | null;
  prof: TypesSeanceProf | null;
  uid: string | null;
  /** true dès que les réglages du professeur ont répondu (document absent compris) */
  profCharge: boolean;
  communs: TypeSeanceEffectif[];
  perso: TypeSeanceEffectif[];
}

let etat: Etat = { admin: null, prof: null, uid: null, profCharge: false, communs: catalogueCommun(null), perso: [] };
const abonnes = new Set<() => void>();
let stopAdmin: (() => void) | null = null;
let stopProf: (() => void) | null = null;

function maj(partiel: Partial<Etat>) {
  const suivant = { ...etat, ...partiel };
  suivant.communs = catalogueCommun(suivant.admin);
  suivant.perso = typesPerso(suivant.prof);
  etat = suivant;
  abonnes.forEach(f => f());
}

function assurerCatalogue() {
  if (!stopAdmin) stopAdmin = subscribeCatalogueTypes(admin => maj({ admin }));
}

function assurerProf(uid: string | null) {
  if (etat.uid === uid) return;
  stopProf?.(); stopProf = null;
  maj({ uid, prof: null, profCharge: false });
  if (uid) stopProf = subscribeTypesProf(uid, prof => maj({ prof, profCharge: true }));
}

const souscrire = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };
const lire = () => etat;

/** Hook : catalogue commun, types personnels et masquages du professeur */
export function useTypesSeance() {
  const { currentUser } = useAuth();
  const role = (currentUser as { role?: string } | null)?.role;
  // Réglages personnels : professeurs (et admins) uniquement
  const uid = currentUser?.uid && (role === 'prof' || role === 'admin') ? currentUser.uid : null;
  useEffect(() => { assurerCatalogue(); assurerProf(uid); }, [uid]);
  const e = useSyncExternalStore(souscrire, lire, lire);
  return useMemo(() => {
    const tous = [...e.communs, ...e.perso];
    return {
      communs: e.communs,
      perso: e.perso,
      masques: e.prof?.masques ?? [],
      profCharge: e.profCharge,
      /** Infos d'affichage d'un code (avec la copie enregistrée dans la séance) */
      info: (cle: string | undefined, copie?: TypeInfo | null) => infoType(cle, tous, copie),
    };
  }, [e]);
}

/** Lecture hors React (ex. export PDF) — même résolution que le hook */
export function lireInfoType(cle: string | undefined, copie?: TypeInfo | null): TypeInfo {
  assurerCatalogue();
  return infoType(cle, [...etat.communs, ...etat.perso], copie);
}
