// ============================================================
// PedaClic — Service Cahier de Textes
// Phase 21 (base intacte) + Phase 22 (groupes, vue élève)
// ============================================================

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  Timestamp,
  arrayUnion,
  arrayRemove,
  writeBatch,
  deleteField,
  // Phase 53 — copie de rubriques (lecture + écriture atomiques)
  runTransaction,
} from 'firebase/firestore';
import { db } from '../firebase';
// ★ Phase 68, étape 3b — jetons de création (limites Basique / Mensuel)
import { demanderJeton, consommerJeton } from './limitesService';
// Phase 47 — notes privées hors du document de séance
import {
  enregistrerNotePrivee,
  lireNotePrivee,
  supprimerNotePrivee,
  lireNotesPriveesCahier,
  subscribeNotesPriveesCahier,
  fusionnerNotesPrivees,
} from './notesPriveesService';
import type {
  CahierTextes,
  CahierFormData,
  EntreeCahier,
  GroupeProf,
  EbookApercu,
  RubriqueCahier,
  TypeContenu,
  StatutSeance,
} from '../types/cahierTextes.types';

// ─────────────────────────────────────────────────────────────
// COLLECTIONS
// ─────────────────────────────────────────────────────────────
const COL_CAHIERS = 'cahiers_textes';
const COL_ENTREES = 'entrees_cahier';
const COL_GROUPES = 'groupes_prof';
const COL_EBOOKS  = 'ebooks';

// ─────────────────────────────────────────────────────────────
// STATS CAHIER (exporté depuis le service — utilisé par CahierStats)
// ─────────────────────────────────────────────────────────────
export interface StatsCahier {
  total: number;
  realise: number;
  planifie: number;
  annule: number;
  reporte: number;
  parType: Partial<Record<TypeContenu, number>>;
  tauxRealisation: number; // pourcentage
}

// ─────────────────────────────────────────────────────────────
// CAHIERS — lecture
// ─────────────────────────────────────────────────────────────

/**
 * Récupère les cahiers d'un prof avec filtre optionnel sur l'année.
 * Signature Phase 21 conservée : getCahiersByProf(uid, annee?)
 */
export async function getCahiersByProf(
  profId: string,
  anneeScolaire?: string
): Promise<CahierTextes[]> {
  const constraints: Parameters<typeof query>[1][] = [
    where('profId', '==', profId),
    orderBy('updatedAt', 'desc'),
  ];
  if (anneeScolaire) {
    constraints.splice(1, 0, where('anneeScolaire', '==', anneeScolaire));
  }
  const q = query(collection(db, COL_CAHIERS), ...constraints);
  const snap = await getDocs(q);
  return snap.docs.map(d => ({
    // Valeurs par défaut Phase 22 pour cahiers existants
    groupeIds:  [],
    groupeNoms: [],
    isPartage:  false,
    isArchived: false,
    ...d.data(),
    id: d.id,
  } as CahierTextes));
}

/** Alias Phase 22 */
export const getCahiersProf = (profId: string) => getCahiersByProf(profId);

/**
 * Récupère tous les cahiers (admin uniquement, pour liaison cours ↔ cahier).
 */
export async function getAllCahiers(): Promise<CahierTextes[]> {
  const q = query(
    collection(db, COL_CAHIERS),
    orderBy('updatedAt', 'desc'),
    limit(100)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({
    groupeIds: [], groupeNoms: [], isPartage: false, isArchived: false,
    ...d.data(), id: d.id,
  } as CahierTextes));
}

/**
 * Abonnement temps réel aux cahiers d'un prof.
 * Contourne le cache IndexedDB de persistentLocalCache pour garantir
 * que la barre de progression reflète les dernières écritures.
 * Retourne la fonction de désabonnement.
 */
export function subscribeToCahiers(
  profId: string,
  anneeScolaire: string | undefined,
  onData: (cahiers: CahierTextes[]) => void,
  onError?: (err: Error) => void
): () => void {
  const constraints: Parameters<typeof query>[1][] = [
    where('profId', '==', profId),
    orderBy('updatedAt', 'desc'),
  ];
  if (anneeScolaire) {
    constraints.splice(1, 0, where('anneeScolaire', '==', anneeScolaire));
  }
  const q = query(collection(db, COL_CAHIERS), ...constraints);
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map(d => ({
          groupeIds:  [],
          groupeNoms: [],
          isPartage:  false,
          isArchived: false,
          ...d.data(),
          id: d.id,
        } as CahierTextes))
      );
    },
    onError
  );
}

/**
 * Récupère un cahier par son ID (Phase 21 — CahierDetailPage)
 */
export async function getCahierById(cahierId: string): Promise<CahierTextes | null> {
  const snap = await getDoc(doc(db, COL_CAHIERS, cahierId));
  if (!snap.exists()) return null;
  return {
    groupeIds:  [],
    groupeNoms: [],
    isPartage:  false,
    isArchived: false,
    ...snap.data(),
    id: snap.id,
  } as CahierTextes;
}

/**
 * Alias de getEntreesCahier (Phase 21 — CahierDetailPage)
 */
export const getEntreesByCahier = (cahierId: string, profId: string) => getEntreesCahier(cahierId, profId);

/**
 * Récupère une entrée par son ID (Phase 21 — EntreeEditorPage)
 * Phase 47 : la note privée est relue depuis entrees_cahier_privees
 * (repli sur l'ancien champ pour une séance non encore migrée).
 */
export async function getEntreeById(entreeId: string): Promise<EntreeCahier | null> {
  const snap = await getDoc(doc(db, COL_ENTREES, entreeId));
  if (!snap.exists()) return null;
  const entree = { id: snap.id, ...snap.data() } as EntreeCahier;
  const note = await lireNotePrivee(entreeId);
  return note !== null ? { ...entree, notesPrivees: note } : entree;
}

// ─────────────────────────────────────────────────────────────
// PIÈCES JOINTES — Phase 21 (EntreeEditorPage)
// ─────────────────────────────────────────────────────────────

import { ref as storageRef, uploadBytesResumable, uploadBytes, deleteObject } from 'firebase/storage';
import { storage } from '../firebase';
// SÉCURITÉ (déc. 2026) : URL sans jeton public — voir utils/fichierProtege.ts
import { urlSansJeton, estUrlFirebaseStorage } from '../utils/fichierProtege';
import type { PieceJointe } from '../types/cahierTextes.types';

/** Sanitise le nom de fichier pour éviter les erreurs (espaces, caractères spéciaux dans l'URL) */
function sanitizeFilename(name: string): string {
  return name
    .replace(/\s+/g, '_')
    .replace(/[#?&%]/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_|_$/g, '') || 'fichier';
}

/** Déduit le Content-Type à partir de l'extension si file.type est vide */
function inferContentType(file: File): string {
  if (file.type && file.type.length > 0) return file.type;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    // Audio & vidéo (ajout) — utile quand le navigateur ne fournit pas file.type
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
  };
  return map[ext] || 'application/octet-stream';
}

/** Seuil (1 Mo) en dessous duquel on utilise uploadBytes (plus fiable pour petits fichiers) */
const SEUIL_UPLOAD_SIMPLE = 1024 * 1024;

/**
 * Upload un fichier — Phase 21 : uploadPieceJointe(profId, cahierId, file)
 * Chemin : cahiers/{profId}/{cahierId}/{timestamp}_{filename}
 * - Sanitisation du nom (espaces → underscores) pour éviter ERR_FAILED
 * - Metadata explicite (contentType) pour compatibilité Storage
 * - uploadBytes pour fichiers < 1 Mo (plus stable que resumable)
 * - Retry automatique en cas d'erreur réseau transitoire
 */
export async function uploadPieceJointe(
  profId: string,
  cahierId: string,
  fichier: File,
  onProgress?: (pct: number) => void
): Promise<PieceJointe> {
  const nomSanitize = sanitizeFilename(fichier.name);
  const nom = `${Date.now()}_${nomSanitize}`;
  const chemin = `cahiers/${profId}/${cahierId}/${nom}`;
  const refStorage = storageRef(storage, chemin);
  const contentType = inferContentType(fichier);
  const metadata = {
    contentType,
    customMetadata: {
      originalName: fichier.name,
      uploadedAt: new Date().toISOString(),
    },
  };

  const doUpload = async (): Promise<PieceJointe> => {
    if (fichier.size < SEUIL_UPLOAD_SIMPLE) {
      // Fichiers < 1 Mo : uploadBytes plus fiable (évite QUIC/resumable)
      if (onProgress) onProgress(50);
      await uploadBytes(refStorage, fichier, metadata);
      if (onProgress) onProgress(100);
      // URL SANS jeton : lisible uniquement via le SDK authentifié (storage.rules)
      const url = urlSansJeton(refStorage);
      return {
        id: nom,
        nom: fichier.name,
        url,
        type: contentType,      // type déduit (= file.type s'il existe) → lecteur audio/vidéo fiable
        taille: fichier.size,
        mimeType: contentType,
        uploadedAt: new Date().toISOString(),
      };
    }

    const task = uploadBytesResumable(refStorage, fichier, metadata);
    return new Promise((resolve, reject) => {
      task.on(
        'state_changed',
        snap => {
          if (onProgress) {
            onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
          }
        },
        reject,
        async () => {
          const url = urlSansJeton(task.snapshot.ref); // sans jeton public
          resolve({
            id: nom,
            nom: fichier.name,
            url,
            type: contentType,  // idem branche simple
            taille: fichier.size,
            mimeType: contentType,
            uploadedAt: new Date().toISOString(),
          });
        }
      );
    });
  };

  const maxRetries = 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await doUpload();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        /ERR_FAILED|ERR_QUIC|network|timeout|quic/i.test(msg) && attempt < maxRetries;
      if (!isRetryable) throw err;
      await new Promise(r => setTimeout(r, 800 * attempt)); // Délai croissant
    }
  }
  throw lastErr;
}

/**
 * Ajoute des pièces jointes — Phase 21 : addPiecesJointes(entreeId, existing, newPieces)
 */
export async function addPiecesJointes(
  entreeId: string,
  _existing: PieceJointe[],   // Ignoré — on utilise arrayUnion Firestore
  newPieces: PieceJointe[]
): Promise<void> {
  await updateDoc(doc(db, COL_ENTREES, entreeId), {
    piecesJointes: arrayUnion(...newPieces),
    updatedAt:     Timestamp.now(),
  });
}

/**
 * Supprime une pièce jointe — Phase 21 : deletePieceJointe(entreeId, allPieces, url)
 */
export async function deletePieceJointe(
  entreeId: string,
  allPieces: PieceJointe[],
  url: string
): Promise<void> {
  const piece = allPieces.find(p => p.url === url);
  // Suppression Storage (silencieux si déjà absent).
  // CORRECTIF (déc. 2026) : l'ancien code visait `cahiers/${piece.id}`, alors
  // que le fichier est rangé sous `cahiers/{profId}/{cahierId}/{nom}` : la
  // suppression échouait en silence et le fichier restait en ligne.
  // On supprime désormais à partir de l'URL, qui contient le chemin exact
  // (`ref(storage, url)` sait l'extraire, avec ou sans jeton).
  try {
    if (piece?.url && estUrlFirebaseStorage(piece.url)) {
      await deleteObject(storageRef(storage, piece.url));
    }
  } catch { /* ignoré */ }
  // Mise à jour Firestore
  if (piece) {
    await updateDoc(doc(db, COL_ENTREES, entreeId), {
      piecesJointes: arrayRemove(piece),
      updatedAt:     Timestamp.now(),
    });
  }
}

// ─────────────────────────────────────────────────────────────
// CAHIERS — création
// ─────────────────────────────────────────────────────────────

/**
 * Crée un cahier — signature Phase 21 : createCahier(profId, form)
 */
export async function createCahier(
  profId: string,
  form: CahierFormData
): Promise<string> {
  const now = Timestamp.now();
  const titreAuto = form.titre?.trim() || `${form.matiere} ${form.classe} ${form.anneeScolaire}`;
  // ★ Phase 68 — jeton de création (null pour un professeur Annuel ou l'admin) ;
  //   le cahier et la suppression du jeton partent dans le MÊME lot.
  const jetonId = await demanderJeton({ type: 'cahier', matiere: form.matiere });
  const ref = doc(collection(db, COL_CAHIERS));
  const lot = writeBatch(db);
  lot.set(ref, {
    profId,
    titre:                titreAuto,
    matiere:              form.matiere,
    classe:               form.classe,
    anneeScolaire:        form.anneeScolaire,
    description:          form.description || '',
    couleur:              form.couleur,
    nombreSeancesPrevu:   form.nombreSeancesPrevu,
    nombreSeancesRealise: 0,
    isArchived:           false,
    // Phase 22
    groupeIds:            form.groupeIds  ?? [],
    groupeNoms:           form.groupeNoms ?? [],
    isPartage:            form.isPartage  ?? false,
    // Phase 31 — était saisi dans le formulaire mais non écrit à la création
    seancesParJour:       form.seancesParJour ?? 1,
    // Phase 46 — Organisateur (valeurs neutres si non renseignées)
    etablissementId:      form.etablissementId  ?? null,
    etablissementNom:     form.etablissementNom ?? '',
    division:             (form.division ?? '').trim(),
    etiquettes:           form.etiquettes ?? [],
    createdAt: now,
    updatedAt: now,
  });
  consommerJeton(lot, jetonId);
  await lot.commit();
  return ref.id;
}

// ─────────────────────────────────────────────────────────────
// CAHIERS — mise à jour
// ─────────────────────────────────────────────────────────────

/**
 * Met à jour un cahier — accepte CahierFormData ou champs partiels.
 */
export async function updateCahier(
  cahierId: string,
  data: CahierFormData | Partial<Omit<CahierTextes, 'id' | 'createdAt'>>
): Promise<void> {
  const payload: Record<string, unknown> = { ...data };
  // Recalcule le titre si CahierFormData avec titre vide
  if ('matiere' in data && 'classe' in data && !('id' in data)) {
    const f = data as CahierFormData;
    if (!f.titre?.trim()) {
      payload.titre = `${f.matiere} ${f.classe} ${f.anneeScolaire}`;
    }
  }

  // Phase 47 — si la visibilité élèves change, les séances doivent suivre
  const partageDemande = typeof payload.isPartage === 'boolean' ? payload.isPartage : undefined;
  let avant: { isPartage: boolean; profId: string } | null = null;
  if (partageDemande !== undefined) {
    const snap = await getDoc(doc(db, COL_CAHIERS, cahierId));
    if (snap.exists()) {
      avant = { isPartage: snap.data().isPartage === true, profId: String(snap.data().profId ?? '') };
    }
  }

  await updateDoc(doc(db, COL_CAHIERS, cahierId), {
    ...payload,
    updatedAt: Timestamp.now(),
  });

  if (partageDemande !== undefined && avant && avant.isPartage !== partageDemande) {
    await synchroniserVisibiliteEntrees(cahierId, avant.profId, partageDemande);
  }
}

// ─────────────────────────────────────────────────────────────
// PHASE 47 — VISIBILITÉ DES SÉANCES POUR LES ÉLÈVES
// ─────────────────────────────────────────────────────────────
// Chaque séance porte `visibleEleves` (copie de cahier.isPartage).
// La règle Firestore n'autorise un élève à lire une séance QUE si
// ce champ vaut true — vérifiable directement, sans lire le cahier.
// ─────────────────────────────────────────────────────────────

/** Le cahier est-il partagé avec les élèves ? (false si illisible) */
async function cahierEstPartage(cahierId: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, COL_CAHIERS, cahierId));
    return snap.exists() && snap.data().isPartage === true;
  } catch {
    return false;
  }
}

/**
 * Aligne `visibleEleves` de toutes les séances d'un cahier.
 * Seules les séances à corriger sont écrites (lots de 450).
 */
export async function synchroniserVisibiliteEntrees(
  cahierId: string,
  profId: string,
  visible: boolean
): Promise<number> {
  const snap = await getDocs(query(
    collection(db, COL_ENTREES),
    where('cahierId', '==', cahierId),
    where('profId', '==', profId)
  ));
  const aCorriger = snap.docs.filter(d => d.data().visibleEleves !== visible);
  for (let i = 0; i < aCorriger.length; i += 450) {
    const batch = writeBatch(db);
    aCorriger.slice(i, i + 450).forEach(d => batch.update(d.ref, { visibleEleves: visible }));
    await batch.commit();
  }
  return aCorriger.length;
}

/**
 * Supprime un cahier.
 */
export async function deleteCahier(cahierId: string): Promise<void> {
  await deleteDoc(doc(db, COL_CAHIERS, cahierId));
}

/**
 * Archive / désarchive un cahier (Phase 21).
 */
export async function toggleArchiveCahier(
  cahierId: string,
  isArchived: boolean
): Promise<void> {
  await updateDoc(doc(db, COL_CAHIERS, cahierId), {
    isArchived,
    updatedAt: Timestamp.now(),
  });
}

// ─────────────────────────────────────────────────────────────
// PHASE 22 — LIAISON GROUPES
// ─────────────────────────────────────────────────────────────

export async function lierCahierAuxGroupes(
  cahierId: string,
  groupeIds: string[],
  groupeNoms: string[]
): Promise<void> {
  await updateDoc(doc(db, COL_CAHIERS, cahierId), {
    groupeIds:  arrayUnion(...groupeIds),
    groupeNoms: arrayUnion(...groupeNoms),
    updatedAt:  Timestamp.now(),
  });
}

export async function delierGroupeDuCahier(
  cahierId: string,
  groupeId: string,
  groupeNom: string
): Promise<void> {
  await updateDoc(doc(db, COL_CAHIERS, cahierId), {
    groupeIds:  arrayRemove(groupeId),
    groupeNoms: arrayRemove(groupeNom),
    updatedAt:  Timestamp.now(),
  });
}

export async function setPartage(cahierId: string, isPartage: boolean): Promise<void> {
  // Phase 47 — passe par updateCahier pour synchroniser les séances
  await updateCahier(cahierId, { isPartage });
}

// ─────────────────────────────────────────────────────────────
// PHASE 29 — PROGRESSION ET RUBRIQUES
// ─────────────────────────────────────────────────────────────

export const COULEURS_RUBRIQUES: string[] = [
  '#2563eb', '#16a34a', '#d97706', '#dc2626',
  '#7c3aed', '#0891b2', '#db2777', '#65a30d',
];

export interface ProgressionItem {
  rubriqueId: string | null;
  rubriqueNom: string;
  couleur: string;
  total: number;
  realise: number;
  planifie: number;
  annule: number;
  /** Nombre de séances prévues pour ce module (si défini par le prof) */
  seancesPrevu?: number;
  pourcentage: number;
}

export interface ProgressionCahier {
  global: ProgressionItem;
  parRubrique: ProgressionItem[];
}

/** Normalise un libellé pour comparaison (casse, accents, espaces). */
export function normaliserLibelleRubrique(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/**
 * Associe une entrée à une rubrique du cahier :
 * 1) rubriqueId valide (Phase 29)
 * 2) sinon champ texte `rubrique` (référentiel admin / legacy) dont le libellé
 *    correspond au nom d'un module du cahier (même comportement que la progression).
 */
export function resoudreRubriqueIdPourEntree(
  entree: Pick<EntreeCahier, 'rubriqueId' | 'rubrique'>,
  rubriques: RubriqueCahier[]
): string | null {
  if (!rubriques.length) {
    const id = entree.rubriqueId?.trim();
    return id || null;
  }
  const ids = new Set(rubriques.map(r => r.id));
  const rid = entree.rubriqueId?.trim();
  if (rid && ids.has(rid)) return rid;

  const label = (entree.rubrique ?? '').trim();
  if (label) {
    const n = normaliserLibelleRubrique(label);
    const r = rubriques.find(x => normaliserLibelleRubrique(x.nom) === n);
    if (r) return r.id;
  }

  return null;
}

export function calculerProgression(
  entrees: EntreeCahier[],
  rubriques: RubriqueCahier[]
): ProgressionCahier {
  const map = new Map<string | null, ProgressionItem>();

  rubriques.forEach((r, idx) => {
    const seancesPrevu = getNombreSeancesEffectif(r);
    map.set(r.id, {
      rubriqueId: r.id,
      rubriqueNom: r.nom,
      couleur: r.couleur ?? COULEURS_RUBRIQUES[idx % COULEURS_RUBRIQUES.length],
      total: 0,
      realise: 0,
      planifie: 0,
      annule: 0,
      seancesPrevu: seancesPrevu > 0 ? seancesPrevu : undefined,
      pourcentage: 0,
    });
  });

  map.set(null, {
    rubriqueId: null,
    rubriqueNom: 'Sans rubrique',
    couleur: '#64748b',
    total: 0,
    realise: 0,
    planifie: 0,
    annule: 0,
    seancesPrevu: undefined,
    pourcentage: 0,
  });

  entrees.forEach(e => {
    const resolved = resoudreRubriqueIdPourEntree(e, rubriques);
    const key = resolved && map.has(resolved) ? resolved : null;
    const item = map.get(key)!;
    item.total++;
    if (e.statut === 'realise') item.realise++;
    else if (e.statut === 'planifie') item.planifie++;
    else if (e.statut === 'annule') item.annule++;
  });

  map.forEach(item => {
    const r = item.rubriqueId ? rubriques.find(x => x.id === item.rubriqueId) : null;
    const seancesPrevu = r ? getNombreSeancesEffectif(r) : 0;
    if (seancesPrevu > 0) {
      item.seancesPrevu = seancesPrevu;
      item.pourcentage = Math.min(100, (item.realise / seancesPrevu) * 100);
    } else {
      const base = item.realise + item.planifie;
      item.pourcentage = base > 0 ? (item.realise / base) * 100 : 0;
    }
  });

  const allItems = [...map.values()];
  const totalRealise = allItems.reduce((s, i) => s + i.realise, 0);
  const totalPlanifie = allItems.reduce((s, i) => s + i.planifie, 0);
  const totalAnnule = allItems.reduce((s, i) => s + i.annule, 0);

  const totalPrevues = rubriques.length > 0 && rubriques.every(r => getNombreSeancesEffectif(r) > 0)
    ? rubriques.reduce((s, r) => s + getNombreSeancesEffectif(r), 0)
    : undefined;

  const baseGlobal = totalPrevues ?? (totalRealise + totalPlanifie);
  const pctGlobal = baseGlobal > 0
    ? Math.min(100, (totalRealise / baseGlobal) * 100)
    : 0;

  const global: ProgressionItem = {
    rubriqueId: null,
    rubriqueNom: 'Global',
    couleur: '#2563eb',
    total: totalRealise + totalPlanifie + totalAnnule,
    realise: totalRealise,
    planifie: totalPlanifie,
    annule: totalAnnule,
    seancesPrevu: totalPrevues,
    pourcentage: pctGlobal,
  };

  const parRubrique = [...map.values()]
    .filter(item => item.rubriqueId !== null || item.total > 0)
    .sort((a, b) => {
      if (a.rubriqueId === null) return 1;
      if (b.rubriqueId === null) return -1;
      const ia = rubriques.findIndex(r => r.id === a.rubriqueId);
      const ib = rubriques.findIndex(r => r.id === b.rubriqueId);
      return ia - ib;
    });

  return { global, parRubrique };
}

/**
 * Retourne le nombre effectif de séances pour une rubrique :
 * — nombreSeancesPrevu si renseigné et > 0
 * — sinon le nombre de titres non-vides
 * — sinon 0
 */
export function getNombreSeancesEffectif(r: RubriqueCahier): number {
  const manuel = r.nombreSeancesPrevu ?? r.seancesPrevues ?? 0;
  const nbTitres = (r.titres ?? []).length;
  return manuel > 0 ? manuel : nbTitres;
}

export async function ajouterRubrique(
  cahierId: string,
  rubriquesActuelles: RubriqueCahier[],
  nom: string,
  couleur?: string,
  nombreSeancesPrevu?: number,
  titres?: import('../types/cahierTextes.types').TitreRubrique[]
): Promise<RubriqueCahier[]> {
  const nouvelleRubrique: RubriqueCahier = {
    id: Date.now().toString(),
    nom: nom.trim(),
    ordre: rubriquesActuelles.length,
    couleur: couleur ?? COULEURS_RUBRIQUES[rubriquesActuelles.length % COULEURS_RUBRIQUES.length],
    ...(titres && titres.length > 0 && { titres }),
  };
  // Auto-sync : si pas de nb manuel, utiliser le nb de titres
  const nbTitres = (titres ?? []).length;
  const effectif = (nombreSeancesPrevu != null && nombreSeancesPrevu > 0)
    ? Math.max(nombreSeancesPrevu, nbTitres)
    : (nbTitres > 0 ? nbTitres : undefined);
  if (effectif != null && effectif > 0) {
    nouvelleRubrique.nombreSeancesPrevu = effectif;
  }
  const nouvelleListe = [...rubriquesActuelles, nouvelleRubrique];
  await updateCahier(cahierId, { rubriques: nouvelleListe });
  return nouvelleListe;
}

export async function modifierRubrique(
  cahierId: string,
  rubriquesActuelles: RubriqueCahier[],
  rubriqueId: string,
  modifications: Partial<Pick<RubriqueCahier, 'nom' | 'couleur' | 'nombreSeancesPrevu' | 'titres'>>
): Promise<RubriqueCahier[]> {
  // ──────────────────────────────────────────────────────────────
  // FIX : Firestore rejette toute valeur `undefined` à l'intérieur
  // d'un tableau (ici `rubriques`). Si l'appelant envoie
  // `{ titres: undefined }` ou `{ nombreSeancesPrevu: undefined }`,
  // un spread `{ ...r, ...modifications }` fait passer ces undefined
  // dans le document et fait échouer updateDoc() (« Unsupported
  // field value: undefined ») → l'UI affiche « Erreur lors de la
  // sauvegarde ». On nettoie donc les clés explicitement undefined
  // avant le merge : l'intention d'un appelant qui passe `undefined`
  // est « ne touche pas à ce champ », jamais « écrase par undefined ».
  // ──────────────────────────────────────────────────────────────
  const modifPropre: Partial<RubriqueCahier> = {};
  for (const [k, v] of Object.entries(modifications)) {
    if (v !== undefined) {
      (modifPropre as Record<string, unknown>)[k] = v;
    }
  }

  const nouvelleListe = rubriquesActuelles.map(r => {
    if (r.id !== rubriqueId) return r;
    const merged = { ...r, ...modifPropre };
    // Auto-sync : harmoniser nombreSeancesPrevu avec les titres
    const nbTitres = (merged.titres ?? []).length;
    const manuel = merged.nombreSeancesPrevu ?? 0;
    if (nbTitres > 0 && manuel < nbTitres) {
      merged.nombreSeancesPrevu = nbTitres;
    } else if (manuel === 0 && nbTitres > 0) {
      merged.nombreSeancesPrevu = nbTitres;
    }
    // Sécurité : si aucun nbSeancesPrevu n'est défini et aucun titre,
    // on supprime la clé plutôt que de persister `undefined` (qui
    // serait également refusé par Firestore à l'intérieur du tableau).
    if (merged.nombreSeancesPrevu === undefined) {
      delete (merged as Partial<RubriqueCahier>).nombreSeancesPrevu;
    }
    if (merged.titres === undefined) {
      delete (merged as Partial<RubriqueCahier>).titres;
    }
    return merged;
  });
  await updateCahier(cahierId, { rubriques: nouvelleListe });
  return nouvelleListe;
}

export async function supprimerRubrique(
  cahierId: string,
  rubriquesActuelles: RubriqueCahier[],
  rubriqueId: string
): Promise<RubriqueCahier[]> {
  const nouvelleListe = rubriquesActuelles
    .filter(r => r.id !== rubriqueId)
    .map((r, idx) => ({ ...r, ordre: idx }));
  await updateCahier(cahierId, { rubriques: nouvelleListe });
  return nouvelleListe;
}

export async function reordonnerRubriques(
  cahierId: string,
  nouvelleListe: RubriqueCahier[]
): Promise<void> {
  const listeReindexee = nouvelleListe.map((r, idx) => ({ ...r, ordre: idx }));
  await updateCahier(cahierId, { rubriques: listeReindexee });
}

// ─────────────────────────────────────────────────────────────
// PHASE 53 — COPIE DE RUBRIQUES VERS D'AUTRES CAHIERS
// ─────────────────────────────────────────────────────────────
// Cas d'usage : un même prof tient plusieurs classes de même
// niveau (4ème A, 4ème B…). Il saisit ses rubriques une seule
// fois puis les recopie dans les autres cahiers.
//
// Garanties « sans perturber l'existant » :
//  • Le cahier SOURCE n'est jamais écrit (lecture seule).
//  • Dans le cahier CIBLE, on AJOUTE à la fin : les rubriques
//    déjà présentes ne sont ni modifiées, ni réordonnées, ni
//    supprimées. Les séances (entrees_cahier) ne sont pas touchées.
//  • Chaque copie reçoit de NOUVEAUX identifiants (rubrique +
//    titres) : aucun lien caché entre les deux cahiers, modifier
//    l'un n'affecte jamais l'autre.
//  • Écriture en TRANSACTION par cahier cible : on relit le cahier
//    au moment d'écrire, donc une modification faite entre-temps
//    (autre onglet, autre appareil) n'est pas écrasée.
//  • Aucune valeur `undefined` n'est écrite dans le tableau
//    (Firestore la refuse — cf. FIX de modifierRubrique).
// ─────────────────────────────────────────────────────────────

/** Que faire si le cahier cible possède déjà une rubrique du même nom ? */
export type ModeConflitRubrique = 'ignorer' | 'dupliquer';

export interface OptionsCopieRubriques {
  /** 'ignorer' (défaut) : ne copie pas la rubrique en double.
   *  'dupliquer' : la copie sous le nom « Nom (copie) ». */
  conflit?: ModeConflitRubrique;
  /** false (défaut) : les titres repartent à « Non commencé »,
   *  car l'avancement est propre à chaque classe. */
  conserverStatuts?: boolean;
}

export interface ResultatCopieCahier {
  cahierId: string;
  titre: string;
  /** Nombre de rubriques effectivement ajoutées */
  copiees: number;
  /** Noms des rubriques non copiées (déjà présentes) */
  ignorees: string[];
  /** Message d'erreur si ce cahier n'a pas pu être mis à jour */
  erreur?: string;
}

/** Identifiant court, unique même pour des appels dans la même milliseconde */
function nouvelIdCopie(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** « Nom (copie) », puis « Nom (copie 2) »… jusqu'à trouver un nom libre */
function nomCopieDisponible(nom: string, nomsPris: Set<string>): string {
  let candidat = `${nom} (copie)`;
  let n = 2;
  while (nomsPris.has(normaliserLibelleRubrique(candidat))) {
    candidat = `${nom} (copie ${n})`;
    n += 1;
  }
  return candidat;
}

/** Clone « propre » d'une rubrique : nouveaux IDs, aucune clé undefined */
function clonerRubrique(
  src: RubriqueCahier,
  ordre: number,
  nom: string,
  conserverStatuts: boolean,
): RubriqueCahier {
  const copie: RubriqueCahier = { id: nouvelIdCopie(), nom, ordre };
  if (src.couleur) copie.couleur = src.couleur;
  // On unifie l'alias historique `seancesPrevues` dans le champ officiel
  const nbPrevu = src.nombreSeancesPrevu ?? src.seancesPrevues;
  if (typeof nbPrevu === 'number' && nbPrevu > 0) copie.nombreSeancesPrevu = nbPrevu;
  const titres = [...(src.titres ?? [])].sort((a, b) => a.ordre - b.ordre);
  if (titres.length > 0) {
    copie.titres = titres.map((t, idx) => ({
      id: nouvelIdCopie(),
      nom: t.nom,
      ordre: idx,
      statut: conserverStatuts ? t.statut : 'non_commence',
    }));
  }
  return copie;
}

/**
 * Copie une sélection de rubriques vers un ou plusieurs cahiers
 * appartenant au même professeur. Chaque cahier cible est traité
 * indépendamment : l'échec de l'un n'empêche pas les autres.
 */
export async function copierRubriquesVersCahiers(
  rubriquesSource: RubriqueCahier[],
  cahierCibleIds: string[],
  profId: string,
  options: OptionsCopieRubriques = {},
): Promise<ResultatCopieCahier[]> {
  const conflit = options.conflit ?? 'ignorer';
  const conserverStatuts = options.conserverStatuts === true;
  // On respecte l'ordre d'affichage du cahier source
  const sources = [...rubriquesSource].sort((a, b) => a.ordre - b.ordre);
  const resultats: ResultatCopieCahier[] = [];

  for (const cibleId of [...new Set(cahierCibleIds)]) {
    try {
      const res = await runTransaction(db, async (tx) => {
        const ref = doc(db, COL_CAHIERS, cibleId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Cahier introuvable.');
        const data = snap.data();
        // Garde-fou applicatif (la règle Firestore le vérifie aussi)
        if (data.profId !== profId) throw new Error("Ce cahier ne vous appartient pas.");

        const existantes: RubriqueCahier[] = Array.isArray(data.rubriques) ? data.rubriques : [];
        const nomsPris = new Set(existantes.map(r => normaliserLibelleRubrique(r.nom)));
        const ajouts: RubriqueCahier[] = [];
        const ignorees: string[] = [];

        for (const src of sources) {
          const nomSrc = src.nom.trim();
          let nomFinal = nomSrc;
          if (nomsPris.has(normaliserLibelleRubrique(nomSrc))) {
            if (conflit === 'ignorer') { ignorees.push(nomSrc); continue; }
            nomFinal = nomCopieDisponible(nomSrc, nomsPris);
          }
          nomsPris.add(normaliserLibelleRubrique(nomFinal));
          // Les copies se placent APRÈS les rubriques existantes
          ajouts.push(clonerRubrique(src, existantes.length + ajouts.length, nomFinal, conserverStatuts));
        }

        if (ajouts.length > 0) {
          // Seuls `rubriques` et `updatedAt` sont écrits : le reste du cahier est intact
          tx.update(ref, { rubriques: [...existantes, ...ajouts], updatedAt: Timestamp.now() });
        }
        return { cahierId: cibleId, titre: String(data.titre ?? ''), copiees: ajouts.length, ignorees };
      });
      resultats.push(res);
    } catch (err) {
      console.error('[copierRubriquesVersCahiers] Échec pour', cibleId, err);
      resultats.push({
        cahierId: cibleId, titre: '', copiees: 0, ignorees: [],
        erreur: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return resultats;
}

// ─────────────────────────────────────────────────────────────
// PHASE 22 — VUE ÉLÈVE
// ─────────────────────────────────────────────────────────────

export async function getCahiersPartagesForEleve(
  groupeIds: string[]
): Promise<CahierTextes[]> {
  if (groupeIds.length === 0) return [];
  const q = query(
    collection(db, COL_CAHIERS),
    where('isPartage', '==', true),
    where('groupeIds', 'array-contains-any', groupeIds.slice(0, 10)),
    orderBy('updatedAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as CahierTextes));
}

export async function getCahierPartageById(
  cahierId: string
): Promise<CahierTextes | null> {
  const snap = await getDoc(doc(db, COL_CAHIERS, cahierId));
  if (!snap.exists()) return null;
  const data = snap.data() as Omit<CahierTextes, 'id'>;
  if (!data.isPartage) return null;
  return { id: snap.id, ...data };
}

// ─────────────────────────────────────────────────────────────
// PHASE 22 — CAHIERS PAR GROUPE
// ─────────────────────────────────────────────────────────────

/**
 * Retourne tous les cahiers liés à un groupe classe.
 * La query combine profId + groupeIds pour que Firestore puisse garantir
 * que chaque document satisfait la règle resource.data.profId == request.auth.uid.
 * Index composite requis : profId ASC, groupeIds ARRAY, updatedAt DESC
 */
export async function getCahiersForGroupe(
  groupeId: string,
  profId: string
): Promise<CahierTextes[]> {
  const q = query(
    collection(db, COL_CAHIERS),
    where('profId', '==', profId),
    where('groupeIds', 'array-contains', groupeId),
    orderBy('updatedAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as CahierTextes));
}

// ─────────────────────────────────────────────────────────────
// GROUPES DU PROF
// ─────────────────────────────────────────────────────────────

export async function getGroupesProf(profId: string): Promise<GroupeProf[]> {
  const q = query(
    collection(db, COL_GROUPES),
    where('profId', '==', profId),
    orderBy('nom', 'asc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as GroupeProf));
}

// ─────────────────────────────────────────────────────────────
// EBOOKS
// ─────────────────────────────────────────────────────────────

export async function getEbooksApercu(): Promise<EbookApercu[]> {
  const snap = await getDocs(collection(db, COL_EBOOKS));
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as EbookApercu));
}

// ─────────────────────────────────────────────────────────────
// ENTRÉES — CRUD
// ─────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────
// PHASE 47 — Lectures CÔTÉ PROFESSEUR
//   `profId` = propriétaire du CAHIER (cahier.profId), pas forcément
//   l'utilisateur connecté (un admin consulte le cahier d'un autre).
//   Le filtre where('profId') permet à Firestore de PROUVER que la
//   requête respecte la règle « resource.data.profId == uid ».
//   Index composites : (cahierId, profId, ordre) et (cahierId, profId, date).
// ─────────────────────────────────────────────────────────────

export async function getEntreesCahier(cahierId: string, profId: string): Promise<EntreeCahier[]> {
  const q = query(
    collection(db, COL_ENTREES),
    where('cahierId', '==', cahierId),
    where('profId', '==', profId),
    orderBy('ordre', 'asc')
  );
  const [snap, notes] = await Promise.all([getDocs(q), lireNotesPriveesCahier(cahierId, profId)]);
  return fusionnerNotesPrivees(snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier)), notes);
}

/**
 * Abonnement temps réel aux entrées d'un cahier.
 * Évite les incohérences de cache (IndexedDB) entre la liste des cahiers
 * et la page détail — garantit que les séances s'affichent correctement.
 * Phase 47 : deux abonnements (séances + notes privées) fusionnés.
 */
export function subscribeToEntreesCahier(
  cahierId: string,
  profId: string,
  onData: (entrees: EntreeCahier[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, COL_ENTREES),
    where('cahierId', '==', cahierId),
    where('profId', '==', profId),
    orderBy('ordre', 'asc')
  );
  // Derniers états reçus : on réémet la fusion à chaque changement
  let entrees: EntreeCahier[] | null = null;
  let notes = new Map<string, string>();
  const emettre = () => { if (entrees) onData(fusionnerNotesPrivees(entrees, notes)); };

  const unsubEntrees = onSnapshot(
    q,
    (snap) => {
      entrees = snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier));
      emettre();
    },
    onError
  );
  const unsubNotes = subscribeNotesPriveesCahier(cahierId, profId, (n) => { notes = n; emettre(); });

  return () => { unsubEntrees(); unsubNotes(); };
}

/**
 * Entrées d'un mois donné — Phase 21 (CahierCalendar)
 */
export const getEntreesByMois = async (
  cahierId: string,
  profId: string, // Phase 47 — propriétaire du cahier
  annee: number,
  mois: number  // 0-indexed
): Promise<EntreeCahier[]> => {
  const debut = Timestamp.fromDate(new Date(annee, mois, 1));
  const fin   = Timestamp.fromDate(new Date(annee, mois + 1, 0, 23, 59, 59));
  const q = query(
    collection(db, COL_ENTREES),
    where('cahierId', '==', cahierId),
    where('profId', '==', profId),
    where('date', '>=', debut),
    where('date', '<=', fin),
    orderBy('date', 'asc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier));
};

/**
 * Phase 52 — Entrées d'un cahier sur une période quelconque (ex. une semaine).
 * Même forme de requête que getEntreesByMois → réutilise l'index existant
 * (cahierId ASC, profId ASC, date ASC). Utilisé par le bandeau « Aujourd'hui ».
 */
export const getEntreesCahierPeriode = async (
  cahierId: string,
  profId: string, // propriétaire du cahier (règles Firestore Phase 47)
  debut: Date,
  fin: Date
): Promise<EntreeCahier[]> => {
  const q = query(
    collection(db, COL_ENTREES),
    where('cahierId', '==', cahierId),
    where('profId', '==', profId),
    where('date', '>=', Timestamp.fromDate(debut)),
    where('date', '<=', Timestamp.fromDate(fin)),
    orderBy('date', 'asc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier));
};

/**
 * Entrées marquées évaluation — Phase 21 (SignetFilter)
 */
export const getEntreesMarqueesEvaluation = async (
  profId: string,
  cahierId?: string
): Promise<EntreeCahier[]> => {
  const constraints: Parameters<typeof query>[1][] = [
    where('profId', '==', profId),
    where('isMarqueEvaluation', '==', true),
    orderBy('date', 'desc'),
  ];
  if (cahierId) {
    constraints.unshift(where('cahierId', '==', cahierId));
  }
  const q = query(collection(db, COL_ENTREES), ...constraints);
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier));
};

/**
 * Abonnement temps réel aux entrées marquées évaluation.
 * Les signets se mettent à jour automatiquement (ajout/retrait/modification).
 */
export function subscribeToEntreesMarqueesEvaluation(
  profId: string,
  cahierId: string | undefined,
  onData: (entrees: EntreeCahier[]) => void,
  onError?: (err: Error) => void
): () => void {
  const constraints: Parameters<typeof query>[1][] = [
    where('profId', '==', profId),
    where('isMarqueEvaluation', '==', true),
    orderBy('date', 'desc'),
  ];
  if (cahierId) {
    constraints.unshift(where('cahierId', '==', cahierId));
  }
  const q = query(collection(db, COL_ENTREES), ...constraints);

  const unsub = onSnapshot(
    q,
    (snap) => {
      const entrees = snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier));
      onData(entrees);
    },
    (err) => {
      console.error('Erreur abonnement signets:', err);
      onError?.(err);
    }
  );

  return () => unsub();
}

/**
 * Statistiques d'un cahier — Phase 21 (CahierStats)
 */
export const getStatsCahier = async (cahierId: string, profId: string): Promise<StatsCahier> => {
  // Phase 47 — filtre profId (2 égalités → aucun index composite)
  const snap = await getDocs(
    query(
      collection(db, COL_ENTREES),
      where('cahierId', '==', cahierId),
      where('profId', '==', profId)
    )
  );
  const entrees = snap.docs.map(d => d.data() as EntreeCahier);
  const total = entrees.length;
  const parStatut = { realise: 0, planifie: 0, annule: 0, reporte: 0 };
  const parType: Partial<Record<TypeContenu, number>> = {};

  for (const e of entrees) {
    const s = e.statut as StatutSeance;
    if (s in parStatut) parStatut[s as keyof typeof parStatut]++;
    if (e.typeContenu) {
      parType[e.typeContenu] = (parType[e.typeContenu] ?? 0) + 1;
    }
  }

  return {
    total,
    ...parStatut,
    parType,
    tauxRealisation: total > 0 ? Math.round((parStatut.realise / total) * 100) : 0,
  };
};

/**
 * Entrées réalisées uniquement — Phase 22 (vue élève)
 */
export async function getEntreesRealisees(cahierId: string): Promise<EntreeCahier[]> {
  // Phase 47 — VUE ÉLÈVE : le filtre visibleEleves == true permet à
  // Firestore de prouver que chaque résultat est autorisé.
  // Index composite : (cahierId, statut, visibleEleves, date DESC)
  const q = query(
    collection(db, COL_ENTREES),
    where('cahierId', '==', cahierId),
    where('statut', '==', 'realise'),
    where('visibleEleves', '==', true),
    orderBy('date', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier));
}

/**
 * Leçons marquées « signet d'évaluation » d'un cahier — VUE ÉLÈVE.
 *
 * Renvoie toutes les entrées du cahier dont `isMarqueEvaluation === true`,
 * indépendamment du statut (une évaluation peut porter sur une séance déjà
 * réalisée comme sur une séance planifiée). Permet d'afficher aux élèves
 * la liste des leçons à réviser avec la date d'évaluation prévue.
 *
 * Robustesse :
 *  - Deux filtres d'égalité sans `orderBy` → pas d'index composite requis.
 *  - En cas d'échec (règles Firestore restreignant la lecture aux séances
 *    réalisées, ou autre), on retombe proprement sur les séances réalisées
 *    déjà lisibles par l'élève et on filtre les signets côté client.
 */
export async function getEntreesEvaluationCahier(cahierId: string): Promise<EntreeCahier[]> {
  try {
    const q = query(
      collection(db, COL_ENTREES),
      where('cahierId', '==', cahierId),
      where('isMarqueEvaluation', '==', true),
      where('visibleEleves', '==', true), // Phase 47 — vue élève
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as EntreeCahier));
  } catch (err) {
    console.warn('getEntreesEvaluationCahier — repli sur séances réalisées :', err);
    const realisees = await getEntreesRealisees(cahierId);
    return realisees.filter((e) => e.isMarqueEvaluation);
  }
}

export async function createEntree(
  cahierId: string,
  profId: string,
  form: import('../types/cahierTextes.types').EntreeFormData
): Promise<string>;
export async function createEntree(
  data: Omit<EntreeCahier, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string>;
export async function createEntree(
  cahierIdOrData: string | Omit<EntreeCahier, 'id' | 'createdAt' | 'updatedAt'>,
  profId?: string,
  form?: import('../types/cahierTextes.types').EntreeFormData
): Promise<string> {
  const now = Timestamp.now();
  let payload: Record<string, unknown>;

  if (typeof cahierIdOrData === 'string') {
    // Signature Phase 21 : createEntree(cahierId, profId, form)
    const f = form!;
    payload = {
      cahierId:             cahierIdOrData,
      profId:               profId!,
      date:                 Timestamp.fromDate(new Date(f.date)),
      heureDebut:           f.heureDebut || '',
      heureFin:             f.heureFin || '',
      chapitre:             f.chapitre,
      typeContenu:          f.typeContenu,
      // Phase 66 — copie du libellé du type (null si non fournie : affichage par le catalogue)
      typeInfo:             f.typeInfo ?? null,
      contenu:              f.contenu,
      objectifs:            f.objectifs || '',
      competences:          f.competences || [],
      rubrique:             f.rubrique || '',
      statut:               f.statut,
      motifAnnulation:      f.motifAnnulation || '',
      dateReport:           f.dateReport ? Timestamp.fromDate(new Date(f.dateReport)) : null,
      // Heure de report (string "HH:mm") — persistée comme heureDebut/heureFin
      heureReport:          f.heureReport || '',
      notesPrivees:         f.notesPrivees || '',
      isMarqueEvaluation:   Boolean(f.isMarqueEvaluation),
      typeEvaluation:       f.typeEvaluation || null,
      dateEvaluationPrevue: f.dateEvaluationPrevue
        ? Timestamp.fromDate(new Date(f.dateEvaluationPrevue))
        : null,
      statutEvaluation:     f.statutEvaluation,
      ordre:                Date.now(),
      piecesJointes:        [],
      liens:                [],
      ebooksLies:           [],
      contenuIA:            [],
      // Phase 34 — Exercices liés à la leçon (optionnels, persistés en clair)
      exerciceJour:         f.exerciceJour || '',
      exerciceDomicile:     f.exerciceDomicile || '',
      // Phase 35 — Échéance (date + heure) de l'exercice à domicile (null si aucune)
      echeanceDomicile:     f.echeanceDomicile && f.echeanceDomicile.date ? f.echeanceDomicile : null,
    };
  } else {
    // Signature Phase 22 : createEntree(data)
    payload = {
      liens:         [],
      ebooksLies:    [],
      piecesJointes: [],
      contenuIA:     [],
      ...cahierIdOrData,
    };
  }

  // ── Phase 47 — notes privées → document séparé ; visibilité élèves ──
  const notes = typeof payload.notesPrivees === 'string' ? payload.notesPrivees.trim() : '';
  delete payload.notesPrivees;
  const cahierIdFinal = String(payload.cahierId);
  const profIdFinal   = String(payload.profId);
  payload.visibleEleves = await cahierEstPartage(cahierIdFinal);

  const ref = await addDoc(collection(db, COL_ENTREES), {
    ...payload,
    createdAt: now,
    updatedAt: now,
  });
  if (notes) {
    await enregistrerNotePrivee(ref.id, { profId: profIdFinal, cahierId: cahierIdFinal }, notes);
  }
  return ref.id;
}

export async function updateEntree(
  entreeId: string,
  cahierIdOrData: string | Partial<Omit<EntreeCahier, 'id' | 'createdAt'>>,
  form?: import('../types/cahierTextes.types').EntreeFormData
): Promise<void> {
  let payload: Record<string, unknown>;

  if (typeof cahierIdOrData === 'string' && form) {
    // Signature Phase 21 : updateEntree(entreeId, cahierId, form)
    const f = form;
    payload = {
      date:                 Timestamp.fromDate(new Date(f.date)),
      heureDebut:           f.heureDebut || '',
      heureFin:             f.heureFin || '',
      chapitre:             f.chapitre,
      typeContenu:          f.typeContenu,
      // Phase 66 — copie du libellé du type (null si non fournie : affichage par le catalogue)
      typeInfo:             f.typeInfo ?? null,
      contenu:              f.contenu,
      objectifs:            f.objectifs || '',
      competences:          f.competences || [],
      rubrique:             f.rubrique || '',
      statut:               f.statut,
      motifAnnulation:      f.motifAnnulation || '',
      dateReport:           f.dateReport ? Timestamp.fromDate(new Date(f.dateReport)) : null,
      // Heure de report (string "HH:mm") — persistée même vide pour permettre la suppression
      heureReport:          f.heureReport || '',
      notesPrivees:         f.notesPrivees || '',
      isMarqueEvaluation:   Boolean(f.isMarqueEvaluation),
      typeEvaluation:       f.typeEvaluation || null,
      dateEvaluationPrevue: f.dateEvaluationPrevue
        ? Timestamp.fromDate(new Date(f.dateEvaluationPrevue))
        : null,
      statutEvaluation:     f.statutEvaluation,
      // Phase 34 — Exercices liés à la leçon (persistés même s'ils sont vides pour permettre la suppression)
      exerciceJour:         f.exerciceJour || '',
      exerciceDomicile:     f.exerciceDomicile || '',
      // Phase 35 — Échéance (date + heure) de l'exercice à domicile (null pour supprimer)
      echeanceDomicile:     f.echeanceDomicile && f.echeanceDomicile.date ? f.echeanceDomicile : null,
    };
  } else {
    // Signature Phase 22 : updateEntree(entreeId, data)
    payload = { ...cahierIdOrData as object };
  }

  // ── Phase 47 — les notes privées vont dans entrees_cahier_privees ──
  // Le document privé est écrit AVANT la séance : en cas d'échec, rien
  // n'est perdu (l'ancien champ reste en place).
  if ('notesPrivees' in payload) {
    const notes = String(payload.notesPrivees ?? '');
    const snap = await getDoc(doc(db, COL_ENTREES, entreeId));
    if (snap.exists()) {
      const d = snap.data();
      await enregistrerNotePrivee(entreeId, { profId: String(d.profId), cahierId: String(d.cahierId) }, notes);
    }
    payload.notesPrivees = deleteField(); // retire l'ancien champ public
  }

  await updateDoc(doc(db, COL_ENTREES, entreeId), {
    ...payload,
    updatedAt: Timestamp.now(),
  });
}

export async function deleteEntree(entreeId: string): Promise<void> {
  await deleteDoc(doc(db, COL_ENTREES, entreeId));
  await supprimerNotePrivee(entreeId); // Phase 47 (silencieux si absente)
}

// ─────────────────────────────────────────────────────────────
// PHASE 34 — DUPLICATION DE SÉANCE
// Raccourci pour mettre à jour rapidement des contenus :
// clone toutes les données d'une séance en créant un nouveau document
// avec un nouvel id Firestore, une nouvelle date et le statut "planifie"
// (pour permettre d'éditer sans écraser la séance source).
// ─────────────────────────────────────────────────────────────
export async function duplicateEntree(
  entreeSource: EntreeCahier,
  options?: { nouvelleDate?: Date; nouveauStatut?: StatutSeance }
): Promise<string> {
  const now = Timestamp.now();
  const nouvelleDate = options?.nouvelleDate ?? new Date();
  const nouveauStatut: StatutSeance = options?.nouveauStatut ?? 'planifie';

  // On ne copie PAS : id, createdAt, updatedAt, ordre (recalculés)
  // On ne copie PAS les pièces jointes (risque de doublons Storage — l'utilisateur
  // peut les rattacher manuellement si besoin).
  const clone: Record<string, unknown> = {
    cahierId:             entreeSource.cahierId,
    profId:               entreeSource.profId,
    date:                 Timestamp.fromDate(nouvelleDate),
    heureDebut:           entreeSource.heureDebut ?? '',
    heureFin:             entreeSource.heureFin ?? '',
    chapitre:             `${entreeSource.chapitre} (copie)`,
    typeContenu:          entreeSource.typeContenu,
    typeInfo:             entreeSource.typeInfo ?? null, // Phase 66
    contenu:              entreeSource.contenu ?? '',
    objectifs:            entreeSource.objectifs ?? '',
    competences:          entreeSource.competences ?? [],
    rubrique:             entreeSource.rubrique ?? '',
    statut:               nouveauStatut,
    motifAnnulation:      '',
    dateReport:           null,
    heureReport:          '',
    // Phase 47 — notes privées copiées dans le document privé (plus bas)
    visibleEleves:        typeof entreeSource.visibleEleves === 'boolean'
                            ? entreeSource.visibleEleves
                            : await cahierEstPartage(entreeSource.cahierId),
    isMarqueEvaluation:   Boolean(entreeSource.isMarqueEvaluation),
    typeEvaluation:       entreeSource.typeEvaluation ?? null,
    dateEvaluationPrevue: null,
    statutEvaluation:     entreeSource.statutEvaluation ?? 'a_evaluer',
    ordre:                Date.now(),
    piecesJointes:        [],
    liens:                entreeSource.liens ?? [],
    ebooksLies:           entreeSource.ebooksLies ?? [],
    contenuIA:            entreeSource.contenuIA ?? [],
    rubriqueId:           entreeSource.rubriqueId ?? null,
    // ★ 13/12/2026 — activités complémentaires (facultatif)
    ...(Array.isArray(entreeSource.activitesSecondaires) && entreeSource.activitesSecondaires.length > 0
      ? { activitesSecondaires: entreeSource.activitesSecondaires }
      : {}),
    // Phase 34 — exercices liés
    exerciceJour:         entreeSource.exerciceJour ?? '',
    exerciceDomicile:     entreeSource.exerciceDomicile ?? '',
    createdAt:            now,
    updatedAt:            now,
  };

  const ref = await addDoc(collection(db, COL_ENTREES), clone);
  const notes = (entreeSource.notesPrivees ?? '').trim();
  if (notes) {
    await enregistrerNotePrivee(ref.id, { profId: entreeSource.profId, cahierId: entreeSource.cahierId }, notes);
  }
  return ref.id;
}

export async function mettreAJourCompteurSeances(
  cahierId: string,
  nombreSeancesRealise: number
): Promise<void> {
  await updateDoc(doc(db, COL_CAHIERS, cahierId), {
    nombreSeancesRealise,
    updatedAt: Timestamp.now(),
  });
}

// ═══════════════════════════════════════════════════════════════
// PHASE 32 — Liaison Quiz ↔ Séance (cahier de textes)
// ═══════════════════════════════════════════════════════════════
// Maintient la cohérence bidirectionnelle :
//   (a) EntreeCahier.quizIds[] stocke "<nature>:<id>" (rendu prof)
//   (b) Quiz.seanceId + cahierId + groupeId (requête élève rapide)
// Pas de batch transactionnel (règles Firestore le refusent entre
// collections) ; on accepte un risque mineur de désync en cas de
// crash réseau entre les deux writes.
// ═══════════════════════════════════════════════════════════════

type NatureQuiz = 'classic' | 'avance';

/** Construit la clé "<nature>:<id>" stockée dans EntreeCahier.quizIds. */
function cleQuiz(nature: NatureQuiz, quizId: string): string {
  return `${nature}:${quizId}`;
}

/**
 * Rattache un quiz (Classic ou Avancé) à une séance de cahier.
 * - Met à jour le quiz : seanceId, cahierId
 * - Met à jour la séance : quizIds (arrayUnion, évite les doublons)
 *
 * ★ FIX 06/12/2026 — Le rattachement N'ÉCRASE PLUS `groupeId`.
 *   Avant : groupeId recevait le 1er groupe du cahier. Conséquences :
 *     • un quiz créé pour la classe X, rattaché à une séance d'un cahier de
 *       la classe Y, était RETIRÉ aux élèves de X ;
 *     • un quiz global devenait réservé à une seule classe ;
 *     • pour un cahier partagé à plusieurs classes, seule la 1re était visée.
 *   Désormais la visibilité « séance » passe par `cahierId` : TOUS les élèves
 *   des classes du cahier voient le quiz (listes élève par cahier, règle
 *   Firestore Phase 61 `membreDuCahier`), et la classe d'origine le garde.
 */
export async function attacherQuizASeance(params: {
  cahierId: string;
  seanceId: string;
  quizId: string;
  nature: NatureQuiz;
}): Promise<void> {
  const { cahierId, seanceId, quizId, nature } = params;

  // (a) Met à jour le quiz dans sa collection source
  const col = nature === 'classic' ? 'quizzes' : 'quizzes_v2';

  // ──────────────────────────────────────────────────────────────
  // Auto-réparation des quiz "legacy" (classic uniquement) :
  //   - Quiz IA générés avant le fix d'avril 2026 ont `auteurId`
  //     mais pas `profId` → ils n'apparaissent pas dans ProfQuizPage.
  //   - Ces mêmes quiz ont `isPremium: true` par défaut → invisibles
  //     aux élèves non-premium.
  //   - Certains n'ont pas de `status` défini.
  //
  // Au moment du rattachement à une séance, le prof exprime clairement
  // l'intention "je partage ce quiz avec ma classe". On en profite pour
  // normaliser le document sur la convention actuelle. Cela corrige
  // silencieusement les quiz hérités sans toucher ceux déjà conformes.
  // ──────────────────────────────────────────────────────────────
  const patch: Record<string, unknown> = {
    seanceId,
    cahierId,
    // groupeId volontairement inchangé (voir l'en-tête de la fonction)
    updatedAt: Timestamp.now(),
  };

  if (nature === 'classic') {
    try {
      const snap = await getDoc(doc(db, col, quizId));
      const data = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      if (data) {
        // profId : migration depuis auteurId si absent
        if (!data.profId && typeof data.auteurId === 'string') {
          patch.profId = data.auteurId;
        }
        // isPremium : quiz explicitement partagé à une classe → accès libre
        if (data.isPremium === true) {
          patch.isPremium = false;
        }
        // status : valeur par défaut publiée pour une visibilité immédiate
        if (!data.status) {
          patch.status = 'published';
        }
      }
    } catch {
      // Non bloquant : si la lecture échoue, on procède au rattachement
      // de base sans auto-réparation (comportement antérieur préservé).
    }
  }

  await updateDoc(doc(db, col, quizId), patch);

  // (b) Met à jour la séance (arrayUnion pour éviter les doublons)
  await updateDoc(doc(db, COL_ENTREES, seanceId), {
    quizIds: arrayUnion(cleQuiz(nature, quizId)),
    updatedAt: Timestamp.now(),
  });
}

/**
 * Détache un quiz d'une séance. Ne supprime PAS le quiz.
 * - Retire seanceId et cahierId (null) sur le quiz
 * - Conserve groupeId : l'élève continue de voir le quiz via sa classe
 * - Retire la clé de la liste quizIds sur la séance
 */
export async function detacherQuizDeSeance(params: {
  cahierId: string;
  seanceId: string;
  quizId: string;
  nature: NatureQuiz;
}): Promise<void> {
  const { seanceId, quizId, nature } = params;

  // (a) Dissociation côté quiz
  const col = nature === 'classic' ? 'quizzes' : 'quizzes_v2';
  await updateDoc(doc(db, col, quizId), {
    seanceId: null,
    cahierId: null,
    updatedAt: Timestamp.now(),
  });

  // (b) Retrait côté séance
  await updateDoc(doc(db, COL_ENTREES, seanceId), {
    quizIds: arrayRemove(cleQuiz(nature, quizId)),
    updatedAt: Timestamp.now(),
  });
}
