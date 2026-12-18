/**
 * ============================================================================
 * PedaClic — Phase 67 : Mélange déterministe (ordre stable par élève)
 * ============================================================================
 * Pour une même GRAINE (ex. `sessionId + ':' + eleveId`), le mélange donne
 * toujours le même ordre : un rechargement de page ne change rien.
 * L'ordre calculé au démarrage est de toute façon STOCKÉ dans le document
 * participant (ordreQuestions / ordreChoix) : le stockage fait foi.
 *
 * Algorithmes : hachage cyrb53 (chaîne → graine 32 bits) + générateur
 * mulberry32, puis mélange de Fisher-Yates. Aucun usage cryptographique.
 *
 * Placement : src/utils/melangeDeterministe.ts
 * ============================================================================
 */

/** Transforme une chaîne en entier 32 bits (hachage cyrb53, partie basse). */
export function hacherGraine(texte: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

/** Générateur pseudo-aléatoire mulberry32 : renvoie une fonction → [0, 1[. */
export function creerAleatoire(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Renvoie une COPIE mélangée du tableau (Fisher-Yates).
 * @param graine chaîne (ex. "sessionId:eleveId:q7") ; absente → Math.random
 */
export function melanger<T>(tableau: readonly T[], graine?: string): T[] {
  const copie = tableau.slice();
  const aleatoire = graine !== undefined ? creerAleatoire(hacherGraine(graine)) : Math.random;
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(aleatoire() * (i + 1));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

/** Graine standard d'un élève pour une évaluation (et éventuellement une question). */
export function graineEleve(sessionId: string, eleveId: string, questionId?: string): string {
  return questionId ? `${sessionId}:${eleveId}:${questionId}` : `${sessionId}:${eleveId}`;
}
