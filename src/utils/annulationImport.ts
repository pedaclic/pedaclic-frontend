// ============================================================
// PedaClic — Phase 70 : annulation tardive d'un import (logique PURE)
// ------------------------------------------------------------
// Chaque import laisse sa trace dans ses propres documents :
//   • inscriptions_groupe : importId, importLe
//   • feuilles_notes      : imports.{importId} = journal des notes écrites
// Aucune collection ni règle Firestore supplémentaire.
//
// Règle de prudence : on ne retire que ce que l'import a écrit ET qui n'a
// pas changé depuis. Un élève sur lequel le professeur a travaillé est
// conservé en entier, sauf accord explicite.
// ============================================================
import type { FeuilleDeNotes } from '../types/feuillesNotes.types';
import type { InscriptionGroupe } from '../services/inscriptionDirecteService';

export interface ValeurImportee { champ: 'notes' | 'absences'; eleveId: string; evalId: string; valeur: number | string }

/** Trace d'un import dans une feuille de notes */
export interface JournalImport {
  /** Date de l'import (millisecondes) */
  le: number;
  /** true = feuille créée par l'import, false = feuille complétée */
  cree: boolean;
  valeurs: ValeurImportee[];
  evalIds: string[];
}

export type InscriptionImportee = InscriptionGroupe & { importId?: string; importLe?: number };
export type FeuilleImportee = FeuilleDeNotes & { eleveIds?: string[]; imports?: Record<string, JournalImport> };

export interface ImportRecent { importId: string; le: number; nbEleves: number; nbNotes: number; titres: string[] }

const titreDe = (f: FeuilleImportee) => f.titre || f.periodeLabel || 'Feuille de notes';

/** Imports encore présents dans la classe, du plus récent au plus ancien */
export function listerImports(inscriptions: InscriptionImportee[], feuilles: FeuilleImportee[]): ImportRecent[] {
  const parId = new Map<string, ImportRecent>();
  const entree = (importId: string, le: number) => {
    if (!parId.has(importId)) parId.set(importId, { importId, le, nbEleves: 0, nbNotes: 0, titres: [] });
    return parId.get(importId)!;
  };
  inscriptions.forEach((i) => { if (i.importId) entree(i.importId, i.importLe ?? 0).nbEleves++; });
  feuilles.forEach((f) => Object.entries(f.imports ?? {}).forEach(([id, j]) => {
    const e = entree(id, j.le);
    e.nbNotes += j.valeurs.filter((v) => v.champ === 'notes').length;
    e.titres.push(titreDe(f));
  }));
  return [...parId.values()].sort((a, b) => b.le - a.le);
}

export interface PlanAnnulation {
  /** Élèves dont l'inscription sera retirée */
  retires: InscriptionImportee[];
  /** Élèves sur lesquels le professeur a travaillé depuis, avec la raison */
  proteges: { inscription: InscriptionImportee; motifs: string[] }[];
  feuilles: {
    id: string;
    titre: string;
    supprimer: boolean;
    /** Notes / absences à effacer une à une (élèves qui restent dans la classe) */
    valeurs: ValeurImportee[];
    /** Élèves retirés : toutes leurs données dans cette feuille */
    eleveIds: string[];
    /** Évaluations ajoutées par l'import et devenues vides */
    evalIds: string[];
    /** Journal restant (élèves conservés) ; null = plus rien à annuler */
    journal: JournalImport | null;
  }[];
  nbNotesRetirees: number;
  /** Notes corrigées depuis l'import : laissées telles quelles */
  nbNotesModifiees: number;
}

/**
 * @param activite eleveId → ce qui a été saisi hors des feuilles de notes
 * @param forces   élèves protégés que le professeur accepte de retirer
 */
export function planifierAnnulation(
  importId: string,
  inscriptions: InscriptionImportee[],
  feuilles: FeuilleImportee[],
  activite: Record<string, string[]>,
  forces: ReadonlySet<string> = new Set(),
): PlanAnnulation {
  const importees = inscriptions.filter((i) => i.importId === importId);
  const cle = (v: { champ: string; eleveId: string; evalId: string }) => `${v.champ}|${v.eleveId}|${v.evalId}`;
  const actuelle = (f: FeuilleImportee, v: ValeurImportee) => f[v.champ]?.[v.eleveId]?.[v.evalId];

  // ── 1. Le professeur a-t-il travaillé sur ces élèves depuis ? ──
  const travailDans = (f: FeuilleImportee, eleveId: string): boolean => {
    const attendu = new Map((f.imports?.[importId]?.valeurs ?? []).map((v) => [cle(v), v.valeur]));
    for (const champ of ['notes', 'absences'] as const) {
      const present = f[champ]?.[eleveId] ?? {};
      for (const [evalId, valeur] of Object.entries(present)) {
        if (attendu.get(cle({ champ, eleveId, evalId })) !== valeur) return true;
      }
    }
    // Compétences évaluées : jamais écrites par un import
    return Object.values(f.competences?.[eleveId] ?? {}).some((c) => Object.keys(c ?? {}).length > 0);
  };
  const proteges: PlanAnnulation['proteges'] = [];
  const retires: InscriptionImportee[] = [];
  for (const inscription of importees) {
    const motifs = [...(activite[inscription.eleveId] ?? [])];
    if (!inscription.eleveId.startsWith('offline:')) motifs.push('compte PedaClic rattaché');
    feuilles.filter((f) => travailDans(f, inscription.eleveId)).forEach((f) => motifs.push(`notes de « ${titreDe(f)} »`));
    if (motifs.length) proteges.push({ inscription, motifs });
    if (!motifs.length || forces.has(inscription.eleveId)) retires.push(inscription);
  }
  const idsRetires = new Set(retires.map((i) => i.eleveId));
  const idsConserves = new Set(importees.map((i) => i.eleveId).filter((id) => !idsRetires.has(id)));

  // ── 2. Feuilles touchées par cet import ────────────────────
  let nbNotesRetirees = 0;
  let nbNotesModifiees = 0;
  const plan: PlanAnnulation['feuilles'] = [];
  for (const f of feuilles) {
    const j = f.imports?.[importId];
    if (!j) continue;
    const valeurs: ValeurImportee[] = [];
    const restantes: ValeurImportee[] = [];
    for (const v of j.valeurs) {
      if (idsConserves.has(v.eleveId)) { restantes.push(v); continue; }
      const intacte = actuelle(f, v) === v.valeur;
      if (idsRetires.has(v.eleveId) || intacte) {
        if (v.champ === 'notes') nbNotesRetirees++;
        if (!idsRetires.has(v.eleveId)) valeurs.push(v);
      } else if (actuelle(f, v) !== undefined) nbNotesModifiees++;
    }
    const effacees = new Set(valeurs.map(cle));

    // Ce qui restera dans la feuille une fois l'import retiré
    const evalsUtiles = new Set<string>();
    for (const champ of ['notes', 'absences', 'competences'] as const) {
      for (const [eleveId, parEval] of Object.entries((f[champ] ?? {}) as Record<string, Record<string, unknown>>)) {
        if (idsRetires.has(eleveId)) continue;
        for (const [evalId, valeur] of Object.entries(parEval ?? {})) {
          if (effacees.has(cle({ champ, eleveId, evalId }))) continue;
          if (champ === 'competences' && !Object.keys((valeur as object) ?? {}).length) continue;
          evalsUtiles.add(evalId);
        }
      }
    }
    const evalsAjouteesDepuis = f.evaluations.some((e) => !j.evalIds.includes(e.id));
    const supprimer = j.cree && evalsUtiles.size === 0 && !evalsAjouteesDepuis;
    plan.push({
      id: f.id, titre: titreDe(f), supprimer, valeurs,
      eleveIds: [...new Set([...Object.keys(f.notes ?? {}), ...Object.keys(f.absences ?? {}), ...Object.keys(f.competences ?? {}), ...(f.eleveIds ?? [])])]
        .filter((id) => idsRetires.has(id)),
      evalIds: j.cree ? [] : j.evalIds.filter((id) => !evalsUtiles.has(id)),
      journal: restantes.length ? { ...j, valeurs: restantes } : null,
    });
  }
  return { retires, proteges, feuilles: plan, nbNotesRetirees, nbNotesModifiees };
}
