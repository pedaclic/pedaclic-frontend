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
| Générateur IA (+ séquences, ebooks) | **5 / mois, Quiz auto-généré seul** (10 questions max), autres cartes grisées | 50 / mois | 150 / mois |
| Cellules, cours en ligne, médiathèque | — | — | oui |

- Les élèves voient **gratuitement** les quiz que leur professeur leur destine (déjà vrai depuis la Phase 61 : à conserver).
- Expiration : aucune donnée supprimée ; retour au Basique, données consultables.
- Mensuel → Annuel à tout moment ; les jours restants sont reportés.
- **PayTech seul** agrégateur de paiement (Moneroo retiré).
- Abonnés actuels : droits conservés jusqu'à la fin de l'abonnement en cours.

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

### Étape 2 — Serveur Railway (`pedaclic-backend`) — ✅ PRÊTE le 20/12/2026 : PR #6 (https://github.com/pedaclic/pedaclic-backend/pull/6), non fusionnée ; site : `idDemande` ajouté (non commité)
- ✅ **Correctifs S1 à S7 préparés le 19/12/2026** (voir `INTEGRATION-PHASE68-SECURITE.md`) ;
- Puis, sur cette base : formules professeurs dans l'IPN, quota mensuel IA (ci-dessous).
- `/api/payment/initiate` : accepte `prof_mensuel` / `prof_annuel` **seulement si le compte est professeur validé** ; le prix est lu côté serveur, jamais envoyé par le navigateur.
- Notification PayTech (IPN) : active `isPremium`, `subscriptionPlan`, `subscriptionEnd` (report des jours restants en cas de passage Mensuel → Annuel).
- `GET /api/payment/status?ref=…` pour la page de retour.
- `/api/generate` : **contrôle et décompte du quota AVANT l'appel à l'IA**, compteur dans `quotas_ia/{uid}` (écrit uniquement par le serveur) ; Basique → `quiz_auto` seul, 10 questions max ; réponse 429 « quota atteint ».
- `GET /api/quota` → `{ usage, limite, typesAutorises, resetLe }`.

### Étape 3 — Règles Firestore
- `users` : ajouter `usageMois`, `moisUsage`, `usageRessourcesTotal` à la liste protégée.
- `quotas_ia/{uid}` : lecture par le propriétaire, aucune écriture navigateur.
- Compteurs `compteurs_prof/{uid}` (matières, classes, cahiers, quiz actifs) mis à jour **dans le même lot** que la création ou la suppression ; la règle vérifie avec `getAfter()` que le compteur augmente de 1 et reste sous la limite du plan.
- `quizzes` (classiques) : création ouverte au Basique dans ses limites ; `quizzes_v2` reste Premium.
- `groupes_prof` : `nombreInscrits` ≤ 8 si le professeur n'est pas Premium.
- `scripts/verifier-regles-firestore.cjs` : nouveaux contrôles Phase 68.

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
