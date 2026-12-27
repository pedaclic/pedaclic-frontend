# Phase 71 — Suivi de séance réellement enregistré (27/12/2026)

## 1. Le défaut
Classe → Appel : les colonnes **Observation**, **Matériel non amené** et **Travail non fait** écrivent dans
`suivi_seance`. Cette collection n'avait aucune règle Firestore : tout était refusé, sans message.
La saisie disparaissait au rechargement, alors que le parent lié pouvait être notifié.
Les saisies passées n'ont jamais atteint la base : elles ne sont pas récupérables.

## 2. La correction
| Fichier | Changement |
|---|---|
| `firestore.rules` et `firestore-rules-phase61-etape3.txt` | règle `suivi_seance` (identique dans les deux) |
| `scripts/verifier-regles-firestore.cjs` | 2 contrôles : la règle ne peut plus disparaître |
| `src/components/prof/GroupeDetail.tsx` | échec signalé, saisie rétablie, parent notifié **après** l'enregistrement seulement |
| `src/styles/prof.css` | style `.groupe-suivi-alerte` |
| `scripts/tests-phase71/regles-suivi.test.mjs` | tests |

| Qui | Droit sur le suivi |
|---|---|
| Professeur de la classe | lire, écrire, supprimer ses propres saisies |
| Admin | lire, supprimer |
| Autre professeur, élève, parent, visiteur | aucun |

Observation : 500 caractères à l'écran, 1000 au maximum dans la règle.

## 3. Avant la mise en ligne
```bash
cd /Users/Papa/Developer/PedaClic-deploy
npx firebase emulators:exec --only firestore --project demo-pedaclic \
  "node scripts/tests-phase71/regles-suivi.test.mjs"
```
Attendu : 15 réussis, 0 échec.

## 4. Mise en ligne
`npm run deploy:prod` envoie le site **et** les règles. Tant que les règles ne sont pas en ligne,
`npm run dev` affiche « non enregistré : accès refusé » : c'est normal.

## 5. Recette (après mise en ligne)
1. Classe → Appel : cocher « Matériel non amené » pour un élève, écrire une observation, recharger : tout est conservé.
2. Couper le Wi-Fi, cocher une case, le rétablir **sans fermer ni recharger la page** : la saisie part au retour du réseau.
3. Compte élève de test : aucun changement visible.
