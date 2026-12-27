// ============================================================
// PedaClic — Phase 70 : enregistrement d'un import Google Sheets
// ------------------------------------------------------------
// Inscrit les élèves (sans compte) et crée ou complète les feuilles de
// notes de la classe. Tout ou rien : si une écriture échoue, ce qui a déjà
// été écrit est retiré. Chaque import laisse une trace (importId) qui permet
// de l'annuler plus tard : utils/annulationImport décide, ce service exécute.
//
// Aucune règle Firestore nouvelle : mêmes collections et mêmes droits que
// l'inscription manuelle et l'éditeur de feuilles de notes. La limite de
// 8 élèves (classe Basique) reste arbitrée par le serveur (jetons, Phase 68).
// ============================================================
import {
  arrayUnion, collection, deleteField, doc, getDoc, getDocs, increment, query, Timestamp, where, writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '../firebase';
import { consommerJeton, demanderJeton } from './limitesService';
import { invaliderCacheStatsEleves } from './profGroupeService';
import { completerFeuille, construireFeuille, type EleveImport, type EleveResolu, type SectionImport } from '../utils/importTableur';
import {
  listerImports, planifierAnnulation,
  type FeuilleImportee, type ImportRecent, type InscriptionImportee, type JournalImport, type PlanAnnulation, type ValeurImportee,
} from '../utils/annulationImport';
import { getFeuillesByGroupe } from './feuillesNotesService';
import { getAllInscriptionsGroupe } from './inscriptionDirecteService';
import type { EvaluationNote, FeuilleDeNotes, PeriodeType } from '../types/feuillesNotes.types';
import type { GroupeProf } from '../types/prof';

/** Petits lots : chaque écriture est contrôlée par les règles Firestore */
const TAILLE_LOT = 20;

export interface DemandeImport {
  groupe: GroupeProf;
  profId: string;
  profNom: string;
  /** eleveId absent = élève à inscrire */
  eleves: (EleveImport & { eleveId?: string })[];
  periode: { type: PeriodeType; label: string; debut: Date; fin: Date };
  /** `existante` : feuille à compléter au lieu d'en créer une */
  feuilles: { section: SectionImport; titre: string; existante?: FeuilleDeNotes }[];
}

export interface BilanImport {
  importId: string;
  groupeId: string;
  inscriptions: DocumentReference[];
  feuillesCreees: DocumentReference[];
  feuillesCompletees: { ref: DocumentReference; chemins: string[]; evalIds: string[]; eleveIds: string[] }[];
  nbRelies: number;
  nbNotes: number;
  conflits: { nom: string; epreuve: string; pedaclic: string; tableur: string }[];
}

/** Identifiant d'élève sans compte. Le rang exclut toute collision dans un lot. */
function idsHorsLigne(n: number): string[] {
  const alea = Array.from(crypto.getRandomValues(new Uint32Array(2)), (x) => x.toString(36)).join('');
  return Array.from({ length: n }, (_, i) => `offline:${Date.now().toString(36)}${alea}${i.toString(36).padStart(2, '0')}`);
}

/** @throws l'erreur d'origine, après retrait de ce qui avait été écrit */
export async function importerDepuisTableur(
  d: DemandeImport,
  avancement?: (message: string) => void,
): Promise<BilanImport> {
  const importLe = Date.now();
  // Lettres et chiffres seulement : sert de clé dans les documents
  const importId = `imp${importLe.toString(36)}${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
  const bilan: BilanImport = {
    importId,
    groupeId: d.groupe.id, inscriptions: [], feuillesCreees: [], feuillesCompletees: [],
    nbRelies: 0, nbNotes: 0, conflits: [],
  };
  const nouveaux = d.eleves.filter((e) => !e.eleveId);
  const ids = idsHorsLigne(nouveaux.length);
  const idDe = new Map<EleveImport, string>(nouveaux.map((e, i) => [e, ids[i]]));
  const resolus: (EleveResolu & { nom: string })[] = d.eleves.map((e) => ({
    eleveId: e.eleveId ?? idDe.get(e)!, notes: e.notes, absences: e.absences, nom: e.nomComplet,
  }));
  bilan.nbRelies = d.eleves.length - nouveaux.length;

  try {
    // ── 1. Inscriptions ──────────────────────────────────────
    // Un seul appel au serveur suffit à savoir si la classe est limitée :
    // pas de jeton = pas de limite → lots de 20. Jeton = classe Basique →
    // un élève à la fois, chacun avec son propre jeton.
    let i = 0;
    let taille = TAILLE_LOT;
    while (i < nouveaux.length) {
      let jeton: string | null = null;
      if (i === 0 || taille === 1) {
        jeton = await demanderJeton({ type: 'eleve', groupeId: d.groupe.id, eleveId: ids[i] });
        if (jeton) taille = 1;
      }
      const tranche = nouveaux.slice(i, i + taille);
      const lot = writeBatch(db);
      const refs = tranche.map((e) => {
        const ref = doc(collection(db, 'inscriptions_groupe'));
        lot.set(ref, {
          groupeId: d.groupe.id,
          eleveId: idDe.get(e)!,
          eleveNom: e.nomComplet,
          eleveEmail: '',
          ...(e.sexe ? { eleveSexe: e.sexe } : {}),
          profId: d.profId,
          dateInscription: Timestamp.now(),
          statut: 'actif',
          sourceInscription: 'offline',
          isOffline: true,
          importId,
          importLe,
        });
        return ref;
      });
      lot.update(doc(db, 'groupes_prof', d.groupe.id), { nombreInscrits: increment(tranche.length) });
      consommerJeton(lot, jeton);
      await lot.commit();
      bilan.inscriptions.push(...refs);
      i += tranche.length;
      avancement?.(`${i} élève(s) inscrit(s) sur ${nouveaux.length}…`);
    }

    // ── 2. Feuilles de notes ─────────────────────────────────
    for (const f of d.feuilles) {
      avancement?.(`Feuille « ${f.titre} »…`);
      const lot = writeBatch(db);
      const maintenant = Timestamp.now();
      if (!f.existante) {
        const ref = doc(collection(db, 'feuilles_notes'));
        const contenu = construireFeuille(f.section, resolus);
        const valeurs = (['notes', 'absences'] as const).flatMap((champ) =>
          Object.entries(contenu[champ]).flatMap(([eleveId, v]) =>
            Object.entries(v as Record<string, number | string>).map(([evalId, valeur]): ValeurImportee => ({ champ, eleveId, evalId, valeur }))));
        const journal: JournalImport = { le: importLe, cree: true, valeurs, evalIds: contenu.evaluations.map((e) => e.id) };
        lot.set(ref, {
          ...contenu,
          imports: { [importId]: journal },
          titre: f.titre,
          groupeId: d.groupe.id,
          groupeNom: d.groupe.nom,
          matiereId: d.groupe.matiereId,
          matiereNom: d.groupe.matiereNom,
          profId: d.profId,
          profNom: d.profNom,
          anneeScolaire: d.groupe.anneeScolaire,
          periodeType: d.periode.type,
          periodeLabel: d.periode.label,
          dateDebut: Timestamp.fromDate(d.periode.debut),
          dateFin: Timestamp.fromDate(d.periode.fin),
          createdAt: maintenant,
          updatedAt: maintenant,
        });
        await lot.commit();
        bilan.feuillesCreees.push(ref);
        bilan.nbNotes += Object.values(contenu.notes).reduce((s, n) => s + Object.keys(n).length, 0);
      } else {
        // Relecture juste avant d'écrire : des notes ont pu être saisies depuis
        const ref = doc(db, 'feuilles_notes', f.existante.id);
        const snap = await getDoc(ref);
        if (!snap.exists()) throw new Error(`La feuille « ${f.titre} » n'existe plus.`);
        const data = snap.data() as FeuilleDeNotes & { eleveIds?: string[] };
        const { ajoutees, champs, conflits } = completerFeuille(
          { ...data, evaluations: data.evaluations || [] }, f.section, resolus, `imp${Date.now().toString(36)}`);
        const ajoutesListe = resolus.map((e) => e.eleveId).filter((id) => !(data.eleveIds || []).includes(id));
        conflits.forEach((c) => bilan.conflits.push({
          ...c, nom: resolus.find((e) => e.eleveId === c.eleveId)?.nom ?? '', epreuve: `${f.titre}, ${c.epreuve}`,
        }));
        if (ajoutees.length || champs.length) {
          // Chemins imbriqués : aucune autre note de la feuille n'est touchée
          const modif: Record<string, unknown> = { updatedAt: maintenant };
          if (ajoutees.length) modif.evaluations = arrayUnion(...ajoutees);
          if (ajoutesListe.length) modif.eleveIds = arrayUnion(...ajoutesListe);
          const chemins = champs.map((c) => `${c.champ}.${c.eleveId}.${c.evalId}`);
          champs.forEach((c, k) => { modif[chemins[k]] = c.valeur; });
          const journal: JournalImport = { le: importLe, cree: false, valeurs: champs, evalIds: ajoutees.map((e) => e.id) };
          modif[`imports.${importId}`] = journal;
          chemins.push(`imports.${importId}`);
          lot.update(ref, modif);
          await lot.commit();
          bilan.feuillesCompletees.push({ ref, chemins, evalIds: ajoutees.map((e) => e.id), eleveIds: ajoutesListe });
          bilan.nbNotes += champs.filter((c) => c.champ === 'notes').length;
        }
      }
    }
    return bilan;
  } catch (err) {
    avancement?.('Échec : retrait de ce qui avait été enregistré…');
    try {
      await retirerEcritures(bilan);
    } catch (e) {
      console.error('[importSheetsService] Retrait incomplet :', e);
      throw new Error(`${err instanceof Error ? err.message : err} — Attention : une partie de l'import est restée enregistrée. Vérifiez la liste des élèves avant de recommencer.`);
    }
    throw err;
  } finally {
    invaliderCacheStatsEleves(d.groupe.id);
  }
}

/** Échec en cours d'import : retire ce qui vient d'être écrit (feuilles, puis élèves). */
async function retirerEcritures(b: BilanImport): Promise<void> {
  while (b.feuillesCreees.length) {
    const lot = writeBatch(db);
    lot.delete(b.feuillesCreees[b.feuillesCreees.length - 1]);
    await lot.commit();
    b.feuillesCreees.pop();
  }
  while (b.feuillesCompletees.length) {
    const f = b.feuillesCompletees[b.feuillesCompletees.length - 1];
    const snap = await getDoc(f.ref);
    if (snap.exists()) {
      const data = snap.data();
      const modif: Record<string, unknown> = { updatedAt: Timestamp.now() };
      f.chemins.forEach((c) => { modif[c] = deleteField(); });
      if (f.evalIds.length) modif.evaluations = (data.evaluations as EvaluationNote[]).filter((e) => !f.evalIds.includes(e.id));
      if (f.eleveIds.length) modif.eleveIds = (data.eleveIds as string[]).filter((id) => !f.eleveIds.includes(id));
      const lot = writeBatch(db);
      lot.update(f.ref, modif);
      await lot.commit();
    }
    b.feuillesCompletees.pop();
  }
  while (b.inscriptions.length) {
    const tranche = b.inscriptions.slice(-TAILLE_LOT);
    const lot = writeBatch(db);
    tranche.forEach((ref) => lot.delete(ref));
    lot.update(doc(db, 'groupes_prof', b.groupeId), { nombreInscrits: increment(-tranche.length) });
    await lot.commit();
    b.inscriptions.splice(-tranche.length);
  }
  invaliderCacheStatsEleves(b.groupeId);
}

// ══════════════════════════════════════════════════════════════
// ANNULATION D'UN IMPORT ENREGISTRÉ (immédiate ou plus tard)
// ══════════════════════════════════════════════════════════════

const lireClasse = async (groupeId: string) => {
  const [inscriptions, feuilles] = await Promise.all([getAllInscriptionsGroupe(groupeId), getFeuillesByGroupe(groupeId)]);
  return { inscriptions: inscriptions as InscriptionImportee[], feuilles: feuilles as FeuilleImportee[] };
};

/** Imports de la classe qui peuvent encore être annulés */
export async function getImportsRecents(groupeId: string): Promise<ImportRecent[]> {
  const { inscriptions, feuilles } = await lireClasse(groupeId);
  return listerImports(inscriptions, feuilles);
}

/**
 * Saisies du professeur hors des feuilles de notes : appel, observations,
 * suivi de séance. Une lecture impossible fait ÉCHOUER l'annulation : mieux
 * vaut ne rien retirer que retirer un élève sans savoir.
 */
async function lireActivite(groupeId: string, profId: string, eleveIds: string[]): Promise<Record<string, string[]>> {
  const duProf = (col: string) => getDocs(query(collection(db, col), where('groupeId', '==', groupeId), where('profId', '==', profId)));
  const [appels, observations, suivis] = await Promise.all([
    duProf('absences_groupe'),
    getDocs(collection(db, 'groupes_prof', groupeId, 'observations')),
    // Règle créée en Phase 71. Tant qu'elle n'est pas déployée, l'accès est
    // refusé et rien n'a pu y être enregistré.
    duProf('suivi_seance').catch((e) => { if (e?.code === 'permission-denied') return null; throw e; }),
  ]);
  const textes = appels.docs.map((d) => JSON.stringify(d.data()));
  const avecObservation = new Set(observations.docs.filter((d) => String(d.data().texte || '').trim()).map((d) => d.id));
  const avecSuivi = new Set((suivis?.docs ?? []).map((d) => d.data().eleveId as string));
  return Object.fromEntries(eleveIds.map((id) => [id, [
    ...(textes.some((t) => t.includes(`"${id}"`)) ? ['appel (absence, retard ou exclusion)'] : []),
    ...(avecObservation.has(id) ? ['observation'] : []),
    ...(avecSuivi.has(id) ? ['suivi de séance'] : []),
  ]]));
}

/** Ce que l'annulation retirerait. N'écrit rien. */
export async function preparerAnnulation(
  groupeId: string, profId: string, importId: string, forces: ReadonlySet<string> = new Set(),
): Promise<PlanAnnulation> {
  const { inscriptions, feuilles } = await lireClasse(groupeId);
  const ids = inscriptions.filter((i) => i.importId === importId).map((i) => i.eleveId);
  return planifierAnnulation(importId, inscriptions, feuilles, await lireActivite(groupeId, profId, ids), forces);
}

/**
 * Annule un import. Le plan est RECALCULÉ sur les données du moment : un élève
 * noté entre l'affichage et la confirmation est conservé, sauf s'il figure
 * dans `forces`. En cas de panne, l'import reste dans la liste et l'annulation
 * peut être relancée.
 */
export async function annulerImportEnregistre(
  groupeId: string, profId: string, importId: string, forces: ReadonlySet<string>,
): Promise<PlanAnnulation> {
  const plan = await preparerAnnulation(groupeId, profId, importId, forces);
  try {
    for (const f of plan.feuilles) {
      const ref = doc(db, 'feuilles_notes', f.id);
      const lot = writeBatch(db);
      if (f.supprimer) lot.delete(ref);
      else {
        const snap = await getDoc(ref);
        if (!snap.exists()) continue;
        const data = snap.data();
        const modif: Record<string, unknown> = {
          updatedAt: Timestamp.now(),
          [`imports.${importId}`]: f.journal ?? deleteField(),
        };
        f.valeurs.forEach((v) => { modif[`${v.champ}.${v.eleveId}.${v.evalId}`] = deleteField(); });
        f.eleveIds.forEach((id) => {
          for (const champ of ['notes', 'absences', 'competences']) {
            if (data[champ]?.[id]) modif[`${champ}.${id}`] = deleteField();
          }
        });
        if (f.eleveIds.length) modif.eleveIds = ((data.eleveIds as string[]) || []).filter((id) => !f.eleveIds.includes(id));
        if (f.evalIds.length) modif.evaluations = (data.evaluations as EvaluationNote[]).filter((e) => !f.evalIds.includes(e.id));
        lot.update(ref, modif);
      }
      await lot.commit();
    }
    for (let i = 0; i < plan.retires.length; i += TAILLE_LOT) {
      const tranche = plan.retires.slice(i, i + TAILLE_LOT);
      const lot = writeBatch(db);
      tranche.forEach((e) => lot.delete(doc(db, 'inscriptions_groupe', e.id)));
      // Un élève déjà « retiré » ne compte plus dans l'effectif
      const comptes = tranche.filter((e) => (e.statut as string) !== 'retire').length;
      lot.update(doc(db, 'groupes_prof', groupeId), { nombreInscrits: increment(-comptes) });
      await lot.commit();
    }
    return plan;
  } finally {
    invaliderCacheStatsEleves(groupeId);
  }
}
