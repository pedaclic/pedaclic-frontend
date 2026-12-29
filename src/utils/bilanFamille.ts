// ============================================================
// PedaClic — Phase 78 : bilan d'un élève pour sa famille (logique PURE)
// ------------------------------------------------------------
// Réunit ce que l'application sait déjà d'un élève :
//   • le travail    : feuilles de notes et quiz de la discipline ;
//   • la discipline : appels et « Feuille de gestion & suivi » ;
//   • les conseils  : déduits des faits ci-dessus, jamais inventés.
// Aucun accès à Firestore ici (voir services/bilanFamilleService.ts).
// Tests : node scripts/tests-phase78/test-bilan.mjs
// ============================================================
import type { AbsenceGroupe, SuiviSeanceEleve, TonaliteObservation } from '../types/groupeAbsences.types';
import type { EvaluationNote, FeuilleDeNotes, LigneNotes } from '../types/feuillesNotes.types';

// ─── Données d'entrée ────────────────────────────────────────

/** Un passage de quiz, déjà ramené sur 20 */
export interface QuizPasse {
  quizId: string;
  titre: string;
  note: number;
  /** AAAA-MM-JJ */
  date: string;
  /** Horodatage : départage deux passages du même jour */
  instant: number;
  disciplineId?: string;
  disciplineNom?: string;
}

/** Tout ce qui est lu une seule fois pour la classe */
export interface DonneesBilan {
  feuilles: FeuilleDeNotes[];
  appels: AbsenceGroupe[];
  suivis: SuiviSeanceEleve[];
  /** eleveId → quiz passés */
  quiz: Record<string, QuizPasse[]>;
  /** Sources illisibles (réseau…) : à signaler, une absence de donnée n'est pas un bon résultat */
  manquantes: string[];
  /** Vrai si les appels ou les observations manquent */
  disciplineIllisible?: boolean;
}

export interface PeriodeBilan { debut: string; fin: string; label: string }
export type ChoixPeriode = 'mois' | 'trimestre' | 'annee';

/** Même calcul que l'onglet Notes (buildLignesNotes), fourni par l'appelant */
export type CalculLignes = (
  feuille: FeuilleDeNotes,
  eleves: { eleveId: string; eleveNom: string; eleveEmail: string }[],
) => LigneNotes[];

// ─── Résultat ────────────────────────────────────────────────

export type Evolution = 'progres' | 'stable' | 'baisse' | 'inconnue';
export type NiveauDiscipline = 'inconnu' | 'rien' | 'encourageant' | 'surveiller' | 'preoccupant';

export interface Rubrique {
  nom: string;
  moyenne: number;
  moyenneClasse: number | null;
  nbNotes: number;
  /** Évaluations manquées sans justification : elles comptent 0 dans la moyenne */
  nbZerosAbsence: number;
}
export interface Lacune { libelle: string; note?: number; source: 'notes' | 'compétence' | 'quiz' }
export interface ObservationDatee { date: string; texte: string; tonalite: TonaliteObservation }
export interface Conseil { id: string; texte: string; motif: string }

export interface BilanEleve {
  eleveId: string;
  evolution: Evolution;
  /** Écart moyen, en points sur 20, entre les notes récentes et les précédentes */
  ecart: number;
  /** Nombre de notes et de quiz qui ont servi à mesurer l'évolution */
  nbComparees: number;
  rubriques: Rubrique[];
  quiz: { nb: number; moyenne: number } | null;
  /** Quiz d'autres disciplines, non comptés ici */
  nbQuizAutres: number;
  lacunes: Lacune[];
  discipline: NiveauDiscipline;
  absences: string[];
  retards: string[];
  exclusions: { date: string; motif?: string }[];
  materiel: string[];
  travailNonFait: string[];
  observations: ObservationDatee[];
  conseils: Conseil[];
}

// ─── Libellés (écran et PDF disent la même chose) ────────────

export const LIBELLES_EVOLUTION: Record<Evolution, string> = {
  progres: 'En progrès',
  stable: 'Stable',
  baisse: 'En baisse',
  inconnue: 'Pas encore mesurable',
};
export const LIBELLES_DISCIPLINE: Record<NiveauDiscipline, string> = {
  inconnu: 'Non disponible',
  rien: 'Rien à signaler',
  encourageant: 'Encourageante',
  surveiller: 'À surveiller',
  preoccupant: 'Préoccupante',
};
export const LIBELLES_TONALITE: Record<TonaliteObservation, string> = {
  positive: 'Positive',
  neutre: 'Neutre',
  negative: 'Négative',
};

/** 7.5 → « 7,5 » */
export const nombreFr = (n: number): string => String(Math.round(n * 10) / 10).replace('.', ',');
/** 2026-12-16 → « 16/12/2026 » */
export const dateFr = (iso: string): string => iso.split('-').reverse().join('/');
const pluriel = (n: number, un: string, plusieurs = `${un}s`): string => `${n} ${n > 1 ? plusieurs : un}`;

/** Phrase qui explique l'évolution affichée */
export function phraseEvolution(b: BilanEleve): string {
  if (b.evolution === 'inconnue') {
    return 'Il faut au moins deux notes dans une même rubrique, ou deux quiz différents, pour comparer.';
  }
  const base = `sur ${b.nbComparees} notes et quiz comparés`;
  const points = nombreFr(Math.abs(b.ecart));
  if (b.evolution === 'stable') return `Écart de moins d’un point entre les résultats récents et les précédents, ${base}.`;
  const sens = b.ecart > 0 ? 'au-dessus' : 'au-dessous';
  return `Résultats récents : ${points} ${Math.abs(b.ecart) >= 2 ? 'points' : 'point'} ${sens} des précédents en moyenne, ${base}.`;
}

// ─── Périodes ────────────────────────────────────────────────

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Année scolaire de la classe (« 2026-2027 »), sinon celle de la date du jour */
export function bornesAnnee(anneeScolaire: string | undefined, aujourdhui = new Date()): PeriodeBilan {
  const lue = /(\d{4})/.exec(anneeScolaire ?? '');
  const annee = lue ? Number(lue[1]) : aujourdhui.getFullYear() - (aujourdhui.getMonth() < 8 ? 1 : 0);
  return { debut: `${annee}-09-01`, fin: `${annee + 1}-08-31`, label: 'Depuis la rentrée' };
}

export function periodeBilan(choix: ChoixPeriode, anneeScolaire?: string, aujourdhui = new Date()): PeriodeBilan {
  const annee = bornesAnnee(anneeScolaire, aujourdhui);
  if (choix === 'annee') return annee;
  const recul = choix === 'mois' ? 30 : 90;
  const debut = iso(new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() - recul));
  return {
    debut: debut < annee.debut ? annee.debut : debut, // jamais l'année précédente
    fin: iso(aujourdhui),
    label: choix === 'mois' ? '30 derniers jours' : '3 derniers mois',
  };
}

// ─── Notes ───────────────────────────────────────────────────

const jour = (d: unknown): string => (d instanceof Date && !Number.isNaN(d.getTime()) ? iso(d) : '');
const estDate = (d?: string): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const sansAccent = (t: string): string =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").toLowerCase().trim();
const moyenneDe = (l: number[]): number => l.reduce((s, n) => s + n, 0) / l.length;

/** « Devoir 2 », « Composition »… : un tel libellé ne dit rien de la lacune */
const estGenerique = (libelle: string): boolean =>
  /^(devoir|dev|composition|compo|evaluation|eval|interrogation|interro|controle|note|test|ds|dm|ec)?\s*(surveille|de maison)?\s*(n[°o.]*)?\s*\d*$/
    .test(sansAccent(libelle));

interface FeuillePeriode {
  feuille: FeuilleDeNotes;
  /** Même titre = même rubrique, d'une période à l'autre */
  serie: string;
  nom: string;
  /** Évaluations comptées, dans l'ordre chronologique */
  evaluations: EvaluationNote[];
  lignes: Map<string, LigneNotes>;
  moyenneClasse: number | null;
}

export interface PeriodePreparee {
  donnees: DonneesBilan;
  periode: PeriodeBilan;
  feuilles: FeuillePeriode[];
  /** Vrai si le quiz relève de la discipline de la classe */
  quizDeLaClasse: (q: QuizPasse) => boolean;
}

/** Une évaluation compte dans la moyenne si elle n'en est pas exclue */
const compte = (e: EvaluationNote): boolean => e.exclueDeMoyenne !== true;

/** A une moyenne : au moins une note, ou une absence non justifiée (0/20) */
const aUneMoyenne = (l: LigneNotes | undefined, evals: EvaluationNote[]): l is LigneNotes =>
  !!l && evals.some((e) => l.notes[e.id] !== undefined || l.absences?.[e.id] === 'absent_non_justifie');

/** Prépare une fois ce qui est commun à toute la classe */
export function preparerPeriode(
  donnees: DonneesBilan,
  periode: PeriodeBilan,
  eleves: { eleveId: string; eleveNom: string }[],
  classe: { matiereId?: string; matiereNom?: string; quizIds?: string[] },
  calculerLignes: CalculLignes,
): PeriodePreparee {
  const inscrits = eleves.map((e) => ({ ...e, eleveEmail: '' }));
  const feuilles: FeuillePeriode[] = [];

  for (const feuille of donnees.feuilles) {
    const debut = jour(feuille.dateDebut);
    const fin = jour(feuille.dateFin) || debut;
    const chevauche = !debut || (debut <= periode.fin && fin >= periode.debut);
    // Évaluation datée : sa date décide ; sinon, la période de la feuille
    const retenues = (feuille.evaluations || []).filter((e) =>
      estDate(e.date) ? e.date >= periode.debut && e.date <= periode.fin : chevauche);
    if (retenues.length === 0) continue;

    const lignes = calculerLignes({ ...feuille, evaluations: retenues }, inscrits);
    const evaluations = retenues.filter(compte);
    // Toutes datées : ordre des dates ; sinon, ordre des colonnes de la feuille
    if (evaluations.every((e) => estDate(e.date))) evaluations.sort((a, b) => a.date!.localeCompare(b.date!));

    const moyennes = lignes.filter((l) => aUneMoyenne(l, evaluations)).map((l) => l.moyenneGenerale);
    const titre = (feuille.titre || '').trim();
    feuilles.push({
      feuille,
      serie: sansAccent(titre || feuille.matiereNom || ''),
      nom: titre || [feuille.matiereNom, feuille.periodeLabel].filter(Boolean).join(', '),
      evaluations,
      lignes: new Map(lignes.map((l) => [l.eleveId, l])),
      // Avec un seul élève noté, la moyenne de classe serait la sienne
      moyenneClasse: moyennes.length > 1 ? moyenneDe(moyennes) : null,
    });
  }
  feuilles.sort((a, b) => jour(a.feuille.dateDebut).localeCompare(jour(b.feuille.dateDebut)));
  // Deux feuilles de même titre : la période les distingue
  for (const f of feuilles) {
    if (f.feuille.titre && feuilles.some((g) => g !== f && g.serie === f.serie)) f.nom = `${f.feuille.titre.trim()}, ${f.feuille.periodeLabel}`;
  }

  const ids = new Set(classe.quizIds ?? []);
  const matiere = sansAccent(classe.matiereNom ?? '');
  return {
    donnees, periode, feuilles,
    quizDeLaClasse: (q) =>
      ids.has(q.quizId) ||
      (!!classe.matiereId && q.disciplineId === classe.matiereId) ||
      (!!matiere && sansAccent(q.disciplineNom ?? '') === matiere),
  };
}

/** Écart entre la moitié récente et la moitié ancienne d'une suite de notes */
function ecartSerie(notes: number[]): number | null {
  if (notes.length < 2) return null;
  const milieu = Math.floor(notes.length / 2);
  return moyenneDe(notes.slice(milieu)) - moyenneDe(notes.slice(0, milieu));
}

/** Au-delà d'un point d'écart, on parle de progrès ou de baisse (seuil déjà utilisé dans l'onglet Élèves) */
const SEUIL_EVOLUTION = 1;
const MOYENNE = 10;

// ─── Appels ──────────────────────────────────────────────────

/** Dates d'un statut, comptées par séance comme dans la feuille de suivi */
function datesStatut(
  appels: AbsenceGroupe[],
  eleveId: string,
  parSeance: 'seancesAbsentsPar' | 'seancesRetardsPar' | 'seancesExclusPar',
  parJour: 'eleveIdsAbsents' | 'eleveIdsRetards' | 'eleveIdsExclus',
): string[] {
  return appels.flatMap((a) => {
    const detail = a[parSeance];
    const n = detail && Object.keys(detail).length > 0
      ? Object.values(detail).filter((ids) => ids.includes(eleveId)).length
      : (a[parJour] || []).includes(eleveId) ? 1 : 0;
    return Array<string>(n).fill(a.date);
  });
}

// ─── Conseils tirés des observations ─────────────────────────

const THEMES: { id: string; motif: RegExp; texte: string }[] = [
  {
    id: 'respect',
    motif: /insolen|impoli|irrespect|manque de respect|insult|bagarr|violen|se bat/,
    texte: 'Reprendre calmement avec votre enfant les règles de respect, et rester en contact avec l’établissement.',
  },
  {
    id: 'bavardage',
    motif: /bavard|parle (trop|beaucoup|sans)|bruit|perturb|dissip|agite|chahut/,
    texte: 'Parler avec votre enfant de l’écoute et du calme en classe, et fixer ensemble un objectif simple pour le mois.',
  },
  {
    id: 'attention',
    motif: /distrait|inattenti|manque d'attention|(manque de|peu|pas) concentr|deconcentr|reveu|telephone|portable/,
    texte: 'Aider votre enfant à se concentrer : un lieu calme pour travailler, téléphone éteint à la maison comme en classe.',
  },
  {
    id: 'participation',
    motif: /timid|passi[fv]|efface|participe (peu|pas|rarement)|manque de participation|n'ose/,
    texte: 'Encourager votre enfant à prendre la parole en classe et à poser une question dès qu’un point n’est pas compris.',
  },
  {
    id: 'lecons',
    motif: /n'apprend|n'a (pas|rien) (appris|revise)|ne revise|lecons? (non|pas|mal)|pas (sa|ses|la|les) lecon|manque de travail|travail insuffisant|paresse/,
    texte: 'Prévoir un court moment de révision chaque soir et faire réciter la leçon du jour.',
  },
  {
    id: 'soin',
    motif: /manque de soin|peu soign|mal tenu|illisible|brouillon|pas a jour/,
    texte: 'Regarder ensemble les cahiers une fois par semaine : leçons à jour, écriture lisible.',
  },
  {
    id: 'sommeil',
    motif: /fatigu|sommeil|\bdort|somnol|endor/,
    texte: 'Veiller à un coucher régulier les veilles de classe.',
  },
];
/** Remarque neutre qui décrit un mieux : elle n'appelle pas de conseil */
const DECRIT_UN_MIEUX = /progres|mieux|amelior|felicit|bravo|tres bien|\bne? ?\w+ plus\b/;

function construireConseils(b: Omit<BilanEleve, 'conseils'>): Conseil[] {
  const conseils: Conseil[] = [];
  const ajouter = (id: string, texte: string, motif: string) => conseils.push({ id, texte, motif });

  // 1. Exclusion : la famille doit être reçue
  if (b.exclusions.length > 0) {
    ajouter('exclusion', 'Faire le point avec votre enfant et l’établissement sur l’exclusion, et sur ce qui doit changer.',
      pluriel(b.exclusions.length, 'exclusion'));
  }

  // 2. Observations du professeur
  const aRelire = b.observations.filter((o) =>
    o.texte && (o.tonalite === 'negative' || (o.tonalite === 'neutre' && !DECRIT_UN_MIEUX.test(sansAccent(o.texte)))));
  const expliquees = new Set<ObservationDatee>();
  for (const theme of THEMES) {
    const liees = aRelire.filter((o) => theme.motif.test(sansAccent(o.texte)));
    if (liees.length === 0) continue;
    liees.forEach((o) => expliquees.add(o));
    ajouter(theme.id, theme.texte, `observation du ${liees.map((o) => dateFr(o.date)).slice(0, 3).join(', ')}`);
  }
  // Remarque négative hors de ces thèmes : on renvoie à ses propres mots
  const autre = aRelire.find((o) => o.tonalite === 'negative' && !expliquees.has(o));
  if (autre) {
    ajouter('echange', `Revenir avec votre enfant sur la remarque du ${dateFr(autre.date)} et chercher ensemble une solution.`,
      `observation du ${dateFr(autre.date)}`);
  }

  // 3. Travail et matériel
  if (b.travailNonFait.length > 0) {
    ajouter('travail', 'Vérifier chaque soir le travail à faire et s’assurer qu’il est terminé avant le lendemain.',
      `travail non fait ${b.travailNonFait.length} fois`);
  }
  if (b.materiel.length > 0) {
    ajouter('materiel', 'Préparer le sac la veille, avec l’emploi du temps sous les yeux.',
      `matériel non amené ${b.materiel.length} fois`);
  }

  // 4. Assiduité
  if (b.absences.length > 0) {
    ajouter('absences', 'Justifier chaque absence et faire rattraper les cours manqués.', pluriel(b.absences.length, 'absence'));
  }
  if (b.retards.length > 1) {
    ajouter('retards', 'Avancer l’heure du départ pour arriver avant le début du cours.', pluriel(b.retards.length, 'retard'));
  }

  // 5. Résultats
  if (b.lacunes.length > 0) {
    const cibles = b.lacunes.slice(0, 3).map((l) => `« ${l.libelle} »`).join(', ');
    ajouter('lacunes', `Reprendre en priorité ${cibles} : relire la leçon, refaire les exercices corrigés, puis s’entraîner avec les quiz.`,
      pluriel(b.lacunes.length, 'point à renforcer', 'points à renforcer'));
  }
  if (b.evolution === 'baisse') {
    ajouter('baisse', 'Chercher avec votre enfant ce qui a changé dans son travail, et prévoir un nouveau point avec le professeur dans un mois.',
      'résultats en baisse');
  }

  // 6. Ce qui va bien se dit aussi
  const positives = b.observations.filter((o) => o.tonalite === 'positive').length;
  if (b.evolution === 'progres' || positives > 0) {
    ajouter('feliciter', 'Féliciter votre enfant : ses efforts se voient, il faut les poursuivre.',
      [b.evolution === 'progres' && 'résultats en progrès', positives > 0 && pluriel(positives, 'observation positive', 'observations positives')]
        .filter(Boolean).join(', '));
  }
  if (conseils.length === 0 && b.discipline !== 'inconnu' && (b.rubriques.length > 0 || b.quiz)) {
    ajouter('maintenir', 'Garder le même rythme de travail et continuer à s’intéresser chaque semaine à ce qui est fait en classe.',
      'aucune difficulté relevée');
  }
  return conseils;
}

// ─── Bilan d'un élève ────────────────────────────────────────

export function bilanEleve(prep: PeriodePreparee, eleveId: string): BilanEleve {
  const { donnees, periode } = prep;
  const dans = (d: string) => d >= periode.debut && d <= periode.fin;

  // ----- Notes -----
  const rubriques: Rubrique[] = [];
  const lacunes: Lacune[] = [];
  const series = new Map<string, number[]>();
  // Une difficulté surmontée depuis n'est plus une lacune : la dernière feuille
  // de chaque rubrique où l'élève a des notes fait foi.
  const derniere = new Map<string, FeuillePeriode>();
  const competences = new Map<string, { libelle: string; acquise: boolean }>();

  for (const f of prep.feuilles) {
    const ligne = f.lignes.get(eleveId);
    if (!aUneMoyenne(ligne, f.evaluations)) continue;
    const notees = f.evaluations.filter((e) => ligne.notes[e.id] !== undefined);
    rubriques.push({
      nom: f.nom,
      moyenne: ligne.moyenneGenerale,
      moyenneClasse: f.moyenneClasse,
      nbNotes: notees.length,
      nbZerosAbsence: f.evaluations.filter((e) => ligne.absences?.[e.id] === 'absent_non_justifie').length,
    });
    derniere.set(f.serie, f);
    // Une absence compte 0 dans la moyenne, mais ne dit rien du niveau
    series.set(f.serie, [...(series.get(f.serie) ?? []), ...notees.map((e) => ligne.notes[e.id])]);

    for (const e of f.evaluations) {
      const statuts = f.feuille.competences?.[eleveId]?.[e.id] ?? {};
      const defs = e.competences?.length ? e.competences : f.feuille.competencesDef ?? [];
      for (const [id, statut] of Object.entries(statuts)) {
        const libelle = defs.find((c) => c.id === id)?.libelle;
        if (libelle) competences.set(sansAccent(libelle), { libelle, acquise: statut !== 'non_acquis' });
      }
    }
  }
  for (const f of derniere.values()) {
    const ligne = f.lignes.get(eleveId)!;
    const notees = f.evaluations.filter((e) => ligne.notes[e.id] !== undefined);
    // Moyenne basse due aux seules absences : c'est un problème d'assiduité
    if (ligne.moyenneGenerale < MOYENNE && notees.some((e) => ligne.notes[e.id] < MOYENNE)) {
      lacunes.push({ libelle: f.nom, note: ligne.moyenneGenerale, source: 'notes' });
    }
    for (const e of notees) {
      if (ligne.notes[e.id] < MOYENNE && !estGenerique(e.libelle)) {
        lacunes.push({ libelle: e.libelle.trim(), note: ligne.notes[e.id], source: 'notes' });
      }
    }
  }
  for (const c of competences.values()) if (!c.acquise) lacunes.push({ libelle: c.libelle, source: 'compétence' });

  // ----- Quiz de la discipline -----
  const passes = (donnees.quiz[eleveId] ?? []).filter((q) => dans(q.date)).sort((a, b) => a.instant - b.instant);
  const quizClasse = passes.filter(prep.quizDeLaClasse);
  // Un quiz refait compte une fois, avec son dernier résultat
  const derniers = [...new Map(quizClasse.map((q) => [q.quizId || q.titre, q])).values()].sort((a, b) => a.instant - b.instant);
  if (derniers.length > 0) series.set('\u0000quiz', derniers.map((q) => q.note));
  for (const q of derniers) if (q.note < MOYENNE) lacunes.push({ libelle: q.titre, note: q.note, source: 'quiz' });
  // Les plus faibles d'abord ; les compétences, sans note, à la suite
  lacunes.sort((a, b) => (a.note ?? 99) - (b.note ?? 99));

  // ----- Évolution : chaque série est comparée à elle-même -----
  let somme = 0;
  let nbComparees = 0;
  for (const notes of series.values()) {
    const e = ecartSerie(notes);
    if (e === null) continue;
    somme += e * notes.length;
    nbComparees += notes.length;
  }
  const ecart = nbComparees > 0 ? Math.round((somme / nbComparees) * 10) / 10 : 0;
  const evolution: Evolution =
    nbComparees === 0 ? 'inconnue' : ecart >= SEUIL_EVOLUTION ? 'progres' : ecart <= -SEUIL_EVOLUTION ? 'baisse' : 'stable';

  // ----- Discipline et assiduité -----
  const appels = donnees.appels.filter((a) => dans(a.date)).sort((a, b) => a.date.localeCompare(b.date));
  const suivis = donnees.suivis.filter((s) => s.eleveId === eleveId && dans(s.date)).sort((a, b) => a.date.localeCompare(b.date));
  const exclusions = datesStatut(appels, eleveId, 'seancesExclusPar', 'eleveIdsExclus').map((date) => ({
    date,
    motif: appels.find((a) => a.date === date && a.exclusionsDetails?.[eleveId])?.exclusionsDetails?.[eleveId]?.motif,
  }));
  const observations: ObservationDatee[] = suivis
    .map((s) => ({ date: s.date, texte: (s.observation ?? '').trim(), tonalite: s.tonaliteObservation ?? 'neutre' as const }))
    .filter((o) => o.texte || o.tonalite !== 'neutre')
    .reverse(); // la plus récente en tête
  const negatives = observations.filter((o) => o.tonalite === 'negative').length;
  const discipline: NiveauDiscipline =
    exclusions.length > 0 || negatives >= 3 ? 'preoccupant'
      : negatives > 0 ? 'surveiller'
        : donnees.disciplineIllisible ? 'inconnu' // jamais « Rien à signaler » sans avoir pu lire
          : observations.some((o) => o.tonalite === 'positive') ? 'encourageant' : 'rien';

  const bilan = {
    eleveId, evolution, ecart, nbComparees, rubriques, lacunes, discipline, exclusions, observations,
    quiz: derniers.length > 0 ? { nb: derniers.length, moyenne: moyenneDe(derniers.map((q) => q.note)) } : null,
    nbQuizAutres: new Set(passes.filter((q) => !prep.quizDeLaClasse(q)).map((q) => q.quizId || q.titre)).size,
    absences: datesStatut(appels, eleveId, 'seancesAbsentsPar', 'eleveIdsAbsents'),
    retards: datesStatut(appels, eleveId, 'seancesRetardsPar', 'eleveIdsRetards'),
    materiel: suivis.filter((s) => s.materielNonAmene).map((s) => s.date),
    travailNonFait: suivis.filter((s) => s.travailNonFait).map((s) => s.date),
  };
  return { ...bilan, conseils: construireConseils(bilan) };
}

// ─── Message aux parents ─────────────────────────────────────

/**
 * Texte de l'e-mail, modifiable avant l'envoi. Volontairement court : certaines
 * messageries coupent un message trop long ; la fiche PDF porte le détail.
 */
export function messageFamille(m: {
  nom: string; classe: string; matiere: string; profNom?: string; periode: PeriodeBilan;
  bilan: BilanEleve; conseils: string[]; mot: string; manquantes: string[];
}): { objet: string; corps: string } {
  const { bilan: b } = m;
  const liste = (titre: string, elements: string[]) => (elements.length ? [`${titre} :`, ...elements.map((e) => `- ${e}`), ''] : []);
  const resultats = [
    ...b.rubriques.map((r) => `${r.nom} : ${nombreFr(r.moyenne)}/20`),
    ...(b.quiz ? [`Quiz PedaClic : ${nombreFr(b.quiz.moyenne)}/20`] : []),
  ];
  const assiduite = b.discipline === 'inconnu' ? [] : [
    [b.absences.length, 'absence'], [b.retards.length, 'retard'], [b.exclusions.length, 'exclusion'],
  ].filter(([n]) => (n as number) > 0).map(([n, mot]) => pluriel(n as number, mot as string));

  const corps = [
    'Bonjour,', '',
    `Voici le bilan de votre enfant, ${m.nom} (${m.matiere}, ${m.classe}, ${m.periode.label.toLowerCase()}).`, '',
    ...(m.manquantes.length ? [`Données manquantes : ${m.manquantes.join(', ')}.`, ''] : []),
    `Travail : ${LIBELLES_EVOLUTION[b.evolution].toLowerCase()}.`,
    ...resultats.map((r) => `- ${r}`), '',
    ...liste('Points à renforcer', b.lacunes.slice(0, 4).map((l) => l.libelle)),
    `Discipline : ${LIBELLES_DISCIPLINE[b.discipline].toLowerCase()}.${assiduite.length ? ` ${assiduite.join(', ')}.` : ''}`,
    ...b.observations.filter((o) => o.texte).slice(0, 3).map((o) => `- ${dateFr(o.date)} : ${o.texte}`), '',
    ...liste('Recommandations', m.conseils),
    ...(m.mot.trim() ? [m.mot.trim(), ''] : []),
    'Cordialement,', m.profNom ?? '',
  ].join('\n').trim();
  return { objet: `Bilan de votre enfant, ${m.nom} (${m.matiere})`, corps };
}

/** Lien « mailto: » ; les retours à la ligne sont en CRLF, comme le veut la norme */
export const lienMail = (adresse: string, objet: string, corps: string): string =>
  `mailto:${encodeURIComponent(adresse.trim()).replace(/%40/g, '@')}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps.replace(/\r?\n/g, '\r\n'))}`;
