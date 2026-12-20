# INTEGRATION — Phase 68 : correctifs de sécurité (paiement, IA, e-mails)

> Préparé le 19/12/2026. **Rien n'est déployé ni envoyé sur GitHub.**
> PayTech n'est branché qu'en **sandbox** : ces correctifs gardent le mode test par défaut.

## 1. Ce qui est corrigé

### Serveur `pedaclic-backend` — branche `phase68/securite-paiement`, **PR #5** : https://github.com/pedaclic/pedaclic-backend/pull/5 (non fusionnée)
| # | Faille | Correction |
|---|---|---|
| S1 | Notification PayTech acceptée sans vérification → Premium gratuit, prolongeable à volonté | Signature vérifiée (HMAC `hmac_compute`, sinon SHA256), environnement et montant contrôlés, traitement **unique**, utilisateur lu dans notre transaction |
| S1b | Le code attendait `payment_success`, que PayTech n'envoie pas (`sale_complete` / `sale_canceled`) ; en-têtes `API-KEY` au lieu de `API_KEY` ; `env: 'prod'` imposé | Valeurs de la documentation officielle ; `PAYTECH_ENV=test` par défaut |
| S2 | `/api/generate` publique (crédit IA consommable par n'importe qui) | Jeton Firebase + professeur Premium ou admin |
| S3 | Formules de la page Premium refusées par le serveur | Grille unique `config/plans.js` (élèves + `prof_mensuel` / `prof_annuel`), prix fixés par le serveur, formule contrôlée selon le rôle |
| S4 | Formule écrite dans `premiumFormule`, le site lit `subscriptionPlan` | Les deux champs sont écrits |
| S5 | Retour vers `payment-success.html` (inexistante) | Retour vers `/premium/confirmation?ref=…` |
| S6 | `/api/notifications/send-email` publique, HTML non échappé (hameçonnage au nom de PedaClic) | Jeton, rôle prof/admin, destinataire inscrit, HTML échappé, liens internes seulement, 30 envois/heure |
| S7 | `/api/licences/moneroo-webhook` public (licences gratuites) ; secret admin des licences contourné si `ADMIN_SECRET` absent | Webhook supprimé ; secret obligatoire (≥ 16 caractères), comparaison à temps constant |
| — | Moneroo | Routes et configuration supprimées |
| S8 | Un compte Premium SANS date de fin (comptes historiques, octroi sans échéance) était vu comme non Premium par le serveur | Même règle que le site et Firestore : reste Premium |

Vérifications : 28 tests automatiques (`npm test`) + 30 contrôles de bout en bout avec une base simulée, tous réussis.

### Site (ce dossier, branche `phase68`, non commité)
- `src/services/aiGeneratorService.ts`, `src/services/sequenceIAService.ts` : envoi du jeton Firebase au générateur (`enTetesAppelIA`).
- `src/pages/PremiumConfirmationPage.tsx` : réécrite pour PayTech (interroge `/api/payment/status/:ref`, 6 essais sur 30 s).
- `src/services/monerooService.ts` : supprimé ; mentions Moneroo retirées (`App.tsx`, `PremiumPage.css`).
- `firestore.rules` + `firestore-rules-phase61-etape3.txt` : `transactions` — création réservée au serveur. Garde-fou : ✅ 43 correctifs.

## 2. Ordre de mise en ligne (sur votre feu vert)

**L'ordre compte** : si le serveur passe avant le site, le générateur IA refusera les professeurs (le site n'envoie pas encore le jeton).

1. **Variables Railway** (onglet *Variables* du service) :
   - `PAYTECH_API_KEY`, `PAYTECH_API_SECRET` : clés **sandbox** PayTech ;
   - `PAYTECH_ENV` = `test` ;
   - `ADMIN_SECRET` : chaîne aléatoire d'au moins 16 caractères (sinon les routes admin des licences restent fermées) ;
   - à supprimer : `MONEROO_*`.
2. **Site** : commit sur `phase68`, puis `npm run deploy:prod` (site + règles Firestore).
   *Le site envoie le jeton ; l'ancien serveur l'ignore : aucune coupure.*
3. **Serveur** : fusionner la PR #5 dans `main` → Railway redéploie.
   Dans les journaux Railway, vérifier le démarrage sans erreur.
4. **Recette (sandbox)** :
   - professeur Premium (zaynaksow@gmail.com) : une génération IA fonctionne ;
   - élève (lallamksow@gmail.com) : `/generateur` refuse proprement ;
   - paiement d'essai PayTech sandbox (montant symbolique) → retour sur `/premium/confirmation` → « Bienvenue dans Premium » ; dans Firestore, `transactions/PED-…` passe à `completed` et `users/…` reçoit `subscriptionPlan`.
5. **Passage aux vraies clés PayTech** (plus tard) : remplacer les deux clés et mettre `PAYTECH_ENV=prod`. En production, un montant non conforme bloque l'activation.

## 3. Retour en arrière
- Serveur : rétablir le commit `82bf2f9` (« Revert » de la PR dans GitHub).
- Site : `firestore-rules-backup-phase68.txt` contient les règles d'avant.

## 4. Points restants (Phase 68, étapes suivantes)
- Quota mensuel IA par formule (5 / 50 / 150) contrôlé par le serveur ; `usageMois` encore modifiable par l'utilisateur (étape 3 des règles).
- La page Premium envoie encore `userId` / `userEmail` : accepté mais ignoré par le serveur.

## 5. Ce qui ne change pas
- **Octroi Premium par l'administrateur** (Gestion des utilisateurs → Activer Premium) : choix de la formule ET de la durée en jours, modifiable. Les formules professeurs Mensuel / Annuel y figurent désormais.
- **Professeurs déjà Premium** : leur accès est conservé, avec ou sans date de fin.
