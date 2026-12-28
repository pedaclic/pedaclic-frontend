# Phase 73 — Séances liées à l'appel, repliées par mois (27/12/2026)

## 1. Le besoin
Classe → Appel : un jour sans cours, toutes les séances du cahier s'affichaient à la fois.

## 2. Les fichiers
| Fichier | Changement |
|---|---|
| `src/components/prof/SelecteurSeancesAppel.tsx` | **nouveau** : bandeau, repli, mois, liste (affichage seul) |
| `src/styles/SelecteurSeancesAppel.css` | **nouveau** : styles, tous préfixés `ssa-` |
| `src/components/prof/GroupeDetail.tsx` | l'ancienne grille est remplacée ; séances liées conservées à la réouverture |
| `src/services/groupeAbsencesService.ts` | paramètre facultatif `retirerLiens` |

Aucun changement de règles Firestore, d'index ou de structure des données.

## 3. Deux défauts corrigés
1. À la réouverture d'un appel, les séances liées disparaissaient de l'écran (elles restaient en base).
2. Retirer la dernière séance liée n'était pas enregistré : l'ancien lien restait en base.
   Il n'est effacé que si le professeur la retire lui-même.

## 4. Recette en local (`npm run dev`)
`npm run dev` utilise la vraie base : choisir une classe de test.
1. Classe → Appel, un jour sans cours : une seule ligne, « Aucune séance liée ».
2. Déplier, changer de mois, cocher deux séances, enregistrer, recharger la page : elles sont toujours là.
3. Les retirer avec la croix, enregistrer, recharger : elles ont disparu, les absents sont conservés.
4. Un jour de cours : seules les séances du jour s'affichent.
5. Vérifier le mode sombre et le téléphone.

## 5. Mise en ligne
`npm run deploy:prod`
