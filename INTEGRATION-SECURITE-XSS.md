# PedaClic — Sécurité du 19/12/2026 : contenus HTML et liens de notification

## 1. Contenus HTML des professeurs (faille XSS « stockée »)
**Constat** : 32 affichages (14 fichiers) injectaient le HTML saisi par les professeurs
(quiz, cahier de textes, travaux, ressources, e-books, aperçus IA) **sans nettoyage**.
Un professeur malveillant — ou un compte professeur piraté — pouvait y glisser du code
(`<img onerror=…>`, `javascript:`…) exécuté chez les **élèves**, les **parents** et
**l'administrateur** : vol de session, actions au nom de la victime, et, chez l'admin,
prise de contrôle de toute la plateforme.

**Correctif** : `htmlRiche()` (src/utils/htmlSur.ts, DOMPurify) appliqué aux 32 affichages.
Conservé : gras, italique, couleurs, listes, tableaux, titres, images, liens (ouverts dans un
nouvel onglet, `rel="noopener noreferrer"`). Retiré : scripts, attributs d'événements,
URL `javascript:`, formulaires, cadres, objets, `<base>`.
Les vidéos intégrées des ressources et le lecteur d'e-books HTML (cadre isolé) ne passent
pas par ces affichages : inchangés.

## 2. Liens des notifications (redirection ouverte)
**Constat** : un lien de notification (saisi par un prof) était suivi tel quel ; React Router
(faille CVE-2025-68470) permettait de rediriger vers un site extérieur (`/\site-pirate`).
**Correctif** : `estLienInterneSur()` (src/utils/lienInterne.ts) dans NotificationBell et
NotificationsPage : seuls les chemins internes (« /eleve/… ») sont suivis.

## 3. Alertes `npm audit` (13) — analyse
| Paquet | Gravité | Effet réel chez PedaClic | Action |
|---|---|---|---|
| react-router-dom 6 | haute | redirection ouverte via liens dynamiques | **neutralisée** (point 2) ; montée en v7 = chantier à part |
| firebase 12 / @grpc/grpc-js | haute | concerne l'usage **serveur** (Node) de gRPC ; le site utilise WebChannel | aucune urgence ; firebase 13 = changement majeur, à planifier avec tests |
| xlsx | haute | concerne la **lecture** de fichiers Excel ; PedaClic ne fait qu'**écrire** (export des feuilles de notes) | sans effet ; pas de correctif publié sur npm |
| outils de développement (6) | — | jamais livrés aux utilisateurs | aucune |

## 4. Vérifications
`tsc` : 0 erreur · construction complète : réussie · 22 tests (attaques neutralisées,
mise en forme conservée, liens) : 22/22.

## 5. Contrôle après mise en ligne
Ouvrir avec un compte élève : un quiz avancé, une séance du cahier de textes avec mise en forme
(couleurs, listes), une ressource. L'affichage doit être **identique** à avant.
