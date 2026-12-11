// ============================================================
// PedaClic — Phase 65 : service des jours sans cours
// ------------------------------------------------------------
// SÉCURITÉ (voir firestore.rules → jours_sans_cours_prof) :
//   • chaque requête est filtrée sur profId == uid (règle propriétaire) ;
//   • les dates et le motif sont vérifiés ici ET dans les règles ;
//   • le calendrier national vit dans `settings`, collection déjà
//     réservée en écriture aux administrateurs.
// ============================================================

import {
  collection, doc, query, where, onSnapshot, addDoc, deleteDoc, setDoc, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  CalendrierNational, JourNational, JourSansCours, JourSansCoursForm,
} from '../types/joursSansCours.types';

const COL_JOURS = 'jours_sans_cours_prof';
const refCalendrier = (annee: string) => doc(db, 'settings', `calendrier_${annee}`);

/** Format « YYYY-MM-DD » strict */
export const estCleDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// ── Calendrier national (lecture : tous ; écriture : admin) ──

export function subscribeCalendrierNational(
  annee: string,
  onData: (jours: JourNational[]) => void,
): () => void {
  return onSnapshot(
    refCalendrier(annee),
    snap => {
      const data = snap.exists() ? (snap.data() as Partial<CalendrierNational>) : undefined;
      // Ne garde que les entrées bien formées (donnée publique : on ne fait pas confiance)
      const jours = (data?.jours ?? []).filter(j =>
        j && estCleDate(j.du) && estCleDate(j.au) && j.du <= j.au && typeof j.libelle === 'string');
      onData(jours);
    },
    () => onData([]), // calendrier absent ou illisible : aucun jour exclu
  );
}

/** Enregistre le calendrier national complet d'une année (admin uniquement) */
export async function enregistrerCalendrierNational(annee: string, jours: JourNational[]): Promise<void> {
  const propres = jours
    .filter(j => estCleDate(j.du) && estCleDate(j.au) && j.du <= j.au && j.libelle.trim())
    .map(j => ({
      id: j.id, type: j.type === 'vacances' ? 'vacances' : 'ferie',
      libelle: j.libelle.trim().slice(0, 120), du: j.du, au: j.au, provisoire: !!j.provisoire,
    }))
    .sort((a, b) => a.du.localeCompare(b.du));
  await setDoc(refCalendrier(annee), { annee, jours: propres, updatedAt: serverTimestamp() });
}

// ── Jours du professeur (propriétaire seul) ──

export function subscribeJoursSansCoursProf(
  profId: string,
  onData: (jours: JourSansCours[]) => void,
): () => void {
  const q = query(collection(db, COL_JOURS), where('profId', '==', profId));
  return onSnapshot(
    q,
    snap => onData(
      snap.docs
        .map(d => ({ id: d.id, ...d.data() } as JourSansCours))
        .filter(j => estCleDate(j.du) && estCleDate(j.au))
        .sort((a, b) => b.du.localeCompare(a.du)),
    ),
    () => onData([]),
  );
}

export async function ajouterJourSansCours(profId: string, f: JourSansCoursForm): Promise<void> {
  if (!estCleDate(f.du) || !estCleDate(f.au) || f.du > f.au) throw new Error('Dates invalides');
  const donnees: Record<string, unknown> = {
    profId, du: f.du, au: f.au,
    motif: String(f.motif).slice(0, 40),
    portee: f.portee,
    createdAt: serverTimestamp(),
  };
  if (f.libelle?.trim()) donnees.libelle = f.libelle.trim().slice(0, 120);
  if (f.portee === 'etablissement') {
    if (!f.etablissementId) throw new Error('Établissement manquant');
    donnees.etablissementId = f.etablissementId;
  }
  if (f.portee === 'cahier') {
    if (!f.cahierId) throw new Error('Classe manquante');
    donnees.cahierId = f.cahierId;
  }
  await addDoc(collection(db, COL_JOURS), donnees);
}

export async function supprimerJourSansCours(jourId: string): Promise<void> {
  await deleteDoc(doc(db, COL_JOURS, jourId));
}
