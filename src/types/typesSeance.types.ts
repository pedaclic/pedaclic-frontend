// ============================================================
// PedaClic — Phase 66 : types de séance modifiables
// ------------------------------------------------------------
// Deux niveaux :
//   1) CATALOGUE COMMUN — settings/types_seance (administration) :
//      • les 11 types d'ORIGINE : libellé, icône, couleur, ordre,
//        masquage pour tous (jamais supprimés, codes figés) ;
//      • des types AJOUTÉS (codes « a_… »).
//   2) RÉGLAGES DU PROFESSEUR PREMIUM — types_seance_prof/{uid} :
//      • types communs masqués dans SON menu ;
//      • types PERSONNELS (codes « p_… »).
// La séance enregistre toujours le CODE (champ typeContenu) et une
// copie du libellé (typeInfo) : renommer ou masquer un type ne
// modifie jamais une séance existante.
// ============================================================

export type OrigineType = 'base' | 'admin' | 'prof';

/** Un type tel que stocké (catalogue commun ou types personnels) */
export interface TypeSeanceDef {
  cle: string;
  label: string;
  emoji: string;
  color: string;   // « #RRGGBB »
  actif: boolean;  // false = masqué du menu (les séances existantes le gardent)
  ordre: number;
}

/** Document settings/types_seance */
export interface CatalogueTypesAdmin {
  /** Modifications des types d'origine + types ajoutés (ordre libre) */
  types: TypeSeanceDef[];
}

/** Document types_seance_prof/{uid} */
export interface TypesSeanceProf {
  profId: string;
  /** Codes des types communs masqués dans le menu de CE professeur */
  masques: string[];
  /** Types personnels (codes « p_… ») */
  perso: TypeSeanceDef[];
}

/** Type résolu, prêt à afficher */
export interface TypeSeanceEffectif extends TypeSeanceDef {
  origine: OrigineType;
}

/** Plafond de types personnels (aussi vérifié par les règles Firestore) */
export const MAX_TYPES_PERSO = 30;
/** Plafond de types dans le catalogue commun */
export const MAX_TYPES_CATALOGUE = 60;
