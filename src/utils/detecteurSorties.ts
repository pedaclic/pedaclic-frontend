/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 4) : DÉTECTEUR DE SORTIES (logique pure)
 * ============================================================================
 * Transforme les signaux du navigateur en INCIDENTS, sans doublon :
 *   • un « départ » commence au premier signal (onglet caché OU perte de focus)
 *     et se termine au retour (page visible ET focus revenu) ;
 *   • blur + visibilitychange arrivent souvent ensemble : UN SEUL incident ;
 *   • absence plus courte que la tolérance (≈ 2 s) : ignorée (notification
 *     déroulée, clavier Android, clic maladroit) ;
 *   • perte de focus vers une VIDÉO intégrée (iframe YouTube) : ignorée ;
 *   • sortie du plein écran : incident immédiat, sauf si elle accompagne
 *     un départ (changer d'application fait aussi quitter le plein écran).
 * Aucun accès au navigateur ici : testable en Node (scripts/tests-phase67).
 *
 * Placement : src/utils/detecteurSorties.ts
 * ============================================================================
 */

export type TypeSortie = 'onglet_cache' | 'perte_focus' | 'sortie_plein_ecran';

export interface IncidentSortie {
  type: TypeSortie;
  /** Durée d'absence (ms) ; null pour une sortie du plein écran. */
  dureeMs: number | null;
  /** Heure (ms, horloge de l'appareil) du début de l'absence. */
  debut: number;
}

export class DetecteurSorties {
  private depart: { debut: number; type: TypeSortie } | null = null;
  private actif = true;

  constructor(
    private readonly toleranceMs: number,
    private readonly surIncident: (i: IncidentSortie) => void
  ) {}

  /** Page cachée (autre onglet, autre application, écran éteint). */
  pageCachee(t: number): void {
    if (!this.actif) return;
    if (!this.depart) this.depart = { debut: t, type: 'onglet_cache' };
    else this.depart.type = 'onglet_cache'; // le type le plus significatif l'emporte
  }

  /** Perte de focus. `versIframe` = le focus est parti dans une vidéo intégrée de la page. */
  perteFocus(t: number, versIframe: boolean): void {
    if (!this.actif || versIframe) return;
    if (!this.depart) this.depart = { debut: t, type: 'perte_focus' };
  }

  /** Signal de retour possible : n'aboutit que si la page est visible ET a le focus. */
  retourPossible(t: number, visible: boolean, aLeFocus: boolean): void {
    if (!this.depart || !visible || !aLeFocus) return;
    const { debut, type } = this.depart;
    this.depart = null;
    const duree = t - debut;
    if (this.actif && duree >= this.toleranceMs) this.surIncident({ type, dureeMs: duree, debut });
  }

  /** Sortie du plein écran (à appeler après un court délai, voir le hook). */
  sortiePleinEcran(t: number, visible: boolean): void {
    if (!this.actif || this.depart || !visible) return;
    this.surIncident({ type: 'sortie_plein_ecran', dureeMs: null, debut: t });
  }

  /** Un départ est-il en cours ? */
  get absent(): boolean {
    return this.depart !== null;
  }

  /** Arrêt définitif (copie remise) : plus aucun incident. */
  arreter(): void {
    this.actif = false;
    this.depart = null;
  }
}
