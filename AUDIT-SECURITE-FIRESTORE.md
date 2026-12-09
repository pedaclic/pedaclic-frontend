# Audit de sécurité : règles Firestore (9 décembre 2026)

Fichier audité : `firestore.rules`, 1 428 lignes et 60 collections, croisé avec le code de l'application.

**Méthode :** pour chaque collection, on cherche qui peut lire, créer, modifier et supprimer, puis on vérifie dans le code ce que contiennent réellement les documents.

---

## 0. La cause principale : n'importe qui peut devenir « professeur »

La page d'inscription publique (`RegisterPage.tsx`) propose le rôle **Professeur**. La règle `users` accepte `role: 'prof'` à la création, et aucune validation par l'administrateur n'est demandée.

La fonction `isProf()` signifie donc en pratique **« toute personne qui a coché Professeur à l'inscription »**. Plusieurs failles ci-dessous découlent de ce point : il suffit de créer un compte professeur gratuit pour les exploiter.

---

## 1. Failles critiques

| # | Collection | Problème | Conséquence concrète |
|---|---|---|---|
| C1 | `users` | `get` est autorisé à **tout prof et tout parent**, `list` à **tout prof**. | Un faux prof peut télécharger la liste de tous les utilisateurs : noms, e-mails, classes, **codes parent des élèves**, téléphones des parents. Il s'agit de données de mineurs. |
| C2 | `feuilles_notes` | `read: if isSignedIn()` | Tout compte connecté lit **les notes et les absences de toutes les classes**. |
| C3 | `quiz_results`, `quiz_results_v2`, `progressions`, `student_stats` | Lecture par tout prof (et tout parent pour les trois premières). `quiz_results_v2` est **modifiable par tout prof**. | Les résultats de tous les élèves sont consultables, et un faux prof peut **modifier des notes de quiz**. |
| C4 | `notifications` | Création par tout prof, y compris en diffusion à **tous** (`destinataireRole: 'tous'`). Mise à jour de **tous les champs** par n'importe quel destinataire. | Un faux prof envoie un message à tous les élèves (hameçonnage). Un élève peut **réécrire le texte** d'une annonce globale. |
| C5 | `cours_sections` | `read: if true` et `write: if isAdmin() \|\| isProf()` | Le contenu des **cours Premium est lisible sans connexion**. Tout prof peut **réécrire n'importe quel cours**, y compris ceux de la plateforme. |

## 2. Failles élevées

| # | Collection | Problème | Conséquence |
|---|---|---|---|
| E1 | `groupes_prof` | Lisible par tout connecté, **code d'invitation compris**. | N'importe quel élève peut rejoindre n'importe quelle classe, puis lire ses quiz, son forum et son cahier. |
| E2 | `liens_parent_enfant` | La création ne vérifie **pas** le code parent. Seule l'application le contrôle. | Un compte « parent » peut se rattacher à **n'importe quel élève**. |
| E3 | `groupes_prof` | Un élève peut modifier presque tous les champs de **n'importe quelle classe** (nom, statut…). | Une classe peut être sabotée : renommée, archivée. |
| E4 | `matieres`, `disciplines`, `chapitres`, `emploi_du_temps`, `inscriptions_groupe`, `seances` | Modifiables par **tout prof**. | Le catalogue commun et les inscriptions des autres profs peuvent être modifiés. |
| E5 | `mediatheque` (+ Storage `mediatheque/` en `read: true`), `ressources`, `quizzes` | Le statut Premium n'est contrôlé que dans l'interface, ou contourné par `isProf()`. | Les contenus Premium sont accessibles gratuitement. |

## 3. Failles moyennes

| # | Collection | Problème |
|---|---|---|
| M1 | `messages_classe` | Les annonces et forums de **toutes les classes** sont lisibles par tout connecté. |
| M2 | `cahiers_textes`, `entrees_cahier` | Un cahier partagé est lisible par tout connecté, pas seulement par la classe. |
| M3 | `travaux_a_faire` | Lisible par tout connecté. |
| M4 | (toutes) | Aucune règle n'exige un **e-mail vérifié**. |
| M5 | `feuilles_notes` (conception) | Même correctement restreint, chaque élève reçoit la feuille **entière** et voit donc les notes de ses camarades. |

## 4. Ce qui est bien fait

- Les privilèges du profil (rôle, Premium, abonnement) ne sont **pas modifiables** par l'utilisateur (Phase 60).
- `cellules` est exemplaire : appartenance vérifiée et champs contrôlés.
- `membres_groupe`, `codes_parent`, `push_tokens`, `absences_groupe` et `emplois_du_temps_prof` sont bien protégés.
- Par défaut, tout ce qui n'est pas prévu est refusé (`match /{document=**}`).
- Un garde-fou automatique (`scripts/verifier-regles-firestore.cjs`) bloque les régressions au déploiement.

---

## 5. Plan de correction proposé

### Étape 1 : valider les comptes professeurs (cause principale)
- Nouveau champ `profValide` dans `users`, modifiable par l'admin seulement.
- `isProf()` exige `role == 'prof' && profValide == true`.
- Les professeurs existants sont validés en une fois par un script de migration.
- Un nouvel inscrit « professeur » voit un écran « Compte en attente de validation ». L'admin le valide depuis son espace.

**À décider par le propriétaire de la plateforme :** validation manuelle par l'admin, ou code d'accès « enseignant ».

### Étape 2 : corrections qui ne touchent que les règles
Elles sont rapides, sans changement visible pour les utilisateurs :
- **C4** : un destinataire ne peut modifier que `statut` et `luAt` ; la diffusion à « tous » est réservée à l'admin.
- **C5** : seul l'auteur du cours ou l'admin peut écrire dans `cours_sections` ; la lecture suit les droits du cours.
- **C3** : seul le prof du groupe peut modifier un résultat.
- **E3** : un élève ne peut modifier que `nombreInscrits` et `dateMiseAJour`.
- **E4** : le catalogue commun est réservé à l'admin ; les inscriptions au prof propriétaire.
- **E2** : la création d'un lien exige un document `codes_parent` correspondant.

### Étape 3 : corrections qui demandent d'adapter le code
- **C1** : un prof ne lit que les élèves de ses groupes, un parent que ses enfants liés. La recherche d'élèves passe par les groupes.
- **C2 / M5** : un document de notes par élève, lisible par l'élève, ses parents et son prof.
- **E1** : les codes d'invitation sont déplacés dans une collection dédiée, consultable par code exact, sur le modèle de `codes_parent`.
- **E5 / M1 / M2** : les droits de lecture sont liés à l'appartenance au groupe et au statut Premium.

Chaque étape se teste en local (`npm run dev`), puis se déploie. Toute modification de `firestore.rules` doit être reportée dans `firestore-rules-phase61-etape3.txt`, conformément à l'en-tête du fichier.

---

## 6. Corrections réalisées le 9 décembre 2026

### Étape 2 : règles seules (`firestore.rules` et `firestore-rules-phase61-etape3.txt`, à l'identique)

| Faille | Correction |
|---|---|
| C3 | `quiz_results_v2` : seul l'**auteur du quiz** modifie un résultat, et uniquement les champs de correction. |
| C4 | `notifications` : un destinataire ne modifie que `statut` et `luAt`. Un prof crée des notifications individuelles en son nom ; la diffusion « tous » est réservée à l'admin. |
| C5 | `cours_sections` : écriture réservée à l'admin et à l'**auteur du cours**. La lecture reste à traiter à l'étape 3. |
| E2 | `liens_parent_enfant` : la création exige un `codes_parent` existant qui désigne bien l'élève. Un parent ne peut plus changer d'enfant sur un lien existant. |
| E3 | `groupes_prof` : un élève ne modifie que `nombreInscrits` et `dateMiseAJour`. |
| E4 | `matieres`, `disciplines`, `chapitres`, `emploi_du_temps` : réservés à l'admin. `inscriptions_groupe` : modifiable seulement par le prof du groupe. |

Adaptation du code : `suiviSeanceService.ts` signe désormais les notifications avec l'identifiant réel du prof.

### Étape 1 : validation manuelle des professeurs
- **Règles :** `isProf()` et `isProfPremiumActif()` exigent `profValide != false`, dans Firestore comme dans Storage (`isProfOrAdmin()`). Un compte « prof » créé par inscription libre doit porter `profValide: false`. Seul l'admin peut modifier `profValide`.
- **Comptes existants :** sans le champ, ils restent **validés**. Aucune migration n'est nécessaire et il n'y a aucune coupure.
- **Application :**
  - `AuthContext.tsx` crée les nouveaux profs avec `profValide: false`.
  - `ProtectedRoute` affiche `CompteProfEnAttente` tant que le compte n'est pas validé.
  - Le panneau **« Comptes professeurs à valider »** apparaît en tête de *Admin → Utilisateurs* (`ValidationProfs.tsx`), avec les actions Valider et Refuser. Refuser désactive le compte.
- **Garde-fou :** `scripts/verifier-regles-firestore.cjs` contrôle 9 nouveaux correctifs (23 au total).

### À faire par l'administrateur après le déploiement
**Revoir la liste des professeurs existants** (Admin → Utilisateurs → filtre Rôle « Professeur »). Les comptes créés avant aujourd'hui sont validés d'office. Désactivez ceux que vous ne reconnaissez pas.

### Reste à traiter (étape 3, avec adaptation du code)
C1 (lecture des profils), C2 (feuilles de notes), lecture des résultats et progressions, E1 (codes d'invitation), E5, M1, M2, M5, et la lecture de `cours_sections`.

**Limite non corrigeable par les règles :** les scores de quiz sont calculés dans le navigateur de l'élève. Un élève techniquement habile pourrait enregistrer un faux score. Seul un calcul côté serveur (Railway) supprimerait ce risque.

---

## 7. Étape 3, lot 1 : parents et élèves limités à ce qui les concerne (9 décembre 2026, soir)

### Principe
Les liens parent ↔ enfant ont des identifiants aléatoires, que les règles ne savent pas retrouver. Deux collections à **identifiant déterministe** sont donc créées, sur le modèle de `membres_groupe` (Phase 61) :
- `parents_eleves/{parentId}_{eleveId}` : créé seulement si un lien **actif** relie ce parent à cet élève ;
- `parents_groupes/{parentId}_{groupeId}` : créé seulement si le parent suit un élève **membre** de ce groupe.

Ces documents sont créés par l'application du parent (`accesParentService.ts`) :
- **à la liaison** d'un enfant ;
- **à chaque ouverture de l'espace parent**, ce qui migre automatiquement les liens existants et suit les nouvelles classes.

### Règles modifiées

| Collection | Avant | Après |
|---|---|---|
| `users` (lecture unitaire) | tout parent | le parent lit **ses enfants** seulement |
| `quiz_results`, `quiz_results_v2`, `progressions` | tout parent | le parent lit **ses enfants** seulement |
| `inscriptions_groupe` | tout élève, tout parent | l'élève lit **ses** inscriptions, le parent celles de **ses enfants** |
| `feuilles_notes` | tout utilisateur connecté | prof du groupe, **membres** du groupe, **parents d'un membre**, admin |
| `liens_parent_enfant` | code vérifié via `codes_parent` | + le code doit être le **code actuel** d'un compte **élève** ; un lien révoqué ne peut pas être réactivé par le parent |

### Code adapté
- `parentService.ts` :
  - la liaison ne lit plus le profil de l'enfant avant le lien ; c'est la règle qui vérifie le code ;
  - `getEnfantsLies` synchronise les accès ;
  - la révocation retire l'accès.
- `FeuillesNotesView.tsx` : la vue élève et parent ne lit plus la liste de la classe (noms et e-mails des camarades). Les moyennes et le rang sont calculés à partir de la feuille elle-même. Il peut y avoir une petite différence de rang si un élève ayant quitté la classe a encore des notes.
- `StudentDashboard.tsx`, `ParentDashboard.tsx` : transmission du nom affiché.

### Avant de déployer
**Admin → tableau de bord → carte « 🛠️ Maintenance » → relancer la migration Phase 61** (idempotente). Elle garantit que chaque élève inscrit a son document `membres_groupe`, sans lequel il ne verrait plus ses notes.

### Retour arrière (si un test échoue)
```bash
git checkout f272079 -- firestore.rules firestore-rules-phase61-etape3.txt scripts/verifier-regles-firestore.cjs
npm run deploy:rules
```
Ces commandes rétablissent les règles de l'après-midi. Le nouveau code reste compatible avec elles.

### Limite connue, à traiter au lot 2
**E1, codes d'invitation lisibles par tous :** un élève averti peut encore rejoindre une classe qui n'est pas la sienne, puis en lire les notes. La correction demande une collection `codes_invitation` et la migration des codes existants.

---

## 8. Étape 3, lot 2 : codes d'invitation des classes (E1, 9 décembre 2026, nuit)

### Problème
La fiche d'une classe (`groupes_prof`), **code d'invitation compris**, était lisible par tout utilisateur connecté. Un élève pouvait donc rejoindre n'importe quelle classe, puis lire ses quiz, son forum et ses notes. Cela contournait le lot 1.

### Correction
- **Nouvelle collection `codes_invitation/{CODE}`** = `{ groupeId, profId, dateCreation }`. On ne peut la lire qu'en connaissant le **code exact** : aucune liste n'est possible hors admin. Le prof propriétaire, ou l'admin, l'écrit, et uniquement pour le code actuel de la classe.
- **`groupes_prof`** n'est plus lisible que par les profs, l'admin, les **membres** de la classe et leurs parents.
- **`inscriptions_groupe`** : un élève ne peut s'inscrire que dans une classe dont il est **membre**.
- **Rejoindre une classe** (`rejoindreGroupe`) :
  1. le code est traduit en classe via `codes_invitation` ;
  2. l'appartenance est enregistrée (`membres_groupe`) ; c'est la règle qui vérifie le code, le statut et l'échéance ;
  3. l'élève lit la classe ;
  4. il s'y inscrit.
- **Création et renouvellement d'un code :** la correspondance est créée, et l'ancienne est supprimée.
- **Auto-réparation :** à l'ouverture de ses groupes par le prof (`assurerCodesInvitation`).
- **Migration admin :** une 5ᵉ étape, « Codes d'invitation des classes », recopie les codes existants **sans les changer**.
- **Accès parent :** la synchronisation part désormais des inscriptions de l'enfant, puisque la fiche de classe n'est lisible qu'après.

### Mise en ligne
1. Déploiement (`npm run deploy:prod`).
2. **Juste après :** Admin → carte « 🛠️ Maintenance » → **Lancer la migration**. Contrôle : la ligne « Codes d'invitation, correspondances créées » doit être supérieure à 0 au premier passage, puis égale à 0 au second.
3. Entre ces deux étapes (quelques minutes), un élève qui tente de rejoindre une classe peut voir « Code invalide ». Il suffit qu'il réessaie après la migration.

### Retour arrière
```bash
git checkout 510e719 -- firestore.rules firestore-rules-phase61-etape3.txt scripts/verifier-regles-firestore.cjs
npm run deploy:rules
```
Ces commandes rétablissent les règles du lot 1. Le nouveau code reste compatible, puisque les correspondances de codes sont simplement ignorées.

### Ce qui reste
- **C1 côté profs :** un prof validé peut encore lire tous les profils.
- **Contenus Premium (E5) :** lecture des sections de cours, médiathèque, fichiers des ressources Premium.
- **Divers :** M1 (forums lisibles par tous les connectés), M2 (cahiers partagés), M5 (notes des camarades présentes dans la feuille).
