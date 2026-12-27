// ============================================================
// PedaClic — Phase 72 : rattacher / détacher le compte d'un élève
// ------------------------------------------------------------
// Déplace, dans UNE classe, notes, absences, compétences, appels,
// observation et suivi de séance d'un identifiant vers un autre.
//
// Reprise après une panne : chaque document est traité une seule fois (une
// fois déplacé, l'ancien identifiant n'y est plus) et l'inscription n'est
// modifiée qu'À LA FIN. Tant que tout n'est pas passé, le rattachement reste
// proposé et peut être relancé sans rien doubler.
//
// Aucune règle Firestore nouvelle : le professeur propriétaire de la classe a
// déjà ces droits ; un élève ne peut pas rattacher son compte lui-même.
// ============================================================
import {
  arrayUnion, collection, deleteField, doc, getDocs, increment, query, Timestamp, updateDoc, where, writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { getFeuillesByGroupe } from './feuillesNotesService';
import { consommerJeton, demanderJeton } from './limitesService';
import { invaliderCacheStatsEleves } from './profGroupeService';
import type { FeuilleImportee } from '../utils/annulationImport';
import {
  reunirSuivis, reunirTextes, transfererAppel, transfererFeuille,
  type ConflitNote, type InscriptionR, type Priorite,
} from '../utils/rattachement';

const TAILLE_LOT = 20;

export interface ContenuFiche { nbNotes: number; nbAppels: number; nbSuivis: number; observation: boolean; conflits: ConflitNote[] }

type Operation = (lot: WriteBatch) => void;

/** Lit la classe et prépare le déplacement. N'écrit rien. */
async function preparer(
  groupeId: string, profId: string, de: string, vers: string, nom: string,
  priorite: Priorite, remarque?: string,
): Promise<{ operations: Operation[]; contenu: ContenuFiche }> {
  const duProf = (col: string) => getDocs(query(collection(db, col), where('groupeId', '==', groupeId), where('profId', '==', profId)));
  const [feuilles, appels, suivis, observations] = await Promise.all([
    getFeuillesByGroupe(groupeId) as Promise<FeuilleImportee[]>,
    duProf('absences_groupe'),
    duProf('suivi_seance'),
    getDocs(collection(db, 'groupes_prof', groupeId, 'observations')),
  ]);
  const operations: Operation[] = [];
  const contenu: ContenuFiche = { nbNotes: 0, nbAppels: 0, nbSuivis: 0, observation: false, conflits: [] };

  // Feuilles de notes : seuls les chemins de ces deux élèves sont écrits
  for (const f of feuilles) {
    const t = transfererFeuille(f, de, vers, priorite);
    if (!t) continue;
    contenu.nbNotes += t.nbNotes;
    contenu.conflits.push(...t.conflits);
    const modif: Record<string, unknown> = {
      updatedAt: Timestamp.now(), eleveIds: t.eleveIds,
      [`notes.${vers}`]: t.notes, [`notes.${de}`]: deleteField(),
      [`absences.${vers}`]: t.absences, [`absences.${de}`]: deleteField(),
    };
    if (f.competences?.[de]) {
      modif[`competences.${vers}`] = t.competences;
      modif[`competences.${de}`] = deleteField();
    }
    for (const [id, valeurs] of Object.entries(t.journaux)) modif[`imports.${id}.valeurs`] = valeurs;
    operations.push((lot) => lot.update(doc(db, 'feuilles_notes', f.id), modif));
  }

  for (const d of appels.docs) {
    const modif = transfererAppel(d.data(), de, vers);
    if (!modif) continue;
    contenu.nbAppels++;
    operations.push((lot) => lot.update(doc(db, 'absences_groupe', d.id), { ...modif, updatedAt: Timestamp.now() }));
  }

  for (const d of suivis.docs) {
    const s = d.data();
    if (s.eleveId !== de) continue;
    contenu.nbSuivis++;
    const idCible = `${groupeId}_${s.date}_${vers}`;
    const cible = suivis.docs.find((x) => x.id === idCible)?.data();
    // Création et suppression dans le MÊME lot : jamais doublé, jamais perdu
    operations.push((lot) => {
      lot.set(doc(db, 'suivi_seance', idCible), reunirSuivis(s, cible, vers, nom));
      lot.delete(doc(db, 'suivi_seance', d.id));
    });
  }

  // Observation, lisible par le professeur seulement. La remarque de la fiche
  // (tuteur, téléphone…) y est rangée : sur l'inscription, l'élève la lirait.
  const oDe = observations.docs.find((d) => d.id === de)?.data();
  const oVers = observations.docs.find((d) => d.id === vers)?.data();
  if (oDe || remarque) {
    contenu.observation = !!oDe?.texte;
    const ref = (id: string) => doc(db, 'groupes_prof', groupeId, 'observations', id);
    const ligneRemarque = remarque ? `Remarque de la fiche : ${remarque}` : '';
    // Relance après une panne : la remarque a pu être déjà rangée
    const dejaLa = !!ligneRemarque && String(oVers?.texte ?? '').includes(ligneRemarque);
    const texte = reunirTextes(reunirTextes(oVers?.texte, oDe?.texte, 20000), dejaLa ? '' : ligneRemarque, 20000);
    operations.push((lot) => {
      if (texte) lot.set(ref(vers), { eleveId: vers, eleveNom: nom, groupeId, texte, profId, updatedAt: Timestamp.now() });
      if (oDe) lot.delete(ref(de));
    });
  }
  return { operations, contenu };
}

async function executer(operations: Operation[]): Promise<void> {
  for (let i = 0; i < operations.length; i += TAILLE_LOT) {
    const lot = writeBatch(db);
    operations.slice(i, i + TAILLE_LOT).forEach((op) => op(lot));
    await lot.commit();
  }
}

/** Ce que contient la fiche, et les notes en désaccord avec celles du compte */
export async function apercuRattachement(groupeId: string, profId: string, fiche: InscriptionR, compte: InscriptionR): Promise<ContenuFiche> {
  return (await preparer(groupeId, profId, fiche.eleveId, compte.eleveId, fiche.eleveNom, 'fiche')).contenu;
}

/** Relie le compte à la fiche : la fiche disparaît, l'élève garde son compte */
export async function rattacherCompte(
  groupeId: string, profId: string, fiche: InscriptionR, compte: InscriptionR, priorite: Priorite,
): Promise<void> {
  try {
    const { operations } = await preparer(groupeId, profId, fiche.eleveId, compte.eleveId, fiche.eleveNom, priorite, fiche.remarque?.trim());
    await executer(operations);
    const lot = writeBatch(db);
    lot.update(doc(db, 'inscriptions_groupe', compte.id), {
      // Orthographe du professeur : les prochains imports reconnaîtront l'élève
      eleveNom: fiche.eleveNom,
      nomAvantRattachement: compte.eleveNom,
      rattacheLe: Date.now(),
      ...(!compte.eleveSexe && fiche.eleveSexe
        ? { eleveSexe: fiche.eleveSexe, ...(fiche.eleveSexeAutre ? { eleveSexeAutre: fiche.eleveSexeAutre } : {}) } : {}),
    });
    lot.delete(doc(db, 'inscriptions_groupe', fiche.id));
    if (fiche.statut !== 'retire') lot.update(doc(db, 'groupes_prof', groupeId), { nombreInscrits: increment(-1) });
    await lot.commit();
  } finally {
    invaliderCacheStatsEleves(groupeId);
  }
}

/** « Ce n'est pas le même élève » : ne plus proposer ce couple */
export async function refuserRattachement(compte: InscriptionR, fiche: InscriptionR): Promise<void> {
  await updateDoc(doc(db, 'inscriptions_groupe', compte.id), { pasRattacher: arrayUnion(fiche.eleveId) });
}

/**
 * Corrige une erreur : tout ce qui concerne l'élève dans cette classe repart
 * sur une fiche sans compte. Le compte reste dans la classe, sans données.
 */
export async function detacherCompte(groupeId: string, profId: string, compte: InscriptionR): Promise<void> {
  try {
    let vers = compte.detachementVers;
    if (!vers) {
      const alea = Array.from(crypto.getRandomValues(new Uint32Array(2)), (x) => x.toString(36)).join('');
      vers = `offline:${Date.now().toString(36)}${alea}`;
      // Une fiche de plus : classe Basique → place accordée par le serveur
      const jeton = await demanderJeton({ type: 'eleve', groupeId, eleveId: vers });
      const lot = writeBatch(db);
      lot.set(doc(collection(db, 'inscriptions_groupe')), {
        groupeId, eleveId: vers, eleveNom: compte.eleveNom, eleveEmail: '',
        ...(compte.eleveSexe ? { eleveSexe: compte.eleveSexe } : {}),
        ...(compte.eleveSexeAutre ? { eleveSexeAutre: compte.eleveSexeAutre } : {}),
        profId, dateInscription: Timestamp.now(), statut: 'actif', sourceInscription: 'offline', isOffline: true,
      });
      lot.update(doc(db, 'inscriptions_groupe', compte.id), { detachementVers: vers });
      lot.update(doc(db, 'groupes_prof', groupeId), { nombreInscrits: increment(1) });
      consommerJeton(lot, jeton);
      await lot.commit();
      compte.detachementVers = vers; // relance immédiate : pas de seconde fiche
    }
    const { operations } = await preparer(groupeId, profId, compte.eleveId, vers, compte.eleveNom, 'compte');
    await executer(operations);
    await updateDoc(doc(db, 'inscriptions_groupe', compte.id), {
      eleveNom: compte.nomAvantRattachement || compte.eleveNom,
      rattacheLe: deleteField(), nomAvantRattachement: deleteField(), detachementVers: deleteField(),
      // Ne pas reproposer aussitôt le lien qu'on vient de défaire
      pasRattacher: arrayUnion(vers),
    });
  } finally {
    invaliderCacheStatsEleves(groupeId);
  }
}
