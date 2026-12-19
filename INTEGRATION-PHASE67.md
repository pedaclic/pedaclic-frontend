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

## E2.5 Statut
✅ En ligne et validée le 19/12/2026 (8 points du parcours de test).
Correctif : préfixe CSS `.evs-` — `.eval-actions` (opacity 0) existait déjà dans `feuillesNotes.css` et masquait la barre d'actions.

## E2.6 Remarques
- **Notification aux élèves** : l'option est enregistrée ; l'envoi sera branché à l'étape 3, avec l'écran élève (inutile de prévenir des élèves qui ne peuvent pas encore passer l'épreuve).
- **Modification** d'une évaluation programmée (prévue par les règles jusqu'à l'ouverture) : à ajouter à l'étape 5 dans la salle de contrôle ; en attendant, annuler puis reprogrammer.

---

# Étape 3 : passage de l'épreuve par l'élève

## E3.1 Fichiers

### Créés
| Fichier | Rôle |
|---|---|
| `src/services/evaluationEleveService.ts` | Mes évaluations, écoutes en direct (session + ma copie), lecture du sujet, démarrage (ordre figé par élève), sauvegarde des réponses **sans attendre** (file hors-ligne), remise, attente de l'envoi |
| `src/utils/horlogeServeur.ts` + `src/hooks/useHorlogeServeur.ts` | Heure serveur estimée (en-tête HTTP « Date », puis recalage sur `demarreLe`) : le changement d'heure du téléphone est sans effet |
| `src/utils/htmlSur.ts` | Nettoyage DOMPurify des énoncés (aucun script, cadre, formulaire ni lien de sortie) |
| `src/hooks/useMaParticipation.ts`, `src/hooks/useMesEvaluations.ts` | Écoute de la copie (avec « en attente d'envoi ») ; liste pour le tableau de bord (toutes les 2 min) |
| `src/components/evaluation/eleve/QuestionSurveillee.tsx` | Afficheurs des 9 types (QCM, vrai/faux, réponse courte, textes à trous, ordre ↑↓, relations, essai), anti-copie de base, collage bloqué sauf option |
| `src/components/evaluation/eleve/EcranPassage.tsx` | Barre fixe (chrono, X / N, sauvegarde), bannière hors-ligne, grille, remise avec confirmation, remise automatique à l'échéance |
| `src/components/evaluation/eleve/SalleAttente.tsx`, `EcranFin.tsx`, `CarteEvaluationEnCours.tsx` | Salle d'attente, écrans de fin (8 cas), carte du tableau de bord |
| `src/pages/EleveEvaluationPage.tsx` | Enchaînement attente → épreuve → fin, plein écran (option) |
| `src/styles/EvaluationSurveilleeEleve.css` | Styles élève (préfixe `.evse-`, vérifié libre), pensés pour le téléphone |

### Modifiés
| Fichier | Modification |
|---|---|
| `src/App.tsx` | Route `/eleve/evaluations/:sessionId` (`EleveRoute`, **sans** `Layout`) |
| `src/components/student/StudentDashboard.tsx` | Carte « Évaluation surveillée » sous l'en-tête (invisible s'il n'y en a pas) |
| `src/services/evaluationSurveilleeService.ts` | Notification individuelle à chaque élève à la création (option « Prévenir les élèves »), jamais bloquante |

Aucune règle Firestore modifiée à cette étape.

## E3.2 Vérifications faites
`tsc --noEmit` : 0 erreur · construction complète (`vite build`) : réussie · tests étape 1 : 8/8 · garde-fou : ✅ 41 · préfixe `.evse-` : aucun conflit.

## E3.3 Mise en ligne
```bash
cd ~/Developer/PedaClic-deploy
npm install dompurify          # déjà présent dans node_modules : l'ajoute aux dépendances directes
git add -A
git commit -m "feat(phase67): étape 3 — passage de l'épreuve par l'élève"
npm run deploy:prod
```

## E3.4 Parcours de test (admin + compte élève de test)
Préparation, avec **admin@pedaclic.sn** : programmer une évaluation qui **ouvre dans 3 minutes**, **durée 5 min**, en ajoutant l'élève de test par la recherche, « Prévenir les élèves » coché.

Puis avec le **compte élève de test** (idéalement sur un téléphone) :
1. La cloche affiche-t-elle « Évaluation surveillée : … » ?
2. Le tableau de bord montre-t-il la carte avec « Ouvre dans 02:xx » ?
3. Dans la salle d'attente, le compte à rebours tourne-t-il, avec le bouton « Commencer » grisé jusqu'à l'ouverture ?
4. À l'ouverture, « Commencer » affiche-t-il l'épreuve avec un chrono d'environ 05:00 ?
5. Après quelques réponses, la barre indique-t-elle « ✔ Enregistré · n réponses », et la grille colore-t-elle les questions répondues ?
6. Après un **rechargement de la page**, retrouve-t-on le même ordre des questions et des choix, les réponses déjà données et la même question ?
7. En **mode avion** : bannière « Connexion perdue », réponses possibles, « ⏳ en attente d'envoi » ; au retour du réseau, « ✔ Enregistré » ?
8. Copier un énoncé (appui long, clic droit) est-il impossible ? Coller dans une réponse longue est-il refusé ?
9. « Terminer l'épreuve » → confirmation (« Il reste N questions… ») → « Copie remise » ?
10. Console Firebase › `evaluations_surveillees/{id}/participants/{uid élève}` : `etat` « termine », `reponses` avec des identifiants `c1`, `i2`…, `ordreQuestions`, `demarreLe` renseignés ?
11. Seconde évaluation (durée 2 min) laissée sans réponse jusqu'au bout : écran « Temps écoulé » ?

Non testable avant l'étape 5 : fin forcée par le professeur (le verrouillage est déjà prêt côté élève et dans les règles).

## E3.5 Professeurs testeurs (19/12/2026)
`src/config/phase67.ts` : tant que `EVALUATION_SURVEILLEE_ACTIVE = false`, la fonction est visible par l'**administrateur** et par les **professeurs testeurs** (chacun ne voit que **ses** classes). Le dépôt étant public, seules les **empreintes** des adresses sont stockées.

Pour ajouter un testeur, calculer son empreinte (Terminal, dans le dossier du projet) :
```bash
node --input-type=module -e 'import ts from "typescript";import fs from "node:fs";const js=ts.transpileModule(fs.readFileSync("src/utils/melangeDeterministe.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;const m=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));console.log(m.hacherGraine("phase67:"+process.argv[1].trim().toLowerCase()))' adresse@exemple.com
```
puis ajouter le nombre affiché dans `EMPREINTES_TESTEURS`.

---

# Étape 4 : surveillance des sorties de fenêtre

## E4.1 Fichiers
### Créés
| Fichier | Rôle |
|---|---|
| `src/utils/detecteurSorties.ts` | Logique pure : un incident par départ (blur + page cachée = 1), absences < 2 s ignorées, clic dans une vidéo intégrée ignoré, sortie du plein écran sans double comptage |
| `src/hooks/useSurveillanceFenetre.ts` | Branchement sur `visibilitychange`, `blur`/`focus`, `fullscreenchange` (+ vérification chaque seconde) |
| `src/hooks/usePresence.ts` | Signal « en ligne » toutes les 45 s, seulement si rien n'a été écrit depuis 30 s |
| `src/components/evaluation/eleve/ModaleAvertissement.tsx` | « Avertissement X / Y », bouton actif après 3 s, retour en plein écran |
| `scripts/tests-phase67/test-etape4.mjs` | 9 tests du détecteur |

### Modifiés
| Fichier | Modification |
|---|---|
| `src/services/evaluationEleveService.ts` | `enregistrerSortie` (journal + compteur ; **au seuil : compteur + remise dans la même écriture**, exigé par la règle `seuilRespecte`), `enregistrerCollage`, `enregistrerReconnexion`, `enregistrerPresence` ; `derniereActivite` ajouté à chaque écriture |
| `src/components/evaluation/eleve/EcranPassage.tsx` | Surveillance active pendant l'épreuve, avertissement, remise au seuil, présence, collages, reconnexions |
| `src/styles/EvaluationSurveilleeEleve.css` | Styles de l'avertissement |

Aucune règle Firestore modifiée (tout était prévu à l'étape 1).

## E4.2 Vérifications faites
`tsc` : 0 erreur · construction : réussie · tests : étape 1 8/8, étape 4 9/9 · garde-fou : ✅ 41.

## E4.3 Mise en ligne
```bash
cd ~/Developer/PedaClic-deploy
git add -A
git commit -m "feat(phase67): étape 4 — surveillance des sorties de fenêtre"
npm run deploy:prod
```

## E4.4 Parcours de test (élève de test, sur téléphone de préférence)
Préparer une évaluation (seuil 3, durée 10 min, « Demander le plein écran » coché sur ordinateur).
1. Passer à une autre application 5 s puis revenir : avertissement « 1 / 3 », bouton grisé 3 s ?
2. Dérouler une notification 1 s puis revenir : **aucun** avertissement ?
3. Sur une question avec vidéo YouTube : lancer la vidéo n'entraîne **aucun** avertissement ?
4. Ordinateur, plein écran : touche Échap → « Vous avez quitté le plein écran », bouton « Revenir en plein écran et continuer » ?
5. Troisième sortie : **pas** d'avertissement, écran « Copie remise automatiquement » (nombre maximal d'avertissements) ?
6. Coller du texte dans une réponse longue : refusé ?
7. Console Firebase › participant : `nbSorties` = 3, `nbCollages` ≥ 1, `etat` « termine », `motifFin` « seuil_sorties », `derniereActivite` récente ; sous-collection `evenements` : un document par incident (`type`, `survenuLe`, `dureeAbsenceSec`, `compteDansSeuil`) ?
8. Mode « avertissements illimités » : « Avertissement n° 4 », pas de remise automatique ?

## Étape suivante
**Étape 5 — Salle de contrôle** : suivi en direct (états, progression, temps, alertes, présence), journal par élève, fin forcée (un élève, une sélection, tous), prolongation.

---

## Étape 6 — Correction serveur, copies et revue des réponses écrites (19/12/2026)

### Principe
- Le corrigé ne quitte jamais le serveur. Le **serveur Railway** (dépôt `pedaclic-backend`, PR #4)
  lit la clé, corrige et écrit les notes dans `quiz_results_v2/{session}_{élève}`.
- À la création, la clé contient désormais une **copie figée du corrigé** (`quizCorrige`) :
  modifier le quiz ensuite ne change pas la correction. Les évaluations créées avant
  l'étape 6 sont corrigées d'après le quiz actuel.
- Les **réponses écrites** (réponses courtes, textes à compléter, essais) sont relues par le
  correcteur. L'élève ne voit sa note qu'une fois la copie **validée** ; une copie sans
  réponse écrite est validée d'office.
- Correction automatique toutes les 5 minutes quand le créneau est fermé ; bouton
  « Corriger les copies terminées » pour ne pas attendre.

### Fichiers du site
| Fichier | Rôle |
|---|---|
| `src/services/evaluationCopiesService.ts` | Lectures (copies, résultat, journal, quiz source) et appels au serveur |
| `src/components/evaluation/prof/ReponseEnClair.tsx` | Réponse de l'élève + corrigé, pour chaque type de question |
| `src/pages/ProfEvaluationCopiesPage.tsx` | `/prof/evaluations/:sessionId/copies` : bilan, tableau, CSV |
| `src/pages/ProfEvaluationCopiePage.tsx` | `/prof/evaluations/:sessionId/copies/:eleveId` : copie, revue, validation, journal |
| `scripts/phase67/generer-correction-backend.mjs` | Génère le module de correction du serveur à partir du site |
| Modifiés | `App.tsx` (2 routes), `ProfEvaluationsPage.tsx` (bouton « Copies et notes », correction après clôture), `evaluationSurveilleeService.ts` (corrigé figé), `progressionService.ts` (note montrée seulement si validée), `EcranFin.tsx` (message), `evaluationSurveillee.types.ts`, `EvaluationSurveillee.css` (styles étape 6) |
| Règles | `quiz_results_v2` : aucun navigateur ne crée ni ne modifie un résultat d'évaluation surveillée (2 invariants ajoutés au garde-fou : 43) |
| Index | `evaluations_surveillees (etat, clotureLe)` pour la correction automatique |

### Mise en ligne — dans cet ordre
1. **Serveur** : sur GitHub, fusionner la PR #4 de `pedaclic-backend`. Railway redéploie seul ;
   dans les journaux Railway doit apparaître
   `✅ [Cron évaluations] correction automatique toutes les 5 minutes`.
2. **Site** :
   ```bash
   cd ~/Developer/PedaClic-deploy
   git add -A
   git commit -m "feat(phase67): étape 6 — copies, notes et revue des réponses écrites"
   npm run deploy:prod
   ```
   (À la question sur la suppression d'index, répondre **No**.)

### Parcours de test E6 (compte de Zaynab SOW)
1. « Évaluations surveillées » → l'évaluation de 15 h 30 affiche **Copies et notes**.
2. Bilan et tableau : chaque élève avec son état (remise, temps écoulé, remise auto…) et ses avertissements.
3. **Corriger les copies terminées** → message « N copie(s) corrigée(s) ».
4. Une copie avec une réponse courte ou un essai est **À relire** (note en italique, provisoire) ;
   une copie sans réponse écrite est **Corrigée** (note définitive).
5. **Relire la copie** : réponses en clair, corrigé en vert, ✓ / ✗, journal de surveillance.
6. Changer les points d'une réponse courte, ajouter un commentaire → **Enregistrer** : l'élève ne voit toujours rien.
7. **Valider la copie** → note définitive, passage à la copie suivante à relire ;
   l'élève reçoit la notification « Évaluation corrigée » et voit la note dans « Mon suivi ».
8. Essai sans points → « Valider » refusé avec un message clair.
9. **Télécharger les notes (CSV)** → s'ouvre dans Excel, accents corrects.
10. Programmer une nouvelle évaluation courte et la laisser se fermer seule :
    dans les 5 minutes, elle passe en « Terminées » et ses copies sont corrigées sans clic.

---

## Étape 5 — Salle de contrôle (19/12/2026)

### Principe
- Page `/prof/evaluations/:sessionId`, ouverte par le bouton **Salle de contrôle** de la liste.
- Heure de référence : l'heure du **serveur**, comme chez l'élève.
- Aucune nouvelle règle Firestore : la fin forcée et la prolongation utilisent la branche
  « PROFESSEUR » déjà en place (étape 1) ; la modification avant l'ouverture, la règle de la session.
- Le navigateur de l'élève réagit seul : écran « L'enseignant a mis fin à cette évaluation »,
  nouveau compte à rebours après une prolongation.

| Phase | Ce que fait le professeur |
|---|---|
| À venir | Modifier le titre, l'ouverture, la fermeture, la durée, le seuil d'avertissements (et prévenir les élèves) ; annuler |
| En cours | Suivre chaque élève en direct : état, progression, temps écoulé / restant (rouge sous 2 min), avertissements, connexion ; filtrer, trier, rechercher ; journal de l'élève (clic sur une ligne) ; ajouter 5, 10, 15, 30 min ou autre (un élève, une sélection, tous ; 120 min maximum par élève, au-delà de la fermeture si besoin) ; mettre fin pour un élève ou une sélection ; **Arrêter pour tous** (taper ARRÊTER) |
| Terminée | Bilan, accès à « Copies et notes » ; « Temps supplémentaire » tant qu'un élève prolongé compose |

Les copies arrêtées sont corrigées aussitôt par le serveur.
La liste des évaluations replie désormais les **annulées** ; « Clôturer maintenant » est
remplacé par « Arrêter pour tous » dans la salle de contrôle (confirmation renforcée).

### Fichiers
| Fichier | Rôle |
|---|---|
| `src/pages/ProfSalleControlePage.tsx` | Salle de contrôle (tableau / cartes sur téléphone, panneau journal, fenêtres de confirmation, formulaire de modification) |
| `src/services/evaluationControleService.ts` | Fin forcée, arrêt pour tous, prolongation, modification avant l'ouverture, journal en direct |
| `src/utils/controleEvaluation.ts` | Règles pures (plafond de prolongation, contrôles de modification) |
| `scripts/tests-phase67/test-etape5.mjs` | 6 tests (`node scripts/tests-phase67/test-etape5.mjs`) |
| Modifiés | `App.tsx` (route), `ProfEvaluationsPage.tsx` (boutons, annulées repliées), `ProfEvaluationCopiesPage.tsx` (libellé « Arrêtée par le professeur »), `EvaluationSurveillee.css` (styles étape 5) |

### Mise en ligne
```bash
cd ~/Developer/PedaClic-deploy
git add -A
git commit -m "feat(phase67): étape 5 — salle de contrôle"
npm run deploy:prod
```
(Le serveur Railway n'est pas modifié par cette étape.)

### Parcours de test E5 (Zaynab + 2 élèves, sur deux appareils)
1. Programmer une évaluation qui ouvre dans 10 min → **Salle de contrôle** : « Ouvre à … dans … ».
2. **Modifier l'horaire** (ouverture dans 2 min, prévenir les élèves) → l'élève reçoit « Évaluation modifiée » et voit le nouvel horaire.
3. À l'ouverture : les élèves passent « En attente » → « En cours » ; la progression avance à chaque réponse.
4. Un élève quitte l'onglet : son nombre d'avertissements et l'heure apparaissent ; clic sur la ligne → journal en direct.
5. Couper le réseau d'un élève plus d'une minute : « Déconnecté · 1 min » ; rétablir : « Connecté ».
6. **+ 10 min** pour un élève : « (+10 min) » dans la salle, et son compte à rebours augmente de 10 min.
7. Cocher un élève → **Arrêter (1)** → il voit « L'enseignant a mis fin à cette évaluation » ; sa copie est corrigée.
8. **Arrêter pour tous** (taper ARRÊTER) → les élèves restants voient l'écran de fin ; l'évaluation passe en « Terminée ».
9. Sur téléphone : tableau en cartes, panneau du journal en bas de l'écran.
10. Liste des évaluations : « Annulées (11) » repliée ; clic sur le titre pour les voir.

---

## Ouverture à tous les professeurs (19/12/2026)

`src/config/phase67.ts` : `EVALUATION_SURVEILLEE_ACTIVE = true`.

| Qui | Ce qu'il voit |
|---|---|
| Professeur Premium actif | Bouton « Évaluation surveillée » sur ses quiz avancés, création, salle de contrôle, copies |
| Professeur sans Premium (ou abonnement expiré) | Entrée « Évaluations surveillées » du tableau de bord : ses évaluations passées et leurs copies ; message « réservée aux professeurs Premium » à la place de la création |
| Administrateur | Tout |
| Élève | Inchangé : seulement les évaluations qui le ciblent |

La règle Firestore (`isProfPremiumActif`) refuse de toute façon la création à un non-Premium.
**Retour en arrière** : remettre `false`, puis `npm run deploy:prod`.

```bash
cd ~/Developer/PedaClic-deploy
git add -A
git commit -m "feat(phase67): ouverture des évaluations surveillées aux professeurs Premium"
npm run deploy:prod
```
