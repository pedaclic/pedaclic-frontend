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

import React, { useState } from 'react';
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

/* ============================================================================
   LECTEUR AUDIO / VIDÉO « À LA DEMANDE » (pièces jointes des séances)
   ----------------------------------------------------------------------------
   Avec getBlob, le fichier doit être téléchargé EN ENTIER avant la lecture.
   Pour ne pas consommer les données mobiles des élèves à l'ouverture de la
   page (une séance peut contenir plusieurs vidéos de 50 Mo), le média n'est
   chargé qu'au clic sur « ▶ Lire ». Une fois chargé, la lecture démarre seule.
   ============================================================================ */

interface LecteurMediaProtegeProps {
  url: string;
  type: 'audio' | 'video';
  /** Type MIME d'origine (aide le navigateur à choisir le décodeur). */
  mimeType?: string;
  /** Taille en octets, affichée sur le bouton pour prévenir l'élève. */
  taille?: number;
  className?: string;
  style?: React.CSSProperties;
}

/** Affiche une taille lisible : 850 Ko, 12,4 Mo… */
const tailleLisible = (octets?: number): string => {
  if (!octets) return '';
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
};

export const LecteurMediaProtege: React.FC<LecteurMediaProtegeProps> = ({
  url,
  type,
  mimeType,
  taille,
  className,
  style,
}) => {
  // Tant que l'élève n'a pas cliqué, on passe `null` au hook : rien n'est chargé.
  const [demande, setDemande] = useState(false);
  const { urlLocale, chargement, erreur } = useFichierProtege(
    demande ? url : null,
    mimeType || undefined
  );

  /* <!-- 1. Bouton initial : aucun téléchargement avant le clic --> */
  if (!demande) {
    return (
      <button
        type="button"
        className="media-protege__bouton"
        onClick={() => setDemande(true)}
        aria-label={`Lire ${type === 'audio' ? "l'audio" : 'la vidéo'}`}
      >
        ▶ Lire {type === 'audio' ? "l'audio" : 'la vidéo'}
        {taille ? ` (${tailleLisible(taille)})` : ''}
      </button>
    );
  }

  /* <!-- 2. Chargement en cours / erreur --> */
  if (chargement) {
    return <div className="media-protege__etat" role="status">⏳ Chargement du média…</div>;
  }
  if (erreur || !urlLocale) {
    return (
      <div className="media-protege__etat media-protege__etat--erreur" role="alert">
        ⚠️ {erreur || 'Média indisponible.'}
      </div>
    );
  }

  /* <!-- 3. Lecteur natif, lecture automatique (l'élève vient de cliquer) --> */
  return type === 'audio' ? (
    <audio controls autoPlay src={urlLocale} className={className} style={style}>
      Votre navigateur ne lit pas ce format audio.
    </audio>
  ) : (
    <video controls autoPlay playsInline src={urlLocale} className={className} style={style}>
      Votre navigateur ne lit pas ce format vidéo.
    </video>
  );
};

export default MediaFichierProtege;
