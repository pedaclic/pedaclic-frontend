// ============================================================
// PedaClic — contexteEleveService.ts
// ------------------------------------------------------------
// ★ 06/12/2026 — Source UNIQUE de vérité pour « à quels quiz de classe
// un élève a-t-il droit ? ».
//
// Un quiz est rattaché à un élève (au-delà des quiz globaux) si :
//   (a) il est lié à l'une de SES classes      → quiz.groupeId ∈ groupeIds
//   (b) il est rattaché à une séance d'un cahier de textes partagé avec
//       l'une de ses classes                    → quiz.cahierId ∈ cahierIds
//
// (b) permet à un quiz d'être visible par TOUTES les classes d'un cahier
// partagé (un cahier peut être partagé avec plusieurs classes), sans
// changer le modèle de données : c'est le même critère que la règle
// Firestore Phase 61 `membreDuCahier`, donc compatible avec les règles
// de lecture durcies (étape 3).
//
// Cache court (60 s) par uid : les listes, les lecteurs de quiz et le
// tableau de bord appellent cette fonction en même temps sans multiplier
// les requêtes. Un échec n'est jamais mis en cache.
// ============================================================

import { getGroupesEleve } from './profGroupeService';
import { getCahiersPartagesForEleve } from './cahierTextesService';

export interface ContexteEleve {
  /** Classes (groupes) où l'élève a une inscription active */
  groupeIds: string[];
  /** Cahiers de textes partagés avec au moins une de ces classes */
  cahierIds: string[];
}

const DUREE_CACHE_MS = 60 * 1000;
const cache = new Map<string, { expire: number; data: ContexteEleve }>();
const enCours = new Map<string, Promise<ContexteEleve>>();

/**
 * Classes et cahiers partagés d'un élève (avec cache court).
 * Ne lève jamais : en cas d'erreur, renvoie les éléments obtenus (ou vides).
 */
export async function getContexteEleve(uid: string): Promise<ContexteEleve> {
  const hit = cache.get(uid);
  if (hit && hit.expire > Date.now()) return hit.data;

  let p = enCours.get(uid);
  if (!p) {
    p = (async () => {
      const groupes = await getGroupesEleve(uid).catch(() => []);
      const groupeIds = groupes.map((g) => g.id);
      let cahierIds: string[] = [];
      if (groupeIds.length > 0) {
        try {
          const cahiers = await getCahiersPartagesForEleve(groupeIds);
          cahierIds = cahiers.map((c) => c.id);
        } catch {
          // Aucun cahier lisible : seuls les quiz de classe restent visibles.
        }
      }
      const data: ContexteEleve = { groupeIds, cahierIds };
      cache.set(uid, { expire: Date.now() + DUREE_CACHE_MS, data });
      return data;
    })().finally(() => enCours.delete(uid));
    enCours.set(uid, p);
  }
  return p;
}

/**
 * Le quiz est-il rattaché à l'élève par une classe ou par un cahier partagé ?
 * (Ne couvre PAS les quiz globaux : à tester séparément avec !groupeId.)
 */
export function quizRattacheAEleve(
  quiz: { groupeId?: string | null; cahierId?: string | null },
  ctx: ContexteEleve
): boolean {
  return (
    (!!quiz.groupeId && ctx.groupeIds.includes(quiz.groupeId)) ||
    (!!quiz.cahierId && ctx.cahierIds.includes(quiz.cahierId))
  );
}

/** Vide le cache (ex. après une inscription / désinscription de classe). */
export function viderCacheContexteEleve(): void {
  cache.clear();
}
