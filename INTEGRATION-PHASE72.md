# Phase 72 — Rattacher le compte d'un élève à sa fiche (27/12/2026)

## 1. Principe
1. Le professeur importe ses élèves : chacun a une **fiche sans compte**, avec ses notes.
2. L'élève crée son compte PedaClic (une seule fois) et entre le **code de la classe**.
3. Un bandeau apparaît sur la page de la classe : « Un élève a rejoint la classe avec son compte. »
4. Le professeur vérifie l'adresse e-mail et confirme. La fiche et le compte ne font plus qu'un.

**Rien n'est relié automatiquement** : le nom d'un compte est choisi par l'élève, qui pourrait prendre celui d'un camarade.

## 2. Ce qui est repris
| Donnée de la fiche | Après rattachement |
|---|---|
| Notes, absences aux devoirs, compétences | sur le compte ; l'élève les voit |
| Appels (absences, retards, exclusions), suivi de séance | sur le compte |
| Observation | sur le compte, toujours lisible par le professeur seulement |
| Remarque (tuteur, téléphone) | ajoutée à l'observation : l'élève ne la voit pas |
| Nom | orthographe de la fiche (utile aux prochains imports) |
| Sexe | repris si le compte ne l'indique pas |

Notes différentes des deux côtés : elles sont listées et le professeur choisit lesquelles garder.

## 3. Où ?
Classe → Gestion des élèves → **Élèves inscrits**.
- **Rattacher** : même nom ou nom voisin.
- **Autre élève** : ne plus proposer ce couple.
- **Rattacher un compte dont le nom est différent** : choix manuel de la fiche et du compte.
- **Comptes rattachés → Détacher** : corrige une erreur ; toutes les données de la classe repartent sur une fiche.

## 4. Fichiers
| Fichier | Rôle |
|---|---|
| `src/utils/rattachement.ts` (nouveau) | propositions et transferts (logique pure) |
| `src/services/rattachementService.ts` (nouveau) | rattacher, refuser, détacher |
| `src/components/prof/RattachementComptes.tsx` (nouveau) | écran |
| `src/components/prof/InscriptionDirecteModal.tsx` | panneau dans « Élèves inscrits », pastille « à relier » |
| `src/components/prof/GroupeDetail.tsx` | bandeau sur la page de la classe |
| `src/styles/ImportSheets.css`, `src/styles/prof.css` | styles `.rat-*` et `.groupe-rattachement`, commentés |
| `src/utils/importTableur.ts` | fonction `voisins` partagée |
| `scripts/tests-phase72/*` (nouveau) | tests |

Règles Firestore, index, serveur Railway : **aucun changement**.

## 5. Avant la mise en ligne
```bash
cd /Users/Papa/Developer/PedaClic-deploy
node scripts/tests-phase72/test-rattachement.mjs
npx firebase emulators:exec --only firestore --project demo-pedaclic \
  "node scripts/tests-phase72/regles-rattachement.test.mjs"
npm run dev
```
Attendu : 12 réussis, puis 8 réussis. `npm run dev` utilise la vraie base : classe de test seulement.

## 6. Recette (compte élève de test)
1. Classe de test : importer 2 élèves, dont un portant le nom du compte de test.
2. Avec le compte élève, rejoindre la classe par son code.
3. Professeur : recharger la classe → bandeau → **Vérifier** → **Rattacher** → confirmer. Un seul élève reste.
4. Compte élève : ses notes sont visibles.
5. **Détacher** : l'élève ne voit plus ces notes, une fiche sans compte les a reprises.
6. Supprimer la feuille de notes puis la classe de test.

## 7. À savoir
- Classe d'un professeur **Basique** déjà à 8 élèves : la fiche occupe une place, l'élève ne peut donc pas rejoindre
  la classe avec son code. Les formules Mensuel et Annuel ne sont pas concernées.
- Le rattachement vaut pour **une** classe ; il est à refaire dans chaque classe où l'élève a une fiche.
