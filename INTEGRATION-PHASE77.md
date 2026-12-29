# Phase 77 — Tableau de bord plus rapide et boutons de retour (29/12/2026)

## 1. Lenteur : la cause
À l'ouverture d'une classe, les inscriptions étaient lues trois fois, les résultats deux fois,
puis l'historique de quiz de CHAQUE élève était relu trois fois, l'une après l'autre.
Les statistiques de toutes les autres classes se chargeaient en même temps.

Mesure sur une classe fictive de 54 élèves, réseau simulé à 200 ms :
| | Requêtes | Durée |
|---|---|---|
| Avant | 673 | 7,1 s |
| Après | 11 | 0,6 s |

## 2. Lenteur : la correction
- `getDonneesGroupe()` : une lecture groupée, réutilisée pour tous les calculs. Formules inchangées.
- Le résumé des classes n'est chargé que s'il est affiché.
- « Mes groupes-classes » : les classes s'affichent tout de suite, leurs statistiques ensuite, en parallèle.
- Suivi de l'élève et espace parent : une lecture de l'historique au lieu de trois.

## 3. Boutons de retour
Composant `src/components/shared/RetourEspace.tsx` (styles : `src/styles/RetourEspace.css`).
Il mène au tableau de bord du compte connecté (professeur, élève, parent) ou à l'administration.

| Espace | Pages |
|---|---|
| Professeur | Cahiers de textes, Séquences, Cellules, Cours en ligne, Mes quiz, Sessions Live |
| Élève | Mes cahiers, Points à améliorer, Jeu de plateau |
| Tous | Notifications, Mes cours à la carte |

Pour l'ajouter à une autre page : `<RetourEspace />` en première ligne du contenu.

## 4. Inchangé
Base de données, règles Firestore, index, droits d'accès, calcul des moyennes et des alertes.

## 5. Mise en ligne
`npm run deploy:prod`
