# Phase 69 — QCM à réponse justifiée (26/12/2026)

L'élève choisit sa ou ses réponses, **puis explique son choix** (texte simple, 500 caractères au maximum).
C'est un **réglage facultatif** des deux QCM existants (choix unique, choix multiple), décoché par défaut.
Une question sans ce réglage garde son affichage, sa correction et sa note.

## 1. Décisions validées (maquette du 26/12/2026)
| Point | Choix |
|---|---|
| Présentation | au choix du professeur : tableau à deux colonnes, ou deux champs superposés |
| Tableau | une explication (500 caractères) **par réponse choisie** ; sur téléphone, une carte par réponse |
| Superposés | **une seule** explication sous les réponses |
| Entraînement | la note porte sur le choix seul ; l'élève compare son explication à celle du professeur |
| Évaluation surveillée | points répartis : choix (calculé) + justification (notée par le professeur) |
| Explication vide | simple rappel « Explication à écrire », jamais bloquant |

## 2. Fichiers
| Fichier | Rôle |
|---|---|
| `src/utils/justificationQcm.ts` (nouveau) | règles pures : limite, nettoyage, répartition des points (partagé avec le serveur) |
| `src/components/quiz/QCMJustifie.tsx` (nouveau) | affichage élève, commun aux deux lecteurs |
| `src/components/quiz/JustificationEditor.tsx` (nouveau) | réglage dans l'éditeur |
| `src/components/quiz/JustificationsEleve.tsx` (nouveau) | relecture dans le résultat d'entraînement |
| `src/styles/qcm-justifie.css` (nouveau) | styles `.qj-*`, commentés ; aucune classe existante redéfinie |
| `scripts/tests-phase69/test-justification.mjs` (nouveau) | tests |
| `src/types/quiz-advanced.ts` | champs facultatifs : `question.justification`, `reponse.justification(s)` |
| `src/types/evaluationSurveillee.types.ts` | réglage dans le sujet, points répartis dans la copie |
| `src/components/quiz/QuizEditor.tsx` | bloc de réglage sous les options des QCM |
| `src/components/quiz/QuizPlayer.tsx` | QCM justifié + relecture dans les résultats |
| `src/utils/sujetSansCorrige.ts` | réglage transmis au sujet ; explications retraduites et bornées |
| `src/components/evaluation/eleve/QuestionSurveillee.tsx` | QCM justifié en évaluation surveillée |
| `src/components/evaluation/prof/ReponseEnClair.tsx` | explications de l'élève dans la copie |
| `src/pages/ProfEvaluationCopiePage.tsx` | deux notes : choix et justification |
| `src/utils/correctionQuizAvance.ts` | `VERSION_CORRECTION = 2` ; `corrigerQuiz` **inchangée** |
| `scripts/phase67/*`, `scripts/tests-phase67/test-etape1.mjs` | générateur et test : nouveau module pris en compte |

Règles Firestore, index et règles Storage : **aucun changement**.

## 3. Ordre de mise en ligne (IMPORTANT)
1. **Serveur d'abord** : fusionner la demande « Phase 69 » de `pedaclic-backend` ; attendre le redéploiement Railway.
   Si le site passait avant, une copie surveillée justifiée recevrait tous ses points sur le choix, sans relecture.
2. Tests du site :
   ```bash
   cd /Users/Papa/Developer/PedaClic-deploy
   node scripts/tests-phase69/test-justification.mjs
   node scripts/tests-phase67/test-etape1.mjs
   ```
3. Site : `npm run deploy:prod`.

## 4. Recette
1. Professeur : Quiz avancé → une question QCM → cocher « Demander à l'élève de justifier sa réponse »,
   choisir la présentation et les points, enregistrer, rouvrir : le réglage est conservé.
2. Compte élève de test, ordinateur **et** téléphone : répondre, changer d'avis, atteindre 500 caractères, soumettre.
3. Ouvrir un **ancien** quiz avec QCM : même affichage, même note qu'avant.
4. Évaluation surveillée avec un QCM justifié : passer l'épreuve, corriger ; la copie est « à relire »,
   la validation est refusée tant que la justification n'est pas notée, puis l'élève reçoit sa note.

## 5. À savoir
- Un élève dont l'application est encore en ancienne version voit un QCM ordinaire (sans champ d'explication).
- Les évaluations surveillées déjà créées gardent leur sujet : le réglage vaut pour les nouvelles.
- Collage bloqué dans l'explication en évaluation surveillée, sauf option du professeur (comme les autres champs).
- Les explications d'un quiz d'entraînement sont enregistrées avec le résultat de l'élève, mais aucun écran
  professeur ne les affiche pour l'instant.

## 6. Correctif joint : envoi vide à la fin du temps (quiz d'entraînement)
Défaut antérieur à la Phase 69 : quand le temps s'écoulait, `QuizPlayer.tsx` envoyait une copie **vide**
(le minuteur gardait la fonction d'envoi du premier affichage). Les réponses données sont maintenant envoyées,
et un clic à la dernière seconde ne provoque plus de double envoi. Évaluations surveillées non concernées.
Les résultats déjà enregistrés ne sont pas modifiés.

## 7. Retour en arrière
Le site seul peut revenir en arrière : le champ `justification` est ignoré par l'ancienne version, les quiz restent jouables.
