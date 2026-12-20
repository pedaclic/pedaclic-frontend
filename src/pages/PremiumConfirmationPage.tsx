// ============================================================
// PedaClic — Page Confirmation Paiement Premium (PayTech)
// ============================================================
// Fichier  : src/pages/PremiumConfirmationPage.tsx
// Route    : /premium/confirmation
// Accès    : utilisateur connecté (retour du navigateur après PayTech)
// Auteur   : Kadou / PedaClic — www.pedaclic.sn
// ============================================================
// ★ Phase 68 (19/12/2026) — PayTech est le seul agrégateur (Moneroo retiré).
// Le serveur Railway envoie PayTech vers :
//   /premium/confirmation?ref=PED-…            (paiement terminé)
//   /premium/confirmation?ref=PED-…&annule=1   (paiement annulé)
// Cette page NE décide RIEN : elle interroge le serveur
// (GET /api/payment/status/:ref), seul à activer le Premium, et
// seulement après la notification signée de PayTech. Cette notification
// peut arriver quelques secondes APRÈS le retour du navigateur : la page
// réinterroge donc le serveur plusieurs fois avant d'afficher « en attente ».
// ============================================================

import { useState, useEffect } from 'react';
import { useNavigate }         from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { auth } from '../firebase';
import '../styles/PremiumPage.css';

/** URL du serveur Railway (mêmes variables que le reste du site) */
const API_URL =
  import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || 'https://api.pedaclic.sn';

/** Format de nos références de commande (identique au serveur) */
const FORMAT_REF = /^PED-\d{10,16}-[A-Za-z0-9]{1,8}$/;

/** Nombre d'interrogations du serveur et intervalle (≈ 30 s au total) */
const NB_ESSAIS = 6;
const INTERVALLE_MS = 5000;

/** Route du tableau de bord selon le rôle utilisateur */
function getDashboardPath(role?: string): string {
  switch (role) {
    case 'eleve':  return '/eleve/dashboard';
    case 'prof':   return '/prof/dashboard';
    case 'parent': return '/parent/dashboard';
    case 'admin':  return '/admin';
    default:       return '/eleve/dashboard';
  }
}

// ============================================================
// COMPOSANT : PremiumConfirmationPage
// ============================================================

export default function PremiumConfirmationPage() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const dashboardPath = getDashboardPath(currentUser?.role);

  // ── États ──────────────────────────────────────────────────
  const [statut, setStatut] = useState<'chargement' | 'succes' | 'echec' | 'attente'>('chargement');
  const [erreur, setErreur] = useState<string | null>(null);

  // ──────────────────────────────────────────────────────────
  // EFFET : interrogation du serveur au chargement
  // ──────────────────────────────────────────────────────────

  useEffect(() => {
    let annuleEffet = false; // évite une mise à jour après départ de la page
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref') || '';

    // Pas de référence valable → retour à la page Premium
    if (!FORMAT_REF.test(ref)) {
      navigate('/premium');
      return;
    }

    // Paiement annulé depuis PayTech : rien n'a été débité
    if (params.get('annule') === '1') {
      setStatut('echec');
      setErreur("Le paiement a été annulé. Aucun montant n'a été débité.");
      return;
    }

    async function lireStatut(): Promise<string | null> {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return null;
      const reponse = await fetch(`${API_URL}/api/payment/status/${encodeURIComponent(ref)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!reponse.ok) return null;
      const data = await reponse.json();
      return data?.transaction?.status ?? null;
    }

    async function verifier() {
      for (let essai = 0; essai < NB_ESSAIS && !annuleEffet; essai++) {
        try {
          const etat = await lireStatut();
          if (annuleEffet) return;
          if (etat === 'completed') { setStatut('succes'); return; }
          if (etat === 'failed' || etat === 'cancelled') {
            setStatut('echec');
            setErreur("Le paiement n'a pas abouti. Aucun montant n'a été débité.");
            return;
          }
        } catch {
          // Réseau instable : on réessaie au tour suivant
        }
        await new Promise((r) => setTimeout(r, INTERVALLE_MS));
      }
      // Toujours en attente : l'activation se fera dès réception de la
      // notification PayTech par le serveur.
      if (!annuleEffet) setStatut('attente');
    }

    verifier();
    return () => { annuleEffet = true; };
  }, [navigate]);

  // ──────────────────────────────────────────────────────────
  // RENDU : Écran de chargement
  // ──────────────────────────────────────────────────────────

  if (statut === 'chargement') {
    return (
      <div className="premium-confirmation">
        <div className="premium-confirmation__card">
          <div className="premium-spinner premium-spinner--lg" aria-label="Vérification en cours" />
          <h2>Vérification du paiement…</h2>
          <p>Merci de patienter quelques secondes.</p>
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────
  // RENDU : Paiement réussi
  // ──────────────────────────────────────────────────────────

  if (statut === 'succes') {
    return (
      <div className="premium-confirmation">
        <div className="premium-confirmation__card premium-confirmation__card--succes">

          {/* Icône succès animée */}
          <div className="premium-confirmation__icone premium-confirmation__icone--succes">
            ✅
          </div>

          <h1>Bienvenue dans Premium ! 🎉</h1>
          <p className="premium-confirmation__message">
            Ton abonnement est activé. Tu as maintenant accès aux <strong>contenus
            et outils Premium</strong> de ta formule.
          </p>

          <div className="premium-confirmation__actions">
            {/* Rechargement complet : le profil (isPremium, formule) est relu */}
            <button
              className="premium-btn premium-btn--principal"
              onClick={() => window.location.assign(dashboardPath)}
            >
              🚀 Accéder au tableau de bord
            </button>
            <button
              className="premium-btn premium-btn--secondaire"
              onClick={() => navigate('/cours')}
            >
              📚 Voir les cours
            </button>
          </div>

        </div>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────
  // RENDU : Paiement en attente
  // ──────────────────────────────────────────────────────────

  if (statut === 'attente') {
    return (
      <div className="premium-confirmation">
        <div className="premium-confirmation__card premium-confirmation__card--attente">

          <div className="premium-confirmation__icone premium-confirmation__icone--attente">
            ⏳
          </div>

          <h1>Paiement en cours de traitement</h1>
          <p className="premium-confirmation__message">
            Ton paiement est en cours de vérification. Ton accès Premium sera
            activé automatiquement dès confirmation (généralement moins de 5 minutes).
          </p>
          <p className="premium-confirmation__message">
            Tu recevras une notification dès que c'est prêt. Tu peux fermer cette page.
          </p>

          <button
            className="premium-btn premium-btn--secondaire"
            onClick={() => navigate(dashboardPath)}
          >
            Aller au tableau de bord
          </button>

        </div>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────
  // RENDU : Paiement échoué
  // ──────────────────────────────────────────────────────────

  return (
    <div className="premium-confirmation">
      <div className="premium-confirmation__card premium-confirmation__card--echec">

        <div className="premium-confirmation__icone premium-confirmation__icone--echec">
          ❌
        </div>

        <h1>Paiement non abouti</h1>
        <p className="premium-confirmation__message">
          {erreur || 'Une erreur est survenue lors du paiement.'}
        </p>

        <div className="premium-confirmation__actions">
          <button
            className="premium-btn premium-btn--principal"
            onClick={() => navigate('/premium')}
          >
            🔄 Réessayer
          </button>
          <button
            className="premium-btn premium-btn--secondaire"
            onClick={() => navigate(dashboardPath)}
          >
            Retour au tableau de bord
          </button>
        </div>

      </div>
    </div>
  );
}
