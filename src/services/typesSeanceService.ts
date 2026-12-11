// ============================================================
// PedaClic — Phase 66 : service des types de séance
// ------------------------------------------------------------
// SÉCURITÉ (voir firestore.rules) :
//   • settings/types_seance : lecture publique, écriture ADMIN (règle
//     `settings` existante) ;
//   • types_seance_prof/{uid} : le professeur PREMIUM propriétaire seul
//     (identifiant du document = uid → lecture sûre même s'il n'existe pas).
// Les données sont nettoyées ici ET contrôlées par les règles.
// ============================================================

import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import type { CatalogueTypesAdmin, TypeSeanceDef, TypesSeanceProf } from '../types/typesSeance.types';
import { MAX_TYPES_CATALOGUE, MAX_TYPES_PERSO } from '../types/typesSeance.types';

const REF_CATALOGUE = () => doc(db, 'settings', 'types_seance');
const refProf = (uid: string) => doc(db, 'types_seance_prof', uid);

/** Définition nettoyée, prête à écrire */
function nettoyer(t: TypeSeanceDef, i: number): TypeSeanceDef {
  return {
    cle: String(t.cle).slice(0, 48),
    label: String(t.label ?? '').trim().slice(0, 40),
    emoji: String(t.emoji ?? '').slice(0, 8),
    color: /^#[0-9a-fA-F]{6}$/.test(t.color) ? t.color : '#64748b',
    actif: t.actif !== false,
    ordre: i,
  };
}

// ── Catalogue commun ──

export function subscribeCatalogueTypes(onData: (c: CatalogueTypesAdmin | null) => void): () => void {
  return onSnapshot(
    REF_CATALOGUE(),
    snap => onData(snap.exists() ? { types: Array.isArray(snap.data().types) ? snap.data().types : [] } : null),
    () => onData(null), // illisible : on garde les types d'origine
  );
}

/** Enregistre le catalogue complet, dans l'ordre donné (admin uniquement) */
export async function enregistrerCatalogueTypes(types: TypeSeanceDef[]): Promise<void> {
  const propres = types.slice(0, MAX_TYPES_CATALOGUE).map(nettoyer);
  await setDoc(REF_CATALOGUE(), { types: propres, updatedAt: serverTimestamp() });
}

// ── Réglages du professeur ──

export function subscribeTypesProf(uid: string, onData: (p: TypesSeanceProf | null) => void): () => void {
  return onSnapshot(
    refProf(uid),
    snap => {
      if (!snap.exists()) { onData(null); return; }
      const d = snap.data();
      onData({
        profId: uid,
        masques: Array.isArray(d.masques) ? d.masques.filter((x: unknown) => typeof x === 'string') : [],
        perso: Array.isArray(d.perso) ? d.perso : [],
      });
    },
    () => onData(null), // non Premium ou hors ligne : menu commun seul
  );
}

export async function enregistrerTypesProf(uid: string, masques: string[], perso: TypeSeanceDef[]): Promise<void> {
  await setDoc(refProf(uid), {
    profId: uid,
    masques: [...new Set(masques)].slice(0, 80).map(m => String(m).slice(0, 48)),
    perso: perso.slice(0, MAX_TYPES_PERSO).map(nettoyer),
    updatedAt: serverTimestamp(),
  });
}
