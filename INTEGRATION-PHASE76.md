# Phase 76 — Fiche d'élève depuis les alertes, et inactivité réelle (28/12/2026)

## 1. Ce qui change
1. Classe → Alertes → « Voir détail » : la page descend jusqu'à la fiche de l'élève (elle s'ouvrait hors de vue, sous le tableau). Même chose avec la flèche ▶️ de l'onglet Élèves.
2. Bouton « ← Retour aux alertes » dans la fiche : on revient à l'alerte quittée.
3. La fiche ouverte survit à une actualisation (`?eleve=`).
4. Un quiz avancé compte comme une activité : l'élève n'apparaît plus inactif.

## 2. Les fichiers
| Fichier | Changement |
|---|---|
| `src/components/prof/GroupeDetail.tsx` | fiche dans l'adresse, défilement, retour aux alertes |
| `src/services/profGroupeService.ts` | date du dernier quiz, classique ou avancé |
| `src/styles/prof.css` | position de la fiche sous l'en-tête, bouton retour |

## 3. Inchangé
- Base de données, règles Firestore, moyennes, nombre de quiz : les quiz avancés n'y entrent toujours pas.
- Un identifiant d'élève étranger à la classe est ignoré.

## 4. Mise en ligne
`npm run deploy:prod`
