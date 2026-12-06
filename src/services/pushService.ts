// ============================================================
// PedaClic — pushService.ts
// ------------------------------------------------------------
// ★ 06/12/2026 — Notifications PUSH sur l'appareil (Firebase Cloud Messaging)
//
// Principe :
//   1. l'utilisateur appuie sur « Activer » (obligatoire sur iPhone : la
//      demande doit suivre un geste de l'utilisateur) ;
//   2. le navigateur fournit un jeton propre à l'appareil ;
//   3. le jeton est enregistré dans `push_tokens/{SHA-256 du jeton}`
//      (règles : propriétaire uniquement) ;
//   4. le serveur Railway relaie chaque nouvelle notification de la cloche
//      vers les jetons des destinataires ; le service worker l'affiche.
//
// Clé publique Web Push (VAPID) : VITE_FIREBASE_VAPID_KEY (publique par
// nature, comme les autres clés Firebase du site).
// ============================================================

import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

const VAPID_KEY = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim() || '';

/** Mémorise, pour CET appareil, le document de jeton et son propriétaire. */
const LS_CLE = 'pedaclic.push.appareil';
interface AppareilMemorise { tokenId: string; userId: string }

export type EtatPush =
  | 'non-supporte'      // navigateur sans notifications push
  | 'ios-a-installer'   // iPhone/iPad : ouvrir PedaClic depuis l'écran d'accueil
  | 'non-configure'     // clé VAPID absente du site
  | 'refuse'            // l'utilisateur a bloqué les notifications
  | 'actif'             // notifications actives sur cet appareil
  | 'inactif';          // possibles mais pas encore activées

// ─── Outils ──────────────────────────────────────────────────

function lireMemoire(): AppareilMemorise | null {
  try {
    const brut = localStorage.getItem(LS_CLE);
    return brut ? (JSON.parse(brut) as AppareilMemorise) : null;
  } catch {
    return null;
  }
}

function ecrireMemoire(v: AppareilMemorise | null): void {
  try {
    if (v) localStorage.setItem(LS_CLE, JSON.stringify(v));
    else localStorage.removeItem(LS_CLE);
  } catch {
    // Stockage indisponible (navigation privée) : sans conséquence
  }
}

/** Empreinte SHA-256 (hex, 64 caractères) : identifiant du document. */
async function empreinte(token: string): Promise<string> {
  const octets = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(octets)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function estIOS(): boolean {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints! > 1);
}

function estInstallee(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function plateforme(): string {
  const ua = navigator.userAgent || '';
  const os = estIOS() ? 'ios' : /Android/i.test(ua) ? 'android' : 'ordinateur';
  return `${os}${estInstallee() ? '-app' : '-web'}`;
}

/** Chargement à la demande du module Messaging (n'alourdit pas le site). */
async function messagingSiSupporte() {
  const m = await import('firebase/messaging');
  if (!(await m.isSupported().catch(() => false))) return null;
  const { getApp } = await import('firebase/app');
  return { m, messaging: m.getMessaging(getApp()) };
}

async function obtenirJeton(): Promise<string> {
  const ctx = await messagingSiSupporte();
  if (!ctx) throw new Error('Les notifications ne sont pas prises en charge par ce navigateur.');
  // Réutilise le service worker de l'application (vite-plugin-pwa + push-sw.js)
  const registration = await navigator.serviceWorker.ready;
  const token = await ctx.m.getToken(ctx.messaging, {
    vapidKey: VAPID_KEY,
    serviceWorkerRegistration: registration,
  });
  if (!token) throw new Error('Impossible d\'obtenir l\'autorisation de cet appareil.');
  return token;
}

async function enregistrerJeton(userId: string, token: string): Promise<void> {
  const tokenId = await empreinte(token);
  const ancien = lireMemoire();
  // Jeton renouvelé par le navigateur : on retire l'ancien document
  if (ancien && ancien.tokenId !== tokenId && ancien.userId === userId) {
    await deleteDoc(doc(db, 'push_tokens', ancien.tokenId)).catch(() => undefined);
  }
  await setDoc(doc(db, 'push_tokens', tokenId), {
    userId,
    token,
    plateforme: plateforme(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  ecrireMemoire({ tokenId, userId });
}

// ─── API publique ────────────────────────────────────────────

/** État des notifications push pour CET appareil et CET utilisateur. */
export async function etatPush(userId?: string): Promise<EtatPush> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return estIOS() && !estInstallee() ? 'ios-a-installer' : 'non-supporte';
  }
  if (estIOS() && !estInstallee()) return 'ios-a-installer';
  if (!(await messagingSiSupporte().catch(() => null))) return 'non-supporte';
  if (!VAPID_KEY) return 'non-configure';
  if (Notification.permission === 'denied') return 'refuse';
  const mem = lireMemoire();
  if (Notification.permission === 'granted' && mem && (!userId || mem.userId === userId)) return 'actif';
  return 'inactif';
}

/**
 * Active les notifications sur cet appareil.
 * À appeler UNIQUEMENT depuis un clic (exigence iPhone).
 */
export async function activerPush(userId: string): Promise<void> {
  if (!VAPID_KEY) throw new Error('Notifications non configurées sur le site (clé Web Push manquante).');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notifications refusées. Autorisez-les dans les réglages du téléphone ou du navigateur, puis réessayez.'
        : 'Autorisation non accordée.'
    );
  }
  await enregistrerJeton(userId, await obtenirJeton());
}

/** Désactive les notifications sur cet appareil (jeton supprimé partout). */
export async function desactiverPush(): Promise<void> {
  const mem = lireMemoire();
  if (mem) await deleteDoc(doc(db, 'push_tokens', mem.tokenId)).catch(() => undefined);
  try {
    const ctx = await messagingSiSupporte();
    if (ctx) await ctx.m.deleteToken(ctx.messaging);
  } catch {
    // Jeton déjà invalide : rien à faire
  }
  ecrireMemoire(null);
}

/**
 * À la déconnexion : détache l'appareil du compte (le compte suivant sur
 * ce téléphone ne recevra pas les notifications du précédent).
 * Silencieux, ne bloque jamais la déconnexion.
 */
export async function detacherAppareil(): Promise<void> {
  const mem = lireMemoire();
  if (!mem) return;
  await deleteDoc(doc(db, 'push_tokens', mem.tokenId)).catch(() => undefined);
  ecrireMemoire(null);
}

/**
 * Au chargement (utilisateur connecté) : si les notifications sont déjà
 * autorisées pour ce compte sur cet appareil, rafraîchit le jeton (les
 * navigateurs le renouvellent périodiquement). Aucune demande affichée.
 */
export async function synchroniserPush(userId: string): Promise<void> {
  try {
    if (!VAPID_KEY || !('Notification' in window) || Notification.permission !== 'granted') return;
    const mem = lireMemoire();
    if (!mem || mem.userId !== userId) return; // activé par un autre compte ou jamais activé
    await enregistrerJeton(userId, await obtenirJeton());
  } catch (e) {
    console.warn('[Push] Synchronisation impossible :', e);
  }
}
