# INTEGRATION — Phase 68, étape 3 : limites Basique / Mensuel (jetons de création)

> Préparé le 20/12/2026. **Rien n'est déployé côté site ni règles.**
> Décisions du 20/12/2026 : le serveur arbitre ; un professeur au-delà d'une limite garde tout, seul l'ajout est bloqué.

## 1. Principe
Les règles Firestore ne savent pas compter. Pour un professeur **Basique ou Mensuel** :
1. le site demande `POST /api/limites/autoriser` ;
2. le serveur compte les VRAIS documents et dépose `jetons_creation/{id}` (10 min) ;
3. le site crée le document ET supprime le jeton dans le même `writeBatch` ;
4. la règle refuse toute création sans jeton valide, du demandeur, de la bonne matière.

Professeur **Annuel** (y compris anciennes formules encore actives) et **admin** : aucun appel, écriture directe (inchangé).

| | Basique | Mensuel | Annuel / admin |
|---|---|---|---|
| Classes | 1 | 5 | libre |
| Cahiers de textes | 1 | 5 | libre |
| Matières | 1 | 3 | libre |
| Établissements | 1 | 1 | libre |
| Quiz classiques | 3 (≤ 10 questions, ≤ 4 options) | libre | libre |
| Quiz auto-générés | hors limite (quota IA : 5 / mois) | — | — |
| Élèves par classe | 8 | libre | libre |
| Cellules, cours en ligne, médiathèque | — | — | Annuel |

## 2. Fichiers modifiés
### Serveur (`pedaclic-backend`)
- PR #7 (fusionnée, `b488dc8`) : `lib/limitesProf.js`, `routes/limites.js`, tests.
- PR #8 (à fusionner) : les quiz IA ne comptent pas dans les 3 quiz classiques.

### Site (branche `phase68`, non commité)
| Fichier | Changement |
|---|---|
| `src/services/limitesService.ts` (nouveau) | `demanderJeton`, `consommerJeton`, `LimiteAtteinteError` ; Annuel/admin : aucun appel serveur |
| `src/services/profGroupeService.ts` | création de classe (lot + jeton) ; adhésion par code (jeton) ; inscription + compteur + jeton en un lot |
| `src/services/inscriptionDirecteService.ts` | inscription directe et élève sans compte (lot + jeton) ; réactivation d'un élève suspendu (jeton) |
| `src/services/cahierTextesService.ts` | création de cahier (lot + jeton de la matière) |
| `src/services/etablissementsService.ts` | création d'établissement (lot + jeton) |
| `src/services/quizService.ts` | création de quiz d'un professeur (lot + jeton) |
| `src/services/aiGeneratorService.ts`, `src/components/generator/AIGenerator.tsx` | quiz IA enregistré sous `ia_{idDemande}` (une génération = un quiz) |
| `firestore.rules` + `firestore-rules-phase61-etape3.txt` | règles Phase 68 (13 blocs) |
| `scripts/verifier-regles-firestore.cjs` | 8 contrôles Phase 68 (51 au total) |
| `scripts/tests-phase68/regles-limites.test.mjs` (nouveau) | 26 tests de l'émulateur |
| `package.json` | script `test:regles68` |

Garde-fou : ✅ 51 correctifs. Compilation TypeScript : ✅.

## 3. Tests des règles sur le Mac (OBLIGATOIRE avant déploiement)
L'émulateur Firestore demande **Java** (JDK 11+). Vérifier : `java -version`.
```bash
cd /Users/Papa/Developer/PedaClic-deploy
npm i -D --legacy-peer-deps @firebase/rules-unit-testing@5
npm run test:regles68
```
Résultat attendu : `✅ 26 réussi(s), 0 échec(s)`.

## 4. Ordre de mise en ligne
1. Serveur : fusionner la PR #8.
2. Tests des règles (§ 3) : tous verts.
3. Site + règles ensemble : `npm run deploy:prod`.
4. Recette :
   - Zaynab (ancienne formule = Annuel) : créer une classe, un cahier, un quiz → comme avant, sans attente ;
   - compte professeur de test NON Premium : 1re classe acceptée, 2e refusée avec le message de limite ;
   - élève de test : rejoindre la classe de ce professeur par code → accepté (jusqu'à 8).

## 5. À savoir
- Un professeur Basique encore sur l'ancienne version en cache (application installée) verra ses créations refusées jusqu'au rechargement.
- Un ancien quiz de plus de 10 questions d'un professeur non Premium reste visible et jouable, mais ne peut plus être modifié sans être ramené à 10 questions.
- Retour en arrière : `firestore-rules-backup-phase68.txt` (règles d'avant la Phase 68).

## 6. Harmonisation des matières classe / cahier (20/12/2026)
Constat : le formulaire de classe listait chaque document discipline (« Latin (6eme) », non trié) et enregistrait
`matiereNom = "Latin (6eme)"` ; le cahier proposait la liste dédupliquée et triée (« Latin »). Pour la limite de
matières, un professeur Basique aurait été bloqué en créant le cahier de SA classe.

- `src/components/prof/GroupeManager.tsx` : même liste que le cahier (une matière par ligne, triée) ; la classe
  enregistre le nom pur ; `matiereId` (document discipline du NIVEAU, utilisé par les quiz de la classe et les
  feuilles de notes) est retrouvé d'après la matière ET le niveau (« 6ème » = « 6eme », « 2nde » = « Seconde »).
- Classes existantes : NON modifiées. En modification, la matière n'est renvoyée que si elle change vraiment ;
  hors Annuel, la liste est verrouillée (les règles refusent ce changement).
- Serveur (PR #9) : « Latin (6eme) » et « Latin » comptent comme UNE matière.
- Ordre : fusionner la PR #9, puis `npm run deploy:prod`.
