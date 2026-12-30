// ============================================================
// PedaClic — Phase 80 : lecture d'un contenu d'espace
// Route : /espaces/:espaceId/:contenuId   (texte, audio, vidéo ;
//         un PDF ou un lien ouvert par cette adresse reste lisible)
// ============================================================

import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getContenu, getEspace } from '../services/espacesService';
import { estAdresseWeb, type ContenuEspace, type Espace } from '../types/espaces.types';
import { ChargementNiveau, NiveauIntrouvable, RetourNiveau } from '../components/niveaux/NiveauxShared';
import { toEmbedUrl } from '../utils/fichierRessource';
import { htmlRiche } from '../utils/htmlSur';
import '../styles/Espaces.css';

const EspaceContenuPage: React.FC = () => {
  const { espaceId = '', contenuId = '' } = useParams<{ espaceId: string; contenuId: string }>();
  const estAdmin = useAuth().currentUser?.role === 'admin'; // aperçu avant publication
  const [espace, setEspace] = useState<Espace | null>(null);
  const [contenu, setContenu] = useState<ContenuEspace | null>(null);
  const [etat, setEtat] = useState<'chargement' | 'pret' | 'introuvable' | 'erreur'>('chargement');

  useEffect(() => {
    let annule = false;
    setEtat('chargement');
    Promise.all([getEspace(espaceId), getContenu(espaceId, contenuId)])
      .then(([e, c]) => {
        if (annule) return;
        const lisible = !!e && !!c && (estAdmin || (e.etat === 'visible' && c.etat === 'publie'));
        setEspace(e); setContenu(c); setEtat(lisible ? 'pret' : 'introuvable');
      })
      .catch((err) => { console.error('[EspaceContenuPage]', err); if (!annule) setEtat('erreur'); });
    return () => { annule = true; };
  }, [espaceId, contenuId, estAdmin]);

  if (etat === 'introuvable') return <NiveauIntrouvable message="Ce contenu n'existe pas ou n'est plus publié." />;
  if (etat !== 'pret' || !espace || !contenu) {
    return (
      <div className="niveau-page"><div className="niveau-conteneur espace-attente">
        {etat === 'erreur'
          ? <p className="niveau-erreur" role="alert">Impossible de charger ce contenu. Vérifiez votre connexion, puis actualisez la page.</p>
          : <ChargementNiveau />}
      </div></div>
    );
  }

  const url = estAdresseWeb(contenu.url) ? contenu.url : '';
  const youtube = contenu.support === 'video' ? toEmbedUrl(url) : null;

  return (
    <div className="niveau-page">
      <article className="niveau-conteneur espace-contenu">
        <RetourNiveau to={`/espaces/${espace.id}`} label={`Retour : ${espace.nom}`} />
        <h1>{contenu.titre}</h1>
        <p className="espace-contenu__source">{[contenu.reference, contenu.source].filter(Boolean).join(' · ')}</p>

        {contenu.support === 'texte' && (
          <div className="espace-contenu__texte" dangerouslySetInnerHTML={{ __html: htmlRiche(contenu.texteHtml) }} />
        )}
        {contenu.support === 'audio' && url && <audio controls preload="metadata" src={url}>Votre navigateur ne lit pas ce son.</audio>}
        {contenu.support === 'video' && url && (youtube
          ? <iframe src={youtube} title={contenu.titre} allowFullScreen loading="lazy" />
          : <video controls preload="metadata" src={url}>Votre navigateur ne lit pas cette vidéo.</video>)}
        {(contenu.support === 'pdf' || contenu.support === 'lien') && url && (
          <a className="espace-action" href={url} target="_blank" rel="noopener noreferrer">
            {contenu.support === 'pdf' ? 'Lire le PDF' : 'Ouvrir le lien'}
          </a>
        )}
      </article>
    </div>
  );
};

export default EspaceContenuPage;
