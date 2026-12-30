// ============================================================
// PedaClic — Phase 80 : page publique d'un espace thématique
// Route : /espaces/:espaceId   (accès libre, sans compte)
// ============================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getContenus, getEspace } from '../services/espacesService';
import { SUPPORTS, type ContenuEspace, type Espace } from '../types/espaces.types';
import { ChargementNiveau, EtatVideNiveau, NiveauIntrouvable, RetourNiveau } from '../components/niveaux/NiveauxShared';
import '../styles/Espaces.css';

/** « Décrét » et « decret » se valent dans la recherche */
const sansAccent = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const LIBELLE_ACTION = { texte: 'Lire', pdf: 'Lire le PDF', audio: 'Écouter', video: 'Regarder', lien: 'Ouvrir le lien' } as const;

const EspacePage: React.FC = () => {
  const { espaceId = '' } = useParams<{ espaceId: string }>();
  const { currentUser } = useAuth();
  const estAdmin = currentUser?.role === 'admin';
  const [espace, setEspace] = useState<Espace | null>(null);
  const [contenus, setContenus] = useState<ContenuEspace[]>([]);
  /** Administrateur seulement : contenus que le public ne voit pas */
  const [nbBrouillons, setNbBrouillons] = useState(0);
  const [etat, setEtat] = useState<'chargement' | 'pret' | 'introuvable' | 'erreur'>('chargement');
  const [rubrique, setRubrique] = useState('');
  const [recherche, setRecherche] = useState('');

  useEffect(() => {
    let annule = false;
    setEtat('chargement'); setRubrique(''); setRecherche('');
    const charger = async () => {
      try {
        const e = await getEspace(espaceId);
        if (annule) return;
        // Aperçu : l'administrateur ouvre aussi un espace qui n'est pas visible
        if (!e || (e.etat !== 'visible' && !estAdmin)) { setEtat('introuvable'); return; }
        const c = await getContenus(espaceId, estAdmin);
        if (annule) return;
        const publies = c.filter((x) => x.etat === 'publie');
        setEspace(e); setContenus(publies); setNbBrouillons(c.length - publies.length); setEtat('pret');
      } catch (err) {
        console.error('[EspacePage]', err);
        if (!annule) setEtat('erreur');
      }
    };
    charger();
    // Aperçu : à jour dès que l'administrateur revient sur cet onglet
    if (estAdmin) window.addEventListener('focus', charger);
    return () => { annule = true; window.removeEventListener('focus', charger); };
  }, [espaceId, estAdmin]);

  if (etat === 'introuvable') return <NiveauIntrouvable message="Cet espace n'existe pas ou n'est pas encore ouvert." />;
  if (etat !== 'pret' || !espace) {
    return (
      <div className="niveau-page"><div className="niveau-conteneur espace-attente">
        {etat === 'erreur'
          ? <p className="niveau-erreur" role="alert">Impossible de charger cet espace. Vérifiez votre connexion, puis actualisez la page.</p>
          : <ChargementNiveau />}
      </div></div>
    );
  }

  // Seules les rubriques qui ont un contenu publié sont proposées
  const rubriques = espace.rubriques.filter((r) => contenus.some((c) => c.rubriqueId === r.id));
  const mots = sansAccent(recherche.trim());
  const visibles = contenus.filter((c) =>
    (!rubrique || c.rubriqueId === rubrique) &&
    (!mots || sansAccent(`${c.titre} ${c.reference} ${c.source}`).includes(mots)));

  return (
    <div className="niveau-page">
      <header className="niveau-hero">
        <div className="niveau-conteneur">
          <RetourNiveau to="/" label="Retour à l'accueil" />
          {espace.etat !== 'visible' && (
            <p className="niveau-bandeau-admin" role="status">Aperçu : cet espace n'est pas visible du public.</p>
          )}
          {nbBrouillons > 0 && (
            <p className="niveau-bandeau-admin" role="status">
              {nbBrouillons > 1 ? `${nbBrouillons} contenus sont en brouillon et n'apparaissent pas ici.` : "1 contenu est en brouillon et n'apparaît pas ici."}{' '}
              <Link to={`/admin/espaces/${espace.id}`}>Ouvrir la fiche</Link>
            </p>
          )}
          <h1 className="niveau-hero__titre">{espace.nom}</h1>
          {espace.introduction && <p className="niveau-hero__intro">{espace.introduction}</p>}
        </div>
      </header>

      <div className="niveau-conteneur">
        {contenus.length === 0 ? (
          <EtatVideNiveau icone="📄" titre="Aucun contenu publié pour l'instant" texte="Les premiers contenus de cet espace seront bientôt disponibles." />
        ) : (
          <>
            <div className="espace-recherche">
              <label htmlFor="recherche-espace">Rechercher</label>
              <input id="recherche-espace" type="search" value={recherche}
                placeholder="Titre, numéro, auteur…" onChange={(e) => setRecherche(e.target.value)} />
            </div>

            {rubriques.length > 1 && (
              <div className="espace-rubriques" role="group" aria-label="Rubriques">
                {[{ id: '', nom: 'Tous' }, ...rubriques].map((r) => (
                  <button key={r.id} type="button" aria-pressed={rubrique === r.id} onClick={() => setRubrique(r.id)}>
                    {r.nom}
                  </button>
                ))}
              </div>
            )}

            <p className="espace-compteur" aria-live="polite">
              {visibles.length} contenu{visibles.length > 1 ? 's' : ''}
            </p>
            {visibles.length === 0 && <p>Aucun contenu ne correspond à votre recherche.</p>}

            <ul className="espace-liste">
              {visibles.map((c) => (
                <li key={c.id}>
                  <div>
                    <h2>{c.titre}</h2>
                    <p>{[c.reference, c.source, SUPPORTS[c.support]].filter(Boolean).join(' · ')}</p>
                  </div>
                  {c.support === 'pdf' || c.support === 'lien' ? (
                    <a className="espace-action" href={c.url} target="_blank" rel="noopener noreferrer"
                      aria-label={`${LIBELLE_ACTION[c.support]} : ${c.titre} (nouvel onglet)`}>{LIBELLE_ACTION[c.support]}</a>
                  ) : (
                    <Link className="espace-action" to={`/espaces/${espace.id}/${c.id}`}
                      aria-label={`${LIBELLE_ACTION[c.support]} : ${c.titre}`}>{LIBELLE_ACTION[c.support]}</Link>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};

export default EspacePage;
