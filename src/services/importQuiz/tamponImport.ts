// ============================================================
// PedaClic — Phase 63 : transmission du quiz converti à l'éditeur
// ------------------------------------------------------------
// Le quiz converti (corrigés compris) est gardé EN MÉMOIRE et rendu
// UNE SEULE FOIS à la page de création. Ni sessionStorage, ni état
// d'historique : rien ne reste dans le navigateur, et un rechargement
// de la page laisse simplement l'éditeur vide.
// ============================================================

import type { QuizAvanceFormData } from '../../types/quiz-advanced';

export interface ImportEnAttente {
  formData: QuizAvanceFormData;
  avertissements: string[];
  nomFichier: string;
}

let enAttente: ImportEnAttente | null = null;

/** Dépose le quiz converti juste avant la navigation vers l'éditeur. */
export function deposerImport(donnees: ImportEnAttente): void {
  enAttente = donnees;
}

/** Reprend le quiz converti (lecture unique : le tampon est vidé). */
export function retirerImport(): ImportEnAttente | null {
  const d = enAttente;
  enAttente = null;
  return d;
}
