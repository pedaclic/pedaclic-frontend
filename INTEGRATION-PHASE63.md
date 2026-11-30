# PedaClic — Phase 63 (lot A) : importer un quiz conçu hors PedaClic et le lier à une séance

> **Principe** : le fichier `.html` n'est **jamais exécuté, envoyé ni hébergé**. Ses questions sont lues comme des données, converties en **quiz avancé natif** (`quizzes_v2`) et ouvertes **en brouillon** dans l'éditeur existant. Enregistrement, publication, rattachement à la séance, passage par l'élève, résultats (`quiz_results_v2`) et statistiques passent par le code et les règles **déjà en place**.
> **Aucune règle Firestore / Storage modifiée, aucune collection, route ni index ajouté.**
> Interrupteur : `IMPORT_QUIZ_EXTERNE_ACTIF` (`src/config/phase63.ts`), **false** par défaut.
> Décisions validées le 29/11/2026 : mise en ligne après l'étape 3 de la Phase 61 ; mot piège retiré (glisser-déposer) ; un quiz par import avec choix « toutes / parcours complet / un module ». Plan d'origine : `PLAN-PHASE63-IMPORT-QUIZ-EXTERNE.md`.

## 1. Parcours du professeur

1. Cahier de textes → séance → onglet **Quiz** → **📥 Importer un quiz externe** (ou « Mes quiz » → **📥 Importer**, sans séance).
2. Choix du fichier `.html` (2 Mo max.) → rapport : titre, nombre de questions par mécanisme, ❌ erreurs bloquantes, ⚠️ adaptations, choix des questions.
3. **Ouvrir dans l'éditeur** → page de création de quiz avancé pré-remplie (bandeau de rappel), classe et discipline de la séance pré-sélectionnées.
4. Relecture, puis **Enregistrer le brouillon** ou **Publier** → rattachement automatique à la séance (code Phase 32).

## 2. Fichiers

| Fichier | Statut | Rôle |
|---|---|---|
| `src/config/phase63.ts` | **nouveau** | Interrupteur `IMPORT_QUIZ_EXTERNE_ACTIF` |
| `src/services/importQuiz/types.ts` | **nouveau** | `ErreurImport`, `QuestionSource`, `RapportImport`, `SelectionImport` |
| `src/services/importQuiz/lecteurLitteraux.ts` | **nouveau** | Lecture du code par `acorn` + **liste blanche** de valeurs littérales (aucune exécution) |
| `src/services/importQuiz/validerQuestionBank.ts` | **nouveau** | Validation stricte, reconstruction champ par champ, messages par question |
| `src/services/importQuiz/convertirVersQuizAvance.ts` | **nouveau** | Conversion des 6 mécanismes, échappement HTML, variantes des réponses écrites |
| `src/services/importQuiz/analyserFichier.ts` | **nouveau** | Contrôles du fichier, `DOMParser` (document inerte), scripts inline seulement |
| `src/services/importQuiz/tamponImport.ts` | **nouveau** | Transmission en mémoire vers l'éditeur (rien dans le navigateur après usage) |
| `src/services/importQuiz/index.ts` | **nouveau** | Point d'entrée |
| `src/components/prof/ImportQuizExterneModal.tsx` | **nouveau** | Fenêtre d'import + rapport |
| `src/styles/ImportQuizExterne.css` | **nouveau** | Styles commentés, préfixe `.iqe-`, mobile ≤ 640 px, mode sombre |
| `src/components/quiz/QuizEditor.tsx` | modifié | + prop **optionnelle** `donneesInitiales` (valeurs initiales seulement ; création / mise à jour toujours décidées par `existingQuiz?.id`) |
| `src/pages/ProfQuizAvanceCreatePage.tsx` | modifié | Lit le tampon d'import, bandeau de relecture, transmet `donneesInitiales` |
| `src/components/prof/OngletQuizSeance.tsx` | modifié | Bouton + fenêtre (si l'interrupteur est actif) |
| `src/pages/ProfQuizPage.tsx` | modifié | Bouton + fenêtre (si l'interrupteur est actif) |
| `package.json` / `package-lock.json` | modifié | `acorn` 8.16.0 en dépendance explicite (déjà présent via `terser`) ; chargé **à la demande** (fragment séparé `acorn-*.js`) |
| `scripts/verifier-regles-firestore.cjs` | modifié | Refuse un déploiement avec `IMPORT_QUIZ_EXTERNE_ACTIF = true` tant que les règles sont en étape 1 |
| `docs/tests-phase63/` | **nouveau** | Tests automatiques + fichier « Formes de phrases » (jamais déployé) |

Aucune fonction existante supprimée ni signature modifiée.

## 3. Conversion

| Fichier | PedaClic | Écart |
|---|---|---|
| `qcm` | `qcm_unique` | — |
| `multi-qcm` | `qcm_multiple` (tout-ou-rien) | — |
| `text-input` | `reponse_courte` + variantes (`'` / `’`, point final, espace avant `? ! : ;`) | un double espace saisi reste refusé (moteur inchangé) |
| `matching` | `mise_en_relation` | — |
| `word-order` | `drag_drop` | mot piège retiré, mention du piège retirée de la consigne ; crédit partiel par position |
| `word-select` | `qcm_multiple` (un mot par proposition) | liste de mots au lieu de la phrase cliquable |

Réglages du quiz : brouillon, non Premium, 1 point par question, note minimale 10/20, durée = 45 s × questions (min. 5 min), options non mélangées, correction affichée, tentatives illimitées. Tout est modifiable dans l'éditeur.

## 4. Sécurité

- **Aucune exécution** : `DOMParser` (scripts non exécutés, rien chargé), `acorn` en lecture, seules les valeurs littérales passent ; `eval`, `Function`, iframe, `innerHTML` : jamais.
- **Échappement** de tout texte destiné aux champs affichés en HTML (énoncé, propositions, paires, étiquettes, explication) ; chevrons retirés des champs texte (titre, réponses acceptées).
- **Liste blanche** des champs : `isPremium`, `groupeId`, `auteurId`, `status`… présents dans le fichier sont ignorés.
- **Limites** : 2 Mo, 200 questions, 2 000 caractères par texte, 500 éléments par liste, profondeur 8 ; clés `__proto__` / `constructor` / `prototype` refusées, objets sans prototype.
- **Écriture** : uniquement `createQuizAvance` sous la règle existante (prof Premium actif, sa propre classe) ; publication réservée à une classe (Phase 60).
- **Garde-fou de déploiement** : import refusé en production tant que l'étape 3 n'est pas en place.

## 5. Tests

### 5.1 Automatiques (déjà passés)
```bash
node docs/tests-phase63/lancer-tests.mjs
```
30 vérifications : fichier réel (20 questions, 15 en parcours, 5 modules, répartition des types, conversion, variantes, paires, sélections, taille < 900 Ko) et sécurité (appel de fonction, `${…}`, variable, `__proto__`, `constructor`, getter, texte géant, liste géante, format inconnu, indices hors bornes, associations incohérentes, code autour de la banque non exécuté, champs forcés ignorés, balises échappées). `tsc --noEmit` : 0 erreur ; `vite build` : OK.

### 5.2 Manuels, en local (`npm run dev`, interrupteur à `true` dans `src/config/phase63.ts`)
- [ ] Séance → Quiz → Importer `docs/tests-phase63/Quiz_Formes_de_phrases_6e.html` → rapport : 20 questions (6 choix unique, 1 choix multiples, 6 réponses écrites, 2 repérages, 4 phrases à reconstruire, 1 association) ; 6 adaptations.
- [ ] Sélections « Parcours complet (15) » et « Module : Phrase emphatique (4) ».
- [ ] Éditeur pré-rempli, bandeau affiché, classe et discipline pré-sélectionnées ; publier sans classe → refusé.
- [ ] Publier → retour à la séance, quiz rattaché ; Firestore : `status: published`, `groupeId`, `cahierId`, `seanceId`, `isPremium: false`, `auteurId` = vous.
- [ ] Élève de la classe : passe le quiz ; q11 acceptée avec `?`, sans `?`, avec `’` ; résultat dans `quiz_results_v2` ; statistiques du quiz (prof) et tableau de bord parent.
- [ ] Recharger la page de l'éditeur après import → éditeur vide.
- [ ] Fichier `.pdf` renommé `.html`, fichier de 3 Mo, fichier sans `QUESTION_BANK` → message clair, bouton désactivé.
- [ ] Mobile (≤ 640 px) et mode sombre de la fenêtre.
- [ ] Non-régression : créer / modifier un quiz avancé **sans** import ; rattacher / détacher un quiz existant.
- [ ] **Remettre l'interrupteur à `false`** avant de commiter (le garde-fou bloquerait le déploiement sinon).

## 6. Mise en production
1. Étape 3 de la Phase 61 déployée et testée (INTEGRATION-PHASE61.md § 5).
2. `IMPORT_QUIZ_EXTERNE_ACTIF = true`, puis :
   ```bash
   git add -A
   git commit -m "feat(quiz): Phase 63 — import de quiz externes (lot A)"
   npm run deploy:prod
   ```
3. Retour arrière : interrupteur à `false` + `npm run deploy:prod`. Les quiz déjà importés restent des quiz normaux.

Le code peut être commité dès maintenant avec l'interrupteur à `false` : rien ne change pour les utilisateurs.
