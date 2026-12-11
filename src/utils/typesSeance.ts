// ============================================================
// PedaClic — Phase 66 : types de séance (logique PURE)
// ------------------------------------------------------------
// Construit la liste effective des types à partir :
//   • des 11 types d'origine codés dans le programme (repli sûr) ;
//   • du catalogue commun de l'administration ;
//   • des réglages du professeur (masquages + types personnels).
// Aucune lecture Firestore ici.
// ============================================================

import { TYPE_CONTENU_CONFIG } from '../types/cahierTextes.types';
import type { TypeInfo, TypeContenuBase } from '../types/cahierTextes.types';
import type {
  CatalogueTypesAdmin, TypesSeanceProf, TypeSeanceDef, TypeSeanceEffectif,
} from '../types/typesSeance.types';

/** Codes d'origine, dans l'ordre historique du menu */
export const CODES_ORIGINE = Object.keys(TYPE_CONTENU_CONFIG) as TypeContenuBase[];
export const estCodeOrigine = (cle: string): cle is TypeContenuBase =>
  Object.prototype.hasOwnProperty.call(TYPE_CONTENU_CONFIG, cle);

/** Repli d'affichage pour un code inconnu (type supprimé, donnée ancienne…) */
export const TYPE_INCONNU: TypeInfo = { label: 'Autre type', emoji: '📌', color: '#64748b' };

const COULEUR_OK = /^#[0-9a-fA-F]{6}$/;

/** Nettoie une définition venant de la base (donnée non fiable) */
function propre(t: Partial<TypeSeanceDef> | undefined, ordreDefaut: number): TypeSeanceDef | null {
  if (!t || typeof t.cle !== 'string' || !t.cle) return null;
  const label = typeof t.label === 'string' ? t.label.trim().slice(0, 40) : '';
  return {
    cle: t.cle,
    label,
    emoji: typeof t.emoji === 'string' ? t.emoji.slice(0, 8) : '',
    color: typeof t.color === 'string' && COULEUR_OK.test(t.color) ? t.color : '#64748b',
    actif: t.actif !== false,
    ordre: typeof t.ordre === 'number' ? t.ordre : ordreDefaut,
  };
}

/**
 * Catalogue COMMUN effectif : types d'origine (éventuellement modifiés)
 * + types ajoutés par l'administration, triés par ordre.
 * Les types masqués sont INCLUS (actif = false) : ils restent
 * affichables pour les séances existantes.
 */
export function catalogueCommun(admin: CatalogueTypesAdmin | null): TypeSeanceEffectif[] {
  const modifs = new Map<string, TypeSeanceDef>();
  (admin?.types ?? []).forEach((t, i) => { const p = propre(t, 100 + i); if (p) modifs.set(p.cle, p); });

  const origine: TypeSeanceEffectif[] = CODES_ORIGINE.map((cle, i) => {
    const base = TYPE_CONTENU_CONFIG[cle];
    const m = modifs.get(cle);
    return {
      cle,
      label: m?.label || base.label,     // libellé vide → libellé d'origine
      emoji: m?.emoji || base.emoji,
      color: m?.color ?? base.color,
      actif: m ? m.actif : true,
      ordre: m ? m.ordre : i,
      origine: 'base',
    };
  });
  const ajoutes: TypeSeanceEffectif[] = [...modifs.values()]
    .filter(t => !estCodeOrigine(t.cle) && t.label)
    .map(t => ({ ...t, origine: 'admin' as const }));

  return [...origine, ...ajoutes].sort((a, b) => a.ordre - b.ordre);
}

/** Types personnels effectifs d'un professeur */
export function typesPerso(prof: TypesSeanceProf | null): TypeSeanceEffectif[] {
  return (prof?.perso ?? [])
    .map((t, i) => propre(t, i))
    .filter((t): t is TypeSeanceDef => !!t && !!t.label)
    .map(t => ({ ...t, origine: 'prof' as const }))
    .sort((a, b) => a.ordre - b.ordre);
}

/**
 * Infos d'affichage d'un code. Ordre de priorité :
 *   1) catalogue (commun + personnel), même masqué ;
 *   2) copie enregistrée dans la séance (typeInfo) ;
 *   3) valeurs d'origine du programme ;
 *   4) « Autre type ».
 */
export function infoType(
  cle: string | undefined,
  tous: TypeSeanceEffectif[],
  copie?: TypeInfo | null,
): TypeInfo {
  if (!cle) return copie ?? TYPE_INCONNU;
  const t = tous.find(x => x.cle === cle);
  if (t) return { label: t.label, emoji: t.emoji, color: t.color };
  if (copie?.label) return copie;
  if (estCodeOrigine(cle)) return TYPE_CONTENU_CONFIG[cle];
  return TYPE_INCONNU;
}

/** Options du menu « Type de séance » de l'éditeur */
export function optionsMenu(
  communs: TypeSeanceEffectif[],
  perso: TypeSeanceEffectif[],
  masquesProf: string[],
  valeurActuelle?: string,
  copieActuelle?: TypeInfo | null,
): { communs: TypeSeanceEffectif[]; perso: TypeSeanceEffectif[]; actuelHorsListe: (TypeInfo & { cle: string }) | null } {
  const masques = new Set(masquesProf);
  const c = communs.filter(t => t.actif && !masques.has(t.cle));
  const p = perso.filter(t => t.actif);
  // La valeur de la séance reste TOUJOURS sélectionnable, même masquée ou supprimée
  const present = !valeurActuelle || [...c, ...p].some(t => t.cle === valeurActuelle);
  const actuelHorsListe = present ? null
    : { cle: valeurActuelle!, ...infoType(valeurActuelle, [...communs, ...perso], copieActuelle) };
  return { communs: c, perso: p, actuelHorsListe };
}

/** Code unique pour un nouveau type (préfixe a_ admin, p_ prof) */
export function nouveauCode(prefixe: 'a' | 'p', libelle: string, existants: string[]): string {
  const slug = libelle.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'type';
  let cle = `${prefixe}_${slug}`;
  for (let i = 2; existants.includes(cle); i++) cle = `${prefixe}_${slug}_${i}`;
  return cle;
}
