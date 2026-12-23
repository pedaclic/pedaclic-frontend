// ============================================================
// PedaClic — ActivationPush.tsx
// ------------------------------------------------------------
// ★ 06/12/2026 — Encadré « Notifications sur cet appareil ».
// Affiché en haut de la page /notifications. Selon l'état :
//   • inactif         → bouton « Activer » (geste requis sur iPhone)
//   • actif           → confirmation + « Désactiver »
//   • ios-a-installer → explication : ajouter PedaClic à l'écran d'accueil
//   • refuse          → comment réautoriser dans les réglages
//   • non-supporte / non-configure → message discret
// ============================================================

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import {
  etatPush,
  activerPush,
  desactiverPush,
  type EtatPush,
} from '../../services/pushService';

const styleCarte: React.CSSProperties = {
  border: '1px solid #bfdbfe',
  background: '#eff6ff',
  borderRadius: 12,
  padding: '0.9rem 1rem',
  marginBottom: '1.25rem',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '0.75rem',
};

const styleBouton: React.CSSProperties = {
  padding: '0.5rem 1rem',
  borderRadius: 8,
  border: 'none',
  background: '#2563eb',
  color: '#fff',
  fontWeight: 600,
  cursor: 'pointer',
  fontSize: '0.9rem',
};

const ActivationPush: React.FC = () => {
  const { currentUser } = useAuth();
  const [etat, setEtat] = useState<EtatPush | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'erreur'; texte: string } | null>(null);

  const rafraichir = useCallback(async () => {
    setEtat(await etatPush(currentUser?.uid).catch(() => 'non-supporte' as EtatPush));
  }, [currentUser?.uid]);

  useEffect(() => { void rafraichir(); }, [rafraichir]);

  if (!currentUser || etat === null || etat === 'non-configure') return null;

  const activer = async () => {
    setEnCours(true);
    setMessage(null);
    try {
      await activerPush(currentUser.uid);
      setMessage({ type: 'ok', texte: 'Notifications activées sur cet appareil.' });
    } catch (e) {
      setMessage({ type: 'erreur', texte: e instanceof Error ? e.message : 'Activation impossible.' });
    } finally {
      setEnCours(false);
      void rafraichir();
    }
  };

  const desactiver = async () => {
    setEnCours(true);
    setMessage(null);
    try {
      await desactiverPush();
      setMessage({ type: 'ok', texte: 'Notifications désactivées sur cet appareil.' });
    } finally {
      setEnCours(false);
      void rafraichir();
    }
  };

  return (
    <section style={styleCarte} aria-label="Notifications sur cet appareil">
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <strong style={{ display: 'block', color: '#1e3a8a', marginBottom: 2 }}>
          📲 Notifications sur cet appareil
        </strong>
        <span style={{ fontSize: '0.85rem', color: '#334155' }}>
          {etat === 'actif' && 'Activées : vous serez prévenu même quand PedaClic est fermé.'}
          {etat === 'inactif' && 'Recevez vos notifications PedaClic directement sur ce téléphone ou cet ordinateur.'}
          {etat === 'ios-a-installer' && (
            <>Sur iPhone et iPad, ajoutez d&apos;abord PedaClic à l&apos;écran d&apos;accueil
              (Partager › « Sur l&apos;écran d&apos;accueil »), puis ouvrez-le depuis son icône
              et revenez sur cette page (iOS 16.4 ou plus récent).</>
          )}
          {etat === 'refuse' && (
            <>Les notifications sont bloquées pour PedaClic. Autorisez-les dans les réglages
              du téléphone (ou du navigateur), puis rechargez cette page.</>
          )}
          {etat === 'non-supporte' && 'Ce navigateur ne prend pas en charge les notifications push.'}
        </span>
        {message && (
          <span
            role={message.type === 'erreur' ? 'alert' : 'status'}
            style={{ display: 'block', marginTop: 4, fontSize: '0.82rem', fontWeight: 600, color: message.type === 'erreur' ? '#b91c1c' : '#15803d' }}
          >
            {message.texte}
          </span>
        )}
      </div>

      {etat === 'inactif' && (
        <button type="button" style={styleBouton} onClick={activer} disabled={enCours}>
          {enCours ? 'Activation…' : 'Activer les notifications'}
        </button>
      )}
      {etat === 'actif' && (
        <button
          type="button"
          style={{ ...styleBouton, background: '#fff', color: 'var(--pc-800)', border: '1px solid var(--pc-300)' }}
          onClick={desactiver}
          disabled={enCours}
        >
          {enCours ? '…' : 'Désactiver'}
        </button>
      )}
    </section>
  );
};

export default ActivationPush;
