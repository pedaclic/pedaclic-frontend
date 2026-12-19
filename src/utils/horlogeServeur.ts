/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 3) : Horloge serveur
 * ============================================================================
 * L'élève peut avoir changé l'heure de son téléphone. Les comptes à rebours
 * utilisent donc  maintenant = Date.now() + décalage, où le décalage est :
 *   1) mesuré au chargement grâce à l'en-tête HTTP « Date » du site
 *      (précision ≈ 1 s, suffisante pour un compte à rebours) ;
 *   2) affiné au démarrage à partir de `demarreLe` (heure serveur Firestore).
 * Le VERROUILLAGE réel ne dépend pas de cette horloge : les règles Firestore
 * comparent avec request.time.
 *
 * Placement : src/utils/horlogeServeur.ts
 * ============================================================================
 */

/** Mesure le décalage (ms) entre l'heure du serveur web et celle de l'appareil. 0 si impossible. */
export async function mesurerDecalage(): Promise<number> {
  try {
    const debut = Date.now();
    const rep = await fetch(`${window.location.origin}/?horloge=${debut}`, { method: 'HEAD', cache: 'no-store' });
    const fin = Date.now();
    const entete = rep.headers.get('date');
    if (!entete) return 0;
    const serveur = new Date(entete).getTime();
    if (isNaN(serveur)) return 0;
    // L'en-tête est arrondi à la seconde : on vise le milieu de la seconde
    return serveur + 500 - (debut + fin) / 2;
  } catch {
    return 0; // hors-ligne : horloge locale (les règles restent le juge)
  }
}

/** « 01:05:09 » ou « 05:09 » à partir d'une durée en millisecondes. */
export function formaterDuree(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}
