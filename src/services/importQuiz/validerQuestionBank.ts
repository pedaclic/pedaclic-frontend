// ============================================================
// PedaClic — Phase 63 : validation du format « QUESTION_BANK »
// ------------------------------------------------------------
// Reçoit les valeurs brutes lues par lecteurLitteraux et reconstruit
// chaque question CHAMP PAR CHAMP (liste blanche) : un champ inconnu
// du fichier (isPremium, auteurId, groupeId…) n'est jamais recopié.
// Chaque problème produit un message lisible, avec l'id de la question.
// ============================================================

import type { ModuleSource, QuestionSource, TypeSource } from './types';

export const QUESTIONS_MAX = 200;
const OPTIONS_MAX = 8;
const MOTS_MAX = 30;
const ETIQUETTES_MAX = 20;
const PAIRES_MAX = 10;
const REPONSES_MAX = 20;

const TYPES: Record<string, TypeSource> = {
  qcm: 'qcm',
  'multi-qcm': 'multi-qcm',
  'text-input': 'text-input',
  'word-select': 'word-select',
  'word-order': 'word-order',
  matching: 'matching',
};

type Brut = Record<string, unknown>;

const estObjet = (v: unknown): v is Brut => typeof v === 'object' && v !== null && !Array.isArray(v);
const estTexte = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Liste de textes non vides, entre min et max éléments ; sinon null. */
function listeTextes(v: unknown, min: number, max: number): string[] | null {
  if (!Array.isArray(v) || v.length < min || v.length > max) return null;
  if (!v.every(estTexte)) return null;
  return v.map((s) => (s as string).trim());
}

/** Indices entiers, distincts, dans [0, n[ ; au moins un ; sinon null. */
function listeIndices(v: unknown, n: number): number[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const ok = v.every((i) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n);
  if (!ok || new Set(v).size !== v.length) return null;
  return [...(v as number[])].sort((a, b) => a - b);
}

/** Valide la banque complète. Retourne les questions valides et les erreurs. */
export function validerQuestionBank(
  banque: unknown,
  categories: unknown
): { questions: QuestionSource[]; modules: ModuleSource[]; erreurs: string[] } {
  const erreurs: string[] = [];

  if (!Array.isArray(banque) || banque.length === 0) {
    return { questions: [], modules: [], erreurs: ['Aucune question trouvée dans le fichier.'] };
  }
  if (banque.length > QUESTIONS_MAX) {
    return {
      questions: [],
      modules: [],
      erreurs: [`Le fichier contient ${banque.length} questions (maximum ${QUESTIONS_MAX}).`],
    };
  }

  const questions: QuestionSource[] = [];
  const idsVus = new Set<string>();

  banque.forEach((brut, rang) => {
    const nom = estObjet(brut) && estTexte(brut.id) ? `« ${texte(brut.id)} »` : `n° ${rang + 1}`;
    const erreur = (m: string) => erreurs.push(`Question ${nom} : ${m}`);

    if (!estObjet(brut)) return erreur('format illisible.');
    const id = estTexte(brut.id) ? texte(brut.id).slice(0, 64) : `q${rang + 1}`;
    if (idsVus.has(id)) return erreur('identifiant en double.');
    idsVus.add(id);

    const type = typeof brut.type === 'string' ? TYPES[brut.type] : undefined;
    if (!type) return erreur(`type « ${String(brut.type)} » non reconnu.`);
    if (!estTexte(brut.instruction)) return erreur('consigne manquante.');

    const q: QuestionSource = {
      id,
      type,
      categorie: texte(brut.category),
      source: texte(brut.source),
      dansParcours: brut.inFullQuiz === true,
      consigne: texte(brut.instruction),
      phrase: texte(brut.prompt),
      explication: texte(brut.explanation),
      options: [],
      bonnesReponses: [],
      reponsesAcceptees: [],
      mots: [],
      etiquettes: [],
      ordreCorrect: [],
      paires: [],
    };

    switch (type) {
      case 'qcm': {
        const options = listeTextes(brut.options, 2, OPTIONS_MAX);
        if (!options) return erreur(`2 à ${OPTIONS_MAX} propositions attendues.`);
        const i = brut.correctIndex;
        if (!Number.isInteger(i) || (i as number) < 0 || (i as number) >= options.length) {
          return erreur('indice de la bonne réponse hors des propositions.');
        }
        q.options = options;
        q.bonnesReponses = [i as number];
        break;
      }
      case 'multi-qcm': {
        const options = listeTextes(brut.options, 2, OPTIONS_MAX);
        if (!options) return erreur(`2 à ${OPTIONS_MAX} propositions attendues.`);
        const ind = listeIndices(brut.correctIndices, options.length);
        if (!ind) return erreur('bonnes réponses invalides (indices hors limites ou en double).');
        q.options = options;
        q.bonnesReponses = ind;
        break;
      }
      case 'text-input': {
        const rep = listeTextes(brut.accepted, 1, REPONSES_MAX);
        if (!rep) return erreur('aucune réponse acceptée valide.');
        q.reponsesAcceptees = rep;
        break;
      }
      case 'word-select': {
        const mots = listeTextes(brut.words, 2, MOTS_MAX);
        if (!mots) return erreur(`2 à ${MOTS_MAX} mots attendus.`);
        const ind = listeIndices(brut.correctIndices, mots.length);
        if (!ind) return erreur('mots attendus invalides (indices hors limites ou en double).');
        q.mots = mots;
        q.bonnesReponses = ind;
        break;
      }
      case 'word-order': {
        const etiquettes = listeTextes(brut.tokens, 2, ETIQUETTES_MAX);
        const ordre = listeTextes(brut.correctTokens, 2, ETIQUETTES_MAX);
        if (!etiquettes || !ordre) return erreur('étiquettes invalides.');
        // Chaque étiquette attendue doit exister parmi les étiquettes (multi-ensemble)
        const stock = [...etiquettes];
        for (const e of ordre) {
          const k = stock.indexOf(e);
          if (k < 0) return erreur(`l'étiquette attendue « ${e} » n'est pas proposée.`);
          stock.splice(k, 1);
        }
        q.etiquettes = etiquettes;
        q.ordreCorrect = ordre;
        break;
      }
      case 'matching': {
        const gauche = Array.isArray(brut.leftItems) ? brut.leftItems : null;
        const droite = Array.isArray(brut.rightItems) ? brut.rightItems : null;
        const lien = estObjet(brut.correctPairs) ? brut.correctPairs : null;
        if (!gauche || !droite || !lien) return erreur('listes à associer manquantes.');
        if (gauche.length < 2 || gauche.length > PAIRES_MAX || droite.length !== gauche.length) {
          return erreur(`2 à ${PAIRES_MAX} éléments attendus, autant à gauche qu'à droite.`);
        }
        const lire = (l: unknown[]) =>
          l.every((x) => estObjet(x) && estTexte(x.id) && estTexte(x.text))
            ? new Map(l.map((x) => [texte((x as Brut).id), texte((x as Brut).text)]))
            : null;
        const g = lire(gauche);
        const d = lire(droite);
        if (!g || !d || g.size !== gauche.length || d.size !== droite.length) {
          return erreur('éléments à associer invalides ou en double.');
        }
        // Bijection : chaque élément de gauche → un élément de droite distinct
        const utilises = new Set<string>();
        for (const [gid, gtexte] of g) {
          const did = lien[gid];
          if (typeof did !== 'string' || !d.has(did) || utilises.has(did)) {
            return erreur('associations correctes incomplètes ou incohérentes.');
          }
          utilises.add(did);
          q.paires.push({ gauche: gtexte, droite: d.get(did) as string });
        }
        break;
      }
    }
    questions.push(q);
  });

  // Modules : libellés de CATEGORY_META si présents, sinon la clé elle-même
  const libelles = estObjet(categories) ? categories : {};
  const compte = new Map<string, number>();
  questions.forEach((q) => q.categorie && compte.set(q.categorie, (compte.get(q.categorie) ?? 0) + 1));
  const modules: ModuleSource[] = [...compte].map(([cle, nb]) => {
    const meta = libelles[cle];
    const libelle = estObjet(meta) && estTexte(meta.label) ? texte(meta.label).slice(0, 120) : cle;
    return { cle, libelle, nbQuestions: nb };
  });

  return { questions, modules, erreurs };
}
