// ============================================================
// PedaClic — Phase 63 : conversion vers un quiz avancé natif
// ------------------------------------------------------------
//   qcm          → qcm_unique
//   multi-qcm    → qcm_multiple (tout-ou-rien, comme l'original)
//   text-input   → reponse_courte (+ variantes typographiques)
//   matching     → mise_en_relation
//   word-order   → drag_drop (mot piège retiré : décision validée)
//   word-select  → qcm_multiple (chaque mot = une proposition)
//
// SÉCURITÉ : le lecteur et l'éditeur affichent énoncés, propositions,
// paires et explications en HTML. Tout texte importé destiné à ces
// champs passe par `versHtml()` (échappement) ; seules les balises
// <p> et <strong> écrites ICI peuvent apparaître. Les champs affichés
// en texte brut (titre, consigne d'ordre, réponses acceptées) passent
// par `versTexte()` (chevrons retirés).
// ============================================================

import {
  generateId,
  type QCMMultipleData,
  type QCMUniqueData,
  type DragDropData,
  type MiseEnRelationData,
  type QuestionAvancee,
  type QuizAvanceFormData,
  type ReponseCourteData,
} from '../../types/quiz-advanced';
import type { ModuleSource, QuestionSource, SelectionImport } from './types';

// ── Échappement ─────────────────────────────────────────────

/** Texte → HTML inerte : &, < et > ne peuvent plus former de balise. */
export function versHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Texte affiché tel quel par React (titre, réponses) : chevrons retirés par prudence. */
export function versTexte(s: string): string {
  return s.replace(/[<>]/g, '').trim();
}

/** Paragraphe HTML à partir d'un texte. */
const p = (s: string) => `<p>${versHtml(s)}</p>`;

// ── Variantes des réponses écrites ───────────────────────────

const VARIANTES_MAX = 12;

/**
 * Le moteur compare trim().toLowerCase() à l'identique. Sans toucher au
 * moteur, on accepte les écarts typographiques courants :
 *   apostrophe ' ou ’ ; point final ou non ; espace ou non avant ? ! : ;
 */
export function variantesReponse(reponse: string): string[] {
  const base = reponse.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();
  const formes = new Set<string>();

  // 1. Ponctuation finale : telle quelle, sans point final, sans ponctuation
  const sansPoint = base.replace(/\s*\.$/, '');
  const sansFinale = base.replace(/\s*[.?!]$/, '');
  [base, sansPoint, sansFinale].forEach((f) => {
    // 2. Espace avant ? ! : ; → avec et sans
    formes.add(f.replace(/\s+([?!:;])/g, '$1'));
    formes.add(f.replace(/\s*([?!:;])/g, ' $1'));
  });

  // 3. Apostrophe droite et typographique
  const toutes = new Set<string>();
  formes.forEach((f) => {
    if (f) {
      toutes.add(f);
      toutes.add(f.replace(/'/g, '’'));
    }
  });
  return [...toutes].map(versTexte).filter(Boolean).slice(0, VARIANTES_MAX);
}

/** Retire de la consigne les mentions du mot piège, qui n'existe plus. */
function sansMentionPiege(consigne: string): { texte: string; modifie: boolean } {
  const texte = consigne
    .replace(/\s*\([^()]*(distracteur|en trop)[^()]*\)/gi, '')
    .replace(/\s+([.!?])/g, '$1')
    .trim();
  return { texte, modifie: texte !== consigne };
}

// ── Conversion d'une question ────────────────────────────────

function convertirQuestion(
  q: QuestionSource,
  ordre: number,
  avert: (m: string) => void
): QuestionAvancee {
  const suffixeSource = q.source ? ` (Fiche ${q.source})` : '';
  const explication = q.explication || q.source ? p(`${q.explication}${suffixeSource}`.trim()) : undefined;
  const enonceAvecPhrase = p(q.consigne) + (q.phrase ? `<p><strong>${versHtml(q.phrase)}</strong></p>` : '');

  const commun = {
    id: generateId('q'),
    difficulte: 'moyen' as const,
    points: 1,
    ordre,
    ...(explication ? { explication } : {}),
  };

  switch (q.type) {
    case 'qcm': {
      const typeData: QCMUniqueData = {
        options: q.options.map((o, i) => ({
          id: generateId('opt'),
          texte: versHtml(o),
          isCorrect: i === q.bonnesReponses[0],
        })),
      };
      return { ...commun, type: 'qcm_unique', enonce: enonceAvecPhrase, typeData };
    }

    case 'multi-qcm': {
      const typeData: QCMMultipleData = {
        options: q.options.map((o, i) => ({
          id: generateId('opt'),
          texte: versHtml(o),
          isCorrect: q.bonnesReponses.includes(i),
        })),
        scoringPartiel: false,
      };
      return { ...commun, type: 'qcm_multiple', enonce: enonceAvecPhrase, typeData };
    }

    case 'word-select': {
      avert(`Question « ${q.id} » : repérage dans la phrase converti en choix multiples (un mot par proposition).`);
      const phrase = q.mots.join(' ');
      const typeData: QCMMultipleData = {
        options: q.mots.map((m, i) => ({
          id: generateId('opt'),
          texte: versHtml(m),
          isCorrect: q.bonnesReponses.includes(i),
        })),
        scoringPartiel: false,
      };
      return {
        ...commun,
        type: 'qcm_multiple',
        enonce: p(q.consigne) + `<p><strong>${versHtml(phrase)}</strong></p>` +
          p('Cochez tous les mots qui composent ce groupe.'),
        typeData,
      };
    }

    case 'text-input': {
      const acceptees = new Set<string>();
      q.reponsesAcceptees.forEach((r) => variantesReponse(r).forEach((v) => acceptees.add(v)));
      const typeData: ReponseCourteData = {
        question: q.phrase ? `<p><strong>${versHtml(q.phrase)}</strong></p>` : '',
        reponsesAcceptees: [...acceptees].slice(0, 24),
      };
      return { ...commun, type: 'reponse_courte', enonce: p(q.consigne), typeData };
    }

    case 'word-order': {
      const pieges = q.etiquettes.length - q.ordreCorrect.length;
      if (pieges > 0) {
        avert(`Question « ${q.id} » : ${pieges} étiquette(s) piège retirée(s) (non gérées par le glisser-déposer).`);
      }
      const consigne = sansMentionPiege(q.consigne).texte;
      // Ordre CORRECT conservé : l'éditeur recalcule ordreCorrect d'après la
      // position, et le lecteur mélange lui-même les étiquettes.
      const typeData: DragDropData = {
        items: q.ordreCorrect.map((e, i) => ({ id: generateId('item'), texte: versHtml(e), ordreCorrect: i + 1 })),
        consigneOrdre: 'Remettez les étiquettes dans l’ordre pour former la phrase.',
      };
      const enonce = p(consigne) + (q.phrase ? `<p><strong>${versHtml(q.phrase)}</strong></p>` : '');
      return { ...commun, type: 'drag_drop', enonce, typeData };
    }

    case 'matching': {
      const typeData: MiseEnRelationData = {
        paires: q.paires.map((pr) => ({
          id: generateId('pair'),
          gauche: versHtml(pr.gauche),
          droite: versHtml(pr.droite),
        })),
      };
      return { ...commun, type: 'mise_en_relation', enonce: enonceAvecPhrase, typeData };
    }
  }
}

// ── Conversion du quiz ───────────────────────────────────────

/** Questions retenues selon la sélection du professeur. */
export function selectionner(questions: QuestionSource[], selection: SelectionImport): QuestionSource[] {
  if (selection.kind === 'parcours') return questions.filter((q) => q.dansParcours);
  if (selection.kind === 'module') return questions.filter((q) => q.categorie === selection.cle);
  return questions;
}

/**
 * Construit les données de formulaire d'un quiz avancé (création).
 * Le résultat n'est PAS enregistré : il pré-remplit l'éditeur, et c'est
 * l'enregistrement habituel (createQuizAvance, règles inchangées) qui écrit.
 */
export function convertirVersQuizAvance(params: {
  titre: string;
  questions: QuestionSource[];
  selection: SelectionImport;
  modules: ModuleSource[];
  disciplineId?: string | null;
  groupeId?: string | null;
}): { formData: QuizAvanceFormData; avertissements: string[] } {
  const avertissements: string[] = [];
  const retenues = selectionner(params.questions, params.selection);

  const module = params.selection.kind === 'module'
    ? params.modules.find((m) => m.cle === (params.selection as { cle: string }).cle)
    : undefined;
  const titre = versTexte(
    [params.titre || 'Quiz importé', module?.libelle].filter(Boolean).join(' — ')
  ).slice(0, 200);

  const questions = retenues.map((q, i) => convertirQuestion(q, i + 1, (m) => avertissements.push(m)));

  const formData: QuizAvanceFormData = {
    status: 'draft',                        // relecture obligatoire avant publication
    disciplineId: params.disciplineId || '',
    titre,
    questions,
    duree: Math.max(5, Math.ceil((questions.length * 45) / 60)), // 45 s par question
    isPremium: false,                       // quiz de classe (décision Phase 61)
    noteMinimale: 10,
    melangerQuestions: false,
    melangerOptions: false,                 // l'ordre des mots d'une phrase doit être conservé
    afficherCorrection: true,               // les explications du fichier sont reprises
    tentativesMax: 0,
    groupeId: params.groupeId ?? null,
  };
  return { formData, avertissements };
}
