# PedaClic — Phase 67 : Évaluation surveillée en direct
## Intégration — Étape 1 : fondations (types, correction partagée, sujet sans corrigé, règles)

> 18/12/2026. Références : `PROMPT-PHASE67-QUIZ-SURVEILLE.md`, `PLAN-PHASE67-EVALUATION-SURVEILLEE.md`.
> Cette étape n'ajoute **aucun écran** : l'application se comporte exactement comme avant.
> Elle prépare les données et la sécurité des étapes suivantes.

---

## 1. Fichiers de l'étape 1 (déjà en place dans le dossier du projet)

### Créés
| Fichier | Rôle |
|---|---|
| `src/types/evaluationSurveillee.types.ts` | Types et constantes (collections, seuil 3, marge 2 min, présence 45 s / 75 s), `echeanceParticipant()` |
| `src/utils/correctionQuizAvance.ts` | `corrigerQuiz` **déplacée à l'identique** (module sans Firebase, partagé avec le backend), `VERSION_CORRECTION = 1` |
| `src/utils/sujetSansCorrige.ts` | `construireSujet()` (sujet sans corrigé, identifiants neutres, questions vocales exclues) et `traduireReponses()` |
| `src/utils/melangeDeterministe.ts` | Mélange stable par élève (`melanger`, `graineEleve`) |
| `scripts/tests-phase67/test-etape1.mjs` | 8 tests automatiques |

### Modifiés
| Fichier | Modification |
|---|---|
| `src/services/quizAdvancedService.ts` | `corrigerQuiz` importée et **réexportée** depuis `utils/correctionQuizAvance.ts` (aucun import existant à changer, comportement identique) |
| `firestore.rules` **et** `firestore-rules-phase61-etape3.txt` | Bloc « ★ Phase 67 » (identique dans les deux fichiers), juste avant la règle finale de refus |
| `scripts/verifier-regles-firestore.cjs` | 7 contrôles Phase 67 (41 au total) : clé illisible, sujet visible à l'ouverture seulement, correction réservée au backend, verrouillage après échéance / fin forcée, compteur de sorties croissant, journal infalsifiable |
| `firestore.indexes.json` | 2 index `evaluations_surveillees` (élève : `eleveIds` + `etat` + `finLe` ; prof : `profId` + `debutLe` décroissant) |

---

## 2. Vérifications déjà faites
- `node scripts/tests-phase67/test-etape1.mjs` → **8 tests réussis** :
  le sujet ne contient aucun champ de corrigé (`isCorrect`, `ordreCorrect`, `bonneReponse`, `reponsesAcceptees`, `motsCles`, `reponseModele`, `explication`…) ni aucun identifiant d'origine (`opt_`, `item_`, `pair_`) ; aller-retour complet bonnes réponses → traduction → **20/20** ; la question vocale est exclue ; le quiz source n'est pas modifié.
- Le texte de `corrigerQuiz` dans le nouveau module est **identique caractère pour caractère** à l'ancien.
- `tsc --noEmit` sur tout le projet : **0 erreur**.
- `node scripts/verifier-regles-firestore.cjs` : ✅ 41 correctifs ; une ancienne version des règles (sans Phase 67) est bien **refusée**.

---

## 3. Mise en ligne (à faire par vous)

### Étape A — vérifier sur votre Mac
```bash
cd ~/Developer/PedaClic-deploy
node scripts/tests-phase67/test-etape1.mjs      # doit afficher : ✅ 8 tests réussis
npm run build                                   # doit se terminer sans erreur
npm run dev                                     # tester un quiz avancé existant (voir B)
```

### Étape B — test de non-régression (important)
La correction des quiz avancés a été déplacée. Avec le **compte élève de test**, passez un quiz avancé existant (de préférence avec QCM, glisser-déposer et texte à trous) et vérifiez que la note obtenue est normale et que le résultat apparaît dans « Mon suivi ».

### Étape C — déployer les règles et les index seuls
```bash
npm run deploy:rules
```
Le garde-fou s'exécute automatiquement. Firebase **compile** les règles avant de les envoyer : en cas d'erreur de syntaxe, rien n'est déployé et le message indique la ligne.
Les index peuvent mettre 1 à 5 minutes à être construits.

### Étape D — contrôle dans la console Firebase
Firestore › Règles : le bloc « ★ Phase 67 » est présent, juste avant `match /{document=**}`.
La collection `evaluations_surveillees` n'existe pas encore : c'est normal, elle sera créée par l'étape 2.

> Vous pouvez aussi attendre la fin de l'étape 2 et tout publier d'un coup avec `npm run deploy:prod`.

---

## 4. Points à retenir pour la suite
- **Identifiants neutres partout** : les choix du sujet s'appellent `c1, c2…` (QCM), `i1…` (ordre), `g1…`/`d1…` (relations). Les réponses de l'élève utilisent ces identifiants ; seul le backend les retraduit, grâce à `cle/correspondances` qu'aucun navigateur ne peut lire.
- **Échéance non stockée** : `min(demarreLe + durée, finLe) + prolongationMinutes`, calculée par les règles à l'heure serveur et par `echeanceParticipant()` pour l'affichage.
- **Seuil imposé par les règles** : au N-ième avertissement, la seule écriture acceptée est la remise de la copie.
- **Backend** : `lib/correctionQuizAvance.js` et `lib/sujetSansCorrige.js` seront des copies des deux modules purs (étape 6), avec contrôle de `VERSION_CORRECTION`.
- **Limite des règles** : elles ne peuvent pas vérifier, élève par élève, que chaque élève ciblé appartient à une classe du professeur (trop de lectures dans une écriture groupée). C'est le service de création (étape 2) qui le garantit, à partir de `inscriptions_groupe`.

## 5. Étape 1 — statut
✅ En ligne le 18/12/2026 (règles et index déployés, non-régression des quiz avancés vérifiée).

---

# Étape 2 : configuration côté professeur

> L'interrupteur `src/config/phase67.ts` (`EVALUATION_SURVEILLEE_ACTIVE = false`) réserve
> pour l'instant la fonction au **compte administrateur** : les professeurs ne voient
> rien de nouveau tant que l'écran élève (étape 3) n'existe pas.

## E2.1 Fichiers

### Créés
| Fichier | Rôle |
|---|---|
| `src/config/phase67.ts` | Interrupteur `EVALUATION_SURVEILLEE_ACTIVE` + `evaluationsSurveilleesVisibles(role)` |
| `src/services/evaluationSurveilleeService.ts` | Classes et élèves du prof (toutes les classes pour l'admin), création (session → sujet + clé + participants par lots de 20, annulation automatique si la création échoue), liste, annulation, `phaseSession()` |
| `src/components/evaluation/prof/SelecteurParticipants.tsx` | Classes entières + recherche d'élèves (sans accents), pastilles, total sans doublon |
| `src/pages/ProfEvaluationNouvellePage.tsx` | Écran de configuration (maquette validée) |
| `src/pages/ProfEvaluationsPage.tsx` | Liste : en cours / à venir / terminées / annulées ; annulation avant l'ouverture |
| `src/styles/EvaluationSurveillee.css` | Styles commentés (préfixe `.evs-` ; `.eval-` est déjà pris par feuillesNotes.css), variables de `globals.css`, adaptés au téléphone |

### Modifiés
| Fichier | Modification |
|---|---|
| `src/App.tsx` | 2 imports + routes `/prof/evaluations` et `/prof/evaluations/nouvelle` (protégées `ProfRoute`) |
| `src/pages/ProfQuizPage.tsx` | Bouton 👁 « Évaluation surveillée » sur chaque quiz avancé (selon l'interrupteur) |
| `src/components/prof/ProfDashboard.tsx` | Entrée « 👁 Évaluations surveillées » dans la navigation (selon l'interrupteur) |
| `firestore.rules` **et** `firestore-rules-phase61-etape3.txt` | Sujet illisible par l'élève si l'évaluation est **annulée** |

## E2.2 Vérifications faites
`tsc --noEmit` : 0 erreur · tests étape 1 : 8/8 · garde-fou des règles : ✅ 41 correctifs.

## E2.3 Mise en ligne
```bash
cd ~/Developer/PedaClic-deploy
npm run build          # sans erreur
npm run dev            # tests ci-dessous en local
npm run deploy:rules   # les règles ont changé (sujet d'une évaluation annulée)
```
Puis, quand les tests sont bons : `npm run deploy:prod`.

## E2.4 Tests avec admin@pedaclic.sn
1. **Tableau de bord prof** : l'entrée « 👁 Évaluations surveillées » apparaît. Avec un compte professeur ordinaire, elle **n'apparaît pas** (interrupteur à false).
2. **Mes quiz** : sur un quiz avancé, le bouton 👁 (rouge) ouvre « Nouvelle évaluation surveillée ».
3. **Alerte « quiz publié »** : cliquer « Repasser en brouillon » → message de confirmation, l'alerte disparaît.
4. **Participants** : cocher la classe du compte élève de test ; chercher un élève par nom (2 lettres minimum) ; vérifier le total.
5. **Créneau** : fermeture avant l'ouverture → message d'erreur clair ; durée plus longue que le créneau → message d'erreur.
6. **Programmer** (ouverture dans 1 h) → retour à la liste, carte « À venir ».
7. **Console Firebase › Firestore › evaluations_surveillees** : la session, `sujet/contenu` (aucun `isCorrect`, choix nommés `c1`, `c2`…), `cle/correspondances`, un document par élève dans `participants` (état `en_attente`).
8. **Annuler** l'évaluation depuis la liste → carte « Annulée ».

## E2.5 Remarques
- **Notification aux élèves** : l'option est enregistrée ; l'envoi sera branché à l'étape 3, avec l'écran élève (inutile de prévenir des élèves qui ne peuvent pas encore passer l'épreuve).
- **Modification** d'une évaluation programmée (prévue par les règles jusqu'à l'ouverture) : à ajouter à l'étape 5 dans la salle de contrôle ; en attendant, annuler puis reprogrammer.

## Étape suivante
**Étape 3 — Passage élève** : carte sur le tableau de bord élève, salle d'attente, écran de passage (sauvegarde à chaque clic, hors-ligne, rechargement), remise et écrans de fin.
