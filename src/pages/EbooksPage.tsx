/**
 * ============================================================================
 * EBOOKS PAGE - Wrapper pour la bibliothèque et le viewer
 * ============================================================================
 * Connecte EbookLibrary et EbookViewer au contexte d'authentification.
 * Gère la navigation entre la liste et la lecture d'un ebook.
 * Lien direct : /ebooks?livre=<id> ouvre l'ebook (séances du cahier de textes).
 * 
 * @author PedaClic Team
 * @version 1.0.0 - Phase 20
 */

import React, { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Ebook } from '../types/ebook.types';
import { EbookLibrary } from './EbookLibrary';
import { EbookViewer } from './EbookViewer';
import { getEbookById } from '../services/ebookService';
import { useToast } from '../contexts/ToastContext';
import AccesReserve from '../components/shared/AccesReserve'; // Phase 79

const EbooksPage: React.FC = () => {
  const { currentUser, loading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedEbook, setSelectedEbook] = useState<Ebook | null>(null);

  // --- Lien direct vers un ebook (?livre=<id>) ---
  // Mêmes limites que la bibliothèque : un ebook désactivé reste réservé à
  // l'admin et à son auteur ; l'aperçu Premium est géré par EbookViewer.
  const livreId = searchParams.get('livre');
  const uid = currentUser?.uid;
  const estAdmin = currentUser?.role === 'admin';
  useEffect(() => {
    if (!livreId || loading) return; // session en cours de restauration : on attend
    if (selectedEbook?.id === livreId) return; // Phase 74 : ouvert depuis la bibliothèque
    // La lecture des ebooks exige un compte (règles Firestore)
    // → visiteur : carte « Connectez-vous » plus bas, qui ramène ici ensuite
    if (!uid) return;
    let annule = false;
    getEbookById(livreId)
      .then((ebook) => {
        if (annule) return;
        const visible = ebook && (ebook.isActive !== false || estAdmin || ebook.userId === uid);
        if (visible) setSelectedEbook(ebook);
        else toast.error("Cet ebook n'est plus disponible.");
      })
      .catch(() => { if (!annule) toast.error("Impossible d'ouvrir cet ebook. Réessayez."); });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livreId, uid, estAdmin, loading]);

  // --- Ouvrir un ebook dans le viewer ---
  const handleReadEbook = (ebook: Ebook) => {
    setSelectedEbook(ebook);
    // Phase 74 — l'ebook ouvert est inscrit dans l'adresse : une actualisation
    // le rouvre (mêmes contrôles d'accès que pour un lien direct, ci-dessus).
    if (uid) setSearchParams({ livre: ebook.id }, { replace: true });
  };

  // --- Retour à la bibliothèque ---
  const handleBack = () => {
    setSelectedEbook(null);
    if (livreId) setSearchParams({}, { replace: true });
  };

  // --- Redirection vers la page Premium ---
  const handleGoPremium = () => {
    navigate('/premium');
  };

  // --- Phase 79 : session en cours de restauration ---
  // Évite d'afficher la carte de connexion, un instant, à une personne connectée
  if (loading) {
    return (
      <div className="ebook-library">
        <div className="ebook-loading">
          <div className="loading-spinner"></div>
          <p>Chargement de la bibliothèque...</p>
        </div>
      </div>
    );
  }

  // --- Phase 79 : visiteur non connecté ---
  // Un compte gratuit suffit pour la liste et les aperçus (règles Firestore)
  if (!currentUser) {
    return (
      <AccesReserve
        texte="Un compte gratuit suffit pour parcourir la bibliothèque et lire les aperçus disponibles. La lecture complète des ebooks demande un abonnement Premium."
        retour={{ to: '/', label: "Retour à l'accueil" }}
      />
    );
  }

  // --- Mode viewer ---
  if (selectedEbook) {
    return (
      <EbookViewer
        ebook={selectedEbook}
        isPremium={currentUser?.isPremium || false}
        onBack={handleBack}
        onGoPremium={handleGoPremium}
      />
    );
  }

  // --- Mode bibliothèque ---
  // On transmet l'uid pour que le service puisse inclure les ebooks
  // compilés "en attente d'activation" propres au prof connecté.
  return (
    <EbookLibrary
      isPremium={currentUser?.isPremium || false}
      currentUserId={currentUser?.uid}
      onReadEbook={handleReadEbook}
    />
  );
};

export default EbooksPage;
