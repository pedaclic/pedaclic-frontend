// ============================================================
// PedaClic — Phase 65 : jours sans cours
// ------------------------------------------------------------
// Deux sources, toutes deux au format « YYYY-MM-DD » (bornes incluses) :
//   1) CALENDRIER NATIONAL — settings/calendrier_<annee> (admin) :
//      jours fériés et vacances communs à tous les professeurs ;
//   2) JOURS DU PROFESSEUR — collection jours_sans_cours_prof
//      (propriétaire seul), avec une PORTÉE :
//        • 'tous'          : tous ses cours ;
//        • 'etablissement' : le calendrier d'UN établissement
//                            (congés, jours non ouvrés propres à l'école) ;
//        • 'cahier'        : une seule classe (compositions, sortie…).
// Un jour sans cours n'est JAMAIS réclamé dans « À saisir ».
// ============================================================

import type { Timestamp } from 'firebase/firestore';

/** Jour (ou période) du calendrier national */
export interface JourNational {
  id: string;
  type: 'ferie' | 'vacances';
  libelle: string;
  du: string;
  au: string;
  /** Fête à date mobile, encore à confirmer */
  provisoire?: boolean;
}

/** Document settings/calendrier_<annee> */
export interface CalendrierNational {
  annee: string;
  jours: JourNational[];
}

export type PorteeJour = 'tous' | 'etablissement' | 'cahier';

export const MOTIFS_JOUR_SANS_COURS = [
  'Congé de l’établissement',
  'Jour non ouvré',
  'Compositions / examens',
  'Grève',
  'Journée pédagogique',
  'Sortie pédagogique',
  'Absence autorisée',
  'Autre',
] as const;

/** Jour sans cours déclaré par un professeur */
export interface JourSansCours {
  id: string;
  profId: string;
  du: string;
  au: string;
  motif: string;
  libelle?: string;
  portee: PorteeJour;
  etablissementId?: string;
  cahierId?: string;
  createdAt?: Timestamp;
}

export type JourSansCoursForm = Omit<JourSansCours, 'id' | 'profId' | 'createdAt'>;

/** Contexte d'un cours pour savoir si un jour sans cours le concerne */
export interface ContexteCours {
  cahierId: string;
  etablissementId: string | null;
}
