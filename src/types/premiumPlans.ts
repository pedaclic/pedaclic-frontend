// ============================================================
// PedaClic — Types Plans Premium et Cours à la carte
// www.pedaclic.sn | Extension Cours à la carte
// ============================================================
// Formules : 1 cours, 3 cours, 7 cours, Tous les contenus
// Prix mensuels en FCFA
// ============================================================

/**
 * Type de formule Premium
 * - illimite_3m / illimite_6m / illimite_1an : accès illimité
 * - a_la_carte_1 / a_la_carte_3 / a_la_carte_7 / a_la_carte_tous : Cours à la carte
 */
export type FormulePremium =
  | 'illimite_3m'
  | 'illimite_6m'
  | 'illimite_1an'
  | 'a_la_carte_1'
  | 'a_la_carte_3'
  | 'a_la_carte_7'
  | 'a_la_carte_tous'
  // ★ Phase 68 — formules réservées aux professeurs
  | 'prof_mensuel'
  | 'prof_annuel';

/**
 * Configuration d'un plan Premium
 */
export interface PlanPremium {
  id: FormulePremium;
  nom: string;
  description: string;
  prix: number;
  prixOriginal?: number;
  duree: string;
  /**
   * Durée de validité de l'abonnement, exprimée en JOURS.
   * Source unique de vérité pour le calcul de `subscriptionEnd` (octroi
   * admin ET souscription payante). Évite d'avoir à reparser le libellé
   * humain `duree` (« 3 mois », « 9 mois »…).
   */
  dureeJours: number;
  economie?: string;
  popular?: boolean;
  /** Nombre max de cours accessibles (null = illimité) */
  nombreCoursMax: number | null;
  /** True si accès à tous les contenus sans limite */
  accesIllimite: boolean;
}

/**
 * Plans Premium accès illimité
 * 10 000 FCFA / 3 mois ; 17 500 FCFA / 6 mois ; 30 000 FCFA / an
 */
export const PLANS_CLASSIQUES: PlanPremium[] = [
  {
    id: 'illimite_3m',
    nom: '3 mois',
    description: 'Accès illimité à tous les cours',
    prix: 10000,
    duree: '3 mois',
    dureeJours: 90,
    nombreCoursMax: null,
    accesIllimite: true,
  },
  {
    id: 'illimite_6m',
    nom: '6 mois',
    description: 'Accès illimité à tous les cours',
    prix: 17500, // 20 000 jusqu'au 30/12/2026 : aucun avantage sur 2 × 3 mois
    duree: '6 mois',
    dureeJours: 180,
    economie: '2 500 FCFA par rapport à 2 × 3 mois',
    nombreCoursMax: null,
    accesIllimite: true,
  },
  {
    id: 'illimite_1an',
    nom: '1 an',
    description: 'Accès illimité à tous les cours',
    prix: 30000,
    duree: '12 mois',
    dureeJours: 365,
    // 4 × 10 000 - 30 000 = 10 000 (corrigé le 22/12/2026)
    economie: '10 000 FCFA par rapport à 4 × 3 mois',
    nombreCoursMax: null,
    accesIllimite: true,
  },
];

/**
 * Plans Cours à la carte (choix par discipline et niveau)
 */
export const PLANS_A_LA_CARTE: PlanPremium[] = [
  {
    id: 'a_la_carte_1',
    nom: '1 cours',
    description: 'Choisissez 1 cours par discipline et niveau',
    prix: 1000,
    duree: '1 mois',
    dureeJours: 30,
    nombreCoursMax: 1,
    accesIllimite: false,
  },
  {
    id: 'a_la_carte_3',
    nom: '3 cours',
    description: 'Choisissez 3 cours par discipline et niveau',
    prix: 2000,
    duree: '1 mois',
    dureeJours: 30,
    nombreCoursMax: 3,
    accesIllimite: false,
  },
  {
    id: 'a_la_carte_7',
    nom: '7 cours',
    description: 'Choisissez 7 cours par discipline et niveau',
    prix: 3000, // 5 000 jusqu'au 30/12/2026 : plus cher par mois que l'accès illimité
    duree: '1 mois',
    dureeJours: 30,
    nombreCoursMax: 7,
    accesIllimite: false,
  },
  {
    id: 'a_la_carte_tous',
    nom: 'Tous les contenus',
    description: 'Accès à l\'intégralité du catalogue',
    prix: 25000,
    duree: '9 mois',
    dureeJours: 270,
    nombreCoursMax: null,
    accesIllimite: true,
  },
];

/* ════════════════════════════════════════════════════════════
   ★ PHASE 68 — FORMULES PROFESSEURS
   Grille validée le 19/12/2026 (maquettes Phase 68) ; quotas IA revus
   le 30/12/2026 : 30 / mois et 300 / an (au lieu de 50 et 150 / mois).
   ════════════════════════════════════════════════════════════ */

/**
 * Formules payantes réservées aux professeurs.
 * Le serveur Railway (paytech-config.js) doit porter les MÊMES prix :
 * c'est lui qui fixe le montant payé, jamais le navigateur.
 */
export const PLANS_PROF: PlanPremium[] = [
  {
    id: 'prof_mensuel',
    nom: 'Mensuel',
    description: '3 matières, 5 cahiers de textes, contenus Premium, 30 générations IA / mois',
    prix: 3500,
    duree: '1 mois',
    dureeJours: 30,
    nombreCoursMax: null,
    accesIllimite: true, // accès aux contenus Premium élèves
  },
  {
    id: 'prof_annuel',
    nom: 'Annuel',
    description: 'Toutes les options, 300 générations IA / an',
    prix: 30000,
    duree: '12 mois',
    dureeJours: 365,
    economie: '12 000 FCFA par rapport à 12 × Mensuel',
    nombreCoursMax: null,
    accesIllimite: true,
  },
];

/** Tous les plans Premium */
export const TOUS_LES_PLANS: PlanPremium[] = [
  ...PLANS_A_LA_CARTE,
  ...PLANS_CLASSIQUES,
  ...PLANS_PROF, // ★ Phase 68 (déclarés plus bas ; voir PLANS_PROF)
];

/**
 * Vérifie si une formule est "à la carte" (choix limité de cours)
 */
export function estFormuleALaCarte(formule: FormulePremium | string | undefined): boolean {
  if (!formule || typeof formule !== 'string') return false;
  return formule.startsWith('a_la_carte_');
}

/**
 * Retourne le nombre max de cours pour une formule
 */
export function getNombreCoursMax(formule: FormulePremium | string | undefined): number | null {
  if (!formule) return null;
  const plan = TOUS_LES_PLANS.find(p => p.id === formule);
  return plan?.nombreCoursMax ?? null;
}

/**
 * Vérifie si l'utilisateur a accès illimité
 */
export function aAccesIllimite(formule: FormulePremium | string | undefined): boolean {
  if (!formule) return false;
  const plan = TOUS_LES_PLANS.find(p => p.id === formule);
  if (plan) return plan.accesIllimite;
  return ['mensuel', 'annuel', 'illimite_3m', 'illimite_6m', 'illimite_1an'].includes(formule);
}

/** Formules Premium Pro : accès illimité aux ressources (générations, téléchargements, séquences) */
const FORMULES_PREMIUM_PRO: FormulePremium[] = ['illimite_1an', 'a_la_carte_tous'];

/**
 * Vérifie si la formule est Premium Pro (accès illimité aux ressources)
 * Premium Pro = illimite_1an ou a_la_carte_tous
 */
export function estPremiumPro(formule: FormulePremium | string | undefined): boolean {
  if (!formule) return false;
  return (FORMULES_PREMIUM_PRO as string[]).includes(formule);
}

/**
 * Limites de ressources MENSUELLES (générations IA + téléchargements + séquences)
 *
 * ÉVOLUTION (avril 2026) :
 * - Avant : 30/mois pour toutes les formules non-Pro
 * - Désormais :
 *   • Premium Pro (illimite_1an, a_la_carte_tous) → illimité (null)
 *   • Formules professeurs (prof_mensuel, prof_annuel) → null : le quota
 *     est compté par le serveur (quotas_ia), seul arbitre
 *   • Premium annuel legacy ("annuel") → 70/mois
 *   • Toutes les autres formules Premium (mensuel, illimite_3m, illimite_6m,
 *     a_la_carte_1/3/7) → 50/mois
 *
 * La limite constante historique LIMITE_RESSOURCES_NON_PRO est conservée
 * comme alias de compatibilité (= 50) pour ne casser aucun import externe.
 */
export const LIMITE_RESSOURCES_STANDARD = 50; // mensuel, 3m, 6m, à la carte 1/3/7
export const LIMITE_RESSOURCES_ANNUEL = 70;   // formule "annuel" legacy

/** @deprecated Utiliser LIMITE_RESSOURCES_STANDARD. Conservé pour compat ascendante. */
export const LIMITE_RESSOURCES_NON_PRO = LIMITE_RESSOURCES_STANDARD;

/** Liste des identifiants de formule annuelle NON-Pro (legacy) */
const FORMULES_ANNUELLES_NON_PRO = ['annuel'];

/**
 * Retourne la limite MENSUELLE de ressources pour une formule.
 * - null  → accès illimité (Premium Pro)
 * - 70    → formule annuelle non-Pro ('annuel' legacy)
 * - 50    → toutes les autres formules premium / par défaut
 */
export function getLimiteRessources(formule: FormulePremium | string | undefined): number | null {
  // Premium Pro → illimité (comportement inchangé)
  if (estPremiumPro(formule)) return null;

  // Formules professeurs → pas de second compteur côté navigateur : sans
  // cela, l'enregistrement serait bloqué à 50 / mois malgré les 300 / an.
  if (formule === 'prof_mensuel' || formule === 'prof_annuel') return null;

  // Formule annuelle non-Pro (legacy) → 70/mois
  if (typeof formule === 'string' && FORMULES_ANNUELLES_NON_PRO.includes(formule)) {
    return LIMITE_RESSOURCES_ANNUEL;
  }

  // Toutes les autres formules (y compris undefined) → 50/mois
  return LIMITE_RESSOURCES_STANDARD;
}

/* ════════════════════════════════════════════════════════════
   DURÉE DE VALIDITÉ & ÉTAT D'ACTIVITÉ DE L'ABONNEMENT
   ════════════════════════════════════════════════════════════ */

/** Durée de repli (en jours) quand aucune formule n'est précisée. */
export const DUREE_PREMIUM_DEFAUT_JOURS = 30;

/**
 * Retourne la durée de validité (en JOURS) associée à une formule.
 * - Formule connue → sa `dureeJours` issue de la grille tarifaire.
 * - Formule inconnue / absente → durée de repli (30 j).
 *
 * Utilisé par l'octroi admin et la souscription payante pour calculer
 * `subscriptionEnd` de façon cohérente avec la grille des prix.
 */
export function getDureeJours(formule: FormulePremium | string | undefined): number {
  if (!formule) return DUREE_PREMIUM_DEFAUT_JOURS;
  const plan = TOUS_LES_PLANS.find((p) => p.id === formule);
  return plan?.dureeJours ?? DUREE_PREMIUM_DEFAUT_JOURS;
}

/**
 * Vérifie qu'un abonnement Premium est réellement ACTIF à l'instant T.
 *
 * Règle : l'utilisateur doit être marqué Premium ET son `subscriptionEnd`
 * (s'il existe) doit être dans le futur. C'est LE point de contrôle qui
 * faisait défaut : auparavant seul le booléen `isPremium` était testé,
 * ce qui rendait l'accès Premium permanent même après expiration.
 *
 * @param isPremium       Booléen stocké sur le compte.
 * @param subscriptionEnd Date de fin (Date, Timestamp Firestore, string,
 *                        number) ou null/undefined (= pas de limite ⇒ actif).
 */
export function estAbonnementPremiumActif(
  isPremium: boolean | undefined,
  subscriptionEnd: any
): boolean {
  if (!isPremium) return false;
  // Pas de date de fin → on considère l'accès comme actif (compat. comptes
  // historiques sans `subscriptionEnd`).
  if (subscriptionEnd === null || subscriptionEnd === undefined) return true;

  // Normalisation : Timestamp Firestore (.toDate), Date, string ou number.
  let fin: Date;
  if (typeof subscriptionEnd?.toDate === 'function') {
    fin = subscriptionEnd.toDate();
  } else if (subscriptionEnd instanceof Date) {
    fin = subscriptionEnd;
  } else {
    fin = new Date(subscriptionEnd);
  }

  if (isNaN(fin.getTime())) return true; // date illisible → ne pas bloquer
  return fin.getTime() > Date.now();
}

/* ════════════════════════════════════════════════════════════
   ★ PHASE 68 — LIMITES DES PROFESSEURS PAR NIVEAU
   SOURCE UNIQUE côté site. À recopier à l'identique dans
   firestore.rules (étape 3) et sur le serveur Railway (étape 2).
   null = illimité.
   ════════════════════════════════════════════════════════════ */

/** Niveau d'abonnement d'un professeur */
export type NiveauProf = 'basique' | 'mensuel' | 'annuel';

/** Types du générateur IA (miroir de GenerationType, aiGeneratorService.ts) */
export type TypeGenerationIA =
  | 'cours_complet'
  | 'fiche_revision'
  | 'exercices_corriges'
  | 'quiz_auto'
  | 'sujet_examen'
  | 'evaluation_personnalisee'
  | 'correction_sujet'
  | 'sujet_avec_corrige';

export interface LimitesProf {
  matieres: number | null;
  classes: number | null;
  cahiers: number | null;
  elevesParClasse: number | null;
  etablissements: number | null;
  /** Quiz classiques publiés en même temps */
  quizClassiquesActifs: number | null;
  /** Questions par quiz classique ET par quiz auto-généré */
  questionsParQuiz: number | null;
  /** Options (réponses proposées) par question de quiz classique */
  optionsParQuestion: number | null;
  quizAvances: boolean;            // quiz avancés + import de quiz (Phase 63)
  evaluationsSurveillees: boolean; // Phase 67
  contenusPremium: boolean;        // cours, exercices, vidéos Premium
  outilsAnnuel: boolean;           // cellules pédagogiques, cours en ligne, médiathèque
  /** Générations IA par période (séquences et ebooks compris) */
  generations: number;
  /** Période du quota : mois calendaire, ou enveloppe annuelle à répartir librement */
  periodeGenerations: 'mois' | 'an';
  /** Types de génération autorisés ; null = tous */
  typesGeneration: readonly TypeGenerationIA[] | null;
}

export const LIMITES_PROF: Record<NiveauProf, LimitesProf> = {
  basique: {
    matieres: 1,
    classes: 1,
    cahiers: 1,
    elevesParClasse: 8,
    etablissements: 1,
    quizClassiquesActifs: 3,
    questionsParQuiz: 10,
    optionsParQuestion: 4,
    quizAvances: false,
    evaluationsSurveillees: false,
    contenusPremium: false,
    outilsAnnuel: false,
    generations: 5,
    periodeGenerations: 'mois',
    typesGeneration: ['quiz_auto'],
  },
  mensuel: {
    matieres: 3,
    classes: 5,
    cahiers: 5,
    elevesParClasse: null,
    etablissements: 1,
    quizClassiquesActifs: null,
    questionsParQuiz: null,
    optionsParQuestion: null,
    quizAvances: true,
    evaluationsSurveillees: true,
    contenusPremium: true,
    outilsAnnuel: false,
    generations: 30,
    periodeGenerations: 'mois',
    typesGeneration: null,
  },
  annuel: {
    matieres: null,
    classes: null,
    cahiers: null,
    elevesParClasse: null,
    etablissements: null,
    quizClassiquesActifs: null,
    questionsParQuiz: null,
    optionsParQuestion: null,
    quizAvances: true,
    evaluationsSurveillees: true,
    contenusPremium: true,
    outilsAnnuel: true,
    generations: 300,
    periodeGenerations: 'an',
    typesGeneration: null,
  },
};

/** Champs du compte utiles au calcul du niveau (sous-ensemble de User) */
export interface CompteProfPourNiveau {
  role?: string | null;
  isPremium?: boolean;
  subscriptionEnd?: any;
  subscriptionPlan?: FormulePremium | string;
}

/**
 * Niveau d'un professeur à l'instant T.
 *  - abonnement expiré ou absent          → 'basique'
 *  - prof_mensuel                          → 'mensuel'
 *  - prof_annuel                           → 'annuel'
 *  - ANCIENNE formule encore active        → 'annuel' : les droits des
 *    abonnés actuels sont conservés jusqu'à la fin de leur abonnement
 *    (décision du 19/12/2026) ; leur quota IA reste de 150 / mois, compté
 *    par le serveur (LIMITES_ANCIENNE_FORMULE dans lib/quotaIa.js).
 * L'administrateur est traité comme 'annuel'.
 */
export function getNiveauProf(compte: CompteProfPourNiveau | null | undefined): NiveauProf {
  if (!compte) return 'basique';
  if (compte.role === 'admin') return 'annuel';
  if (!estAbonnementPremiumActif(compte.isPremium, compte.subscriptionEnd)) return 'basique';
  if (compte.subscriptionPlan === 'prof_mensuel') return 'mensuel';
  return 'annuel';
}

/** Limites applicables à ce professeur */
export function getLimitesProf(compte: CompteProfPourNiveau | null | undefined): LimitesProf {
  return LIMITES_PROF[getNiveauProf(compte)];
}

/** Ce type de génération IA est-il ouvert à ce professeur ? */
export function typeGenerationAutorise(
  compte: CompteProfPourNiveau | null | undefined,
  type: TypeGenerationIA | string
): boolean {
  const types = getLimitesProf(compte).typesGeneration;
  return types === null || (types as readonly string[]).includes(type);
}

/** Une limite est-elle atteinte ? (null = illimité, donc jamais atteinte) */
export function limiteAtteinte(limite: number | null, usageActuel: number): boolean {
  return limite !== null && usageActuel >= limite;
}
