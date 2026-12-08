/**
 * ============================================================================
 * MEDIA FICHIER PROTÉGÉ — PedaClic (déc. 2026)
 * ============================================================================
 * Affiche un fichier joint Firebase Storage (image, vidéo, PDF) SANS jamais
 * utiliser son URL publique : le fichier est chargé via le SDK authentifié
 * (storage.rules appliquées), puis affiché depuis une URL locale `blob:`.
 *
 * Utilisé par :
 *   - src/pages/ResourceView.tsx               (page élève)
 *   - src/components/admin/ResourceManager.tsx (aperçu admin)
 *
 * NB vidéo : le fichier est téléchargé en entier avant la lecture (pas de
 * lecture progressive possible avec getBlob). Acceptable pour les vidéos
 * courtes des ressources ; les longues vidéos relèvent de la Médiathèque.
 * ============================================================================
 */

import React from 'react';
import { useFichierProtege } from '../utils/fichierProtege';
import type { TypeFichier } from '../utils/fichierRessource';

interface MediaFichierProtegeProps {
  /** URL Storage du fichier (avec ou sans jeton — le jeton est ignoré). */
  url: string;
  /** Type d'affichage (déduit par getFileType). 'other' → rien n'est rendu. */
  kind: TypeFichier;
  /** Titre (attribut alt / title pour l'accessibilité). */
  titre: string;
  /** Classe CSS appliquée à l'élément média (img, video ou iframe). */
  className?: string;
}

export const MediaFichierProtege: React.FC<MediaFichierProtegeProps> = ({
  url,
  kind,
  titre,
  className,
}) => {
  // On ne charge rien pour un type non affichable (le bouton
  // « Télécharger » suffit) : économie de données mobiles.
  const { urlLocale, chargement, erreur } = useFichierProtege(kind === 'other' ? null : url);

  if (kind === 'other') return null;

  /* <!-- État : chargement en cours --> */
  if (chargement) {
    return (
      <div className="media-protege__etat" role="status">
        ⏳ Chargement du fichier…
      </div>
    );
  }

  /* <!-- État : accès refusé ou erreur réseau --> */
  if (erreur || !urlLocale) {
    return (
      <div className="media-protege__etat media-protege__etat--erreur" role="alert">
        ⚠️ {erreur || 'Fichier indisponible.'}
      </div>
    );
  }

  /* <!-- Rendu selon le type, depuis l'URL locale blob: --> */
  switch (kind) {
    case 'video':
      return (
        <video controls className={className} src={urlLocale}>
          Votre navigateur ne supporte pas la lecture vidéo.
        </video>
      );
    case 'pdf':
      return <iframe src={urlLocale} className={className} title={titre} />;
    case 'image':
      return <img src={urlLocale} alt={titre} className={className} />;
    default:
      return null;
  }
};

export default MediaFichierProtege;
