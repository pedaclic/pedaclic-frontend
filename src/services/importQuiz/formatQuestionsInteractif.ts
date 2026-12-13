// ============================================================
// PedaClic — Phase 63 bis : format « QUESTIONS » (quiz interactifs
// générés par NotebookLM et outils similaires) — 13/12/2026
// ------------------------------------------------------------
// Ces fichiers déclarent `const QUESTIONS = [ … ]` au lieu de
// `QUESTION_BANK`. Cet ADAPTATEUR ne fait que TRADUIRE chaque
// question vers le schéma brut de QUESTION_BANK ; le résultat passe
// ensuite par la MÊME validation en liste blanche
// (validerQuestionBank) et la MÊME conversion sécurisée
// (convertirVersQuizAvance, échappement HTML) que le format d'origine.
//
// SÉCURITÉ : les données arrivent déjà lues par lecteurLitteraux
// (littéraux uniquement, aucune exécution). Ici, on ne recopie que
// des champs connus et typés ; tout autre champ est ignoré.
//
// Correspondance des types :
//   qcm        → qcm (une seule bonne réponse)
//   decoupage  → qcm dont chaque proposition est la phrase avec la
//                barre « / » à une position possible ; au-delà de
//                OPTIONS_MAX positions → word-select (« clique sur le
//                mot après lequel tu places la barre »)
//   autre type → laissé tel quel : validerQuestionBank le signalera
// ============================================================

type Brut = Record<string, unknown>;

const OPTIONS_MAX = 8;          // même plafond que validerQuestionBank
const TEXTE_MAX = 2000;         // même plafond que lecteurLitteraux

const estObjet = (v: unknown): v is Brut => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const borne = (s: string) => (s.length > TEXTE_MAX ? s.slice(0, TEXTE_MAX - 1) + '…' : s);

/**
 * Explication enrichie : explication + vérification (« proof ») + blocs
 * (ex. « GNS : Le marchand ; GV : vend des mangues »). Texte brut : il
 * sera échappé à la conversion (versHtml).
 */
function composerExplication(q: Brut): string {
  const parties: string[] = [];
  const expl = texte(q.explanation);
  if (expl) parties.push(expl);
  const preuve = texte(q.proof);
  if (preuve) parties.push(`Vérification : ${preuve}`);
  if (Array.isArray(q.blocks)) {
    const blocs = q.blocks
      .filter(estObjet)
      .map((b) => [texte(b.role), texte(b.text)].filter(Boolean).join(' : '))
      .filter(Boolean);
    if (blocs.length) parties.push(`Découpage : ${blocs.join(' ; ')}`);
  }
  return borne(parties.join(' — '));
}

/**
 * Traduit une question « QUESTIONS » vers le schéma brut QUESTION_BANK.
 * Retourne null si la question est écartée (son erreur est ajoutée à `erreurs`).
 */
function traduireQuestion(q: unknown, rang: number, erreurs: string[]): unknown {
  if (!estObjet(q)) return q; // validerQuestionBank signalera « format illisible »

  // Identifiant : nombre ou texte → texte (les doublons restent détectés)
  const id =
    typeof q.id === 'number' && Number.isFinite(q.id) ? String(q.id)
    : texte(q.id) || `q${rang + 1}`;

  const commun = {
    id,
    category: texte(q.series),               // série → module
    inFullQuiz: true,                        // pas de notion de « parcours » : tout le quiz
    prompt: texte(q.prompt),
    explanation: composerExplication(q),
  };
  // La consigne est obligatoire dans QUESTION_BANK : à défaut, l'énoncé
  const consigne = texte(q.instruction) || texte(q.prompt);

  switch (q.type) {
    case 'qcm':
      return { ...commun, type: 'qcm', instruction: consigne, options: q.options, correctIndex: q.correctIndex };

    case 'decoupage': {
      const mots = Array.isArray(q.words) ? q.words.map(texte) : [];
      const k = q.correctSplitAfter;
      const valide =
        mots.length >= 2 && mots.every(Boolean) &&
        Number.isInteger(k) && (k as number) >= 0 && (k as number) < mots.length - 1;
      if (!valide) {
        // Données incohérentes : signalées par un message dédié (bloquant)
        erreurs.push(`Question « ${id} » : découpage incohérent (mots ou position de la barre invalides).`);
        return null;
      }
      const positions = mots.length - 1; // barre possible après le mot 0 … n-2
      if (positions <= OPTIONS_MAX) {
        const options = Array.from({ length: positions }, (_, i) =>
          `${mots.slice(0, i + 1).join(' ')} / ${mots.slice(i + 1).join(' ')}`
        );
        return {
          ...commun,
          type: 'qcm',
          instruction: 'Choisis la phrase où la barre oblique ( / ) est correctement placée.',
          options,
          correctIndex: k,
        };
      }
      // Phrase trop longue pour un QCM : sélection du mot avant la barre
      return {
        ...commun,
        type: 'word-select',
        instruction: 'Clique sur le mot après lequel tu places la barre oblique ( / ).',
        words: mots.slice(0, -1),
        correctIndices: [k],
      };
    }

    default:
      // Type inconnu : transmis tel quel → « type non reconnu » (bloquant)
      return { ...commun, type: q.type, instruction: consigne };
  }
}

/**
 * Convertit `QUESTIONS` en { banque, categories } au format QUESTION_BANK.
 * `categories` reprend le libellé de série (seriesLabel) de chaque module.
 * `erreurs` : problèmes propres à ce format (bloquants, ajoutés au rapport).
 */
export function adapterQuestionsInteractif(
  questions: unknown
): { banque: unknown; categories: unknown; erreurs: string[] } {
  const erreurs: string[] = [];
  if (!Array.isArray(questions)) return { banque: questions, categories: undefined, erreurs };

  const categories: Record<string, { label: string }> = Object.create(null);
  for (const q of questions) {
    if (!estObjet(q)) continue;
    const cle = texte(q.series);
    const libelle = texte(q.seriesLabel);
    if (cle && libelle && !(cle in categories)) categories[cle] = { label: libelle };
  }
  const banque = questions
    .map((q, rang) => traduireQuestion(q, rang, erreurs))
    .filter((q) => q !== null);
  return { banque, categories, erreurs };
}
