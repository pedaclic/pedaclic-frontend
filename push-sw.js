/* ============================================================
 * PedaClic — push-sw.js
 * ------------------------------------------------------------
 * ★ 06/12/2026 — Notifications PUSH (Firebase Cloud Messaging).
 * Script importé dans le service worker généré par vite-plugin-pwa
 * (vite.config.ts › workbox.importScripts). Il ne touche ni au cache
 * ni au fonctionnement hors-ligne : il ajoute seulement deux écouteurs.
 *
 *  • push              : affiche la notification envoyée par le serveur
 *                        (relais Railway). Toujours affichée : Safari/iOS
 *                        retire l'autorisation si un push reste invisible.
 *  • notificationclick : ouvre (ou réutilise) PedaClic sur la page liée.
 *                        Seuls les liens INTERNES au site sont acceptés.
 * ============================================================ */

/* global self, clients */

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { data: { corps: event.data ? event.data.text() : '' } };
  }
  // Format FCM : { data: {...}, notification?: {...}, from, fcmMessageId }
  const data = payload.data || {};
  const notif = payload.notification || {};

  const titre = data.titre || notif.title || 'PedaClic';
  const options = {
    body: data.corps || notif.body || 'Vous avez une nouvelle notification.',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-96x96.png',
    tag: data.notifId || undefined,     // évite les doublons d'une même notification
    renotify: false,
    data: { url: data.url || '/notifications' },
    lang: 'fr',
  };

  event.waitUntil(self.registration.showNotification(titre, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  // Lien interne uniquement (chemin « /… ») ; sinon page des notifications.
  let chemin = (event.notification.data && event.notification.data.url) || '/notifications';
  if (typeof chemin !== 'string' || !chemin.startsWith('/') || chemin.startsWith('//')) {
    chemin = '/notifications';
  }
  const cible = new URL(chemin, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
      // Réutilise une fenêtre PedaClic déjà ouverte
      for (const f of fenetres) {
        if (new URL(f.url).origin === self.location.origin && 'focus' in f) {
          return f.focus().then(() => ('navigate' in f ? f.navigate(cible) : undefined));
        }
      }
      return clients.openWindow ? clients.openWindow(cible) : undefined;
    })
  );
});
