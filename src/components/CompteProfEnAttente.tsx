/**
 * ============================================================================
 * COMPTE PROFESSEUR EN ATTENTE DE VALIDATION — PedaClic (audit 09/12/2026)
 * ============================================================================
 * Affiché (par ProtectedRoute, AuthContext.tsx) à tout utilisateur inscrit
 * comme « professeur » dont le compte n'a pas encore été validé par
 * l'administrateur (users/{uid}.profValide === false).
 *
 * Pourquoi ? L'inscription est libre : sans validation, n'importe qui
 * pouvait se déclarer professeur et obtenir des droits étendus (lecture
 * des résultats des élèves, envoi de notifications…). Les règles Firestore
 * refusent désormais ces droits tant que l'admin n'a pas validé le compte ;
 * cet écran explique la situation au lieu d'afficher des erreurs.
 * ============================================================================
 */

import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';

const CompteProfEnAttente: React.FC = () => {
  const { currentUser, logout } = useAuth();
  const [deconnexion, setDeconnexion] = useState(false);

  /** Déconnexion puis retour à l'accueil. */
  const seDeconnecter = async () => {
    setDeconnexion(true);
    try {
      await logout();
    } finally {
      window.location.assign('/');
    }
  };

  return (
    /* <!-- Conteneur centré, pleine hauteur --> */
    <main className="prof-attente" role="main" aria-labelledby="prof-attente-titre">
      <section className="prof-attente__carte">
        {/* <!-- Icône décorative (ignorée par les lecteurs d'écran) --> */}
        <div className="prof-attente__icone" aria-hidden="true">⏳</div>

        <h1 id="prof-attente-titre" className="prof-attente__titre">
          Compte enseignant en attente de validation
        </h1>

        <p className="prof-attente__texte">
          Bonjour{currentUser?.displayName ? ` ${currentUser.displayName}` : ''}, votre
          inscription en tant que <strong>professeur</strong> a bien été enregistrée.
          Pour protéger les données des élèves, chaque compte enseignant est
          vérifié par l'équipe PedaClic avant d'être activé.
        </p>

        <p className="prof-attente__texte">
          Vous recevrez l'accès à votre espace professeur dès la validation.
          Revenez un peu plus tard, puis actualisez cette page.
        </p>

        {/* <!-- Rappel de l'adresse utilisée, utile pour contacter l'équipe --> */}
        {currentUser?.email && (
          <p className="prof-attente__email">
            Compte : <strong>{currentUser.email}</strong>
          </p>
        )}

        {/* <!-- Actions : actualiser (relit le profil) ou se déconnecter --> */}
        <div className="prof-attente__actions">
          <button
            type="button"
            className="prof-attente__btn prof-attente__btn--principal"
            onClick={() => window.location.reload()}
          >
            🔄 Actualiser
          </button>
          <button
            type="button"
            className="prof-attente__btn"
            onClick={seDeconnecter}
            disabled={deconnexion}
          >
            {deconnexion ? 'Déconnexion…' : 'Se déconnecter'}
          </button>
        </div>
      </section>
    </main>
  );
};

export default CompteProfEnAttente;
