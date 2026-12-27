# Phase 70 — Import d'une feuille Google Sheets (27/12/2026)

Le professeur colle sa **feuille de notes** : les élèves sont inscrits dans la classe et leurs notes
rangées dans des feuilles de notes PedaClic. Rien n'est enregistré avant sa validation.

## 1. Où ?
Classe → Gestion des élèves → **Inscription en lot** → « Depuis Google Sheets ».
L'ancienne zone de texte reste disponible sous « Saisie simple ».

## 2. Règles de lecture
| Dans le tableur | Dans PedaClic |
|---|---|
| Prénom(s) + Nom | Élève « Prénoms NOM » |
| D1, D2, Devoir 1, DS 1… | Devoir (coefficient 1, modifiable ensuite) |
| Comp, Composition | Composition |
| Bloc fusionné au-dessus (Orthographe, TSQ…) | Une feuille de notes par bloc |
| Cellule vide | Pas de note (ne compte pas) |
| 0 | Note 0 (compte dans la moyenne, signalée) |
| AJ / ANJ | Absent justifié / non justifié |
| M.D., MG, Rang, Évolution, bloc « Synthèse » | Non importés : PedaClic les calcule |
| IEN, date et lieu de naissance | Jamais enregistrés |
| Colonne Sexe, si elle existe | Reprise ; sinon à choisir dans l'aperçu (facultatif) |

- **Élève déjà dans la classe** (même nom) : ses notes sont rattachées à sa fiche, avec ou sans compte.
- **Homonyme ou nom voisin** : le professeur décide, l'import attend.
- **Nouvel import plus tard** (D2 ajouté) : même titre et même période → la feuille est complétée ;
  une note déjà enregistrée n'est jamais remplacée, les différences sont listées.
- **Panne pendant l'import** : ce qui était écrit est retiré. **Annuler un import** : voir § 2 bis.

## 2 bis. Annuler un import, tout de suite ou plus tard
Inscription en lot → Depuis Google Sheets → **Imports récents** → « Annuler cet import ».
Un résumé s'affiche avant toute suppression.

| Situation | Effet |
|---|---|
| Élève inscrit par l'import, rien de saisi depuis | Retiré avec ses notes |
| Appel, observation, suivi, note, compétence saisis depuis, ou compte rattaché | **Conservé en entier**, sauf si vous le cochez |
| Élève déjà dans la classe avant l'import | Il reste ; seules les notes importées et non modifiées sont effacées |
| Note corrigée depuis l'import | Gardée |
| Feuille créée par l'import et devenue vide | Supprimée |

Si plusieurs imports ont complété la même feuille, annuler d'abord le plus récent.
Les imports faits **avant** cette version ne figurent pas dans la liste.

## 3. Fichiers
| Fichier | Rôle |
|---|---|
| `src/utils/importTableur.ts` (nouveau) | lecture, rapprochement, contenu des feuilles (logique pure) |
| `src/utils/periodesNotes.ts` (nouveau) | périodes, extraites de FeuillesNotesManager ; « 2er » corrigé en « 2e » |
| `src/services/importSheetsService.ts` (nouveau) | enregistrement et annulation |
| `src/components/prof/ImportSheetsPanel.tsx` (nouveau) | écran en trois étapes |
| `src/utils/annulationImport.ts` (nouveau) | décide ce que l'annulation retire (logique pure) |
| `src/components/prof/ImportsRecents.tsx` (nouveau) | liste des imports, résumé et confirmation |
| `src/styles/ImportSheets.css` (nouveau) | styles `.imp-*`, commentés ; aucune classe existante redéfinie |
| `src/components/prof/InscriptionDirecteModal.tsx` | bascule, garde-fou de la saisie simple, fermeture |
| `src/components/prof/FeuillesNotesManager.tsx` | utilise `periodesNotes.ts` |
| `scripts/tests-phase70/*` (nouveau) | tests |

Règles Firestore, index, règles Storage, serveur Railway : **aucun changement**.

## 4. Avant la mise en ligne
```bash
cd /Users/Papa/Developer/PedaClic-deploy
node scripts/tests-phase70/test-import.mjs
npx firebase emulators:exec --only firestore --project demo-pedaclic \
  "node scripts/tests-phase70/regles-import.test.mjs"
npm run dev
```
Attention : `npm run dev` utilise la **vraie base**. Faire l'essai dans une classe de test.

## 5. Recette
1. Créer une classe « Test import ». Copier 3 ou 4 lignes de la feuille (avec les titres), coller, **Vérifier la liste**.
2. Contrôler les noms, les notes et la période, puis **Importer dans la classe**.
3. **Annuler cet import** : la classe redevient vide.
4. Réimporter, fermer, ouvrir l'onglet des feuilles de notes : notes et moyennes présentes.
5. Remplir un D2 dans le tableur, réimporter : la feuille est complétée, aucun élève en double.
6. Marquer un élève absent, puis Imports récents → Annuler : il est proposé comme conservé, les autres sont retirés.
7. Recommencer sur téléphone.
8. Supprimer la classe de test et ses feuilles de notes.

## 6. Mise en ligne
```bash
npm run deploy:prod
```

## 7. À savoir
- **4e A** : dans le tableur, MG = MD ÷ 2 tant que la composition est vide. PedaClic affiche alors la moyenne des devoirs.
- **Trois épreuves = trois feuilles** : la « Synthèse Générale » n'a pas d'équivalent dans PedaClic.
- Nom de famille en deux mots : PedaClic met en majuscules et trie sur le dernier mot (comportement existant).
- Un élève sans compte qui rejoint ensuite la classe avec son code apparaît **en double** : le rattachement
  de son compte à sa fiche (et à ses notes) n'existe pas encore. À faire avant de distribuer le code.
