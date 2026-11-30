// ============================================================
// PedaClic — Phase 63 : types de l'import de quiz externes
// ============================================================

/** Erreur « métier » d'import : message affichable tel quel au professeur. */
export class ErreurImport extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErreurImport';
  }
}

/** Mécanismes reconnus dans le format « QUESTION_BANK » (générateur externe). */
export type TypeSource =
  | 'qcm'
  | 'multi-qcm'
  | 'text-input'
  | 'word-select'
  | 'word-order'
  | 'matching';

/** Question du fichier, APRÈS validation (champs connus uniquement). */
export interface QuestionSource {
  id: string;
  type: TypeSource;
  categorie: string;           // clé de module ('' si absente)
  source: string;              // ex. « Ex. 14 » ('' si absente)
  dansParcours: boolean;       // inFullQuiz
  consigne: string;            // instruction
  phrase: string;              // prompt ('' si absent)
  explication: string;
  options: string[];           // qcm, multi-qcm
  bonnesReponses: number[];    // qcm (1 indice), multi-qcm, word-select
  reponsesAcceptees: string[]; // text-input
  mots: string[];              // word-select
  etiquettes: string[];        // word-order : toutes les étiquettes
  ordreCorrect: string[];      // word-order : étiquettes attendues, dans l'ordre
  paires: Array<{ gauche: string; droite: string }>; // matching
}

/** Module (catégorie) du fichier, pour la sélection à l'import. */
export interface ModuleSource {
  cle: string;
  libelle: string;
  nbQuestions: number;
}

/** Sélection de questions choisie par le professeur. */
export type SelectionImport =
  | { kind: 'toutes' }
  | { kind: 'parcours' }
  | { kind: 'module'; cle: string };

/** Résultat de l'analyse d'un fichier, affiché dans la fenêtre d'import. */
export interface RapportImport {
  nomFichier: string;
  titre: string;
  questions: QuestionSource[];
  modules: ModuleSource[];
  nbParcours: number;
  /** Erreurs bloquantes : le bouton « Ouvrir dans l'éditeur » reste désactivé. */
  erreurs: string[];
}
