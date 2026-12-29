# Phase 78 — Feuille de suivi sans débordement et « Bilan famille » (29/12/2026)

## 1. Débordement corrigé
Classe → Appel → « Feuille de gestion & suivi » : les titres de colonnes ne passaient pas à la ligne,
et la colonne « Travail non fait » sortait du cadre.
- Ordinateur : les huit colonnes tiennent dans le cadre.
- Tablette et téléphone (900 px et moins) : une carte par élève.

## 1 bis. Dates de la feuille de suivi corrigées
Avant, « Jour », « Semaine » et « Mois » partaient d'**aujourd'hui**, et une observation était toujours
enregistrée à la date d'**aujourd'hui**, même si une autre date était choisie en haut.
- « Jour » = la date de l'appel ; « Semaine » = du lundi au dimanche ; « Mois » = le mois civil de cette date.
- Observation, tonalité, matériel et travail : un suivi par élève **et par date**. Changer de date n'affiche
  et ne modifie que le suivi de cette date.
- La période et la date sont écrites au-dessus du tableau ; le message envoyé aux parents cite la bonne date.
- Les observations saisies avant ce correctif restent rangées au jour de leur **saisie** : à reprendre à la main
  si besoin (les effacer à cette date, les ressaisir à la bonne).

## 2. Nouvel onglet : Classe → « 👪 Bilan famille »
| Partie | Contenu | Source |
|---|---|---|
| Le travail | En progrès, stable ou en baisse ; moyennes ; points à renforcer | feuilles de notes, compétences, quiz de la discipline |
| La discipline | Absences, retards, exclusions, matériel, travail non fait, observations | appels, feuille de suivi |
| Recommandations | Proposées d'après ces faits ; le professeur décoche et ajoute un mot | calcul |

Fiche PDF pour un élève ou pour toute la classe.

**E-mail** : le message est rédigé d'avance et modifiable. Il part de la messagerie de l'appareil, donc de
l'adresse du professeur, et les réponses des parents lui reviennent.
- « Ouvrir ma messagerie » : adresse, objet et texte remplis, sans pièce jointe (limite des liens `mailto:`).
- « Partager la fiche PDF » : menu de partage de l'appareil, fiche jointe ; sinon, bouton de téléchargement.

## 3. Règles de calcul
- **Évolution** : dans chaque rubrique (même titre de feuille), les notes récentes sont comparées aux précédentes.
  Un point d'écart ou plus = progrès ou baisse. Deux rubriques ne sont jamais comparées entre elles.
- **Moyennes** : celles de l'onglet Notes (`buildLignesNotes`). Une absence non justifiée y compte 0,
  mais elle n'est comptée ni comme une baisse ni comme une lacune.
- **Point à renforcer** : rubrique ou épreuve sous 10, compétence « non acquise », quiz sous 10 (dernier essai).
  Un libellé comme « Devoir 1 » n'est pas repris : il ne dit rien de la difficulté.
- **Discipline** : une exclusion ou trois observations négatives = « Préoccupante » ; une ou deux = « À surveiller ».
- **Période** : une évaluation sans date suit la période de sa feuille.
- **Quiz** : ceux d'une autre discipline ne sont pas comptés. Une évaluation surveillée attend la validation de sa note.

## 4. Les fichiers
| Fichier | Changement |
|---|---|
| `src/utils/bilanFamille.ts` | **nouveau** : calculs, sans accès à la base |
| `src/services/bilanFamilleService.ts` | **nouveau** : lecture des données existantes |
| `src/components/prof/BilanFamille.tsx` | **nouveau** : l'onglet |
| `src/styles/BilanFamille.css` | **nouveau** : styles, tous préfixés `bf-` |
| `src/components/prof/EnvoiBilanModal.tsx` | **nouveau** : e-mail à la famille |
| `src/utils/periodeSuivi.ts` | **nouveau** : jour, semaine, mois autour de la date de l'appel |
| `src/utils/bilanFamillePDF.ts` | **nouveau** : la fiche PDF |
| `src/components/prof/GroupeDetail.tsx` | onglet ajouté ; suivi lu et enregistré à la date de l'appel ; titres repris sur les cellules du tableau de suivi |
| `src/services/suiviSeanceService.ts` | `getSuivisGroupe()` ajouté |
| `src/services/profGroupeService.ts` | `getQuizClasse()` ajouté |
| `src/styles/prof.css` | tableau de suivi ; barre d'onglets sur tablette |

## 5. Inchangé, et confidentialité
- Base de données, règles Firestore, index, notifications. L'onglet ne fait que **lire**.
- Les parents n'y ont pas accès depuis leur espace : seul le professeur ouvre le bilan et remet la fiche.
- Les « Observations » privées de la fiche Élèves (elles peuvent contenir le téléphone du tuteur) n'y figurent pas.
- Le mot du professeur et les recommandations décochées ainsi que l'adresse du parent ne sont pas enregistrés : ils s'effacent au rechargement.

## 6. Vérification
`node scripts/tests-phase78/test-bilan.mjs`

En local (`npm run dev`) : Classe → Appel → Feuille de gestion & suivi, puis Classe → Bilan famille → Fiche PDF.

## 7. Mise en ligne
`npm run deploy:prod`
