# Phase 74 — Rester au même endroit après une actualisation (28/12/2026)

## 1. Le défaut
La classe et l'onglet ouverts n'étaient gardés qu'en mémoire. L'adresse restait
`/prof/dashboard` : une actualisation ramenait donc à la vue d'ensemble.

## 2. Le principe
L'onglet ouvert est inscrit dans l'adresse, par un seul outil : `src/hooks/useParamUrl.ts`.
Exemple : `/prof/dashboard?groupe=<id>&onglet=appel&feuille=feuille-suivi&date=2026-12-14`

| Page | Ce qui est conservé |
|---|---|
| Tableau de bord professeur | vue, classe, onglet, feuille d'appel ou suivi, date d'appel |
| Cahier de textes (prof et élève) | onglet |
| Tableau de bord élève | onglet |
| Espace parent | enfant, onglet |
| Séquence, cellule, éditeur de cours, cours en ligne | onglet |
| Lecture d'un cours | section |
| Disciplines, quiz gratuits | niveau / onglet |
| Ebooks | ebook ouvert (utilisateur connecté) |

Pour une nouvelle page à onglets :
`const [onglet, setOnglet] = useParamUrl('onglet', 'defaut', ['defaut', 'autre']);`

## 3. Sécurité
- Aucun changement : règles Firestore, index, données, routes, contrôles de rôle.
- Une valeur inconnue dans l'adresse est ignorée.
- Classe : à l'actualisation, seules celles du professeur connecté s'ouvrent (admin exempté).
- Parent : seul un enfant lié au compte est accepté, sinon aucune donnée n'est lue.
- Cours : les verrous Premium restent calculés à l'affichage.

## 4. Volontairement inchangé
- Filtres, recherches et fenêtres ouvertes : remis à zéro à l'actualisation.
- Page Premium : l'onglet des formules n'est pas conservé, car la formule choisie ne l'est pas non plus.

## 5. Recette en local (`npm run dev`)
1. Cahier 2nde S-B → Faire l'appel → Feuille de gestion & suivi → actualiser : on y reste.
2. Changer la date de l'appel, actualiser : la date est conservée.
3. Retour aux groupes, actualiser : on reste sur « Mes groupes-classes ».
4. Dans une classe, cliquer « Tableau de bord » (menu) : vue d'ensemble.
5. Cahier de textes → Statistiques, actualiser : on y reste.

## 6. Mise en ligne
`npm run deploy:prod`
