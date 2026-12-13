// ============================================================
// PedaClic — Phase 63 bis : format « QUESTIONS » (quiz interactifs
// générés par NotebookLM et outils similaires) — 13/12/2026
// Phase 63 ter : types « mcq », « token-single », « token-multi »,
// « inputs » et « dual-choice » (quiz Riso / NotebookLM) — 13/12/2026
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
// des champs connus et typés ; tout autre champ est ignoré. Le
// balisage HTML éventuel (<strong>, <em>…) est RETIRÉ (texteBrut) :
// il ne peut ni s'exécuter ni s'afficher, car le convertisseur
// échappe de toute façon chaque texte (versHtml).
//
// Correspondance des types :
//   qcm          → qcm (une seule bonne réponse)
//   decoupage    → qcm dont chaque proposition est la phrase avec la
//                  barre « / » à une position possible ; au-delà de
//                  OPTIONS_MAX positions → word-select (« clique sur le
//                  mot après lequel tu places la barre »)
//   mcq          → qcm (options + answer)
//   token-single → qcm (chaque mot du groupe = une proposition) ;
//                  au-delà de OPTIONS_MAX mots → word-select
//   token-multi  → multi-qcm (chaque mot = une proposition) ;
//                  au-delà de OPTIONS_MAX mots → word-select
//   inputs       → UNE question text-input PAR sous-item (1 pt chacun,
//                  comme le barème d'origine « 1 pt par réponse »)
//   dual-choice  → UNE question qcm PAR sous-item
//   autre type   → laissé tel quel : validerQuestionBank le signalera
// ============================================================

type Brut = Record<string, unknown>;

const OPTIONS_MAX = 8;          // même plafond que validerQuestionBank
const TEXTE_MAX = 2000;         // même plafond que lecteurLitteraux
const SOUS_ITEMS_MAX = 10;      // garde-fou : sous-questions par question

const estObjet = (v: unknown): v is Brut => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const borne = (s: string) => (s.length > TEXTE_MAX ? s.slice(0, TEXTE_MAX - 1) + '…' : s);

// ── Phase 63 ter : nettoyage du balisage HTML des nouveaux types ──

/** Entités courantes → caractères (le résultat sera ré-échappé par versHtml). */
const ENTITES: Record<string, string> = {
  '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&rsquo;': '’',
};

/**
 * Texte brut à partir d'un fragment HTML : balises retirées, entités
 * courantes décodées, espaces normalisés. Avec `marquerGras`, le texte
 * en gras (<strong>/<b>) passe en MAJUSCULES pour garder l'information
 * « mot en gras » (ex. propositions de Q5 : « vend DES mangues »).
 * Aucune balise ne subsiste : rien ne peut être interprété plus loin.
 */
function texteBrut(v: unknown, marquerGras = false): string {
  let s = texte(v);
  if (!s) return '';
  if (marquerGras) {
    s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_m, _t, interieur: string) =>
      interieur.replace(/<[^>]*>/g, '').toLocaleUpperCase('fr-FR'));
  }
  return s
    .replace(/<[^>]*>/g, '')                                         // toute balise restante
    .replace(/&(nbsp|amp|lt|gt|quot|#39|rsquo);/g, (e) => ENTITES[e] ?? e)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Liste de textes nettoyés (non-tableau → tableau vide : la validation le signalera). */
const textesBruts = (v: unknown, marquerGras = false): string[] =>
  Array.isArray(v) ? v.map((x) => texteBrut(x, marquerGras)) : [];

/** Mot cliquable → proposition : ponctuation collée retirée (« matin, » → « matin »). */
const sansPonctuationFinale = (m: string) => m.replace(/[\s.,;:!?…]+$/u, '') || m;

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
 * Retourne une LISTE (0, 1 ou plusieurs questions) : les types à
 * sous-items (inputs, dual-choice) produisent une question par sous-item.
 * Liste vide = question écartée (son erreur est ajoutée à `erreurs`).
 */
function traduireQuestion(q: unknown, rang: number, erreurs: string[]): unknown[] {
  if (!estObjet(q)) return [q]; // validerQuestionBank signalera « format illisible »

  // Identifiant : nombre ou texte → texte (les doublons restent détectés)
  const id =
    typeof q.id === 'number' && Number.isFinite(q.id) ? String(q.id)
    : texte(q.id) || `q${rang + 1}`;

  const commun = {
    id,
    // série → module ; à défaut (Phase 63 ter), le domaine de compétence
    category: texte(q.series) || texte(q.domain),
    inFullQuiz: true,                        // pas de notion de « parcours » : tout le quiz
    prompt: texte(q.prompt),
    explanation: composerExplication(q),
  };
  // La consigne est obligatoire dans QUESTION_BANK : à défaut, l'énoncé
  const consigne = texte(q.instruction) || texte(q.prompt);

  // Phase 63 ter : énoncé et explication sans balisage pour les nouveaux types
  const consigneBrute = texteBrut(q.instruction) || texteBrut(q.prompt);
  const communBrut = { ...commun, prompt: '', explanation: borne(texteBrut(composerExplication(q))) };

  switch (q.type) {
    case 'qcm':
      return [{ ...commun, type: 'qcm', instruction: consigne, options: q.options, correctIndex: q.correctIndex }];

    case 'decoupage': {
      const mots = Array.isArray(q.words) ? q.words.map(texte) : [];
      const k = q.correctSplitAfter;
      const valide =
        mots.length >= 2 && mots.every(Boolean) &&
        Number.isInteger(k) && (k as number) >= 0 && (k as number) < mots.length - 1;
      if (!valide) {
        // Données incohérentes : signalées par un message dédié (bloquant)
        erreurs.push(`Question « ${id} » : découpage incohérent (mots ou position de la barre invalides).`);
        return [];
      }
      const positions = mots.length - 1; // barre possible après le mot 0 … n-2
      if (positions <= OPTIONS_MAX) {
        const options = Array.from({ length: positions }, (_, i) =>
          `${mots.slice(0, i + 1).join(' ')} / ${mots.slice(i + 1).join(' ')}`
        );
        return [{
          ...commun,
          type: 'qcm',
          instruction: 'Choisis la phrase où la barre oblique ( / ) est correctement placée.',
          options,
          correctIndex: k,
        }];
      }
      // Phrase trop longue pour un QCM : sélection du mot avant la barre
      return [{
        ...commun,
        type: 'word-select',
        instruction: 'Clique sur le mot après lequel tu places la barre oblique ( / ).',
        words: mots.slice(0, -1),
        correctIndices: [k],
      }];
    }

    // ── Phase 63 ter ───────────────────────────────────────

    case 'mcq':
      // QCM à réponse unique : `answer` = indice de la bonne proposition
      return [{
        ...communBrut,
        type: 'qcm',
        instruction: consigneBrute,
        options: textesBruts(q.options, true),
        correctIndex: q.answer,
      }];

    case 'token-single': {
      // Repérage d'UN mot dans un groupe souligné (ex. le nom noyau)
      const parties: Brut = estObjet(q.sentenceParts) ? q.sentenceParts : {};
      const mots = textesBruts(parties.targetTokens);
      // Phrase de contexte : le groupe « souligné » est placé entre crochets
      const phrase = [texteBrut(parties.prefix), `[${mots.join(' ')}]`, texteBrut(parties.suffix)]
        .filter(Boolean).join(' ').replace(/\s+([.,;:!?])/g, '$1');
      if (mots.length <= OPTIONS_MAX) {
        return [{
          ...communBrut, prompt: phrase, type: 'qcm', instruction: consigneBrute,
          options: mots.map(sansPonctuationFinale), correctIndex: q.answer,
        }];
      }
      return [{
        ...communBrut, prompt: phrase, type: 'word-select', instruction: consigneBrute,
        words: mots, correctIndices: [q.answer],
      }];
    }

    case 'token-multi': {
      // Repérage de PLUSIEURS mots dans une phrase (ex. les déterminants)
      const mots = textesBruts(q.tokens);
      if (mots.length <= OPTIONS_MAX) {
        return [{
          ...communBrut, prompt: mots.join(' '), type: 'multi-qcm', instruction: consigneBrute,
          options: mots.map(sansPonctuationFinale), correctIndices: q.answer,
        }];
      }
      return [{
        ...communBrut, type: 'word-select', instruction: consigneBrute,
        words: mots, correctIndices: q.answer,
      }];
    }

    case 'inputs':
    case 'dual-choice': {
      // Sous-items : une question native par sous-item (1 pt chacun)
      const sous = Array.isArray(q.subitems) ? q.subitems : [];
      if (sous.length === 0 || sous.length > SOUS_ITEMS_MAX || !sous.every(estObjet)) {
        erreurs.push(`Question « ${id} » : 1 à ${SOUS_ITEMS_MAX} sous-questions attendues.`);
        return [];
      }
      return (sous as Brut[]).map((s, k) => {
        const base = {
          ...communBrut,
          // Identifiant du sous-item (q12a…) ; à défaut q12-1, q12-2…
          id: texte(s.id).slice(0, 64) || `${id}-${k + 1}`,
          instruction: consigneBrute,
          prompt: texteBrut(s.label, true),
        };
        if (q.type === 'dual-choice') {
          return { ...base, type: 'qcm', options: textesBruts(s.choices, true), correctIndex: s.answer };
        }
        // Réponses acceptées + forme affichée (« Quelles ») si différente
        const acceptees = textesBruts(s.accepted);
        const affichee = texteBrut(s.expectedDisplay);
        if (Array.isArray(s.accepted) && affichee &&
            !acceptees.some((a) => a.toLowerCase() === affichee.toLowerCase())) {
          acceptees.push(affichee);
        }
        return { ...base, type: 'text-input', accepted: Array.isArray(s.accepted) ? acceptees : s.accepted };
      });
    }

    default:
      // Type inconnu : transmis tel quel → « type non reconnu » (bloquant)
      return [{ ...commun, type: q.type, instruction: consigne }];
  }
}

/**
 * Convertit `QUESTIONS` en { banque, categories } au format QUESTION_BANK.
 * `categories` reprend le libellé de série (seriesLabel) de chaque module ;
 * à défaut (Phase 63 ter), le libellé du domaine lu dans `DOMAINS`
 * ([{ id, label }], facultatif, lu lui aussi sans exécution).
 * `erreurs` : problèmes propres à ce format (bloquants, ajoutés au rapport).
 */
export function adapterQuestionsInteractif(
  questions: unknown,
  domaines?: unknown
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
  // Phase 63 ter : libellés des domaines (n'écrase jamais un seriesLabel)
  if (Array.isArray(domaines)) {
    for (const d of domaines) {
      if (!estObjet(d)) continue;
      const cle = texte(d.id);
      const libelle = texteBrut(d.label);
      if (cle && libelle && !(cle in categories)) categories[cle] = { label: libelle };
    }
  }
  const banque = questions.flatMap((q, rang) => traduireQuestion(q, rang, erreurs));
  return { banque, categories, erreurs };
}
