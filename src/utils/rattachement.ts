// ============================================================
// PedaClic — Phase 72 : rattacher un compte à une fiche (logique PURE)
// ------------------------------------------------------------
// Une « fiche » est un élève sans compte (eleveId « offline:… ») ; un
// « compte » est un élève qui a rejoint la classe avec PedaClic. Rattacher =
// déplacer tout ce qui porte l'identifiant de la fiche vers celui du compte.
//
// SÉCURITÉ : le nom d'un compte est choisi par l'élève. Rien n'est jamais
// rattaché d'office ; ce module PROPOSE, le professeur confirme.
// ============================================================
import type { AbsencesEleve, CompetencesEleve, NotesEleve } from '../types/feuillesNotes.types';
import type { FeuilleImportee } from './annulationImport';
import { cleNom, voisins } from './importTableur';

/** Champs d'une inscription utiles au rattachement */
export interface InscriptionR {
  id: string;
  eleveId: string;
  eleveNom: string;
  eleveEmail?: string;
  eleveSexe?: string;
  eleveSexeAutre?: string;
  remarque?: string;
  statut: string;
  /** Fiches que le professeur a déclarées « autre élève » */
  pasRattacher?: string[];
  /** Date du rattachement (ms) ; absent = compte non rattaché */
  rattacheLe?: number;
  /** Nom du compte avant rattachement, rétabli si on le détache */
  nomAvantRattachement?: string;
  /** Détachement commencé : fiche déjà créée (reprise après une panne) */
  detachementVers?: string;
}

export const estFiche = (i: { eleveId: string }) => i.eleveId.startsWith('offline:');

export interface Proposition { fiche: InscriptionR; comptes: InscriptionR[]; identique: boolean }

/** Fiches dont un compte de la classe porte le même nom, ou un nom voisin */
export function proposerRattachements(inscriptions: InscriptionR[]): Proposition[] {
  const comptes = inscriptions.filter((i) => !estFiche(i) && i.statut === 'actif' && !i.rattacheLe);
  return inscriptions.filter((i) => estFiche(i) && i.statut !== 'retire').flatMap((fiche) => {
    const possibles = comptes.filter((c) => !(c.pasRattacher ?? []).includes(fiche.eleveId));
    const memes = possibles.filter((c) => cleNom(c.eleveNom) === cleNom(fiche.eleveNom));
    const retenus = memes.length ? memes : possibles.filter((c) => voisins(c.eleveNom, fiche.eleveNom));
    return retenus.length ? [{ fiche, comptes: retenus, identique: memes.length > 0 }] : [];
  });
}

// ── Feuilles de notes ───────────────────────────────────────

/** Valeur à garder quand la fiche ET le compte en ont une différente */
export type Priorite = 'fiche' | 'compte';
export interface ConflitNote { feuille: string; epreuve: string; fiche: string; compte: string }

/** null si la feuille ne contient rien de cette fiche */
export function transfererFeuille(f: FeuilleImportee, de: string, vers: string, priorite: Priorite) {
  const journaux = Object.entries(f.imports ?? {}).filter(([, j]) => j.valeurs.some((v) => v.eleveId === de));
  const present = !!(f.notes?.[de] || f.absences?.[de] || f.competences?.[de] || f.eleveIds?.includes(de) || journaux.length);
  if (!present) return null;

  const notes: NotesEleve = { ...f.notes?.[vers] };
  const absences: AbsencesEleve = { ...f.absences?.[vers] };
  const conflits: ConflitNote[] = [];
  const nD = f.notes?.[de] ?? {};
  const aD = f.absences?.[de] ?? {};
  for (const evalId of new Set([...Object.keys(nD), ...Object.keys(aD)])) {
    const deFiche = nD[evalId] ?? aD[evalId];
    const deCompte = notes[evalId] ?? absences[evalId];
    if (deCompte !== undefined && deCompte !== deFiche) {
      conflits.push({
        feuille: f.titre || f.periodeLabel, fiche: String(deFiche), compte: String(deCompte),
        epreuve: f.evaluations.find((e) => e.id === evalId)?.libelle ?? 'Évaluation supprimée',
      });
      if (priorite === 'compte') continue;
    }
    // Une note et une absence ne coexistent jamais pour une même évaluation
    delete notes[evalId];
    delete absences[evalId];
    if (evalId in nD) notes[evalId] = nD[evalId];
    else absences[evalId] = aD[evalId];
  }
  const cD = f.competences?.[de] ?? {};
  const cV = f.competences?.[vers] ?? {};
  const competences: CompetencesEleve = { ...cV };
  for (const [evalId, c] of Object.entries(cD)) {
    competences[evalId] = priorite === 'fiche' ? { ...cV[evalId], ...c } : { ...c, ...cV[evalId] };
  }
  return {
    notes, absences, competences, conflits,
    nbNotes: Object.keys(nD).length,
    eleveIds: [...new Set((f.eleveIds ?? []).map((id) => (id === de ? vers : id)))],
    /** Journaux d'import : l'annulation d'un import doit retrouver l'élève */
    journaux: Object.fromEntries(journaux.map(([id, j]) =>
      [id, j.valeurs.map((v) => (v.eleveId === de ? { ...v, eleveId: vers } : v))])),
  };
}

// ── Appel ───────────────────────────────────────────────────

/** Remplace un identifiant dans les listes et les clés, à toute profondeur */
function remplacer(x: unknown, de: string, vers: string): unknown {
  if (Array.isArray(x)) return x.includes(de) ? [...new Set(x.map((v) => (v === de ? vers : v)))] : x;
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    const o = x as Record<string, unknown>;
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) {
      if (k === de) { if (!(vers in o)) r[vers] = v; } else r[k] = remplacer(v, de, vers);
    }
    return r;
  }
  return x;
}

/** Champs modifiés d'un appel (absences_groupe) ; null si la fiche n'y est pas */
export function transfererAppel(appel: Record<string, unknown>, de: string, vers: string): Record<string, unknown> | null {
  if (!JSON.stringify(appel).includes(`"${de}"`)) return null;
  const CHAMPS = ['eleveIdsAbsents', 'eleveIdsRetards', 'eleveIdsExclus', 'retardsDetails', 'exclusionsDetails',
    'seancesAbsentsPar', 'seancesRetardsPar', 'seancesExclusPar'];
  const r: Record<string, unknown> = {};
  for (const c of CHAMPS) if (appel[c] !== undefined) r[c] = remplacer(appel[c], de, vers);
  // Un élève ne figure que dans UNE liste : absent > exclu > retard (règle de l'appel)
  const listes = ['eleveIdsAbsents', 'eleveIdsExclus', 'eleveIdsRetards'].filter((c) => Array.isArray(r[c]));
  let vu = false;
  for (const c of listes) {
    const l = r[c] as string[];
    if (vu) r[c] = l.filter((id) => id !== vers);
    else if (l.includes(vers)) vu = true;
  }
  return r;
}

// ── Suivi de séance et observations ─────────────────────────

/** Deux textes : le même n'est pas répété, deux différents sont gardés */
export const reunirTextes = (a?: string, b?: string, max = 1000): string =>
  [...new Set([a, b].map((t) => (t ?? '').trim()).filter(Boolean))].join('\n').slice(0, max);

/** Suivi d'un jour : une case cochée d'un côté reste cochée */
export function reunirSuivis(fiche: Record<string, unknown>, compte: Record<string, unknown> | undefined, vers: string, nom: string) {
  const r: Record<string, unknown> = { ...compte, ...fiche, eleveId: vers, eleveNom: nom };
  if (!compte) return r;
  for (const c of ['materielNonAmene', 'travailNonFait']) {
    if (c in fiche || c in compte) r[c] = !!fiche[c] || !!compte[c];
  }
  const obs = reunirTextes(fiche.observation as string, compte.observation as string);
  if (obs) r.observation = obs;
  if (compte.tonaliteObservation && (fiche.tonaliteObservation ?? 'neutre') === 'neutre') r.tonaliteObservation = compte.tonaliteObservation;
  return r;
}
