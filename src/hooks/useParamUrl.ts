/**
 * ============================================================================
 * useParamUrl — l'onglet affiché est inscrit dans l'adresse de la page
 * ============================================================================
 * PHASE 74 — « Rester exactement au même endroit après une actualisation »
 *
 * Avant : l'onglet (ou la classe) ouvert n'existait qu'en mémoire (useState).
 * L'adresse restait par exemple /prof/dashboard, donc une actualisation
 * ramenait à la première vue de la page.
 *
 * Désormais : /prof/dashboard?groupe=<id>&onglet=appel&feuille=feuille-suivi
 *
 * Sécurité : l'adresse n'est qu'une indication d'affichage.
 *   • une valeur hors de la liste autorisée est ignorée (valeur par défaut) ;
 *   • aucun droit n'en dépend : les gardes de route et les règles Firestore
 *     restent les seules à décider de l'accès aux données.
 * ============================================================================
 */

import { useCallback, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/** Paramètres à écrire ; null (ou chaîne vide) = retirer de l'adresse. */
export type ParamsUrl = Record<string, string | null | undefined>;

/**
 * Renvoie une fonction stable qui modifie les paramètres de l'adresse.
 *   • `replace` : le bouton « Précédent » du navigateur garde son rôle ;
 *   • les autres paramètres sont conservés, sauf si `vider` vaut true ;
 *   • sans effet si l'utilisateur a déjà quitté la page (réponse tardive).
 */
export function useEcrireParams(): (params: ParamsUrl, vider?: boolean) => void {
  const navigate = useNavigate();
  const location = useLocation();
  const ref = useRef({ navigate, location });
  ref.current = { navigate, location };

  return useCallback((params: ParamsUrl, vider = false) => {
    const { navigate: aller, location: page } = ref.current;
    if (window.location.pathname !== page.pathname) return;

    // On part de l'adresse réelle : deux écritures de suite ne s'écrasent pas
    const suivants = new URLSearchParams(vider ? '' : window.location.search);
    for (const [cle, valeur] of Object.entries(params)) {
      if (valeur) suivants.set(cle, valeur);
      else suivants.delete(cle);
    }
    const recherche = suivants.toString();
    if (recherche === window.location.search.replace(/^\?/, '')) return;

    aller(
      { search: recherche ? `?${recherche}` : '', hash: page.hash },
      { replace: true, state: page.state },
    );
  }, []);
}

/**
 * Remplace `useState` pour un onglet ou une vue.
 *
 * @param cle     nom du paramètre dans l'adresse (ex. 'onglet')
 * @param defaut  valeur par défaut (jamais écrite : l'adresse reste courte)
 * @param valides valeurs autorisées ; toute autre valeur est ignorée
 */
export function useParamUrl<T extends string>(
  cle: string,
  defaut: T,
  valides: readonly T[],
): [T, (valeur: T) => void] {
  const [params] = useSearchParams();
  const ecrire = useEcrireParams();

  const brut = params.get(cle) as T | null;
  const valeur = brut !== null && valides.includes(brut) ? brut : defaut;

  const changer = useCallback(
    (v: T) => ecrire({ [cle]: v === defaut ? null : v }),
    [ecrire, cle, defaut],
  );
  return [valeur, changer];
}
