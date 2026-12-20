// ============================================================
// PedaClic — Phase 68, étape 3b : jetons de création
// ------------------------------------------------------------
// Les règles Firestore ne savent pas compter les documents. Pour les
// professeurs Basique et Mensuel, le serveur Railway compte les vrais
// documents (POST /api/limites/autoriser) et dépose un JETON À USAGE
// UNIQUE dans jetons_creation/{jetonId}, valable 10 minutes.
// Le site doit créer le document ET supprimer ce jeton dans la MÊME
// écriture groupée (writeBatch) : la règle Firestore refuse la création
// sans jeton, et le jeton ne sert qu'une fois.
//
// Professeur Annuel (y compris anciennes formules encore actives) et
// administrateur : aucun appel au serveur, écriture directe comme avant.
// ============================================================

import { doc, getDoc, type WriteBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { getNiveauProf } from '../types/premiumPlans';

const API_URL =
  import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || 'https://api.pedaclic.sn';

/** Collection des jetons (écrits par le serveur seulement) */
export const COL_JETONS = 'jetons_creation';

/** Erreur affichable telle quelle : une limite de la formule est atteinte */
export class LimiteAtteinteError extends Error {
  raison: string;
  limite: number | null;
  constructor(message: string, raison: string, limite: number | null) {
    super(message);
    this.name = 'LimiteAtteinteError';
    this.raison = raison;
    this.limite = limite;
  }
}

export type DemandeJeton =
  | { type: 'classe' | 'cahier'; matiere: string }
  | { type: 'etablissement' | 'quiz' }
  | { type: 'eleve'; groupeId: string; eleveId: string; code?: string };

// ── Niveau du professeur connecté (profil relu au plus toutes les 2 min) ──
let cacheNiveau: { uid: string; niveau: string; lu: number } | null = null;

async function niveauCompteCourant(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  if (cacheNiveau && cacheNiveau.uid === user.uid && Date.now() - cacheNiveau.lu < 120_000) {
    return cacheNiveau.niveau;
  }
  const snap = await getDoc(doc(db, 'users', user.uid));
  const u = snap.exists() ? snap.data() : {};
  // L'administrateur est traité comme « annuel » par getNiveauProf
  const niveau = u.role === 'prof' || u.role === 'admin' ? getNiveauProf(u as any) : 'autre';
  cacheNiveau = { uid: user.uid, niveau, lu: Date.now() };
  return niveau;
}

/** À appeler après un paiement ou un changement de formule */
export function oublierNiveauEnCache(): void {
  cacheNiveau = null;
}

/**
 * Demande un jeton de création au serveur, si la formule l'exige.
 * @returns l'identifiant du jeton à supprimer dans le lot, ou null (aucun jeton requis)
 * @throws LimiteAtteinteError quand la limite de la formule est atteinte
 */
export async function demanderJeton(demande: DemandeJeton): Promise<string | null> {
  // Ressources du professeur : Annuel et admin écrivent sans jeton
  if (demande.type !== 'eleve') {
    const niveau = await niveauCompteCourant();
    if (niveau === 'annuel') return null;
  }

  const user = auth.currentUser;
  if (!user) throw new Error('Session expirée : reconnectez-vous.');
  const token = await user.getIdToken();

  let reponse: Response;
  try {
    reponse = await fetch(`${API_URL}/api/limites/autoriser`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(demande),
    });
  } catch {
    // Serveur injoignable. Pour l'inscription d'un élève, on tente sans jeton :
    // la règle Firestore ne l'exige que pour une classe Basique.
    if (demande.type === 'eleve') return null;
    throw new Error('Le serveur PedaClic ne répond pas. Vérifiez votre connexion et réessayez.');
  }

  const data = await reponse.json().catch(() => ({}));
  if (reponse.status === 403 && data?.raison && data.raison !== 'role') {
    throw new LimiteAtteinteError(data.message || 'Limite de votre formule atteinte.', data.raison, data.limite ?? null);
  }
  if (!reponse.ok || data?.ok !== true) {
    throw new Error(data?.message || data?.error || `Autorisation refusée (${reponse.status}).`);
  }
  return data.jeton ? String(data.jetonId) : null;
}

/** Ajoute au lot la suppression du jeton (si un jeton a été délivré) */
export function consommerJeton(batch: WriteBatch, jetonId: string | null): void {
  if (jetonId) batch.delete(doc(db, COL_JETONS, jetonId));
}
