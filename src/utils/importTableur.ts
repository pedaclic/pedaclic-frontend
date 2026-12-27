// ============================================================
// PedaClic — Phase 70 : lecture d'une feuille Google Sheets
// ------------------------------------------------------------
// Logique PURE (ni Firestore, ni React) : testable hors du site.
//   1. analyserTableau()   : texte collé ou CSV → élèves + épreuves
//   2. rapprocher()        : élèves du tableur ↔ élèves de la classe
//   3. construireFeuille() : données d'une nouvelle feuille de notes
//      completerFeuille()  : notes manquantes d'une feuille existante
//
// Principe : ne RIEN deviner en silence. Toute valeur illisible, tout
// homonyme et toute colonne non reprise est signalé au professeur.
// Seuls prénom, nom, sexe et notes sortent de ce module : IEN, date et
// lieu de naissance ne sont jamais transmis.
// ============================================================
import type {
  AbsencesEleve, EvaluationNote, NotesEleve, StatutAbsenceDevoir, TypeEvaluation,
} from '../types/feuillesNotes.types';

export const MAX_ELEVES = 200;
export const MAX_CARACTERES = 1_000_000;
const MAX_NOM = 80;

export interface EpreuveImport {
  /** Identifiant de colonne, unique dans le tableau (« c2 ») */
  cle: string;
  libelle: string;
  type: TypeEvaluation;
  /** Notes et absences réellement présentes dans la colonne */
  nbValeurs: number;
}

/** Un groupe de colonnes (« Orthographe », « TSQ »…) = une feuille de notes */
export interface SectionImport {
  cle: string;
  titre: string;
  epreuves: EpreuveImport[];
}

export interface EleveImport {
  /** Numéro de ligne dans le tableau, pour s'y retrouver */
  ligne: number;
  /** « Prénoms NOM », l'ordre attendu partout dans PedaClic */
  nomComplet: string;
  sexe?: 'M' | 'F';
  notes: Record<string, number>;
  absences: Record<string, StatutAbsenceDevoir>;
}

export interface AnalyseTableau {
  eleves: EleveImport[];
  sections: SectionImport[];
  colonnesIgnorees: string[];
  alertes: string[];
}

// ── Outils ──────────────────────────────────────────────────

/** Minuscules, sans accents, espaces réduits */
export const normaliser = (s: unknown): string =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Titre de colonne : normalisé et sans ponctuation (« M.D. » → « md ») */
const titreColonne = (s: unknown) => normaliser(s).replace(/[.:°*()]/g, '').trim();

/** Mots d'un nom : insensibles aux accents, à la casse et aux tirets */
const mots = (nom: string) => normaliser(nom).replace(/['’`-]/g, ' ').split(' ').filter(Boolean);

/** Même élève quel que soit l'ordre « Prénom NOM » / « NOM Prénom » */
export const cleNom = (nom: string) => mots(nom).sort().join(' ');

/**
 * Nettoie un nom : caractères de contrôle retirés, longueur bornée, et pas de
 * = + - @ en tête (Excel lirait le nom comme une formule dans un export CSV).
 */
const nettoyerNom = (s: string) =>
  s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s=+\-@]+/, '').trim().slice(0, MAX_NOM);

/**
 * Découpe le texte en cellules. Un copier-coller depuis Google Sheets est
 * séparé par des tabulations ; un CSV par « , » ou « ; ». Les guillemets sont
 * respectés : une note « 8,00 » d'un CSV reste une seule cellule.
 */
export function lireCellules(texte: string): string[][] {
  const t = texte.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let sep = '\t';
  if (!t.includes('\t')) {
    const horsGuillemets = t.replace(/"(?:[^"]|"")*"/g, '');
    const nb = (c: string) => horsGuillemets.split(c).length;
    sep = nb(';') > nb(',') ? ';' : ',';
  }
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let cellule = '';
  let cite = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (cite) {
      if (c === '"' && t[i + 1] === '"') { cellule += '"'; i++; }
      else if (c === '"') cite = false;
      else cellule += c;
    } else if (c === '"' && cellule === '') cite = true;
    else if (c === sep) { ligne.push(cellule.trim()); cellule = ''; }
    else if (c === '\n') { ligne.push(cellule.trim()); lignes.push(ligne); ligne = []; cellule = ''; }
    else cellule += c;
  }
  if (cellule || ligne.length) { ligne.push(cellule.trim()); lignes.push(ligne); }
  return lignes;
}

// ── Reconnaissance des colonnes ─────────────────────────────

const estPrenom = (t: string) => /^prenoms?$/.test(t);
const estNom = (t: string) => /^noms?( de famille)?$/.test(t);
const estNomComplet = (t: string) =>
  /^(noms? complets?|noms? (et |& ?|\/ ?)?prenoms?|prenoms? (et |& ?|\/ ?)?noms?|eleves?)$/.test(t);
const estSexe = (t: string) => /^(sexe|genre)$/.test(t);

/** D1, Devoir 2, DS1, Contrôle 1, Comp, Composition 2… ; null si autre chose */
function lireEpreuve(t: string): { libelle: string; type: TypeEvaluation } | null {
  let m = t.match(/^comp(?:o|osition)?\s*(\d{0,2})$/);
  if (m) return { libelle: `Composition${m[1] ? ` ${m[1]}` : ''}`, type: 'composition' };
  m = t.match(/^(d|dev|devoir|ds|dst|controle|interro|interrogation|note|eval|evaluation)\s*(?:n\s*)?(\d{1,2})$/);
  if (!m) return null;
  const nom = ({ d: 'Devoir', dev: 'Devoir', ds: 'DS', dst: 'DST' } as Record<string, string>)[m[1]]
    ?? m[1].charAt(0).toUpperCase() + m[1].slice(1);
  return { libelle: `${nom} ${m[2]}`, type: 'devoir' };
}

/** Bloc de synthèse : PedaClic refait ces calculs, on ne les importe pas */
const estSynthese = (t: string) => /synthese|recap|bilan|^moyennes?\b|^total/.test(normaliser(t));

type Valeur = { note: number } | { absence: StatutAbsenceDevoir } | { vide: true } | { illisible: true };

function lireNote(brut: string): Valeur {
  const s = normaliser(brut);
  if (!s || s === '-' || s === '—') return { vide: true };
  if (s === 'aj') return { absence: 'absent_justifie' };
  if (s === 'anj') return { absence: 'absent_non_justifie' };
  const m = s.match(/^(\d{1,2}(?:[.,]\d+)?)(?:\s*\/\s*20)?$/);
  const n = m ? Number(m[1].replace(',', '.')) : NaN;
  return n >= 0 && n <= 20 ? { note: Math.round(n * 100) / 100 } : { illisible: true };
}

function lireSexe(brut: string): 'M' | 'F' | undefined {
  const s = normaliser(brut);
  if (/^(m|h|masculin|garcon|homme)$/.test(s)) return 'M';
  if (/^(f|feminin|fille|femme)$/.test(s)) return 'F';
  return undefined;
}

/** Colonne unique « Nom et prénoms » → « Prénoms NOM » */
function remettreEnOrdre(brut: string, nomEnTete: boolean): string {
  const m = brut.split(/\s+/).filter(Boolean);
  const maj = m.filter((x) => x.length > 1 && x === x.toLocaleUpperCase('fr-FR') && /\p{L}/u.test(x));
  if (maj.length && maj.length < m.length) return [...m.filter((x) => !maj.includes(x)), ...maj].join(' ');
  return nomEnTete && m.length > 1 ? [...m.slice(1), m[0]].join(' ') : m.join(' ');
}

// ── 1. Analyse ──────────────────────────────────────────────

/** @throws Error (message affichable) si le tableau n'est pas exploitable */
export function analyserTableau(texte: string): AnalyseTableau {
  if (texte.length > MAX_CARACTERES) throw new Error('Tableau trop volumineux : importez une seule feuille à la fois.');
  const cellules = lireCellules(texte);

  // Ligne des titres : la première qui contient une colonne « Nom »
  const iTitres = cellules.slice(0, 30).findIndex((l) => {
    const t = l.map(titreColonne);
    return t.filter(Boolean).length > 1
      ? t.some((x) => estNom(x) || estNomComplet(x))
      : t.some((x) => estNom(x) || (estNomComplet(x) && x !== 'eleve' && x !== 'eleves'));
  });
  if (iTitres < 0) {
    throw new Error('Ligne de titres introuvable. Copiez la feuille avec ses titres de colonnes (Prénom, Nom, D1…).');
  }
  const titres = cellules[iTitres].map(titreColonne);
  const bruts = cellules[iTitres];
  const cPrenom = titres.findIndex(estPrenom);
  const cNom = titres.findIndex(estNom);
  const cComplet = cNom < 0 ? titres.findIndex(estNomComplet) : -1;
  const cSexe = titres.findIndex(estSexe);

  // Titres de blocs (cellules fusionnées) : seule la 1re cellule a une valeur,
  // elle vaut pour les suivantes jusqu'au prochain titre.
  const auDessus = iTitres > 0 ? cellules[iTitres - 1] : [];
  const blocs: string[] = [];
  let bloc = '';
  titres.forEach((_, c) => { if (auDessus[c]) bloc = auDessus[c]; blocs.push(bloc); });

  const alertes: string[] = [];
  const colonnesIgnorees: string[] = [];
  const colonnes: { c: number; cle: string; bloc: string; iBloc: number; libelle: string; type: TypeEvaluation }[] = [];
  let iBloc = 0;
  titres.forEach((t, c) => {
    if (auDessus[c]) iBloc = c;
    if (!t || [cPrenom, cNom, cComplet, cSexe].includes(c)) return;
    const ep = estSynthese(blocs[c]) ? null : lireEpreuve(t);
    if (ep) colonnes.push({ c, cle: `c${c}`, bloc: blocs[c], iBloc, ...ep });
    else if (!colonnesIgnorees.includes(bruts[c])) colonnesIgnorees.push(bruts[c]);
  });

  const eleves: EleveImport[] = [];
  const illisibles: string[] = [];
  let sansNom = 0;
  cellules.slice(iTitres + 1).forEach((l, k) => {
    const ligne = iTitres + 2 + k;
    const prenom = cPrenom >= 0 ? l[cPrenom] || '' : '';
    const nom = cNom >= 0 ? l[cNom] || '' : '';
    const complet = cComplet >= 0 ? l[cComplet] || '' : '';
    const nomComplet = nettoyerNom(
      cComplet >= 0 ? remettreEnOrdre(complet, titres[cComplet].startsWith('nom')) : `${prenom} ${nom}`,
    );
    const valeurs = colonnes.map((col) => ({ col, brut: l[col.c] || '', v: lireNote(l[col.c] || '') }));
    if (!nomComplet) {
      if (valeurs.some((x) => !('vide' in x.v))) sansNom++;
      return;
    }
    // Lignes de calcul sous le tableau (« Moyenne de la classe »…)
    const uneSeuleCellule = cComplet >= 0 || !prenom || !nom;
    if (uneSeuleCellule && /^(moyenne|total|effectif|maxi?m?u?m?|mini?m?u?m?|mediane|ecart|note|nombre|nb|taux)\b/.test(normaliser(nomComplet))) return;
    if (!/\p{L}{2}/u.test(nomComplet)) {
      alertes.push(`Ligne ${ligne} ignorée : « ${nomComplet} » n'est pas un nom.`);
      return;
    }
    const e: EleveImport = {
      ligne, nomComplet, notes: {}, absences: {},
      ...(cSexe >= 0 && lireSexe(l[cSexe] || '') ? { sexe: lireSexe(l[cSexe]) } : {}),
    };
    for (const { col, brut, v } of valeurs) {
      if ('note' in v) e.notes[col.cle] = v.note;
      else if ('absence' in v) e.absences[col.cle] = v.absence;
      else if ('illisible' in v) illisibles.push(`${nomComplet}, ${[col.bloc, col.libelle].filter(Boolean).join(' ')} : « ${brut.slice(0, 20)} »`);
    }
    eleves.push(e);
  });

  if (eleves.length === 0) throw new Error('Aucun élève trouvé sous la ligne de titres.');
  if (eleves.length > MAX_ELEVES) throw new Error(`Trop d'élèves (${eleves.length}). Maximum : ${MAX_ELEVES} par import.`);
  if (sansNom) alertes.push(`${sansNom} ligne(s) avec des notes mais sans nom : ignorée(s).`);
  if (illisibles.length) {
    alertes.push(`Note(s) non reprise(s), à saisir à la main : ${illisibles.slice(0, 10).join(' ; ')}${illisibles.length > 10 ? ` ; et ${illisibles.length - 10} autre(s)` : ''}.`);
  }

  // Une section par bloc ; les épreuves encore vides ne sont pas créées
  const sections: SectionImport[] = [];
  for (const col of colonnes) {
    const nbValeurs = eleves.filter((e) => col.cle in e.notes || col.cle in e.absences).length;
    if (!nbValeurs) continue;
    let s = sections.find((x) => x.cle === `b${col.iBloc}`);
    if (!s) sections.push(s = { cle: `b${col.iBloc}`, titre: (col.bloc || 'Évaluations').slice(0, 120), epreuves: [] });
    s.epreuves.push({ cle: col.cle, libelle: col.libelle, type: col.type, nbValeurs });
  }
  return { eleves, sections, colonnesIgnorees, alertes };
}

// ── 2. Rapprochement avec la classe ─────────────────────────

export interface InscritConnu { eleveId: string; eleveNom: string; statut: string }

/** 'nouveau' = inscrire · 'ignorer' · sinon eleveId d'un inscrit · null = à décider */
export type ChoixEleve = 'nouveau' | 'ignorer' | string | null;

export interface Rapprochement {
  choix: ChoixEleve;
  /** Inscrits proposés dans la liste déroulante */
  candidats: InscritConnu[];
  motif?: string;
}

/** Distance d'édition, bornée aux petits écarts d'orthographe */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prec = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cour = [i];
    for (let j = 1; j <= b.length; j++) {
      cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prec = cour;
  }
  return prec[b.length];
}

/** Noms voisins : l'un contient l'autre, ou un seul mot diffère de 1 ou 2 lettres */
export function voisins(a: string, b: string): boolean {
  const [x, y] = [mots(a), mots(b)].sort((p, q) => p.length - q.length);
  const reste = [...y];
  const absents = x.filter((m) => { const i = reste.indexOf(m); if (i >= 0) reste.splice(i, 1); return i < 0; });
  if (x.length < 2) return false;
  if (absents.length === 0) return true;
  return absents.length === 1 && x.length === y.length && absents[0].length > 3 && distance(absents[0], reste[0]) <= 2;
}

/**
 * Propose un choix pour chaque élève du tableau. Un nom identique est relié
 * d'office ; un homonyme ou un nom voisin est laissé au professeur (choix null).
 */
export function rapprocher(eleves: EleveImport[], inscrits: InscritConnu[]): Rapprochement[] {
  const cles = eleves.map((e) => cleNom(e.nomComplet));
  const clesInscrits = inscrits.map((i) => cleNom(i.eleveNom));
  return eleves.map((e, k) => {
    const exacts = inscrits.filter((_, i) => clesInscrits[i] === cles[k]);
    const doublon = cles.filter((c) => c === cles[k]).length > 1;
    if (doublon) return { choix: null, candidats: exacts, motif: 'Nom présent plusieurs fois dans le tableau' };
    if (exacts.length > 1) return { choix: null, candidats: exacts, motif: 'Plusieurs élèves de la classe portent ce nom' };
    if (exacts.length === 1) {
      return exacts[0].statut === 'actif'
        ? { choix: exacts[0].eleveId, candidats: exacts }
        : { choix: null, candidats: [], motif: 'Déjà dans la classe, mais suspendu ou retiré' };
    }
    const proches = inscrits.filter((i, n) =>
      i.statut === 'actif' && !cles.includes(clesInscrits[n]) && voisins(e.nomComplet, i.eleveNom));
    return proches.length
      ? { choix: null, candidats: proches, motif: 'Nom voisin d’un élève de la classe' }
      : { choix: 'nouveau', candidats: [] };
  });
}

// ── 3. Feuilles de notes ────────────────────────────────────

/** Élève prêt à enregistrer : identifiant PedaClic définitif */
export interface EleveResolu { eleveId: string; notes: EleveImport['notes']; absences: EleveImport['absences'] }

/** Contenu d'une NOUVELLE feuille (identifiants e1, e2… comme dans l'éditeur) */
export function construireFeuille(section: SectionImport, eleves: EleveResolu[]) {
  const evaluations: EvaluationNote[] = section.epreuves.map((ep, i) => ({
    id: `e${i + 1}`, libelle: ep.libelle, coefficient: 1, type: ep.type,
  }));
  const notes: Record<string, NotesEleve> = {};
  const absences: Record<string, AbsencesEleve> = {};
  for (const e of eleves) {
    notes[e.eleveId] = {};
    absences[e.eleveId] = {};
    section.epreuves.forEach((ep, i) => {
      if (ep.cle in e.notes) notes[e.eleveId][`e${i + 1}`] = e.notes[ep.cle];
      if (ep.cle in e.absences) absences[e.eleveId][`e${i + 1}`] = e.absences[ep.cle];
    });
  }
  return { evaluations, notes, absences, eleveIds: eleves.map((e) => e.eleveId) };
}

export interface FeuilleExistante {
  evaluations: EvaluationNote[];
  notes?: Record<string, NotesEleve>;
  absences?: Record<string, AbsencesEleve>;
}

/**
 * Complète une feuille existante (ex. le D2 saisi plus tard dans le tableur).
 * N'écrase JAMAIS une note ou une absence déjà enregistrée : les différences
 * sont renvoyées dans `conflits`.
 */
export function completerFeuille(existante: FeuilleExistante, section: SectionImport, eleves: EleveResolu[], prefixeId: string) {
  const ajoutees: EvaluationNote[] = [];
  const idParCle: Record<string, string> = {};
  section.epreuves.forEach((ep, i) => {
    const deja = existante.evaluations.find((x) =>
      normaliser(x.libelle) === normaliser(ep.libelle) && (x.type ?? 'devoir') === ep.type);
    if (deja) idParCle[ep.cle] = deja.id;
    else {
      const id = `${prefixeId}${i}`;
      idParCle[ep.cle] = id;
      ajoutees.push({ id, libelle: ep.libelle, coefficient: 1, type: ep.type });
    }
  });
  const champs: { champ: 'notes' | 'absences'; eleveId: string; evalId: string; valeur: number | string }[] = [];
  const conflits: { eleveId: string; epreuve: string; pedaclic: string; tableur: string }[] = [];
  for (const e of eleves) {
    for (const ep of section.epreuves) {
      const evalId = idParCle[ep.cle];
      const nouvelle = ep.cle in e.notes ? e.notes[ep.cle] : e.absences[ep.cle];
      if (nouvelle === undefined) continue;
      const actuelle = existante.notes?.[e.eleveId]?.[evalId] ?? existante.absences?.[e.eleveId]?.[evalId];
      if (actuelle === undefined || actuelle === null) {
        champs.push({ champ: ep.cle in e.notes ? 'notes' : 'absences', eleveId: e.eleveId, evalId, valeur: nouvelle });
      } else if (actuelle !== nouvelle) {
        conflits.push({ eleveId: e.eleveId, epreuve: ep.libelle, pedaclic: String(actuelle), tableur: String(nouvelle) });
      }
    }
  }
  return { ajoutees, champs, conflits };
}
