/**
 * ============================================================
 * PEDACLIC — Phase 16 : Service Générateur IA (v2 — fix timeout)
 * ============================================================
 * Fichier : aiGeneratorService.ts
 * Emplacement : src/services/aiGeneratorService.ts
 *
 * Corrections v2 :
 *  - Timeout 120s via AbortController (était absent → 504 Railway)
 *  - Retry automatique (1 tentative supplémentaire si échec réseau)
 *  - Keep-alive ping exporté pour garder Railway éveillé
 *  - Réduction de maxTokens par type pour accélérer la génération
 *
 * Import Firebase depuis '../firebase' (convention PedaClic)
 * ============================================================
 */

import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  Timestamp,
  doc,
  deleteDoc,
  getDoc,
  setDoc,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
// Enrichisseur de prompt — injecte automatiquement des garde-fous
// qualité par discipline et par type de génération dans le champ
// consignesSpeciales envoyé au backend Railway. Voir aiPromptEnhancer.ts
// pour la stratégie en 3 couches (globale / discipline / type).
import { buildEnhancedConsignes } from './aiPromptEnhancer';

// ==================== INTERFACES ====================

/** Types de contenu générables par l'IA */
export type GenerationType =
  | 'cours_complet'
  | 'fiche_revision'
  | 'exercices_corriges'
  | 'quiz_auto'
  | 'sujet_examen'
  | 'evaluation_personnalisee'
  /**
   * Nouveaux types — Phase 17 : génération à partir d'un document source.
   * Ces deux types exigent un texte source (collé ou importé depuis PDF/DOCX/TXT).
   */
  | 'correction_sujet'      // Correction détaillée d'un sujet ou exercice fourni
  | 'sujet_avec_corrige';   // Sujet d'évaluation complet + corrigé intégré

/** Options supplémentaires pour la génération */
export interface GenerationOptions {
  difficulte?: 'facile' | 'moyen' | 'difficile';
  duree?: number;
  nombreQuestions?: number;
  typeExamen?: 'BFEM' | 'BAC';
  objectifs?: string;
  consignesSpeciales?: string;
  /**
   * Texte collé ou extrait d'un fichier — fusionné dans les consignes envoyées au serveur
   * (tronqué pour respecter les limites du modèle).
   */
  sourceText?: string;
  /** Inclure des exercices / problèmes dans le contenu généré (sauf type dédié aux exercices). */
  includeExercices?: boolean;
  /** Ajouter une section quiz (QCM) en fin de document (ignoré si type = quiz_auto). */
  includeQuiz?: boolean;
  /**
   * Phase 35 — Afficher le texte support (corpus) à l'élève pendant le quiz IA.
   * Utile quand les questions portent sur un texte source (compréhension écrite,
   * analyse littéraire, documents historiques, etc.). Par défaut à false pour
   * ne pas changer le comportement des quiz existants.
   */
  afficherCorpus?: boolean;
  /**
   * ★ Phase 68 — identifiant d'UNE génération. Le même identifiant accompagne
   * tous les appels de cette génération (nouvelles tentatives, suite d'une
   * réponse coupée, parties d'une correction) : le serveur ne la décompte
   * qu'UNE fois du quota mensuel. Fabriqué par nouvelIdDemande().
   */
  idDemande?: string;
}

/** Requête de génération envoyée au backend */
export interface GenerationRequest {
  type: GenerationType;
  discipline: string;
  classe: string;
  chapitre: string;
  options?: GenerationOptions;
}

/** Réponse du backend après génération */
export interface GenerationResponse {
  success: boolean;
  type: 'text' | 'quiz';
  data: {
    content?: string;
    questions?: QuizQuestion[];
  };
  meta: {
    discipline: string;
    classe: string;
    chapitre: string;
    contentType?: string;
    generatedAt: string;
    tokensUsed?: number;
    note?: string;
    /** true si le backend signale une réponse coupée par max_tokens (depuis le 11/12/2026) */
    tronque?: boolean;
    /** Raison d'arrêt renvoyée par l'API Anthropic (end_turn, max_tokens…) */
    stopReason?: string | null;
    /** Quiz : nombre de questions demandé à l'IA (renvoyé par le serveur depuis le 12/12/2026) */
    nombreQuestionsDemande?: number | null;
  };
  error?: string;
}

/** Question de quiz générée par l'IA */
export interface QuizQuestion {
  question: string;
  options: string[];
  reponseCorrecte: number;
  explication: string;
  difficulte: 'facile' | 'moyen' | 'difficile';
  points: number;
}

/** Document sauvegardé dans Firestore (generated_content) */
export interface GeneratedContent {
  id?: string;
  userId: string;
  type: GenerationType;
  discipline: string;
  disciplineId: string;
  classe: string;
  chapitre: string;
  content: string;
  options?: GenerationOptions;
  /**
   * Pour les entrées historiques correspondant à un quiz IA :
   * ID du document associé dans la collection `quizzes`
   * (permet de relier l'entrée d'historique au quiz jouable / éditable).
   * Optionnel — absent pour les contenus textuels.
   */
  quizId?: string;
  createdAt: Timestamp;
}

// ==================== CONFIGURATION ====================

/**
 * Préfixes des titres de quiz générés par PedaClic (remplacent l'ancien
 * « Quiz IA — »). Le Générateur IA enregistre ses quiz dans la collection
 * des quiz CLASSIQUES (`quizzes`) → préfixe « classique ». Le préfixe
 * « avancé » est réservé aux quiz générés dans `quizzes_v2`.
 */
export const PREFIXE_TITRE_QUIZ = {
  classique: 'Quiz classique - PdClc',
  avance: 'Quiz avancé PdClc',
} as const;

/** URL du backend Railway */
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'https://api.pedaclic.sn';

/**
 * Timeout global pour chaque appel IA (en millisecondes).
 * 240 s : marge large pour les gros documents (sujets d'examen, cours longs) ;
 * le proxy (Railway / CDN) peut tout de même répondre 504 avant la fin — d'où les retries.
 */
const AI_TIMEOUT_MS = 240_000;



/**
 * Taille max du texte source injecté dans le prompt (caractères).
 * 25 000 ≈ 10-15 pages de texte — suffisant pour la plupart des sujets d'examen
 * (BAC, BFEM) et des cours longs. Au-delà le texte est tronqué intelligemment.
 */
const MAX_SOURCE_IN_PROMPT = 25_000;

/**
 * Plafond total des consignes fusionnées (source + instructions + options).
 * 40 000 caractères laisse de la place pour un gros document source + consignes détaillées.
 */
const MAX_CONSIGNES_TOTAL_CHARS = 40_000;

/**
 * Fusionne le texte source et les options de structure dans `consignesSpeciales`
 * pour compatibilité avec l'API existante, et retire `sourceText` du corps envoyé.
 *
 * @param req       - Requête de génération
 * @param liteLevel - Niveau d'allègement anti-504 (0 = qualité pleine par défaut).
 *                    Augmenté par generateContent() lors des retries après un
 *                    504/502/503 pour réduire le volume généré et tenir dans le
 *                    délai du proxy d'hébergement.
 */
function finalizeGenerationRequest(
  req: GenerationRequest,
  liteLevel: 0 | 1 | 2 = 0
): GenerationRequest {
  // ── Mapping des types frontend non supportés par le backend Railway ────────
  // 'correction_sujet' et 'sujet_avec_corrige' sont des types frontend uniquement.
  // On les convertit vers les types backend acceptés et on enrichit les consignes.
  // Type choisi par le prof AVANT conversion vers un type backend.
  // ⚠️ Correctif 11/12/2026 : auparavant, les consignes étaient construites
  // APRÈS la conversion correction_sujet → exercices_corriges. L'IA recevait
  // donc les consignes de GÉNÉRATION d'exercices (« commence par un exercice
  // d'application », « recommence l'exercice entièrement »…) : elle ajoutait
  // des exercices et épuisait son budget → corrigé tronqué ou vide.
  const frontendType: GenerationType = req.type;

  if (req.type === 'correction_sujet' || req.type === 'sujet_avec_corrige') {
    const existingConsignes = req.options?.consignesSpeciales?.trim() || '';
    const [backendType, instruction] =
      req.type === 'correction_sujet'
        ? [
            'exercices_corriges' as const,
            'TÂCHE PRINCIPALE : Produire une CORRECTION DÉTAILLÉE du sujet ou exercice fourni.\n' +
              'Reprendre chaque question/exercice, donner la démarche complète et la réponse attendue avec justification.',
          ]
        : [
            'sujet_examen' as const,
            "TÂCHE PRINCIPALE : Générer un SUJET D'ÉVALUATION COMPLET suivi de son CORRIGÉ INTÉGRAL.\n" +
              'Structure obligatoire : Partie 1) Énoncé complet du sujet avec toutes les questions numérotées. ' +
              'Partie 2) Corrigé détaillé question par question avec barème indicatif.',
          ];

    req = {
      ...req,
      type: backendType,
      options: {
        ...req.options,
        consignesSpeciales: [instruction, existingConsignes]
          .filter(Boolean)
          .join('\n\n'),
      },
    };
  }

  const o = req.options || {};

  // ──────────────────────────────────────────────────────────
  // ENRICHISSEMENT AUTOMATIQUE QUALITÉ (Phase qualité IA)
  // ──────────────────────────────────────────────────────────
  // On reconstruit `consignesSpeciales` en injectant :
  //   1. Les consignes du prof (priorité maximale)
  //   2. Une couche TYPE (structure attendue selon exercice/fiche/etc.)
  //   3. Une couche DISCIPLINE (rigueur scientifique, LaTeX pour maths…)
  //   4. Une couche GLOBALE (programme sénégalais, anti-invention)
  //
  // Le backend Railway fusionne ce bloc dans le prompt système du LLM,
  // ce qui agit comme un garde-fou anti-hallucination sans modification
  // backend nécessaire.
  // ──────────────────────────────────────────────────────────
  const consignesEnrichies = buildEnhancedConsignes({
    type: frontendType, // ← consignes du type RÉELLEMENT demandé par le prof
    discipline: req.discipline,
    classe: req.classe,
    existing: o.consignesSpeciales,
    liteLevel,
  });

  const parts: string[] = [];
  if (consignesEnrichies.trim()) {
    parts.push(consignesEnrichies.trim());
  }

  const st = o.sourceText?.trim();
  if (st) {
    let cap: string;
    let truncated = false;

    if (st.length <= MAX_SOURCE_IN_PROMPT) {
      cap = st;
    } else {
      truncated = true;
      // Troncature intelligente : garder début (consignes) + fin (barème / corrigé)
      const keepEnd = Math.min(3_000, Math.floor(MAX_SOURCE_IN_PROMPT * 0.15));
      const keepStart = MAX_SOURCE_IN_PROMPT - keepEnd - 120; // 120 chars pour le marqueur
      cap =
        st.slice(0, keepStart) +
        `\n\n[… ${st.length - keepStart - keepEnd} caractères omis au milieu …]\n\n` +
        st.slice(st.length - keepEnd);
    }

    // Pour une correction, le sujet ne doit être ni réorganisé ni enrichi.
    const enteteSource =
      frontendType === 'correction_sujet'
        ? "[SUJET À CORRIGER — FOURNI PAR L'ENSEIGNANT — NE PAS MODIFIER, NE RIEN AJOUTER]"
        : "[CONTENU SOURCE FOURNI PAR L'ENSEIGNANT — À RÉORGANISER, ENRICHIR ET ADAPTER AU PROGRAMME SÉNÉGALAIS]";
    parts.push(
      `${enteteSource}\n${cap}` +
        (truncated
          ? `\n\n[Texte source : ${st.length} caractères au total, tronqué intelligemment — début et fin conservés.]`
          : '')
    );
  }

  if (o.includeExercices === false && frontendType !== 'correction_sujet') {
    parts.push(
      "Ne pas inclure d'exercices, de problèmes à résoudre ni de corrigés détaillés dans le document généré."
    );
  }

  if (o.includeQuiz === true && req.type !== 'quiz_auto') {
    parts.push(
      'Inclure une section finale de quiz (QCM) avec questions, propositions de réponses et corrigé court.'
    );
  }

  const { sourceText: _drop, consignesSpeciales: _old, ...restOpts } = o;
  let merged = parts.filter(Boolean).join('\n\n');
  if (merged.length > MAX_CONSIGNES_TOTAL_CHARS) {
    merged =
      merged.slice(0, MAX_CONSIGNES_TOTAL_CHARS) +
      "\n\n[… Contenu tronqué automatiquement pour limiter la charge sur le serveur. Réduisez les objectifs ou le texte source.]";
  }

  return {
    ...req,
    options: {
      ...restOpts,
      consignesSpeciales: merged || undefined,
    },
  };
}

/** Labels français pour chaque type de contenu */
export const GENERATION_TYPE_LABELS: Record<GenerationType, string> = {
  cours_complet: 'Cours complet',
  fiche_revision: 'Fiche de révision',
  exercices_corriges: 'Exercices corrigés',
  quiz_auto: 'Quiz auto-généré',
  sujet_examen: 'Sujet type examen',
  evaluation_personnalisee: 'Évaluation personnalisée',
  // --- Types nécessitant un document source ---
  correction_sujet: 'Correction de sujets / exercices',
  sujet_avec_corrige: 'Sujet avec corrigé',
};

/** Descriptions pour chaque type de contenu */
export const GENERATION_TYPE_DESCRIPTIONS: Record<GenerationType, string> = {
  cours_complet:
    'Un cours structuré avec introduction, développement et conclusion adapté au programme sénégalais.',
  fiche_revision:
    'Synthèse des points clés pour réviser efficacement avant un examen.',
  exercices_corriges:
    "Série d'exercices progressifs avec corrections détaillées étape par étape.",
  quiz_auto:
    'De 5 à 30 questions QCM (10 par défaut) avec 4 options, corrections et explications. Sauvegardé directement comme quiz jouable.',
  sujet_examen:
    'Sujet conforme au format officiel BFEM ou BAC avec barème.',
  evaluation_personnalisee:
    'Évaluation sur mesure avec barème /20 et corrigé-type.',
  // --- Types nécessitant un document source ---
  correction_sujet:
    "Génère une correction détaillée et méthodique d'un sujet ou d'exercices fournis (PDF, Word ou texte collé).",
  sujet_avec_corrige:
    "Crée un sujet d'évaluation complet accompagné de son corrigé intégré, à partir des indications ou du document fourni.",
};

/** Icônes pour chaque type (emoji) */
export const GENERATION_TYPE_ICONS: Record<GenerationType, string> = {
  cours_complet: '📖',
  fiche_revision: '📝',
  exercices_corriges: '✏️',
  quiz_auto: '🎯',
  sujet_examen: '📋',
  evaluation_personnalisee: '📊',
  // --- Types nécessitant un document source ---
  correction_sujet: '🔍',
  sujet_avec_corrige: '📄',
};

// ==================== UTILITAIRES INTERNES ====================

/**
 * Effectue un fetch avec timeout via AbortController.
 * Lève une erreur explicite si le délai est dépassé.
 *
 * @param url     - URL cible
 * @param options - Options fetch standard
 * @param timeout - Délai max en ms (défaut : AI_TIMEOUT_MS)
 */
async function fetchAvecTimeout(
  url: string,
  options: RequestInit,
  timeout: number = AI_TIMEOUT_MS
): Promise<Response> {
  // Contrôleur d'annulation — interrompra la requête si timeout atteint
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timer);
    return response;
  } catch (err) {
    clearTimeout(timer);
    // AbortError = timeout dépassé
    if ((err as Error).name === 'AbortError') {
      throw new Error(
        `La génération a pris trop de temps (>${timeout / 1000}s). ` +
          'Le serveur est peut-être surchargé. Veuillez réessayer dans quelques instants.'
      );
    }
    throw err;
  }
}

// ==================== KEEP-ALIVE ====================

/**
 * Ping le serveur Railway pour éviter qu'il entre en veille.
 * À appeler dans App.tsx via setInterval toutes les 10 minutes.
 *
 * Exemple d'usage dans App.tsx :
 * ─────────────────────────────────────────────────────────
 * import { pingServeurIA } from './services/aiGeneratorService';
 *
 * useEffect(() => {
 *   pingServeurIA(); // Ping immédiat au chargement de l'app
 *   const interval = setInterval(pingServeurIA, 10 * 60 * 1000);
 *   return () => clearInterval(interval);
 * }, []);
 * ─────────────────────────────────────────────────────────
 */
export async function pingServeurIA(): Promise<void> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/health`, { method: 'GET' });
    if (response.ok) {
      console.log('[aiGeneratorService] Ping Railway OK');
    }
  } catch {
    // Silencieux — ne pas bloquer l'app si le ping échoue
  }
}

// ==================== IDENTIFIANT DE GÉNÉRATION (QUOTA) ====================

/**
 * ★ Phase 68 — nouvel identifiant de génération (format accepté par le
 * serveur : 8 à 64 caractères parmi lettres, chiffres, « - » et « _ »).
 */
export function nouvelIdDemande(): string {
  const brut =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `gen-${brut}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

/** Ajoute un identifiant de génération à la requête si elle n'en a pas */
function avecIdDemande(request: GenerationRequest): GenerationRequest {
  if (request.options?.idDemande) return request;
  return { ...request, options: { ...request.options, idDemande: nouvelIdDemande() } };
}

// ==================== AUTHENTIFICATION DES APPELS IA ====================

/**
 * En-têtes des appels au serveur IA (Railway), avec le jeton Firebase.
 *
 * ★ Phase 68 — sécurité (19/12/2026) : /api/generate était appelée sans
 * jeton et le serveur ne vérifiait aucun compte. Le serveur exige désormais
 * un professeur Premium ou un administrateur : sans ce jeton, la génération
 * serait refusée (401). Le jeton est relu à chaque tentative (il est
 * renouvelé automatiquement par Firebase s'il a expiré).
 */
export async function enTetesAppelIA(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Session expirée : reconnectez-vous pour utiliser le générateur.');
  }
  const idToken = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

/**
 * Quota IA du professeur, lu sur le serveur (seul arbitre).
 * null si illisible (réseau, administrateur) : on laisse alors le serveur décider.
 */
async function lireQuotaRestant(): Promise<number | null> {
  try {
    const rep = await fetch(`${API_BASE_URL}/api/quota`, { headers: await enTetesAppelIA() });
    if (!rep.ok) return null;
    const { restant } = (await rep.json()) as { restant?: number | null };
    return typeof restant === 'number' ? restant : null;
  } catch {
    return null;
  }
}

// ==================== FONCTIONS PRINCIPALES ====================

/**
 * Appelle le backend Railway pour générer du contenu IA.
 * — Timeout 240 s ; boucle unique de retry (3 tentatives) avec ping de réveil.
 * — Pas de retry imbriqué pour éviter de surcharger un serveur déjà lent.
 */
export async function generateContent(
  requestInitiale: GenerationRequest
): Promise<GenerationResponse> {
  // ★ Phase 68 : un identifiant par génération, commun à toutes les tentatives
  const request = avecIdDemande(requestInitiale);
  const url = `${API_BASE_URL}/api/generate`;
  const MAX_TENTATIVES = 3;

  // ── Dégradation gracieuse anti-504 ─────────────────────────────────────────
  // Le corps est (re)construit à CHAQUE tentative avec un niveau d'allègement
  // croissant : tentative 1 = qualité pleine (liteLevel 0), tentatives suivantes
  // = scope réduit (liteLevel 1 puis 2) pour les types lourds (exercices_corrigés,
  // sujets…). Objectif : si le serveur a dépassé le délai en pleine qualité, la
  // tentative suivante génère moins de tokens et passe sous le timeout du proxy.
  // Le happy path (réponse rapide à la 1ʳᵉ tentative) reste strictement inchangé.
  const buildBodyForAttempt = (attempt: number): string => {
    const liteLevel = Math.min(attempt, 2) as 0 | 1 | 2;
    return JSON.stringify(finalizeGenerationRequest(request, liteLevel));
  };

  // Ping de réveil — s'assurer que Railway est chaud avant la requête lourde
  try {
    await fetch(`${API_BASE_URL}/api/health`, { method: 'GET' });
  } catch {
    // Silencieux — le ping est un bonus, pas un pré-requis
  }

  let lastError: Error = new Error('La génération a échoué.');

  for (let t = 0; t < MAX_TENTATIVES; t++) {
    try {
      const fetchOptions: RequestInit = {
        method: 'POST',
        headers: await enTetesAppelIA(), // ★ Phase 68 : jeton Firebase exigé par le serveur
        body: buildBodyForAttempt(t),
      };
      if (t > 0) {
        console.warn(
          `[aiGeneratorService] Tentative ${t + 1}/${MAX_TENTATIVES} en mode rapide (allègement niveau ${Math.min(t, 2)}) pour tenir dans le délai serveur.`
        );
      }
      const response = await fetchAvecTimeout(url, fetchOptions);
      const status = response.status;

      // ── Gateway timeout : le serveur est trop lent ──
      if (status === 504 || status === 502 || status === 503) {
        if (t < MAX_TENTATIVES - 1) {
          const delai = 10_000 + t * 5_000; // 10s, 15s — backoff progressif
          console.warn(
            `[aiGeneratorService] HTTP ${status} sur /api/generate — tentative ${t + 2}/${MAX_TENTATIVES} dans ${delai / 1000}s…`
          );
          // Re-ping pour garder Railway éveillé entre les tentatives
          try { await fetch(`${API_BASE_URL}/api/health`, { method: 'GET' }); } catch {}
          await new Promise((r) => setTimeout(r, delai));
          continue;
        }
        throw new Error(
          'Le serveur a mis trop de temps à répondre (délai dépassé côté hébergement). ' +
            'Réessayez dans une minute. Si le texte source est très long, essayez de le raccourcir ' +
            'ou de ne garder que les parties essentielles du document.'
        );
      }

      // ── Erreur interne du serveur (500) ──
      // Constat (déc. 2026) : le backend renvoie un 500 générique en < 2 s
      // lorsque l'appel au fournisseur IA échoue (clé API invalide, crédit
      // épuisé, modèle retiré ou surcharge momentanée du fournisseur).
      // On autorise UNE seule nouvelle tentative (cas transitoire), puis on
      // affiche un message explicite au lieu du message générique.
      if (status === 500) {
        const errorData = await response.json().catch(() => ({}));
        const serverMsg = (errorData as { error?: string }).error;
        console.error(
          `[aiGeneratorService] HTTP 500 sur /api/generate (tentative ${t + 1}/${MAX_TENTATIVES}) — réponse serveur :`,
          serverMsg ?? '(vide)'
        );
        if (t === 0) {
          const delai = 4_000;
          console.warn(`[aiGeneratorService] Nouvelle tentative unique dans ${delai / 1000}s…`);
          await new Promise((r) => setTimeout(r, delai));
          continue;
        }
        throw new Error(
          "Le service de génération IA est momentanément indisponible (erreur 500 côté serveur). " +
            "Vos paramètres sont conservés : réessayez dans quelques minutes. " +
            "Si le problème persiste, signalez-le à l'administrateur de PedaClic."
        );
      }

      // ── Autre erreur HTTP (400, 401, 403, 429…) — non retriable ──
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const message =
          (errorData as { error?: string }).error ||
          `Erreur serveur (${response.status})`;
        throw new Error(message);
      }

      // ── Succès ──
      const data: GenerationResponse = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'La génération a échoué.');
      }

      // ── Quiz demandé mais renvoyé en TEXTE (JSON illisible côté serveur) ──
      // Constat 12/12/2026 : le prof voyait le JSON brut dans l'aperçu.
      // Le backend répare désormais la plupart des JSON abîmés ; si l'un
      // passe encore, on relance UNE fois (l'erreur est aléatoire), puis on
      // affiche un message clair au lieu d'un faux « contenu » illisible.
      if (request.type === 'quiz_auto' && data.type !== 'quiz') {
        console.warn('[aiGeneratorService] Quiz reçu en texte (JSON non lu par le serveur) :', data.meta?.note);
        if (t === 0) { // une seule relance : préserve le quota IA (20 / heure)
          console.warn('[aiGeneratorService] Nouvelle génération du quiz (relance unique)…');
          continue;
        }
        throw new Error(
          "Le quiz généré était mal formé et n'a pas pu être lu. Relancez la génération dans un instant."
        );
      }

      // ── Contrôle d'intégrité d'un contenu texte ──
      // Constat (déc. 2026, corrections de sujets) : le backend peut répondre
      // `success: true` avec un contenu vide quand le modèle a consommé tout
      // son budget de tokens. Sans ce contrôle, l'étape 5 affichait un
      // aperçu vide sans aucun message d'erreur.
      if (data.type !== 'quiz' && !(data.data?.content || '').trim()) {
        console.error('[aiGeneratorService] Réponse « succès » sans contenu :', data.meta);
        // Nouvelle tentative en mode allégé (liteLevel 1 puis 2) : consignes
        // plus courtes → le modèle écrit plus tôt et consomme moins de budget.
        if (t < MAX_TENTATIVES - 1) {
          console.warn(
            `[aiGeneratorService] Contenu vide — nouvelle tentative allégée ${t + 2}/${MAX_TENTATIVES}…`
          );
          continue;
        }
        throw new Error(
          "Le serveur a renvoyé un contenu vide (budget de génération épuisé). " +
            'Raccourcissez le texte source ou corrigez le sujet en plusieurs fois.'
        );
      }

      // ── Contrôle d'intégrité d'un quiz (quiz_auto) ──
      // On n'écarte que les questions inexploitables (énoncé vide, moins de
      // 2 options, index de bonne réponse hors bornes) pour éviter qu'un quiz
      // cassé soit publié aux élèves. Les questions valides restent intactes.
      if (data.type === 'quiz') {
        const brutes = Array.isArray(data.data?.questions) ? data.data.questions : [];
        const valides = brutes.filter(
          (q) =>
            q &&
            typeof q.question === 'string' &&
            q.question.trim().length > 0 &&
            Array.isArray(q.options) &&
            q.options.length >= 2 &&
            Number.isInteger(q.reponseCorrecte) &&
            q.reponseCorrecte >= 0 &&
            q.reponseCorrecte < q.options.length
        );
        if (valides.length === 0) {
          throw new Error(
            'Le quiz reçu du serveur est vide ou mal formé. Veuillez relancer la génération.'
          );
        }
        if (valides.length < brutes.length) {
          console.warn(
            `[aiGeneratorService] ${brutes.length - valides.length} question(s) mal formée(s) écartée(s) du quiz.`
          );
        }
        data.data = { ...data.data, questions: valides };
        // Information : l'IA a produit moins de questions que demandé
        const demande = data.meta?.nombreQuestionsDemande;
        if (demande && valides.length < demande) {
          console.warn(
            `[aiGeneratorService] Quiz : ${valides.length} question(s) exploitables sur ${demande} demandées.`
          );
        }
      }

      return data;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.error(`[aiGeneratorService] Erreur génération (tentative ${t + 1}/${MAX_TENTATIVES}):`, lastError.message);

      // Erreur réseau (pas de connexion) — laisser la boucle réessayer
      if (err instanceof TypeError && err.message.includes('fetch')) {
        if (t < MAX_TENTATIVES - 1) {
          const delai = 5_000 + t * 3_000; // 5s, 8s
          console.warn(`[aiGeneratorService] Erreur réseau — nouvelle tentative dans ${delai / 1000}s…`);
          await new Promise((r) => setTimeout(r, delai));
          continue;
        }
        lastError = new Error(
          'Impossible de contacter le serveur. Vérifiez votre connexion internet.'
        );
      }

      // Erreur non-retriable (400, 401, erreur de parsing…) — sortie immédiate
      throw lastError;
    }
  }

  throw lastError;
}

// ==================== CORRECTION DÉCOUPÉE PAR EXERCICES ====================

/**
 * Taille maximale (en caractères de sujet) d'une partie envoyée à l'IA :
 * les exercices consécutifs sont regroupés tant que ce seuil n'est pas dépassé.
 *
 * Depuis le 11/12/2026, le backend accorde 12 000 tokens par réponse pour
 * les corrections (contre 4 096 avant) : deux ou trois exercices tiennent
 * dans un appel. Regrouper limite le nombre d'appels (le backend autorise
 * 20 générations IA par heure). Si une réponse est malgré tout coupée,
 * la reprise automatique demande la suite.
 */
const TAILLE_PARTIE_CORRECTION = 2_000;

/**
 * Découpe le texte d'un sujet en parties de taille raisonnable, en coupant
 * de préférence au début d'un exercice (« Exercice 2 », « EXERCICE II »,
 * « Problème », « Partie B »…).
 *
 * - L'en-tête (texte avant le premier exercice : établissement, classe,
 *   durée, données générales) est répété en contexte dans chaque partie.
 * - Seuls les blocs très courts sont regroupés (TAILLE_PARTIE_CORRECTION).
 * - Un sujet sans marqueur d'exercice reste en UNE seule partie.
 *
 * @param source - Texte brut du sujet (PDF/DOCX/TXT importé ou collé)
 * @returns { entete, parties } — `parties` contient au moins un élément
 */
export function decouperSujetEnParties(source: string): {
  entete: string;
  parties: string[];
} {
  const texte = source.trim();
  // Début de ligne + mot-clé d'exercice + numéro/lettre facultatif
  const marqueur =
    /^[ \t]*(?:#+\s*)?(?:\*\*)?(?:exercice|exo|problème|probleme|partie|situation(?:\s+d['’]évaluation)?)\b[^\n]{0,40}$/gim;

  const debuts: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = marqueur.exec(texte)) !== null) debuts.push(m.index);

  if (debuts.length <= 1) {
    return { entete: '', parties: [texte] };
  }

  const entete = texte.slice(0, debuts[0]).trim();
  const blocs = debuts.map((d, i) =>
    texte.slice(d, i + 1 < debuts.length ? debuts[i + 1] : undefined).trim()
  );

  // Regroupement des blocs courts (ex. « Partie A » + « Partie B » d'un même exercice)
  const parties: string[] = [];
  let courant = '';
  for (const bloc of blocs) {
    if (courant && courant.length + bloc.length > TAILLE_PARTIE_CORRECTION) {
      parties.push(courant);
      courant = bloc;
    } else {
      courant = courant ? `${courant}\n\n${bloc}` : bloc;
    }
  }
  if (courant) parties.push(courant);

  return { entete, parties };
}

/**
 * Repli pour un backend ANCIEN (sans meta.tronque) plafonné à 4096 tokens :
 * une réponse dont `meta.tokensUsed` atteint ce seuil est considérée COUPÉE.
 * Le backend à jour (11/12/2026) renvoie meta.tronque et ce seuil n'est
 * plus utilisé.
 */
const SEUIL_REPONSE_COUPEE_TOKENS = 4_000;

/** Nombre maximal d'appels (premier + reprises) pour corriger UNE partie */
const MAX_APPELS_PAR_PARTIE = 4;

/**
 * Corrige une partie du sujet, avec REPRISE AUTOMATIQUE si la réponse est
 * coupée par le plafond du backend :
 *   1. on retire la dernière question (inachevée) du texte reçu ;
 *   2. on redemande la correction à partir de cette question ;
 *   3. on recolle les morceaux, jusqu'à MAX_APPELS_PAR_PARTIE appels.
 *
 * @param request       - Requête de base (type 'correction_sujet')
 * @param sourcePartie  - Texte du sujet à corriger pour cette partie
 * @param consigneTete  - Consigne de positionnement (« partie i sur n »), vide si sujet entier
 * @returns contenu Markdown de la partie + tokens consommés
 */
async function corrigerPartieAvecReprise(
  request: GenerationRequest,
  sourcePartie: string,
  consigneTete: string
): Promise<{ content: string; tokens: number; derniere: GenerationResponse }> {
  const consigneProf = request.options?.consignesSpeciales?.trim();
  let cumul = '';
  let tokens = 0;
  let repriseA = ''; // titre de la question à partir de laquelle reprendre
  let derniere: GenerationResponse | null = null;

  for (let appel = 1; appel <= MAX_APPELS_PAR_PARTIE; appel++) {
    const consigneReprise = repriseA
      ? 'SUITE DE LA CORRECTION : les questions précédentes de cette partie sont DÉJÀ corrigées. ' +
        `Reprends la correction EXACTEMENT à partir de « ${repriseA} » (incluse) et continue jusqu'à ` +
        'la DERNIÈRE question de cette partie. Ne répète rien de ce qui précède : ni introduction, ni titre d\'exercice, ni barème.'
      : '';

    const rep = await generateContent({
      ...request,
      options: {
        ...request.options,
        sourceText: sourcePartie,
        consignesSpeciales: [consigneReprise, consigneTete, consigneProf]
          .filter(Boolean)
          .join('\n\n'),
      },
    });
    derniere = rep;
    tokens += rep.meta?.tokensUsed || 0;
    const texte = (rep.data.content || '').trim();
    // Le backend indique désormais explicitement la coupure (meta.tronque).
    // Repli sur le seuil de tokens si le backend n'est pas encore à jour.
    const coupee =
      rep.meta?.tronque === true ||
      (rep.meta?.tronque === undefined &&
        (rep.meta?.tokensUsed || 0) >= SEUIL_REPONSE_COUPEE_TOKENS);

    if (!coupee) {
      cumul = cumul ? `${cumul}\n\n${texte}` : texte;
      return { content: cumul, tokens, derniere: rep };
    }

    // Réponse coupée : on repère le DERNIER titre de question (### …) pour
    // écarter la question inachevée et la redemander à l'appel suivant.
    const titres = [...texte.matchAll(/^#{2,4}[ \t]+(.+)$/gm)];
    const dernierTitre = titres[titres.length - 1];
    if (!dernierTitre || dernierTitre.index === undefined || dernierTitre.index === 0) {
      // Aucun point de reprise fiable : on garde le texte tel quel et on signale.
      cumul = cumul ? `${cumul}\n\n${texte}` : texte;
      break;
    }
    const complet = texte.slice(0, dernierTitre.index).trim();
    cumul = cumul ? `${cumul}\n\n${complet}` : complet;
    repriseA = dernierTitre[1].replace(/[*_]/g, '').trim();
    console.warn(
      `[aiGeneratorService] Réponse coupée (${rep.meta?.tokensUsed} tokens) — reprise à « ${repriseA} » (appel ${appel + 1}/${MAX_APPELS_PAR_PARTIE})`
    );
  }

  // Sortie de boucle sans réponse complète : avertissement visible pour le prof
  cumul +=
    '\n\n> ⚠️ **Correction incomplète** : la fin de cette partie n\'a pas pu être générée' +
    (repriseA ? ` (à partir de « ${repriseA} »)` : '') +
    '. Relancez la génération en collant uniquement les questions manquantes.';
  return { content: cumul, tokens, derniere: derniere! };
}

/**
 * Génère la CORRECTION d'un sujet partie par partie (un exercice par
 * partie), avec reprise automatique des réponses coupées, puis assemble
 * un corrigé unique. Contourne le plafond de génération du backend.
 *
 * - Les parties sont traitées l'une après l'autre (pas en parallèle) pour
 *   ménager le serveur Railway et la limite d'appels IA.
 * - Si une partie échoue, un encadré d'avertissement la remplace et la
 *   correction continue ; une erreur n'est levée que si TOUT échoue.
 *
 * @param request    - Requête de type 'correction_sujet' avec options.sourceText
 * @param onProgress - Rappel (partie en cours, nombre total) pour l'affichage
 */
export async function generateCorrectionParParties(
  requestInitiale: GenerationRequest,
  onProgress?: (partie: number, total: number) => void
): Promise<GenerationResponse> {
  // ★ 30/12/2026 : UNE génération décomptée PAR PARTIE (reprises comprises),
  //   car chaque partie est un appel complet à l'IA. Auparavant, tout le
  //   devoir ne comptait que pour une seule génération.
  const request = avecIdDemande(requestInitiale);
  const source = request.options?.sourceText?.trim() || '';
  const { entete, parties } = decouperSujetEnParties(source);
  const total = parties.length;
  const idBase = request.options?.idDemande as string;

  // Quota insuffisant pour tout le devoir : on prévient AVANT de commencer,
  // plutôt que de rendre un corrigé incomplet.
  if (total > 1) {
    const restant = await lireQuotaRestant();
    if (restant !== null && restant < total) {
      throw new Error(
        `Cette correction demande ${total} générations (une par partie) et il vous en reste ${restant}. ` +
          'Collez seulement une partie du sujet, ou attendez le renouvellement de votre quota.'
      );
    }
  }

  const morceaux: string[] = [];
  let derniereReponse: GenerationResponse | null = null;
  let tokensTotal = 0;
  let echecs = 0;

  for (let i = 0; i < total; i++) {
    onProgress?.(i + 1, total);

    // Contexte du sujet (en-tête) + la partie à corriger uniquement
    const sourcePartie =
      total === 1
        ? parties[0]
        : [entete && `[EN-TÊTE DU SUJET — CONTEXTE UNIQUEMENT]\n${entete}`, parties[i]]
            .filter(Boolean)
            .join('\n\n');
    const consigneTete =
      total === 1
        ? ''
        : `Ceci est la partie ${i + 1} sur ${total} du sujet. ` +
          'Corrige UNIQUEMENT les questions de cette partie, sans titre général ni introduction, ' +
          "en commençant directement par le titre de l'exercice (## …), puis un titre ### par question.";

    try {
      const requetePartie: GenerationRequest =
        total === 1
          ? request
          : { ...request, options: { ...request.options, idDemande: `${idBase.slice(0, 56)}-p${i + 1}` } };
      const r = await corrigerPartieAvecReprise(requetePartie, sourcePartie, consigneTete);
      morceaux.push(r.content);
      tokensTotal += r.tokens;
      derniereReponse = r.derniere;
    } catch (err) {
      echecs++;
      const premiereLigne = parties[i].split('\n')[0].slice(0, 80);
      console.error(`[aiGeneratorService] Partie ${i + 1}/${total} en échec :`, err);
      morceaux.push(
        `> ⚠️ **La correction de « ${premiereLigne} » n'a pas pu être générée.** ` +
          'Relancez la génération pour cette partie (collez uniquement cet exercice comme texte source).'
      );
    }
  }

  if (!derniereReponse || echecs === total) {
    throw new Error(
      "Aucune partie du sujet n'a pu être corrigée. Le service IA est peut-être surchargé : réessayez dans quelques minutes."
    );
  }

  return {
    ...derniereReponse,
    data: {
      content:
        total === 1
          ? morceaux[0]
          : [`# Corrigé — ${request.chapitre}`, ...morceaux].join('\n\n---\n\n'),
    },
    meta: {
      ...derniereReponse.meta,
      tokensUsed: tokensTotal,
      note: `Correction générée en ${total} partie(s)${echecs ? ` (${echecs} en échec)` : ''}.`,
    },
  };
}

/**
 * Transcrit un PDF SCANNÉ (pages en images, sans couche texte) via le backend.
 * Le backend confie le PDF à Claude, qui lit les pages et restitue le texte.
 * Réservé aux professeurs / admins (jeton Firebase vérifié côté serveur),
 * limité à 10 Mo et soumis à la limite IA (20 / heure).
 *
 * @returns le texte transcrit et un indicateur de troncature (document très long)
 */
export async function transcrirePdfScanne(
  file: File
): Promise<{ texte: string; tronque: boolean }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Connectez-vous pour importer un PDF scanné.');
  }
  const idToken = await user.getIdToken();

  // Encodage base64 du fichier (sans le préfixe « data:application/pdf;base64, »)
  const pdfBase64 = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const res = String(r.result ?? '');
      resolve(res.slice(res.indexOf(',') + 1));
    };
    r.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    r.readAsDataURL(file);
  });

  const response = await fetchAvecTimeout(`${API_BASE_URL}/api/ia/extraire-texte-pdf`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ pdfBase64, nomFichier: file.name }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    texte?: string;
    tronque?: boolean;
    error?: string;
  };
  if (!response.ok || !data.texte) {
    throw new Error(
      data.error || `Lecture du PDF scanné impossible (erreur ${response.status}).`
    );
  }
  return { texte: data.texte, tronque: data.tronque === true };
}

/**
 * Sauvegarde un contenu généré dans Firestore (collection generated_content)
 *
 * @param userId       - ID de l'utilisateur
 * @param request      - Requête de génération originale
 * @param content      - Contenu Markdown généré
 * @param disciplineId - ID Firestore de la discipline
 * @returns ID du document créé
 */
export async function saveGeneratedContent(
  userId: string,
  request: GenerationRequest,
  content: string,
  disciplineId: string
): Promise<string> {
  try {
    const docRef = await addDoc(collection(db, 'generated_content'), {
      userId,
      type: request.type,
      discipline: request.discipline,
      disciplineId,
      classe: request.classe,
      chapitre: request.chapitre,
      content,
      options: request.options
        ? JSON.parse(JSON.stringify(request.options))
        : null,
      createdAt: Timestamp.now(),
    });

    console.log('[aiGeneratorService] Contenu sauvegardé:', docRef.id);
    return docRef.id;
  } catch (error) {
    console.error('[aiGeneratorService] Erreur sauvegarde contenu:', error);
    throw new Error('Erreur lors de la sauvegarde du contenu généré.');
  }
}

/**
 * Sauvegarde un quiz généré dans Firestore (collection quizzes)
 *
 * @param userId       - ID de l'utilisateur créateur
 * @param request      - Requête de génération originale
 * @param questions    - Questions du quiz générées par l'IA
 * @param disciplineId - ID Firestore de la discipline
 * @returns ID du quiz créé
 */
export async function saveGeneratedQuiz(
  userId: string,
  request: GenerationRequest,
  questions: QuizQuestion[],
  disciplineId: string
): Promise<string> {
  try {
    // Formatage des questions pour la collection quizzes PedaClic
    const formattedQuestions = questions.map((q, index) => ({
      id: `q_${Date.now()}_${index}`,
      question: q.question,
      options: q.options,
      reponseCorrecte: q.reponseCorrecte,
      explication: q.explication || '',
      difficulte: q.difficulte || 'moyen',
      points: q.points || 2,
    }));

    // ────────────────────────────────────────────────────────────
    // Résolution de la durée du quiz
    //   - On privilégie la durée choisie dans le wizard (options.duree,
    //     valeurs 30/45/60/90/120 min — c'est la durée de la séance).
    //   - Fallback à 15 min si absente, pour préserver le comportement
    //     historique sur d'anciens clients qui n'enverraient pas ce champ.
    // ────────────────────────────────────────────────────────────
    const dureeChoisie = request.options?.duree;
    const duree =
      typeof dureeChoisie === 'number' && dureeChoisie > 0 ? dureeChoisie : 15;

    // ────────────────────────────────────────────────────────────
    // Convention Firestore `quizzes` (alignée sur ProfQuizClassicCreatePage) :
    //   - `profId`   : propriétaire → requis par getQuizzesByProf()
    //   - `isPremium`: false pour un quiz créé par un prof pour sa classe
    //                  (sinon filtré par `freeOnly` pour les élèves non-premium)
    //   - `status`   : 'published' → visible immédiatement côté élève
    //   - `auteurId` : conservé pour rétro-compatibilité (historique IA)
    // ────────────────────────────────────────────────────────────
    // ────────────────────────────────────────────────────────────
    // Phase 35 — Corpus (texte support) à afficher pendant le quiz.
    //   Le prof décide au moment de la génération s'il veut que l'élève
    //   voie le texte source pendant qu'il répond. On persiste les deux
    //   champs uniquement si le toggle est activé ET qu'un texte existe.
    // ────────────────────────────────────────────────────────────
    const afficherCorpus = request.options?.afficherCorpus === true;
    const corpusText = request.options?.sourceText?.trim() ?? '';
    const corpusFields =
      afficherCorpus && corpusText.length > 0
        ? { afficherCorpus: true, corpusText }
        : {};

    const quizDoc = {
      disciplineId,
      titre: `${PREFIXE_TITRE_QUIZ.classique} — ${request.chapitre}`,
      description: `Quiz auto-généré pour ${request.discipline} (${request.classe}) — Chapitre : ${request.chapitre}`,
      questions: formattedQuestions,
      duree,
      isPremium: false,
      noteMinimale: 10,
      profId: userId,
      auteurId: userId,
      status: 'published' as const,
      // ★ Phase 61 — quiz global : groupeId explicitement null (requêtes élèves)
      groupeId: null,
      source: 'ia_generator',
      ...corpusFields,
      // ★ Phase 68 — génération d'origine (décomptée par le serveur)
      ...(request.options?.idDemande ? { idDemande: request.options.idDemande } : {}),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    // ★ Phase 68 — identifiant DÉTERMINISTE ia_{idDemande} : une génération
    //   décomptée = un seul quiz. La règle Firestore s'appuie dessus pour
    //   exempter les quiz IA de la limite des 3 quiz classiques du plan
    //   Basique (vérification de idDemande dans quotas_ia). Un second
    //   enregistrement de la même génération met à jour le même quiz.
    const docRef = request.options?.idDemande
      ? doc(db, 'quizzes', `ia_${request.options.idDemande}`)
      : doc(collection(db, 'quizzes'));
    await setDoc(docRef, quizDoc);

    console.log('[aiGeneratorService] Quiz sauvegardé:', docRef.id);

    // ────────────────────────────────────────────────────────────
    // Miroir dans `generated_content` pour qu'un quiz IA apparaisse
    // dans l'onglet « Historique » (qui ne lit que cette collection).
    // Cette écriture secondaire est non-bloquante : si elle échoue,
    // le quiz reste sauvegardé dans `quizzes` et jouable normalement
    // — on n'annule rien et on ne lève pas d'exception côté appelant.
    // ────────────────────────────────────────────────────────────
    try {
      await addDoc(collection(db, 'generated_content'), {
        userId,
        type: request.type, // 'quiz_auto'
        discipline: request.discipline,
        disciplineId,
        classe: request.classe,
        chapitre: request.chapitre,
        // Rendu Markdown des questions pour aperçu dans le modal « Lire »
        content: formatQuizQuestionsAsMarkdown(questions),
        options: request.options
          ? JSON.parse(JSON.stringify(request.options))
          : null,
        quizId: docRef.id, // lien vers le quiz jouable
        createdAt: Timestamp.now(),
      });
    } catch (histError) {
      // Volontairement silencieux : l'historique est un bonus d'UX,
      // pas une garantie contractuelle de la sauvegarde du quiz.
      console.warn(
        '[aiGeneratorService] Entrée historique quiz non créée (non bloquant):',
        histError
      );
    }

    return docRef.id;
  } catch (error) {
    console.error('[aiGeneratorService] Erreur sauvegarde quiz:', error);
    throw new Error('Erreur lors de la sauvegarde du quiz généré.');
  }
}

/**
 * Convertit une liste de questions QCM en aperçu Markdown lisible.
 * Utilisé pour peupler `content` dans l'entrée `generated_content`
 * d'un quiz IA — permet à l'utilisateur de relire les questions
 * depuis le modal « Lire » de l'historique.
 */
function formatQuizQuestionsAsMarkdown(questions: QuizQuestion[]): string {
  if (!questions || questions.length === 0) return '';
  const lignes: string[] = [
    `# Quiz auto-généré`,
    '',
    `**${questions.length} question${questions.length > 1 ? 's' : ''}**`,
    '',
  ];
  questions.forEach((q, i) => {
    lignes.push(`## Question ${i + 1}`);
    lignes.push('');
    lignes.push(q.question);
    lignes.push('');
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    q.options.forEach((opt, idx) => {
      const marque = idx === q.reponseCorrecte ? '**' : '';
      lignes.push(`- ${marque}${letters[idx] ?? idx + 1}. ${opt}${marque}`);
    });
    if (q.explication) {
      lignes.push('');
      lignes.push(`> **Explication :** ${q.explication}`);
    }
    lignes.push('');
  });
  return lignes.join('\n');
}

/**
 * Récupère l'historique des contenus générés par un utilisateur
 *
 * @param userId     - ID de l'utilisateur
 * @param limitCount - Nombre max de résultats (défaut: 20)
 * @returns Liste des contenus générés
 */
export async function getGeneratedHistory(
  userId: string,
  limitCount: number = 20
): Promise<GeneratedContent[]> {
  try {
    const q = query(
      collection(db, 'generated_content'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc')
    );

    const snapshot = await getDocs(q);

    const results: GeneratedContent[] = [];
    snapshot.forEach((docSnap) => {
      if (results.length < limitCount) {
        results.push({
          id: docSnap.id,
          ...docSnap.data(),
        } as GeneratedContent);
      }
    });

    return results;
  } catch (error) {
    console.error('[aiGeneratorService] Erreur chargement historique:', error);
    throw new Error("Erreur lors du chargement de l'historique.");
  }
}

/**
 * Supprime un contenu généré de Firestore
 *
 * @param contentId - ID du document à supprimer
 */
export async function deleteGeneratedContent(contentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'generated_content', contentId));
    console.log('[aiGeneratorService] Contenu supprimé:', contentId);
  } catch (error) {
    console.error('[aiGeneratorService] Erreur suppression:', error);
    throw new Error('Erreur lors de la suppression du contenu.');
  }
}

/**
 * Récupère un contenu généré par son ID
 *
 * @param contentId - ID du document
 * @returns Le contenu ou null
 */
export async function getGeneratedContentById(
  contentId: string
): Promise<GeneratedContent | null> {
  try {
    const docSnap = await getDoc(doc(db, 'generated_content', contentId));
    if (!docSnap.exists()) return null;
    return { id: docSnap.id, ...docSnap.data() } as GeneratedContent;
  } catch (error) {
    console.error('[aiGeneratorService] Erreur lecture:', error);
    return null;
  }
}