/**
 * ============================================================================
 * UTILITAIRES FICHIERS DES RESSOURCES - PedaClic
 * ============================================================================
 * [FIX ressources] Fonctions partagées entre :
 *   - la page élève  : src/pages/ResourceView.tsx
 *   - l'aperçu admin : src/components/admin/ResourceManager.tsx
 *
 * Pourquoi ? Les URL Firebase Storage ont la forme
 *   https://firebasestorage.googleapis.com/v0/b/<bucket>/o/ressources%2F<id>%2Ffichier_123.pdf?alt=media&token=…
 * Un test du type /\.pdf$/ échoue donc (l'URL finit par le token) : le PDF
 * n'était ni affiché ni correctement proposé au téléchargement.
 * ============================================================================
 */

import { telechargerFichierProtege } from './fichierProtege';

/** Catégorie d'affichage d'un fichier joint */
export type TypeFichier = 'pdf' | 'video' | 'image' | 'other';

/**
 * Détermine le type d'un fichier joint.
 * On teste le nom d'origine (fichierNom) puis le chemin de l'URL,
 * débarrassé de sa query string et décodé.
 */
export const getFileType = (url: string, nom?: string): TypeFichier => {
  let chemin = (url || '').split('?')[0];
  try { chemin = decodeURIComponent(chemin); } catch { /* URL non décodable : on garde brut */ }
  const cible = `${nom || ''} ${chemin}`.toLowerCase();
  if (/\.pdf\b/.test(cible)) return 'pdf';
  if (/\.(mp4|webm|ogg|mov)\b/.test(cible)) return 'video';
  if (/\.(jpe?g|png|gif|webp|svg)\b/.test(cible)) return 'image';
  return 'other';
};

/** Le contenu contient-il des balises HTML ? (sinon : texte brut saisi au clavier) */
export const estHtml = (texte: string): boolean => /<\/?[a-z][\s\S]*?>/i.test(texte);

/** URL d'intégration YouTube à partir d'une URL « watch », « shorts » ou « youtu.be » */
export const toEmbedUrl = (url: string): string | null => {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/i);
  return m ? `https://www.youtube.com/embed/${m[1]}` : null;
};

/**
 * Télécharge un fichier joint sous son nom d'origine.
 * SÉCURITÉ (déc. 2026) : le fichier est récupéré via le SDK Firebase
 * authentifié (getBlob) — les URL à jeton public ne sont plus utilisées,
 * elles contournaient storage.rules. Voir utils/fichierProtege.ts.
 * En cas d'échec (accès refusé, réseau), l'erreur est signalée à l'élève.
 */
export const telechargerFichier = async (url: string, nom?: string): Promise<void> => {
  try {
    await telechargerFichierProtege(url, nom);
  } catch (err) {
    console.warn('Téléchargement impossible :', err);
    alert("Le téléchargement a échoué : accès refusé ou connexion indisponible.");
  }
};
