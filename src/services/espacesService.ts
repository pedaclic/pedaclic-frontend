// ============================================================
// PedaClic — Phase 80 : Service — Espaces thématiques
// Lecture publique des espaces VISIBLES et de leurs contenus PUBLIÉS ;
// toute écriture est réservée à l'administrateur (firestore.rules).
// Aucun index composite requis : égalités seules, tri côté client.
// ============================================================

import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, query,
  serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { TOUS_SUPPORTS, type ContenuEspace, type Espace, type RubriqueEspace } from '../types/espaces.types';

const COL = 'espaces';
const refEspace = (id: string) => doc(db, COL, id);
const colContenus = (id: string) => collection(db, COL, id, 'contenus');

/** Document Firestore → Espace complet (champs absents = valeurs neutres) */
function versEspace(id: string, d: Record<string, any>): Espace {
  return {
    id,
    nom: d.nom ?? id,
    sousTitre: d.sousTitre ?? '',
    introduction: d.introduction ?? '',
    ctaLabel: d.ctaLabel || 'Découvrir',
    rubriques: Array.isArray(d.rubriques) ? d.rubriques : [],
    // Champ absent (espace créé avant ce réglage) = tous les supports
    supports: Array.isArray(d.supports) && d.supports.length > 0 ? d.supports : TOUS_SUPPORTS,
    etat: d.etat ?? 'brouillon',
    ordre: Number(d.ordre) || 0,
  };
}

function versContenu(id: string, d: Record<string, any>): ContenuEspace {
  return {
    id,
    titre: d.titre ?? '',
    rubriqueId: d.rubriqueId ?? '',
    support: d.support ?? 'texte',
    reference: d.reference ?? '',
    source: d.source ?? '',
    texteHtml: d.texteHtml ?? '',
    url: d.url ?? '',
    etat: d.etat === 'publie' ? 'publie' : 'brouillon',
    acces: 'libre',
    ordre: Number(d.ordre) || 0,
  };
}

const parOrdre = (a: { ordre: number }, b: { ordre: number }) => a.ordre - b.ordre;

// ---------- Lecture ----------

/** Espaces affichés sur le site */
export async function getEspacesVisibles(): Promise<Espace[]> {
  const snap = await getDocs(query(collection(db, COL), where('etat', '==', 'visible')));
  return snap.docs.map((d) => versEspace(d.id, d.data())).sort(parOrdre);
}

/** Tous les espaces (administrateur) */
export async function getTousEspaces(): Promise<Espace[]> {
  const snap = await getDocs(collection(db, COL));
  return snap.docs.map((d) => versEspace(d.id, d.data())).sort(parOrdre);
}

/** null si l'espace n'existe pas ou n'est pas visible du lecteur */
export async function getEspace(id: string): Promise<Espace | null> {
  try {
    const snap = await getDoc(refEspace(id));
    return snap.exists() ? versEspace(snap.id, snap.data()) : null;
  } catch (err) {
    if ((err as { code?: string })?.code === 'permission-denied') return null;
    throw err;
  }
}

/** Contenus publiés (visiteurs) ou tous les contenus (administrateur) */
export async function getContenus(espaceId: string, tous = false): Promise<ContenuEspace[]> {
  const source = tous
    ? colContenus(espaceId)
    : query(colContenus(espaceId), where('etat', '==', 'publie'), where('acces', '==', 'libre'));
  const snap = await getDocs(source);
  return snap.docs.map((d) => versContenu(d.id, d.data())).sort(parOrdre);
}

export async function getContenu(espaceId: string, contenuId: string): Promise<ContenuEspace | null> {
  try {
    const snap = await getDoc(doc(colContenus(espaceId), contenuId));
    return snap.exists() ? versContenu(snap.id, snap.data()) : null;
  } catch (err) {
    if ((err as { code?: string })?.code === 'permission-denied') return null;
    throw err;
  }
}

// ---------- Écriture (administrateur) ----------

/** Crée un espace en brouillon. Refuse une adresse déjà prise. */
export async function creerEspace(espace: Espace): Promise<void> {
  if ((await getDoc(refEspace(espace.id))).exists()) {
    throw new Error('Un espace porte déjà ce nom. Choisissez-en un autre.');
  }
  const { id, ...donnees } = espace;
  await setDoc(refEspace(id), { ...donnees, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

export async function majEspace(id: string, champs: Partial<Omit<Espace, 'id'>>): Promise<void> {
  await updateDoc(refEspace(id), { ...champs, updatedAt: serverTimestamp() });
}

/** Crée (sans id) ou met à jour un contenu */
export async function enregistrerContenu(
  espaceId: string,
  contenu: Omit<ContenuEspace, 'id'> & { id?: string },
): Promise<void> {
  const { id, ...donnees } = contenu;
  if (id) await updateDoc(doc(colContenus(espaceId), id), { ...donnees, updatedAt: serverTimestamp() });
  else await setDoc(doc(colContenus(espaceId)), { ...donnees, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

export async function supprimerContenu(espaceId: string, contenuId: string): Promise<void> {
  await deleteDoc(doc(colContenus(espaceId), contenuId));
}

/** Supprime un espace VIDE. Un espace qui contient quelque chose est refusé. */
export async function supprimerEspaceVide(id: string): Promise<void> {
  const reste = await getDocs(query(colContenus(id), limit(1)));
  if (!reste.empty) throw new Error("Cet espace n'est pas vide : déplacez ses contenus ou archivez-le.");
  await deleteDoc(refEspace(id));
}

/**
 * Déplace TOUS les contenus vers un autre espace. Les rubriques manquantes
 * y sont créées (même nom = même rubrique). Chaque contenu est copié puis
 * retiré dans la MÊME écriture groupée : il n'est jamais perdu.
 */
export async function deplacerContenus(depuis: Espace, vers: Espace): Promise<number> {
  const docs = (await getDocs(colContenus(depuis.id))).docs;
  if (docs.length === 0) return 0;

  const rubriques: RubriqueEspace[] = [...vers.rubriques];
  const correspondance = new Map<string, string>();
  const utiles = new Set(docs.map((d) => d.data().rubriqueId));
  depuis.rubriques.filter((r) => utiles.has(r.id)).forEach((r) => {
    let cible = rubriques.find((x) => x.nom.trim().toLowerCase() === r.nom.trim().toLowerCase());
    if (!cible) {
      cible = { id: nouvelIdRubrique(), nom: r.nom };
      rubriques.push(cible);
    }
    correspondance.set(r.id, cible.id);
  });
  if (rubriques.length > vers.rubriques.length) await majEspace(vers.id, { rubriques });

  // 200 contenus = 400 écritures, sous la limite de 500 par lot
  for (let i = 0; i < docs.length; i += 200) {
    const lot = writeBatch(db);
    docs.slice(i, i + 200).forEach((d) => {
      const donnees = d.data();
      lot.set(doc(colContenus(vers.id), d.id), {
        ...donnees,
        rubriqueId: correspondance.get(donnees.rubriqueId) ?? rubriques[0]?.id ?? '',
        updatedAt: serverTimestamp(),
      });
      lot.delete(d.ref);
    });
    await lot.commit();
  }
  return docs.length;
}

export const nouvelIdRubrique = (): string =>
  `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
