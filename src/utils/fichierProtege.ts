/**
 * ============================================================================
 * FICHIERS PROTÉGÉS (Firebase Storage) — PedaClic
 * ============================================================================
 * POURQUOI CE MODULE ?
 *   `getDownloadURL()` renvoie une URL contenant `?alt=media&token=…`.
 *   Ce jeton CONTOURNE les règles `storage.rules` : quiconque possède l'URL
 *   (même déconnecté, même non Premium) peut ouvrir le fichier, à vie.
 *
 * LA SOLUTION
 *   1. On n'enregistre plus le jeton dans Firestore : `urlSansJeton()`
 *      produit une URL « nue » qui renvoie 403 si on l'ouvre directement.
 *   2. On lit les fichiers avec `getBlob()` du SDK : la requête porte le
 *      jeton d'AUTHENTIFICATION de l'utilisateur connecté, donc les règles
 *      Storage s'appliquent (connexion, Premium, rôle…).
 *   3. Le fichier reçu est exposé via une URL locale `blob:` (valable
 *      uniquement dans l'onglet courant, inutilisable si on la partage).
 *
 *   Les anciennes URL à jeton encore présentes dans Firestore restent
 *   compatibles : `ref(storage, url)` sait extraire le chemin du fichier,
 *   et le jeton est simplement ignoré. Une fois les jetons révoqués
 *   (scripts/revoquer-jetons-storage.cjs), ces URL deviennent inertes.
 * ============================================================================
 */

import { useEffect, useState } from 'react';
import { ref, getBlob, type StorageReference } from 'firebase/storage';
import { storage } from '../firebase';

/** Vrai si l'URL pointe vers Firebase Storage (ou est un chemin gs://). */
export const estUrlFirebaseStorage = (url: string | null | undefined): boolean => {
  if (!url) return false;
  return (
    url.startsWith('gs://') ||
    /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\//.test(url) ||
    /^https:\/\/[^/]+\.firebasestorage\.app\//.test(url)
  );
};

/**
 * Construit l'URL « nue » (sans jeton) d'un fichier Storage.
 * Format : https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<chemin encodé>?alt=media
 * → ouverte directement dans un navigateur, elle renvoie 403 ;
 * → lue via `chargerBlobProtege()`, elle respecte les règles Storage.
 */
export const urlSansJeton = (fichierRef: StorageReference): string =>
  `https://firebasestorage.googleapis.com/v0/b/${fichierRef.bucket}/o/${encodeURIComponent(
    fichierRef.fullPath
  )}?alt=media`;

/**
 * Télécharge le contenu d'un fichier en respectant les règles d'accès.
 *  - Fichier Firebase Storage → `getBlob()` (authentifié, règles appliquées)
 *  - Autre URL (lien externe) → `fetch()` classique
 * Lève une erreur (ex. `storage/unauthorized`) si l'accès est refusé.
 */
export const chargerBlobProtege = async (url: string): Promise<Blob> => {
  if (estUrlFirebaseStorage(url)) {
    return getBlob(ref(storage, url));
  }
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  return reponse.blob();
};

/** Variante qui renvoie les octets (pratique pour pdf.js : `getDocument({ data })`). */
export const chargerOctetsProtege = async (url: string): Promise<Uint8Array> => {
  const blob = await chargerBlobProtege(url);
  return new Uint8Array(await blob.arrayBuffer());
};

/**
 * Déclenche le téléchargement d'un fichier protégé sous un nom donné.
 * Aucune URL publique n'est jamais exposée : on passe par une URL `blob:`
 * locale, révoquée juste après le clic.
 */
export const telechargerFichierProtege = async (url: string, nom?: string): Promise<void> => {
  const blob = await chargerBlobProtege(url);
  const lienLocal = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = lienLocal;
  a.download = nom || 'fichier';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(lienLocal), 1000);
};

/**
 * Ouvre un fichier protégé dans un nouvel onglet (lecture seule).
 * La fenêtre est ouverte AVANT le chargement (sinon les bloqueurs de
 * pop-up refusent l'ouverture), puis on y injecte l'URL `blob:`.
 */
export const ouvrirFichierProtege = async (url: string): Promise<void> => {
  const fenetre = window.open('', '_blank');
  try {
    const blob = await chargerBlobProtege(url);
    const lienLocal = URL.createObjectURL(blob);
    if (fenetre) fenetre.location.href = lienLocal;
    else window.location.href = lienLocal;
    // On garde l'URL vivante une minute : le temps que l'onglet la charge.
    setTimeout(() => URL.revokeObjectURL(lienLocal), 60_000);
  } catch (err) {
    fenetre?.close();
    throw err;
  }
};

/** État renvoyé par le hook `useFichierProtege`. */
export interface EtatFichierProtege {
  /** URL locale `blob:` utilisable dans <img>, <video>, <iframe>… (null tant que non chargé). */
  urlLocale: string | null;
  chargement: boolean;
  /** Message lisible si l'accès est refusé ou si le chargement échoue. */
  erreur: string | null;
}

/**
 * Hook React : charge un fichier protégé et fournit une URL `blob:` locale.
 * L'URL est automatiquement libérée (revokeObjectURL) au démontage ou
 * quand `url` change, pour éviter les fuites mémoire.
 *
 * @param url       URL Storage (avec ou sans jeton) ou URL externe
 * @param typeMime  Type MIME à imposer (ex. 'text/html' pour une iframe HTML)
 */
export const useFichierProtege = (
  url: string | null | undefined,
  typeMime?: string
): EtatFichierProtege => {
  const [etat, setEtat] = useState<EtatFichierProtege>({
    urlLocale: null,
    chargement: !!url,
    erreur: null,
  });

  useEffect(() => {
    if (!url) {
      setEtat({ urlLocale: null, chargement: false, erreur: null });
      return;
    }
    let annule = false;
    let lienLocal: string | null = null;
    setEtat({ urlLocale: null, chargement: true, erreur: null });

    chargerBlobProtege(url)
      .then((blob) => {
        if (annule) return;
        // Ré-emballage si un type MIME précis est exigé (ex. HTML dans une iframe).
        const final = typeMime ? new Blob([blob], { type: typeMime }) : blob;
        lienLocal = URL.createObjectURL(final);
        setEtat({ urlLocale: lienLocal, chargement: false, erreur: null });
      })
      .catch((err: any) => {
        if (annule) return;
        console.error('[fichierProtege] Chargement refusé ou impossible :', err);
        const refuse = err?.code === 'storage/unauthorized';
        setEtat({
          urlLocale: null,
          chargement: false,
          erreur: refuse
            ? "Accès refusé : ce fichier est réservé (connexion ou abonnement requis)."
            : "Impossible de charger le fichier. Vérifiez votre connexion.",
        });
      });

    return () => {
      annule = true;
      if (lienLocal) URL.revokeObjectURL(lienLocal);
    };
  }, [url, typeMime]);

  return etat;
};
