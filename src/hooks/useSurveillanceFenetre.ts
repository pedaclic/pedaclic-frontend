/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 4) : branchement du détecteur sur le navigateur
 * ============================================================================
 * Écoute visibilitychange, blur / focus, fullscreenchange et, par sécurité,
 * vérifie chaque seconde un retour éventuellement manqué. Les incidents sont
 * transmis à `surIncident` (EcranPassage décide : avertissement ou remise).
 *
 * Placement : src/hooks/useSurveillanceFenetre.ts
 * ============================================================================
 */
import { useEffect, useRef } from 'react';
import { DetecteurSorties, type IncidentSortie } from '../utils/detecteurSorties';
import { TOLERANCE_SORTIE_MS } from '../types/evaluationSurveillee.types';

interface Options {
  /** false : aucune écoute (copie remise, écran de fin…). */
  actif: boolean;
  /** Le professeur a demandé le plein écran. */
  pleinEcran: boolean;
  surIncident: (i: IncidentSortie) => void;
}

/** Le focus est-il dans une vidéo intégrée (iframe) de la page ? */
const focusDansIframe = () => document.activeElement?.tagName === 'IFRAME';
const visible = () => document.visibilityState === 'visible';
const aLeFocus = () => document.hasFocus() || focusDansIframe();

export function useSurveillanceFenetre({ actif, pleinEcran, surIncident }: Options): void {
  // Toujours la dernière version du rappel, sans réabonner les écouteurs
  const rappel = useRef(surIncident);
  rappel.current = surIncident;

  useEffect(() => {
    if (!actif) return;
    const detecteur = new DetecteurSorties(TOLERANCE_SORTIE_MS, (i) => rappel.current(i));
    let etaitPleinEcran = Boolean(document.fullscreenElement);

    const surVisibilite = () => {
      if (!visible()) detecteur.pageCachee(Date.now());
      else detecteur.retourPossible(Date.now(), true, aLeFocus());
    };
    // Le focus peut partir dans une iframe de la page : on vérifie juste après le « blur »
    const surBlur = () => {
      const t = Date.now();
      window.setTimeout(() => detecteur.perteFocus(t, focusDansIframe()), 0);
    };
    const surFocus = () => detecteur.retourPossible(Date.now(), visible(), true);
    const surPleinEcran = () => {
      const maintenant = Boolean(document.fullscreenElement);
      if (pleinEcran && etaitPleinEcran && !maintenant) {
        const t = Date.now();
        // Changer d'application fait aussi quitter le plein écran : on attend un instant
        // pour ne pas compter deux fois le même départ.
        window.setTimeout(() => detecteur.sortiePleinEcran(t, visible() && !detecteur.absent), 500);
      }
      etaitPleinEcran = maintenant;
    };
    // Filet de sécurité : un événement de retour peut manquer (mise en veille…)
    const verification = window.setInterval(() => {
      if (detecteur.absent) detecteur.retourPossible(Date.now(), visible(), aLeFocus());
    }, 1000);

    document.addEventListener('visibilitychange', surVisibilite);
    window.addEventListener('blur', surBlur);
    window.addEventListener('focus', surFocus);
    document.addEventListener('fullscreenchange', surPleinEcran);
    return () => {
      detecteur.arreter();
      window.clearInterval(verification);
      document.removeEventListener('visibilitychange', surVisibilite);
      window.removeEventListener('blur', surBlur);
      window.removeEventListener('focus', surFocus);
      document.removeEventListener('fullscreenchange', surPleinEcran);
    };
  }, [actif, pleinEcran]);
}
