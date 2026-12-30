/**
 * ============================================================
 * AccesReserve — « Connectez-vous pour voir ces contenus » (Phase 79)
 * ============================================================
 * Affichée à la place d'un message d'erreur quand les règles de
 * sécurité refusent la lecture à un visiteur non connecté.
 * Après connexion, LoginPage ramène à la page demandée (state.from).
 * ============================================================
 */

import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Lock } from 'lucide-react';
import '../../styles/AccesReserve.css';

interface AccesReserveProps {
  /** Nom du contenu demandé (ex. la discipline) */
  nom?: string;
  titre?: string;
  /** Texte exact pour cette page (par défaut : celui des ressources) */
  texte?: React.ReactNode;
  /** Lien de retour en bas de la carte */
  retour: { to: string; label: string };
}

const AccesReserve: React.FC<AccesReserveProps> = ({ titre = 'Connectez-vous pour voir ces contenus', nom, texte, retour }) => {
  const { pathname, search } = useLocation();
  return (
    <section className="acces-reserve" aria-labelledby="titre-acces-reserve">
      <Lock className="acces-reserve__icone" size={40} aria-hidden="true" />
      <h1 id="titre-acces-reserve">{titre}</h1>
      {/* Exact : un compte gratuit ouvre les ressources sans mention Premium */}
      <p>
        {texte ?? (
          <>
            Un compte gratuit suffit pour consulter les ressources{nom ? <> de <strong>{nom}</strong></> : null} qui
            ne portent pas la mention Premium. Les autres demandent un abonnement.
          </>
        )}
      </p>
      <div className="acces-reserve__actions">
        <Link to="/connexion" state={{ from: `${pathname}${search}` }} className="acces-reserve__btn acces-reserve__btn--plein">
          Se connecter
        </Link>
        <Link to="/premium" className="acces-reserve__btn acces-reserve__btn--contour">
          Voir les formules
        </Link>
      </div>
      <Link to={retour.to} className="acces-reserve__retour">← {retour.label}</Link>
    </section>
  );
};

export default AccesReserve;
