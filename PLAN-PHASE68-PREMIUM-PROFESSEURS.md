# PLAN — Phase 68 : Premium Professeurs (Basique / Mensuel / Annuel)

> Statut : **maquettes validées le 19/12/2026 — rien n'est codé ni déployé.**
> Maquettes : https://claude.ai/artifact/Smz33CkgNejrBFJ5TWhgbd
> Principe : chaque étape est testée en local, puis validée par Kadou avant la suivante.
> Mise en production uniquement sur feu vert explicite.

---

## 1. Décisions validées

| | Basique (gratuit) | Mensuel — 3 500 FCFA / mois | Annuel — 30 000 FCFA / an |
|---|---|---|---|
| Matières | 1 | 3 | illimitées |
| Classes | 1 | 5 | illimitées |
| Cahiers de textes | 1 (lié à la classe) | 5 | illimités |
| Élèves par classe | 8 | illimités | illimités |
| Établissements | 1 | 1 | plusieurs |
| Quiz classiques | 3 actifs, 10 questions, 4 options | illimités | illimités |
| Quiz avancés, import de quiz | — | oui | oui |
| Évaluations surveillées | — | oui | oui |
| Contenus Premium élèves | — | oui | oui |
| Générateur IA (+ séquences, ebooks) | **5 / mois, Quiz auto-généré seul** (10 questions max), autres cartes grisées | **30 / mois** | **300 / an** |
| Cellules, cours en ligne, médiathèque | — | — | oui |

- Les élèves voient **gratuitement** les quiz que leur professeur leur destine (déjà vrai depuis la Phase 61 : à conserver).
- Expiration : aucune donnée supprimée ; retour au Basique, données consultables.
- Mensuel → Annuel à tout moment ; les jours restants sont reportés.
- **PayTech seul** agrégateur de paiement (Moneroo retiré).
- Abonnés actuels : droits conservés jusqu'à la fin de l'abonnement en cours.

**Révision du 30/12/2026** (branche `tarifs-quotas-2027`, site et serveur) : quotas IA 30 / mois et 300 / an au lieu de 50 et 150 / mois ; une correction de sujet compte une génération par partie ; anciennes formules : 150 / mois jusqu'à leur échéance ; élèves : 7 cours à 3 000 FCFA, 6 mois à 17 500 FCFA.

## 2. Constats du code (19/12/2026)

1. `AIGenerator.tsx` vérifie le quota **à l'enregistrement** seulement : la génération elle-même n'est pas limitée.
2. `usageMois` / `moisUsage` / `usageRessourcesTotal` sont modifiables par l'utilisateur (absents de la liste protégée de `users` dans `firestore.rules`).
3. `illimite_1an` et `a_la_carte_tous` sont illimitées (`estPremiumPro`).
4. Restes Moneroo : `src/services/monerooService.ts`, `src/pages/PremiumConfirmationPage.tsx` (lit les paramètres Moneroo), `src/styles/PremiumPage.css`, commentaires de `src/App.tsx`.
5. Cahier de textes et quiz entièrement réservés au Premium (`CahierTextesPage.tsx` l. 232, `ProfQuizPage.tsx` l. 90, règle `isProfPremiumActif()` sur `quizzes`).
6. Le serveur Railway (dépôt `pedaclic-backend`) n'est pas dans ce dossier : il faudra y travailler (étape 2).

### Constats du serveur `pedaclic-backend` (lu le 19/12/2026, commit 82bf2f9) — failles DÉJÀ en production
- **S1 — Notification PayTech non vérifiée** (`server.js`, `POST /api/paytech/notify`) : la fonction `verifyWebhookSignature` existe mais n'est jamais appelée ; aucun contrôle du montant ni du double traitement. N'importe qui peut envoyer un faux « payment_success » pour sa propre transaction en attente et obtenir le Premium gratuitement (ou le prolonger en répétant l'envoi).
- **S2 — `/api/generate` sans authentification** (`generate-route.js`) : seule la limite de 20 appels/heure par adresse IP protège le crédit IA ; aucun contrôle de compte, de rôle ni d'abonnement. Le site appelle d'ailleurs cette route sans jeton.
- **S3 — Formules refusées** : `/api/payment/initiate` n'accepte que `mensuel` et `annuel` (2 000 / 20 000 FCFA, schéma Zod), alors que la page Premium envoie `a_la_carte_1/3/7/tous` et `illimite_*` → refus « Données invalides » : d'après le code, le paiement PayTech de la page actuelle ne peut pas aboutir.
- **S4 — Champ de formule** : l'activation écrit `premiumFormule`, alors que le site lit `subscriptionPlan`.
- **S5 — Retour après paiement** : `successUrl` = `https://www.pedaclic.sn/payment-success.html`, page absente du site.
- Restes Moneroo côté serveur : `routes/moneroo.js`, `config/moneroo-config.js`, montage dans `server.js` ; route `routes/paytech-webhook.js` (non montée, vérification factice).

## 3. Étapes

### Étape 0 — Préalables — ✅ FAITE (branche `phase68`, `firestore-rules-backup-phase68.txt`, dépôt serveur accessible)
- Accès au dépôt `pedaclic-backend` (PayTech, `/api/generate`).
- Branche `phase68` des deux côtés ; sauvegarde des règles : `firestore-rules-backup-phase68.txt`.

### Étape 1 — Configuration centrale (aucun effet visible) — ✅ FAITE le 19/12/2026 (non commitée)
- `src/config/phase68.ts` : interrupteur `PHASE68_ACTIVE = false` (même principe que `phase67.ts`).
- `src/types/premiumPlans.ts` : formules `prof_mensuel` et `prof_annuel` (prix, `dureeJours` 30 / 365), table `LIMITES_PROF` (tableau ci-dessus), `getLimitesProf(user)`, `getQuotaGenerations(user)` → 5 / 50 / 150, `typesGenerationAutorises(user)`.
- Les formules élèves existantes restent **inchangées**.

### Étape 2 — Serveur Railway (`pedaclic-backend`) — ✅ EN LIGNE le 20/12/2026 : site `ea565c3` (idDemande), serveur PR #6 fusionnée (`bfec3c3`)
- ✅ **Correctifs S1 à S7 préparés le 19/12/2026** (voir `INTEGRATION-PHASE68-SECURITE.md`) ;
- Puis, sur cette base : formules professeurs dans l'IPN, quota mensuel IA (ci-dessous).
- `/api/payment/initiate` : accepte `prof_mensuel` / `prof_annuel` **seulement si le compte est professeur validé** ; le prix est lu côté serveur, jamais envoyé par le navigateur.
- Notification PayTech (IPN) : active `isPremium`, `subscriptionPlan`, `subscriptionEnd` (report des jours restants en cas de passage Mensuel → Annuel).
- `GET /api/payment/status?ref=…` pour la page de retour.
- `/api/generate` : **contrôle et décompte du quota AVANT l'appel à l'IA**, compteur dans `quotas_ia/{uid}` (écrit uniquement par le serveur) ; Basique → `quiz_auto` seul, 10 questions max ; réponse 429 « quota atteint ».
- `GET /api/quota` → `{ usage, limite, typesAutorises, resetLe }`.

### Étape 3 — Limites Basique / Mensuel : le serveur arbitre (décision du 20/12/2026) — ✅ EN LIGNE le 20/12/2026 (site + règles `8fad287`) ; matières classe/cahier harmonisées (site `0050d7c`, serveur PR #9 `7724d08`) ; recette en cours
Les règles Firestore ne savent pas compter. Principe retenu : **jeton de création à usage unique**.
Un professeur qui dépasse déjà une limite garde tout ; seul l'ajout est bloqué.

- **3a — Serveur** ✅ PRÊTE : `POST /api/limites/autoriser` compte les vrais documents et dépose
  `jetons_creation/{id}` (10 min). PR #7 : https://github.com/pedaclic/pedaclic-backend/pull/7 (sans effet tant que rien ne l'appelle).
  - ressources du prof : `{uid}_classe`, `{uid}_cahier`, `{uid}_etablissement`, `{uid}_quiz` (+ matière) ;
  - élèves d'une classe Basique : `eleve_{groupeId}_{eleveId}` (code d'invitation exigé pour l'élève).
- **Tests des règles** ✅ 26/26 réussis sur l'émulateur (20/12/2026) ; PR #8 fusionnée (`58d2803`, quiz IA hors décompte).
- **3b — Site** : avant chaque création (classe, cahier, établissement, quiz classique, inscription
  d'élève par code ou directe), demander le jeton ; s'il y en a un, créer le document ET supprimer
  le jeton dans le même `writeBatch`. Annuel / admin : inchangé.
- **3c — Règles** (déployées AVEC 3b) :
  - création sans jeton permise seulement aux professeurs Annuel (dont anciennes formules actives) et à l'admin ;
  - sinon : jeton existant, valide, du demandeur, de la bonne matière, et supprimé dans le même lot ;
  - quiz classiques Basique : ≤ 10 questions, ≤ 4 options (création ET modification) ;
  - `jetons_creation` : lecture/suppression par le demandeur, aucune création navigateur ;
  - fonctions réservées à l'Annuel (cellules, cours en ligne, médiathèque) : refusées au Mensuel ;
  - `usageMois` / `moisUsage` / `usageRessourcesTotal` protégés **à l'étape 5** (quand le site cesse de les écrire).

### Étape 4 — Page Premium par rôle
- `/premium` affiche `PremiumProfPage` pour un professeur, la page élève actuelle sinon.
- Nouveaux fichiers commentés : `src/pages/Premium/PremiumProfPage.tsx`, `PremiumProfPage.css`.

### Étape 5 — Générateur IA
- Jauge du quota en tête (lue sur `/api/quota`) ; contrôle avant génération.
- Basique : grille des 8 types, seul « Quiz auto-généré » actif, les autres grisés avec incitation.
- Messages « quota atteint » et lien vers les formules.

### Étape 6 — Espace professeur en Basique
- Ouverture du cahier de textes et des quiz classiques dans les limites.
- Compteurs du tableau de bord (`ProfDashboard.tsx`) et fenêtre « limite atteinte ».
- Correction du bouton « Passer au Premium — 2 000 FCFA/mois » écrit en dur.

### Étape 7 — Nettoyage paiement
- Suppression de `monerooService.ts` ; réécriture de `PremiumConfirmationPage.tsx` pour PayTech ; commentaires et CSS mis à jour.

### Étape 8 — Reprise des abonnés et recette
- Script admin : liste des professeurs abonnés et correspondance avec les nouvelles formules.
- Tests avec admin@pedaclic.sn, zaynaksow@gmail.com (prof Premium), un prof Basique de test, lallamksow@gmail.com (élève).
- Puis, sur feu vert : `npm run deploy:prod` + déploiement du serveur.

## 4. Après la Phase 68 — mises à jour de dépendances (audit npm du 20/12/2026)
Aucune urgence (analyse : outils de compilation, ou failles non exploitables dans PedaClic). À faire comme une phase à part, avec tests :
1. `react-router-dom` 6 → 7 (redirections ouvertes, ReDoS ; PedaClic n'utilise pas d'adresse de redirection venue de l'URL) ;
2. `firebase` 12 → 13 (`@grpc/grpc-js`, utilisé seulement hors navigateur) ;
3. `xlsx` → version officielle 0.20.3 de SheetJS (hors npm) ; PedaClic n'utilise que l'écriture (export des notes).
Ne pas lancer `npm audit fix --force`. `react-is` est désormais déclaré explicitement (requis par recharts).
