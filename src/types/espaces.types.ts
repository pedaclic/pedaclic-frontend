// ============================================================
// PedaClic — Phase 80 : Espaces thématiques (types)
// ------------------------------------------------------------
// Un espace (« Législation scolaire »…) est organisé en RUBRIQUES,
// sans classe, sans série, sans coefficient. Il n'apparaît donc
// jamais dans les listes de classes (cahiers, emplois du temps…).
//
// Firestore :
//   espaces/{espaceId}                → Espace
//   espaces/{espaceId}/contenus/{id}  → ContenuEspace
// L'identifiant de l'espace sert d'adresse (/espaces/<id>) et ne
// change jamais, même si le nom est modifié.
// ============================================================

export type EtatEspace = 'brouillon' | 'visible' | 'masque' | 'archive';

export const ETATS_ESPACE: Record<EtatEspace, string> = {
  brouillon: 'Brouillon',
  visible: 'Visible',
  masque: 'Masqué',
  archive: 'Archivé',
};

export interface RubriqueEspace {
  /** Identifiant stable : renommer une rubrique ne déplace aucun contenu */
  id: string;
  nom: string;
}

export interface Espace {
  id: string;
  nom: string;
  /** Ligne sous le nom, sur la carte de l'accueil */
  sousTitre: string;
  introduction: string;
  /** Libellé du lien de la carte (ex. « Consulter les textes ») */
  ctaLabel: string;
  rubriques: RubriqueEspace[];
  /** Supports proposés à l'ajout d'un contenu */
  supports: SupportContenu[];
  etat: EtatEspace;
  ordre: number;
}

export type SupportContenu = 'texte' | 'pdf' | 'audio' | 'video' | 'lien';

export const SUPPORTS: Record<SupportContenu, string> = {
  texte: 'Texte',
  pdf: 'PDF',
  audio: 'Audio',
  video: 'Vidéo',
  lien: 'Lien externe',
};
export const TOUS_SUPPORTS = Object.keys(SUPPORTS) as SupportContenu[];

export interface ContenuEspace {
  id: string;
  titre: string;
  rubriqueId: string;
  support: SupportContenu;
  /** Numéro et date (ex. « Loi n° … du … ») ; facultatif */
  reference: string;
  /** Auteur ou source ; obligatoire pour publier */
  source: string;
  /** Support « texte » : HTML de l'éditeur, nettoyé à l'affichage */
  texteHtml: string;
  /** Autres supports : fichier Storage ou adresse web */
  url: string;
  etat: 'brouillon' | 'publie';
  /**
   * 'libre' = lisible sans compte. Les règles Firestore n'ouvrent QUE cette
   * valeur : de futures formations payantes seront fermées par défaut.
   */
  acces: 'libre';
  ordre: number;
}

/** « Législation scolaire » → « legislation-scolaire » (adresse de la page) */
export function nomVersId(nom: string): string {
  return nom
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

/** Seules les adresses http(s) sont acceptées (jamais « javascript: ») */
export const estAdresseWeb = (url: string): boolean => /^https?:\/\/[^\s]+$/i.test(url.trim());
