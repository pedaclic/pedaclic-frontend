# Phase 75 — Moyennes des quiz ramenées sur 20 (28/12/2026)

## 1. Trois défauts corrigés
1. `score` (points du quiz) était lu comme une note sur 20 : 24 points sur 30 donnaient 24/20 au lieu de 16/20.
2. Une classe sans aucun quiz comptait pour 0/20 dans la moyenne générale.
3. La note minimale d'un quiz classique de professeur (10 sur 20) était lue comme 10 %.

## 2. Les fichiers
| Fichier | Changement |
|---|---|
| `src/utils/noteQuiz.ts` | **nouveau** : `noteSur20()` et `seuilReussitePourcent()` |
| `src/services/profGroupeService.ts` | moyennes, réussite, tendance, analyse d'un quiz classique |
| `src/components/prof/ProfDashboard.tsx` | moyenne générale sans les classes sans quiz |
| `src/components/student/QuizPlayer.tsx` | seuil de réussite affiché et appliqué |

## 3. Inchangé
- Base de données, règles Firestore, feuilles de notes, quiz avancés, quiz créés par l'admin (seuil déjà en %).
- Les « réussi » déjà enregistrés gardent leur valeur ; seuls les prochains passages suivent le bon seuil.
- Les quiz avancés n'entrent toujours pas dans la moyenne de classe.

## 4. Vérifications
`node scripts/tests-phase75/test-notes.mjs`

En local : aucune moyenne au-dessus de 20 ; un quiz de professeur annonce « 50 % » et non « 10 % ».
