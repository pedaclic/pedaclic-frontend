# Rôle et contexte
Tu es un développeur Full-Stack Senior (React 19, Vite 7, TypeScript, CSS natif, Firebase Auth / Firestore / Storage, backend Node/Express sur Railway).
Nous développons la **Phase 67 — « Évaluation surveillée en direct »** de la plateforme éducative **PedaClic** (« L'école en un clic », pedaclic.sn), utilisée par des élèves sénégalais de la 6ème à la Terminale, majoritairement sur **téléphone Android** et avec un **réseau parfois instable**.

## Contraintes du projet existant (à respecter impérativement)
- **Styles** : pas de Tailwind. CSS natif, un fichier par module dans `src/styles/` (ex. `src/styles/EvaluationSurveillee.css`), classes nommées en kebab-case, couleurs et polices de l'interface via les variables de `src/globals.css` (`--color-primary`, `--color-error`, etc. ; la charte bleu marine / rouge est réservée aux documents pédagogiques). Icônes : `lucide-react`.
- **Conventions** : voir `CONVENTIONS.md` (composants PascalCase, hooks `useXxx`, services dans `src/services/`, types dans `src/types/`). Code **commenté en français** (HTML/JSX et CSS), avec l'en-tête de fichier habituel (phase, rôle, placement).
- **Firestore** : `experimentalForceLongPolling: true` et `persistentLocalCache` sont déjà actifs dans `src/firebase.ts` — ne pas les modifier.
- **Classes** = collection `groupes_prof` ; appartenance élève vérifiable par règle via `membres_groupe/{groupeId}_{eleveId}` (fonction `membreDe(gid)` dans `firestore.rules`) ; liste des élèves via `inscriptions_groupe`. Sélecteur de classes : réutiliser `quizCibleService.getCiblesQuiz({ profId })`.
- **Quiz** : la session réutilise un quiz **existant** — en priorité les quiz avancés (`quizzes_v2`, type `QuizAvance`, qui possède déjà `melangerQuestions`, `melangerOptions`, `duree`), éventuellement les quiz classiques (`quizzes`). Référence au format `"<nature>:<id>"` (ex. `"avance:abc123"`).
- **Résultats** : le résultat final doit alimenter les statistiques de suivi existantes (`quiz_results_v2` / `quiz_results`, suivi élève, feuilles de notes), sans dupliquer la logique de correction (`corrigerQuiz` dans `quizAdvancedService.ts`).
- **Sécurité** : l'audit Firestore du 09/12/2026 et la Phase 61 ont durci les règles. Aucune nouvelle règle ne doit rouvrir une faille corrigée ; toute modification de `firestore.rules` passe par `scripts/verifier-regles-firestore.cjs` et `npm run deploy:rules`. Règle finale `match /{document=**}` = refus par défaut.
- **Réutiliser** : `useOnlineStatus` (hook réseau existant), `useAuth`, `pushService` / `notificationService` (notification d'ouverture de session, optionnelle).

# ⚠️ RÈGLE CRITIQUE : maquette avant code
NE GÉNÈRE ET NE MODIFIE AUCUN FICHIER DE CODE POUR L'INSTANT.
Ta première tâche consiste exclusivement à produire :
1. Une **maquette textuelle / wireframe** (et arbre de composants React) pour :
   - la **vue Enseignant** : configuration de la session + salle de contrôle en direct (version ordinateur ET version téléphone) ;
   - la **vue Élève** : salle d'attente avec compte à rebours, écran de passage verrouillé, modale d'avertissement, bannière hors-ligne, écran de fin.
2. Le **schéma de données Firestore** proposé (collections, documents, champs, statuts, index composites nécessaires) **et le projet de règles de sécurité** correspondant.
3. La **liste des fichiers à créer ou modifier** (chemins exacts dans le projet), y compris `App.tsx` (routes), `firestore.rules`, `firestore.indexes.json`, et le futur `INTEGRATION-PHASE67.md`.
4. La prise en compte des **décisions retenues** (voir § 8).
Attends ma validation explicite avant d'écrire la moindre ligne de code. Ensuite, le code sera livré par étapes, avec pour chaque étape la procédure d'intégration pas à pas et les tests à faire avec les comptes de test.

---

# Cahier des charges fonctionnel

## 1. Ciblage individuel ou collectif
Lors de la création d'une session, l'enseignant assigne l'épreuve à :
- **une ou plusieurs de SES classes** (`groupes_prof` dont il est propriétaire) ;
- **un ou plusieurs élèves précis** de ses classes (multi-sélection avec recherche par nom / classe) ;
- un mélange des deux (ex. toute la 3e A + 2 élèves de la 3e B).
La liste ciblée est **figée à la création** en une liste d'`eleveIds` (dénormalisée), pour que les règles puissent vérifier l'accès sans requête coûteuse. L'admin peut tout voir.

## 2. Créneau et durée
- `debutLe` et `finLe` (date/heure). L'élève ne peut démarrer que dans ce créneau : compte à rebours s'il arrive trop tôt, fermeture automatique à `finLe`.
- **Durée individuelle maximale** optionnelle (ex. créneau 8h–10h, 30 min dès que l'élève clique sur « Commencer ») ; l'échéance individuelle = min(`demarreLe` + durée, `finLe`).
- Une seule participation par élève et par session.

## 3. Suivi en direct (salle de contrôle enseignant)
Écoute temps réel (`onSnapshot`) de la sous-collection des participants, sans rechargement :
- état de chaque élève : `en_attente` | `en_cours` | `termine` | `interrompu` (fin forcée par l'enseignant ou par le seuil d'avertissements) | `absent` (jamais démarré à la clôture) ;
- progression : question actuelle / total (ex. `7 / 20`), pourcentage, nombre de réponses enregistrées ;
- temps écoulé / restant ;
- compteur d'alertes de sortie (badge rouge si > 0) et heure du dernier incident ;
- présence **en ligne / déconnecté** : Firestore n'a pas de `onDisconnect` — utiliser un **battement de présence** (`derniereActivite` mis à jour toutes les ~30 s) et afficher « déconnecté » au-delà d'environ 75 s sans signal. Pas de Realtime Database.
- Filtres et tri (par état, par nombre d'alertes), affichage utilisable sur téléphone.

## 4. Contrôle et interruption à distance
Depuis la salle de contrôle :
- mettre fin pour **un élève**, pour **une sélection** (cases à cocher), ou pour **tous** (bouton d'arrêt global + modale de confirmation) ;
- prolonger le temps d'un élève (cas de coupure réseau ou d'élève à besoins particuliers) ;
- dès que l'état d'un participant passe à `interrompu` ou que la session passe à `cloturee`, l'interface élève se verrouille, envoie ses réponses en attente et affiche : « L'enseignant a mis fin à cette évaluation ».
- **Verrouillage réel côté règles** : après clôture (état final, ou `request.time` > échéance + marge de quelques minutes pour vider la file hors-ligne), plus aucune écriture de réponse n'est acceptée. Le verrouillage ne doit pas dépendre du seul navigateur de l'élève.
- **Finalisation des élèves déconnectés** : un élève qui a fermé son téléphone ne pourra pas « soumettre ». Les réponses déjà enregistrées doivent quand même produire un résultat (voir § 8, point A).

## 5. Détection de sortie de fenêtre
- Écouteurs `visibilitychange` (changement d'onglet / application, écran éteint) et `blur` / `focus` (perte de focus), **dédoublonnés** : un même départ ne doit compter qu'une fois (blur + visibilitychange arrivent souvent ensemble), avec une tolérance courte (≈ 2 s) pour ignorer les faux positifs (notification déroulée, clavier Android).
- À chaque incident : incrémenter `nbSorties` (`increment(1)`) et journaliser l'événement (type, heure, durée d'absence). Les horodatages serveur ne pouvant pas être placés dans un tableau Firestore, utiliser une **sous-collection d'événements** (ou un tableau borné avec horodatage client, à justifier).
- Au retour : **modale bloquante** « Attention : vous avez quitté la fenêtre d'évaluation (avertissement X / Y). Cet incident est signalé à votre enseignant. »
- **Seuil configurable** par l'enseignant : soumission automatique au N-ième avertissement, ou avertissements illimités avec simple journalisation.
- Les incidents survenus hors-ligne sont mis en file et envoyés au retour du réseau.

---

# 6. Sécurité et fiabilité
1. **Sauvegarde automatique** : chaque réponse est écrite dans le document du participant (debounce léger pour les champs texte / essais). La persistance locale Firestore déjà active sert de file d'attente hors-ligne ; afficher « Enregistré » / « En attente d'envoi » à partir de `hasPendingWrites`. Un rechargement de page reprend l'élève exactement où il en était.
2. **Protection anti-triche de base** (dissuasive, pas infaillible — le dire dans l'interface enseignant) :
   - désactivation copier / coller / couper, sélection de texte et clic droit sur les énoncés (le collage reste possible pour les réponses longues si l'enseignant l'autorise ? → à arbitrer) ;
   - option **plein écran** (Fullscreen API) avec détection de sortie comptée comme incident. Prévoir le repli si l'API n'est pas disponible (iOS Safari, certaines webviews) : l'option ne doit jamais bloquer un élève.
3. **Ordre aléatoire stable par élève** : à partir des options `melangerQuestions` / `melangerOptions` du quiz (ou d'options de session qui les remplacent), calculer l'ordre une fois au démarrage (générateur pseudo-aléatoire initialisé par `sessionId + eleveId`) et le **stocker dans le document du participant**, pour qu'un rechargement ne change rien.
4. **Horloge fiable** : toutes les dates de référence sont des `serverTimestamp()`, et les règles vérifient le créneau avec `request.time`. Côté client, calculer le décalage entre l'horloge locale et l'heure serveur (à partir d'une écriture `serverTimestamp`) pour afficher un compte à rebours juste, même si l'élève a changé l'heure de son téléphone.
5. **Résilience réseau** : bannière discrète si la connexion est perdue (`useOnlineStatus`), resynchronisation automatique ; consommation de données minimale (pas d'écoute de la session entière côté élève : uniquement son document participant + le document session).
6. **Confidentialité des corrigés** : aujourd'hui, un quiz `quizzes_v2` contient ses bonnes réponses (`isCorrect`, `reponsesAcceptees`) et la note est calculée dans le navigateur. Pour une évaluation surveillée, c'est la faille principale (les réponses sont lisibles via les outils du navigateur). Proposer une solution (voir § 8, point A) et indiquer clairement ses limites.
7. **Règles Firestore** : l'élève ne lit que la session qui le cible et **son** document participant ; il ne peut modifier que ses réponses, sa progression, sa présence et ses incidents (jamais `etat` vers un état autre que `termine`, jamais les compteurs à la baisse, jamais l'échéance) ; l'enseignant propriétaire lit tout et ne modifie que les champs de contrôle (état, prolongation). Vérifier aussi les accès des parents (aucun accès au direct).

---

# 7. Livrables après validation
- Code découpé en étapes testables ; chaque fichier commenté en français (JSX et CSS).
- `INTEGRATION-PHASE67.md` : fichiers à créer / remplacer, ajout des routes dans `App.tsx`, points d'entrée dans l'interface (ex. bouton « Lancer en évaluation surveillée » sur la liste des quiz du prof, carte « Évaluation en cours » sur le tableau de bord élève), règles et index à déployer (`npm run deploy:rules`), puis `npm run deploy:prod`.
- Plan de test pas à pas avec les comptes de test (admin, élève de test), y compris : coupure réseau en cours d'épreuve, rechargement de page, changement d'heure du téléphone, sortie d'application sur Android, arrêt global par l'enseignant, élève qui ferme son téléphone avant la fin.

# 8. Décisions retenues (à intégrer dans la conception)
A. **Correction côté serveur (backend Railway, firebase-admin)** :
   - au lancement de la session, le backend crée un **sujet sans corrigé** (énoncés + choix, sans `isCorrect` ni `reponsesAcceptees`) lisible par les seuls élèves ciblés ; le quiz source n'est jamais lu par l'élève pendant l'épreuve ;
   - le quiz source d'une évaluation surveillée ne doit pas être publié en accès libre aux élèves (sinon le corrigé reste lisible) : le prévoir dans l'interface (avertissement ou statut dédié) ;
   - à la fin (soumission, fin forcée, seuil, échéance), le backend corrige avec la logique de `corrigerQuiz` et écrit le résultat dans `quiz_results_v2`, **y compris pour les élèves déconnectés**, à partir des réponses déjà enregistrées ;
   - appels authentifiés par jeton Firebase (`Authorization: Bearer`), comme le générateur IA ; réveil du serveur (`/api/health`) à l'ouverture de la salle de contrôle ; bouton « Relancer la correction » si le serveur n'a pas répondu, les réponses restant en sécurité dans Firestore.
B. **Accès sans Premium** : une évaluation surveillée assignée par un professeur est accessible à tous les élèves ciblés, Premium ou non (c'est le professeur qui est abonné). Le Premium continue de régir les quiz en libre entraînement.
C. **Quiz avancés uniquement** (`quizzes_v2`), ce qui inclut les quiz importés de la Phase 63. Quiz classiques : hors périmètre de la Phase 67.
D. **Correction manuelle** : les essais reçoivent la note automatique partielle et l'état « correction en attente » ; l'enseignant finalise avec `corrigerEssai` ; l'élève ne voit sa note qu'une fois la copie complète corrigée. Les questions d'**enregistrement vocal** sont exclues de la Phase 67 (message clair si le quiz en contient).
E. **Collage interdit par défaut**, avec une option « autoriser le collage » dans la configuration de la session. Toute tentative de collage est journalisée (visible par l'enseignant) sans compter dans le seuil des sorties de fenêtre.
