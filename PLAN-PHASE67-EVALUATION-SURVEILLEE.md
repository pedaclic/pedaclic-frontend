# PedaClic — Phase 67 : Évaluation surveillée en direct
## Étape 1 : maquettes, données Firestore, règles, liste des fichiers (aucun code)

> Document de conception à valider avant tout développement.
> Référence : `PROMPT-PHASE67-QUIZ-SURVEILLE.md` (décisions A à E du § 8).
> Rédigé le 18/12/2026.

---

## 0. Vue d'ensemble

```
 PROFESSEUR (navigateur)                 FIRESTORE                         BACKEND RAILWAY
 ──────────────────────                  ─────────                         ───────────────
 1. Choisit un quiz avancé ──► crée ──► evaluations_surveillees/{sid}
    + cibles + créneau                   ├─ sujet/contenu  (SANS corrigé)
                                         └─ participants/{eleveId}  × N
 2. Salle de contrôle ◄── onSnapshot ──  participants/*
    Fin forcée / prolongation ──────►    participants/{eleveId}.etat
                                                                           
 ÉLÈVE (téléphone)                                                          
 3. Lit sujet + son participant ◄─────   (lecture autorisée à partir de debutLe)
    Chaque clic ─────────────────►       participants/{eleveId}.reponses.qX
    Sorties de fenêtre ──────────►       …/evenements/{auto}  + nbSorties
 4. Soumet (ou fin forcée / échéance)
                                                                           
 5. Correction ─────────────── POST /api/evaluations/{sid}/corriger ─────► lit le quiz source
                                                                           + les réponses (admin SDK)
                                         quiz_results_v2/{id}  ◄────────── écrit le résultat
                                         participants/{eleveId}.note20 ◄── + progression
```

Principes :
- **Le navigateur de l'élève ne reçoit jamais le corrigé** et ne calcule jamais sa note.
- **La création et le suivi ne dépendent pas du backend** : si Railway est indisponible, l'épreuve se déroule normalement ; seule la correction attend (bouton « Relancer la correction » + tâche de rattrapage).
- **Le verrouillage est imposé par les règles Firestore** (`request.time`), pas seulement par l'interface.

---

## 1. Maquettes — vue ENSEIGNANT

### 1.1 Point d'entrée
Sur `/prof/quiz` (liste des quiz du professeur), chaque quiz avancé reçoit un bouton :
```
┌─────────────────────────────────────────────────────────────┐
│ 📝 Le roman africain — Séquence 2          Quiz avancé · 20 q │
│ Français · 3ème            [Modifier] [👁 Évaluation surveillée]│
└─────────────────────────────────────────────────────────────┘
```
Nouvelle entrée de menu prof : **« Évaluations surveillées »** → `/prof/evaluations` (liste : à venir / en cours / terminées).

### 1.2 Configuration de la session — `/prof/evaluations/nouvelle?quiz=avance:<id>`
```
┌──────────────────────────────────────────────────────────────────────┐
│  ← Retour        NOUVELLE ÉVALUATION SURVEILLÉE                       │
├──────────────────────────────────────────────────────────────────────┤
│  Quiz : Le roman africain — Séquence 2  (20 questions · 40 pts)       │
│  ⚠ Ce quiz est publié en accès libre : ses réponses sont lisibles     │
│    par les élèves. [Le repasser en brouillon]  (recommandé)           │
│  ⚠ 1 question « enregistrement vocal » sera retirée de l'épreuve.     │
│                                                                       │
│  Titre affiché aux élèves : [Devoir n°2 — Le roman africain      ]   │
│                                                                       │
│  ① PARTICIPANTS ─────────────────────────────────────────────────    │
│   Classes entières                                                    │
│   [✓] 3ème A — Français (42 élèves)   [ ] 3ème B — Français (38)      │
│   Élèves précis      [🔍 Rechercher un élève ou une classe…      ]   │
│   ┌ Fatou Ndiaye · 3ème B  ✕ ┐ ┌ Moussa Diallo · 3ème B  ✕ ┐          │
│   → 44 élèves ciblés                         [Voir la liste]          │
│                                                                       │
│  ② CRÉNEAU ──────────────────────────────────────────────────────    │
│   Ouverture  [18/12/2026] [08:00]    Fermeture [18/12/2026] [10:00]   │
│   [✓] Durée limitée par élève : [30] min après « Commencer »          │
│       (l'épreuve s'arrête au plus tard à la fermeture du créneau)     │
│                                                                       │
│  ③ SURVEILLANCE ─────────────────────────────────────────────────    │
│   Sorties de fenêtre : (•) Soumission automatique au [3] avertissement│
│                        ( ) Avertissements illimités (journal seul)    │
│   [✓] Mélanger l'ordre des questions   [✓] Mélanger les choix         │
│   [ ] Demander le plein écran (ignoré si le téléphone ne le permet pas)│
│   [ ] Autoriser le collage dans les réponses longues                  │
│   [✓] Montrer la correction aux élèves après la clôture               │
│   [✓] Prévenir les élèves par notification                            │
│                                                                       │
│   ℹ Ces protections sont dissuasives : elles signalent les écarts,    │
│     elles ne peuvent pas tout empêcher.                               │
│                                                                       │
│                          [Annuler]   [Programmer l'évaluation]        │
└──────────────────────────────────────────────────────────────────────┘
```
Validations : fermeture > ouverture ; durée ≤ créneau ; au moins 1 élève ; quiz sans aucune question compatible → refus.

### 1.3 Salle de contrôle — `/prof/evaluations/:sessionId` (ordinateur)
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ● EN COURS   Devoir n°2 — Le roman africain           Ferme à 10:00 (⏱ 1h12) │
│ 3ème A + 2 élèves · 44 ciblés                         [⏹ Arrêter pour tous]  │
├──────────────────────────────────────────────────────────────────────────────┤
│  En attente 6 │ En cours 31 │ Terminé 5 │ Interrompu 2 │ ⚠ Alertes 9 │ 🔌 3   │
├──────────────────────────────────────────────────────────────────────────────┤
│ Filtrer : [Tous ▾]  Trier : [Alertes ▾]   🔍 [Nom…]                           │
│ Sélection (3) : [⏹ Arrêter] [＋ Prolonger]                                    │
├──┬───────────────────┬───────────┬──────────────┬───────────┬───────┬───────┤
│☐ │ Élève             │ État      │ Progression  │ Temps     │Alertes│Réseau │
├──┼───────────────────┼───────────┼──────────────┼───────────┼───────┼───────┤
│☑ │ Awa Sarr  3èA     │ En cours  │ 7/20 ▓▓▓░░ 35%│ 12:40 / 17:20│ 🔴 3 09:14 │ 🟢 │
│☐ │ Ibrahima Fall 3èA │ En cours  │ 15/20 ▓▓▓▓░ 75%│ 21:05 / 08:55│  0  │ 🟢 │
│☑ │ Fatou Ndiaye 3èB  │ En cours  │ 4/20 ▓░░░░ 20% │ 05:10 / 24:50│ 🔴 1 09:02 │ ⚪ 2 min│
│☐ │ Moussa Diallo 3èB │ En attente│ —            │ —         │  0    │ —     │
│☐ │ Khady Ba  3èA     │ Terminé   │ 20/20 ✔      │ 26:30     │  0    │  —    │
│☐ │ Omar Gueye 3èA    │ Interrompu│ 11/20        │ 18:00     │ 🔴 3  │  —    │
└──┴───────────────────┴───────────┴──────────────┴───────────┴───────┴───────┘
  Clic sur une ligne → panneau latéral « Journal de l'élève » :
  ┌───────────────────────────────────────┐
  │ Awa Sarr — 3 incidents                  │
  │ 09:02  Application quittée (14 s)       │
  │ 09:09  Application quittée (6 s)        │
  │ 09:14  Sortie du plein écran            │
  │ 09:15  Tentative de collage             │
  │ [⏹ Mettre fin pour cette élève]         │
  │ [＋ Ajouter du temps : 5 · 10 · 15 min] │
  └───────────────────────────────────────┘
```
Légende réseau : 🟢 signal < 75 s · ⚪ « déconnecté depuis X min » · — non concerné.

### 1.4 Salle de contrôle — version téléphone
```
┌───────────────────────────┐
│ ● EN COURS · ferme à 10:00 │
│ Devoir n°2                 │
│ 31 en cours · 5 terminés   │
│ ⚠ 9 alertes · 🔌 3          │
│ [Tous ▾]  [⏹ Arrêter tout] │
├───────────────────────────┤
│ ☐ Awa Sarr · 3èA     🔴 3  │
│   En cours · 7/20 · 17 min │
│   ▓▓▓▓░░░░░░  🟢           │
├───────────────────────────┤
│ ☐ Fatou Ndiaye · 3èB 🔴 1  │
│   En cours · 4/20 · ⚪ 2 min│
├───────────────────────────┤
│ …                          │
└───────────────────────────┘
 Barre fixe en bas si sélection : [⏹ Arrêter (2)] [＋ Temps]
```

### 1.5 Modales enseignant
```
┌──────────────────────────────────────────┐   ┌───────────────────────────────┐
│ ⏹ Arrêter l'évaluation pour TOUS ?        │   │ ＋ Ajouter du temps             │
│ 31 élèves en cours vont être arrêtés.     │   │ Awa Sarr, Fatou Ndiaye          │
│ Leurs réponses déjà enregistrées seront   │   │ ( ) 5 min (•) 10 min ( ) 15 min │
│ corrigées. Cette action est définitive.   │   │ Peut dépasser la fermeture du   │
│ Tapez ARRÊTER pour confirmer : [       ]  │   │ créneau : [ ]                   │
│          [Annuler]  [Arrêter pour tous]   │   │        [Annuler] [Ajouter]      │
└──────────────────────────────────────────┘   └───────────────────────────────┘
```

### 1.6 Après la clôture
```
┌──────────────────────────────────────────────────────────────┐
│ ■ TERMINÉE  Devoir n°2       Correction : ✔ 42/44 corrigées     │
│ 2 copies avec essai à corriger [Corriger les essais]            │
│ ⚠ Correction en attente pour 2 élèves  [Relancer la correction] │
│ Moyenne 12,4/20 · [Exporter vers une feuille de notes]  (étape 5)│
└──────────────────────────────────────────────────────────────┘
```

---

## 2. Maquettes — vue ÉLÈVE

### 2.1 Tableau de bord `/eleve/dashboard` — carte en tête
```
┌─────────────────────────────────────────┐
│ 👁 ÉVALUATION SURVEILLÉE                 │
│ Devoir n°2 — Le roman africain           │
│ M. Sow · Français                        │
│ Ouvre dans 00:12:45   (8h00 – 10h00)     │
│                    [Entrer dans la salle]│
└─────────────────────────────────────────┘
```

### 2.2 Salle d'attente / consignes — `/eleve/evaluations/:sessionId`
```
┌─────────────────────────────────┐
│ Devoir n°2 — Le roman africain   │
│ 20 questions · 30 minutes        │
│                                  │
│      Ouverture dans  12:45       │   ← heure serveur (décalage corrigé)
│                                  │
│ Avant de commencer :             │
│ • Restez sur cette page.         │
│   Quitter l'application est      │
│   signalé à votre professeur     │
│   (3 avertissements maximum).    │
│ • Vos réponses sont enregistrées │
│   à chaque clic, même sans       │
│   réseau.                        │
│ • Le chronomètre démarre quand   │
│   vous appuyez sur « Commencer ».│
│                                  │
│ [ Commencer ]  (grisé avant 8h00)│
└─────────────────────────────────┘
```

### 2.3 Écran de passage verrouillé
```
┌─────────────────────────────────┐
│ ⏱ 17:20         Question 7 / 20  │  ← barre fixe en haut
│ ▓▓▓▓▓▓▓░░░░░░░░░░░░░  ✔ Enregistré│     (ou « ⏳ En attente d'envoi »)
├─────────────────────────────────┤
│ ⚠ Connexion perdue. Vos réponses │  ← bannière seulement hors-ligne
│ seront envoyées au retour du     │
│ réseau.                          │
├─────────────────────────────────┤
│ Q7 (2 pts)                       │
│ Dans « L'Aventure ambiguë »,     │  ← sélection, copie, clic droit
│ Samba Diallo est…                │     désactivés sur l'énoncé
│                                  │
│ ( ) le fils du chef des Diallobé │
│ (•) le neveu du chef des Diallobé│
│ ( ) le maître de l'école coranique│
│ ( ) un élève de l'école française │
│                                  │
├─────────────────────────────────┤
│ [◀ Préc.]  [ 1 … 20 ]  [Suiv. ▶] │  ← grille des questions
│ (pastille pleine = déjà répondue)│
│            [Terminer l'épreuve]  │
└─────────────────────────────────┘
```
« Terminer l'épreuve » → modale « Il reste 3 questions sans réponse. Terminer quand même ? ».
Pas d'affichage de la note : correction faite par le serveur.

### 2.4 Modale d'avertissement (au retour sur la page)
```
┌─────────────────────────────────┐
│            ⚠                     │
│ Vous avez quitté la fenêtre      │
│ d'évaluation.                    │
│                                  │
│ Avertissement 2 / 3              │
│ Cet incident est signalé à votre │
│ professeur. Au 3e avertissement, │
│ votre copie sera remise          │
│ automatiquement.                 │
│                                  │
│   [ J'ai compris, je continue ]  │  ← bouton actif après 3 s
└─────────────────────────────────┘
```
Variante « illimité » : « Avertissement n° 2 — signalé à votre professeur. »
Le chronomètre continue pendant la modale.

### 2.5 Écrans de fin
```
┌───────────────────────┐ ┌───────────────────────┐ ┌───────────────────────┐
│ ✔ Copie remise         │ │ ⏹ L'enseignant a mis  │ │ ⏱ Temps écoulé         │
│ Vos 18 réponses ont    │ │ fin à cette évaluation.│ │ Vos réponses ont été   │
│ été enregistrées.      │ │ Vos réponses déjà      │ │ remises automatique-   │
│ Votre note sera visible│ │ enregistrées sont      │ │ ment.                  │
│ dans « Mon suivi » dès │ │ conservées et seront   │ │                        │
│ la correction.         │ │ corrigées.             │ │                        │
│ [Retour au tableau de  │ │ [Retour]               │ │ [Retour]               │
│  bord]                 │ │                        │ │                        │
└───────────────────────┘ └───────────────────────┘ └───────────────────────┘
 + variante « 3e avertissement atteint : copie remise automatiquement ».
 + si des réponses sont encore en attente d'envoi : « ⏳ Envoi de vos dernières réponses… ne fermez pas l'application » jusqu'à confirmation.
```

---

## 3. Arbre des composants

```
App.tsx
├─ /prof/evaluations ............ ProfEvaluationsPage
│    └─ CarteEvaluationProf (liste à venir / en cours / terminées)
├─ /prof/evaluations/nouvelle ... ProfEvaluationNouvellePage
│    ├─ AlertesQuizSource          (quiz publié, questions vocales retirées)
│    ├─ SelecteurParticipants      (réutilise quizCibleService + inscriptions_groupe)
│    ├─ ChampsCreneau
│    └─ OptionsSurveillance
├─ /prof/evaluations/:sessionId . ProfSalleControlePage
│    ├─ EnTeteSession              (état, compte à rebours, Arrêter pour tous)
│    ├─ CompteursEtats
│    ├─ BarreFiltres + BarreActionsGroupees
│    ├─ TableauParticipants        (ordinateur)  ─┐ même source :
│    ├─ ListeCartesParticipants    (téléphone)  ─┘ useParticipantsEnDirect
│    ├─ PanneauJournalEleve        (useEvenementsEleve, chargé à l'ouverture)
│    ├─ ModaleArretGlobal / ModaleProlongation
│    └─ BandeauCorrection          (état de la correction, Relancer)
└─ /eleve/evaluations/:sessionId  EleveEvaluationPage   (hors <Layout> : plein écran)
     ├─ SalleAttente
     ├─ EcranPassage
     │    ├─ BarreProgressionChrono  (useHorlogeServeur)
     │    ├─ IndicateurSauvegarde    (hasPendingWrites)
     │    ├─ BanniereHorsLigne       (useOnlineStatus — existant)
     │    ├─ QuestionSurveillee      (aiguillage par type → afficheurs « sujet »)
     │    ├─ GrilleQuestions
     │    └─ ModaleAvertissement     (useSurveillanceFenetre)
     └─ EcranFin
   StudentDashboard
     └─ CarteEvaluationEnCours       (useMesEvaluations)
```

---

## 4. Données Firestore

### 4.1 `evaluations_surveillees/{sessionId}` — la session
| Champ | Type | Rôle |
|---|---|---|
| `profId`, `profNom` | string | Propriétaire (dénormalisé) |
| `titre` | string | Titre affiché aux élèves |
| `quizRef` | string | `"avance:<id>"` (format existant) |
| `quizId` | string | ID dans `quizzes_v2` |
| `disciplineId`, `disciplineNom` | string | Pour le suivi et les résultats |
| `nbQuestions`, `pointsMax` | number | Après retrait des questions vocales |
| `groupeIds` | string[] | Classes entières ciblées |
| `groupeNoms` | map `{gid: nom}` | Affichage |
| `eleveIds` | string[] | **Liste figée** de tous les élèves ciblés (classes + individuels) — utilisée par les règles et la requête élève |
| `eleveIdsIndividuels` | string[] | Pour réafficher la configuration |
| `debutLe`, `finLe` | Timestamp | Créneau |
| `dureeMinutes` | number \| null | Durée individuelle |
| `options` | map | `melangerQuestions`, `melangerOptions`, `pleinEcran`, `collageAutorise`, `seuilSorties` (0 = illimité), `afficherCorrectionApresCloture`, `notifierEleves` |
| `etat` | `'programmee'` \| `'cloturee'` \| `'annulee'` | « En cours » est **déduit** du temps (`debutLe ≤ maintenant < finLe` et `etat == 'programmee'`) |
| `clotureLe`, `motifCloture` | Timestamp, `'manuelle'` \| `'echeance'` | Arrêt global |
| `correction` | map | `etat` (`'non_demarree'` \| `'en_cours'` \| `'terminee'` \| `'partielle'` \| `'erreur'`), `nbCorriges`, `derniereTentativeLe`, `message` — **écrit par le backend uniquement** |
| `creeLe`, `modifieLe` | Timestamp serveur | |

### 4.2 `evaluations_surveillees/{sessionId}/sujet/contenu` — le sujet SANS corrigé
Écrit **une fois** par le professeur à la création (son navigateur lit le quiz source et retire tout corrigé).
```ts
{
  questions: QuestionSujet[],   // questions vocales exclues
  creeLe: Timestamp
}

// Par type — aucun champ qui révèle la réponse :
qcm_unique / qcm_multiple : { id, type, enonce, points, media?, imageURL?, options: [{id, texte}] }   // sans isCorrect
vrai_faux                  : { …, affirmation }                                                         // sans bonneReponse
reponse_courte             : { …, question }                                                            // sans reponsesAcceptees
texte_a_completer          : { …, phrase, nbBlancs }                                                    // sans reponsesAcceptees
texte_trous_menu           : { …, phrase, choixParBlanc: string[][] }   // bonnes réponses + distracteurs MÉLANGÉS
drag_drop / ordre_chrono.  : { …, consigneOrdre, items: [{id, texte}] }  // sans ordreCorrect, ordre de départ mélangé
mise_en_relation           : { …, gauche: [{id, texte}], droite: [{id, texte}] }  // deux colonnes séparées, IDs neutres
essai                      : { …, nombreMotsMin?, nombreMotsMax? }      // sans motsCles ni reponseModele
// explication : JAMAIS dans le sujet
```
Pour `mise_en_relation`, le serveur retrouve la correspondance grâce à une table `ids neutres → paire` conservée **dans le quiz source** (lu par le backend seulement) : voir § 4.6.

### 4.3 `evaluations_surveillees/{sessionId}/participants/{eleveId}` — un élève
Identifiant = UID de l'élève (déterministe, vérifiable par les règles). Créés par le professeur juste après la session, **dans un second temps** : les règles lisent la session avec `get()`, qui ne voit pas un document créé dans la même écriture groupée. Ordre : (1) session, (2) sujet + clé + participants par lots de 500.

| Champ | Écrit par | Rôle |
|---|---|---|
| `eleveId`, `eleveNom`, `groupeId`, `groupeNom` | prof (création) | Affichage |
| `etat` | élève / prof / backend | `'en_attente'` → `'en_cours'` → `'termine'` \| `'interrompu'` ; `'absent'` posé par le backend à la correction si jamais démarré |
| `motifFin` | élève / prof | `'soumission'` \| `'echeance'` \| `'seuil_sorties'` (élève) · `'fin_forcee'` \| `'cloture_globale'` (prof) |
| `demarreLe` | élève | `serverTimestamp()` au clic « Commencer » |
| `prolongationMinutes` | prof (création : 0, puis prolongation) | 0 à 120. L'échéance n'est **pas stockée** : min(`demarreLe` + durée, `finLe`) + prolongation, calculée par les règles à l'heure serveur (voir `echeanceParticipant()`) |
| `ordreQuestions` | élève (démarrage) | IDs dans l'ordre mélangé, **figé** |
| `ordreChoix` | élève (démarrage) | `{ questionId: [idsChoix] }`, figé |
| `reponses` | élève | Map `{ questionId: ReponseEleve }` — mise à jour **champ par champ** (`reponses.q7`) |
| `questionCourante`, `nbRepondues` | élève | Progression |
| `nbSorties`, `derniereSortieLe` | élève | Ne peut qu'augmenter |
| `nbCollages` | élève | Ne peut qu'augmenter |
| `derniereActivite` | élève | Battement de présence (voir § 6) |
| `appareil` | élève | `'mobile'` \| `'ordinateur'` (aide au diagnostic) |
| `termineLe` | élève / prof | |
| `interrompuPar` | prof | UID |
| `correction` | backend | `{ etat: 'corrigee' \| 'essai_a_corriger' \| 'erreur', resultatId, note20, corrigeLe }` |

### 4.4 `…/participants/{eleveId}/evenements/{autoId}` — journal des incidents
```ts
{
  type: 'onglet_cache' | 'perte_focus' | 'sortie_plein_ecran' | 'collage' | 'reconnexion',
  survenuLe: serverTimestamp(),     // heure serveur à la réception
  heureClient: Timestamp,           // heure locale (utile si l'événement a attendu hors-ligne)
  dureeAbsenceSec: number | null,   // calculée au retour
  compteDansSeuil: boolean          // false pour 'collage' et 'reconnexion'
}
```
Sous-collection plutôt que tableau : l'heure serveur est interdite dans un tableau, et le document participant ne grossit pas.
Création seulement, par l'élève concerné, pendant l'épreuve ; aucune modification ni suppression.

### 4.5 Résultat — `quiz_results_v2/{autoId}` (collection EXISTANTE)
Écrit par le **backend** (firebase-admin) avec le même format que `soumettreQuiz`, plus :
`evaluationId`, `modeEvaluation: 'surveillee'`, `nbSorties`, `motifFin`.
Les écrans de suivi existants continuent de fonctionner ; `corrigerEssai` (règle actuelle : seul l'auteur du quiz) sert pour les essais. Le backend met aussi à jour la progression (équivalent de `enregistrerQuizReussi`).

### 4.6 Quiz source (`quizzes_v2`) — ajouts minimes
- Aucun changement de structure obligatoire.
- **Tous** les choix du sujet portent des identifiants neutres attribués après mélange (`c1…` pour les QCM, `i1…` pour les éléments à ordonner, `g1…`/`d1…` pour les mises en relation) : un identifiant d'origine comme `opt_1` trahirait souvent la bonne réponse. La table de correspondance est stockée dans `evaluations_surveillees/{sid}/cle/correspondances`, **lisible par aucun client** (règle `allow read: if false`), et le backend traduit les réponses avec `traduireReponses()` avant `corrigerQuiz()`. Les textes à trous comparent des mots : leur menu (réponses + distracteurs) est simplement mélangé.

### 4.7 Index composites (`firestore.indexes.json`)
| Collection | Champs | Usage |
|---|---|---|
| `evaluations_surveillees` | `eleveIds` (array-contains) + `etat` (==) + `finLe` (asc) | Évaluations de l'élève (tableau de bord) |
| `evaluations_surveillees` | `profId` (==) + `debutLe` (desc) | Liste du professeur |
| `quiz_results_v2` | `evaluationId` (==) | Résultats d'une session (si absent) |
Salle de contrôle : écoute de la sous-collection `participants` d'une seule session → aucun index.

---

## 5. Règles de sécurité

> ✅ **Étape 1 réalisée** : la version définitive est dans `firestore.rules` (bloc « ★ Phase 67 »), qui fait foi. Différences avec le projet ci-dessous : échéance calculée par les règles (`dansLesTemps()`), seuil d'avertissements imposé (`seuilRespecte()`), limite de 500 élèves, prolongation de 0 à 120 min.

### Projet initial (pour mémoire)

> À reporter à l'identique dans `firestore.rules` **et** `firestore-rules-phase61-etape3.txt` (sinon `verifier-regles-firestore.cjs` bloque le déploiement), puis ajouter un contrôle Phase 67 dans ce script (bloc présent, aucune lecture de `cle/`).

```
// ★ Phase 67 — ÉVALUATIONS SURVEILLÉES
function evalSession(sid) { return get(/databases/$(database)/documents/evaluations_surveillees/$(sid)).data; }
function estProfDeEval(sid) { return evalSession(sid).profId == request.auth.uid; }
function estCibleDeEval(sid) { return request.auth.uid in evalSession(sid).eleveIds; }

match /evaluations_surveillees/{sid} {
  // Lecture : propriétaire, admin, élève ciblé (requête array-contains compatible)
  allow read: if isSignedIn() && (resource.data.profId == request.auth.uid ||
                                  request.auth.uid in resource.data.eleveIds || isAdmin());
  // Création : prof Premium actif, propriétaire, classes qui lui appartiennent (vérif. côté service),
  //            créneau cohérent, état initial, pas de champ `correction`
  allow create: if isProfPremiumActif() && request.resource.data.profId == request.auth.uid &&
                   request.resource.data.etat == 'programmee' &&
                   request.resource.data.finLe > request.resource.data.debutLe &&
                   !('correction' in request.resource.data);
  // Modification par le prof : configuration AVANT l'ouverture ; ensuite seulement la clôture
  allow update: if isAdmin() || (resource.data.profId == request.auth.uid &&
                   request.resource.data.profId == resource.data.profId &&
                   !request.resource.data.diff(resource.data).affectedKeys().hasAny(['correction']) && (
                     request.time < resource.data.debutLe ||
                     request.resource.data.diff(resource.data).affectedKeys()
                       .hasOnly(['etat', 'clotureLe', 'motifCloture', 'modifieLe'])));
  allow delete: if isAdmin() || (resource.data.profId == request.auth.uid && request.time < resource.data.debutLe);

  match /sujet/{docId} {
    // L'élève ne voit le sujet qu'à partir de l'ouverture
    allow read: if isSignedIn() && (estProfDeEval(sid) || isAdmin() ||
                   (estCibleDeEval(sid) && request.time >= evalSession(sid).debutLe));
    // Créé une seule fois (update interdit), tant que la session est programmée
    allow create: if estProfDeEval(sid) && evalSession(sid).etat == 'programmee';
    allow update, delete: if false;
  }

  match /cle/{docId} {
    allow read: if false;                       // backend uniquement (admin SDK)
    allow create: if estProfDeEval(sid);
    allow update, delete: if false;
  }

  match /participants/{eleveId} {
    allow read: if isSignedIn() && (eleveId == request.auth.uid || estProfDeEval(sid) || isAdmin());
    allow create: if estProfDeEval(sid) && request.resource.data.etat == 'en_attente' &&
                     eleveId in evalSession(sid).eleveIds;
    allow update: if (
      // (1) ÉLÈVE — démarrage
      (eleveId == request.auth.uid && resource.data.etat == 'en_attente' &&
       request.resource.data.etat == 'en_cours' &&
       evalSession(sid).etat == 'programmee' &&
       request.time >= evalSession(sid).debutLe && request.time < evalSession(sid).finLe &&
       request.resource.data.demarreLe == request.time &&
       request.resource.data.echeanceLe <= evalSession(sid).finLe &&
       (evalSession(sid).dureeMinutes == null ||
        request.resource.data.echeanceLe <= request.time + duration.value(evalSession(sid).dureeMinutes, 'm')) &&
       champsDemarrageSeulement())
      ||
      // (2) ÉLÈVE — pendant l'épreuve : réponses, progression, présence, incidents, remise
      (eleveId == request.auth.uid && resource.data.etat == 'en_cours' &&
       evalSession(sid).etat == 'programmee' &&
       request.time <= resource.data.echeanceLe + duration.value(2, 'm') &&   // marge file hors-ligne
       request.resource.data.diff(resource.data).affectedKeys().hasOnly([
         'reponses','questionCourante','nbRepondues','nbSorties','derniereSortieLe',
         'nbCollages','derniereActivite','etat','motifFin','termineLe']) &&
       request.resource.data.nbSorties >= resource.data.nbSorties &&
       request.resource.data.nbCollages >= resource.data.nbCollages &&
       request.resource.data.etat in ['en_cours', 'termine'] &&
       (request.resource.data.etat == 'en_cours' ||
        request.resource.data.motifFin in ['soumission', 'echeance', 'seuil_sorties']))
      ||
      // (3) PROFESSEUR — fin forcée ou prolongation (jamais les réponses)
      (estProfDeEval(sid) &&
       request.resource.data.diff(resource.data).affectedKeys()
         .hasOnly(['etat','motifFin','termineLe','interrompuPar','echeanceLe']) &&
       (request.resource.data.etat == resource.data.etat ||
        (request.resource.data.etat == 'interrompu' &&
         resource.data.etat in ['en_attente', 'en_cours'])))
      || isAdmin()
    );
    allow delete: if isAdmin();

    match /evenements/{evtId} {
      allow read: if isSignedIn() && (eleveId == request.auth.uid || estProfDeEval(sid) || isAdmin());
      allow create: if eleveId == request.auth.uid &&
                       request.resource.data.survenuLe == request.time &&
                       request.resource.data.type in ['onglet_cache','perte_focus','sortie_plein_ecran','collage','reconnexion'] &&
                       request.resource.data.keys().hasOnly(['type','survenuLe','heureClient','dureeAbsenceSec','compteDansSeuil']);
      allow update, delete: if false;
    }
  }
}
```
`champsDemarrageSeulement()` = `affectedKeys().hasOnly(['etat','demarreLe','echeanceLe','ordreQuestions','ordreChoix','derniereActivite','appareil','questionCourante','nbRepondues'])`.

Effets voulus :
- après une **fin forcée**, `etat == 'interrompu'` → la branche (2) est fermée : **plus aucune réponse acceptée** ;
- après la **clôture globale**, `evalSession.etat == 'cloturee'` → idem pour tous ;
- après l'**échéance**, 2 minutes de marge seulement (pour vider la file hors-ligne) ;
- un élève ne peut ni réduire ses compteurs d'incidents, ni allonger son temps, ni lire le corrigé, ni voir la copie d'un camarade ;
- les parents n'ont aucun accès (non prévu par ces règles → refus par défaut).

Limite connue et acceptée : un élève qui coupe volontairement son réseau peut faire passer des réponses jusqu'à 2 minutes après l'échéance. Ses sorties de fenêtre restent journalisées.

Coût des règles : 1 lecture de la session par écriture élève (incluse dans la facturation des règles ; acceptable).

---

## 6. Comportements techniques clés

| Sujet | Solution retenue |
|---|---|
| **Horloge** | Au chargement, l'élève écrit `derniereActivite: serverTimestamp()` et relit la valeur → `decalage = heureServeur − Date.now()`. Tous les comptes à rebours utilisent `Date.now() + decalage`. Le verrouillage réel reste dans les règles. |
| **Présence** | `derniereActivite` mis à jour toutes les **45 s**, et seulement si aucune autre écriture n'a eu lieu depuis 30 s (limite le coût). Prof : « déconnecté » au-delà de 75 s sans signal. Pas de Realtime Database. |
| **Sauvegarde** | `updateDoc(ref, { ['reponses.' + qid]: reponse, nbRepondues, questionCourante })` à chaque choix ; debounce 800 ms pour les champs texte. Indicateur « Enregistré / En attente d'envoi » via `onSnapshot(..., { includeMetadataChanges: true })` → `metadata.hasPendingWrites`. |
| **Hors-ligne** | La persistance locale Firestore (déjà active) met les écritures en file. Bannière via `useOnlineStatus`. Les incidents survenus hors-ligne sont envoyés au retour, avec `heureClient`. |
| **Rechargement** | L'état est relu depuis le document participant : même ordre (`ordreQuestions`, `ordreChoix`), mêmes réponses, même question courante. |
| **Mélange** | Calculé au démarrage par un générateur pseudo-aléatoire déterministe (graine = `sessionId + eleveId`), puis **stocké**. Le stockage fait foi. |
| **Sorties de fenêtre** | Écoute `visibilitychange` + `blur`/`focus` + `fullscreenchange`. Un « départ » commence au premier signal et se termine au retour ; un seul incident par départ. Départs < 2 s ignorés (notification déroulée, clavier). Comptage puis modale au retour. Au seuil atteint : remise avec `motifFin: 'seuil_sorties'`. |
| **Plein écran** | Proposé au clic « Commencer » (geste utilisateur exigé). Si `document.fullscreenEnabled` est faux (iPhone, certaines applications), l'option est ignorée sans bloquer l'élève. |
| **Anti-copie** | `user-select: none` sur les énoncés et choix ; `onCopy`/`onCut`/`onContextMenu` bloqués sur la zone sujet ; `onPaste` bloqué dans les champs de réponse sauf option, chaque tentative journalisée (`compteDansSeuil: false`). |
| **Fin forcée** | L'élève écoute son document participant : passage à `interrompu` (ou session `cloturee`) → `waitForPendingWrites()` (avec délai max 10 s) → écran de fin. Les réponses déjà enregistrées sont corrigées. |
| **Échéance** | À l'échéance, le navigateur de l'élève écrit `etat: 'termine', motifFin: 'echeance'`. S'il est fermé, l'élève reste « en cours » et sera traité par la correction (§ 7). |

---

## 7. Correction côté serveur (backend Railway)

**Routes (dépôt backend, chemins à confirmer quand j'aurai accès au code) :**
| Route | Appelée par | Action |
|---|---|---|
| `POST /api/evaluations/:sid/corriger` body `{ eleveIds?: string[] }` | élève (pour lui-même, après remise) · prof (tous / sélection) | Vérifie le jeton Firebase ; un élève ne peut demander que sa propre correction et seulement si son état est final ; le prof doit être propriétaire. Pour chaque participant final ou échu : lit le quiz source + `cle/correspondances`, corrige, écrit `quiz_results_v2`, met à jour `participants/{id}.correction` et la progression. Les participants jamais démarrés passent `absent`. **Idempotent** : un participant déjà corrigé n'est pas recorrigé. |
| `GET /api/health` (existant) | salle de contrôle | Réveil du serveur |
| Tâche planifiée (cron Railway, toutes les 10 min) | serveur | Rattrapage : sessions échues ou clôturées dont `correction.etat` n'est pas `terminee` |

**Logique de correction partagée** : `corrigerQuiz` est extraite dans un module pur `src/utils/correctionQuizAvance.ts` (sans import Firebase), utilisé par `quizAdvancedService.ts` (comportement inchangé) et **copié à l'identique** dans le backend, avec un numéro de version en en-tête et un test qui compare les deux sur des copies types.

**Déclenchement** : l'élève à sa remise ; la salle de contrôle à la clôture globale et à `finLe` ; le bouton « Relancer la correction » ; le cron en filet de sécurité.

---

## 8. Liste des fichiers

### 8.1 À créer — frontend
| Fichier | Contenu |
|---|---|
| `src/types/evaluationSurveillee.types.ts` | Session, Participant, QuestionSujet (par type), Evenement, états et motifs |
| `src/services/evaluationSurveilleeService.ts` | Création (session + sujet + clé + participants en lots), liste prof/élève, clôture, fin forcée, prolongation, démarrage, sauvegarde de réponse, remise, incidents |
| `src/services/evaluationCorrectionApi.ts` | Appels backend (`corriger`, réveil) avec jeton Firebase |
| `src/utils/sujetSansCorrige.ts` | Conversion `QuizAvance` → sujet sans corrigé + table de correspondances ; liste des questions exclues |
| `src/utils/correctionQuizAvance.ts` | `corrigerQuiz` extraite (module pur, partagé avec le backend) |
| `src/utils/melangeDeterministe.ts` | Générateur pseudo-aléatoire à graine + mélange |
| `src/hooks/useHorlogeServeur.ts` | Décalage d'horloge et compte à rebours |
| `src/hooks/useSurveillanceFenetre.ts` | Détection des sorties, plein écran, collage, dédoublonnage |
| `src/hooks/usePresence.ts` | Battement de présence |
| `src/hooks/useParticipantsEnDirect.ts` | `onSnapshot` de la salle de contrôle + calcul des compteurs |
| `src/hooks/useMaParticipation.ts` | `onSnapshot` de l'élève (+ `hasPendingWrites`) |
| `src/hooks/useMesEvaluations.ts` | Évaluations à venir / en cours de l'élève |
| `src/pages/ProfEvaluationsPage.tsx` | Liste des évaluations du prof |
| `src/pages/ProfEvaluationNouvellePage.tsx` | Configuration |
| `src/pages/ProfSalleControlePage.tsx` | Salle de contrôle |
| `src/pages/EleveEvaluationPage.tsx` | Attente → passage → fin |
| `src/components/evaluation/prof/` | `SelecteurParticipants`, `ChampsCreneau`, `OptionsSurveillance`, `AlertesQuizSource`, `EnTeteSession`, `CompteursEtats`, `BarreActionsGroupees`, `TableauParticipants`, `ListeCartesParticipants`, `PanneauJournalEleve`, `ModaleArretGlobal`, `ModaleProlongation`, `BandeauCorrection`, `CarteEvaluationProf` |
| `src/components/evaluation/eleve/` | `SalleAttente`, `EcranPassage`, `BarreProgressionChrono`, `IndicateurSauvegarde`, `BanniereHorsLigne`, `QuestionSurveillee`, `GrilleQuestions`, `ModaleAvertissement`, `EcranFin`, `CarteEvaluationEnCours` |
| `src/components/evaluation/eleve/afficheurs/` | Afficheurs par type travaillant sur `QuestionSujet` (QCM, vrai/faux, réponse courte, textes à trous, glisser-déposer, mise en relation, essai) — inspirés de ceux de `QuizPlayer.tsx`, qui reste **inchangé** |
| `src/styles/EvaluationSurveillee.css` | Styles prof (tableau, cartes téléphone, modales) — charte PedaClic |
| `src/styles/EvaluationSurveilleeEleve.css` | Styles élève (écran de passage, modale, bannières, `user-select`) |
| `INTEGRATION-PHASE67.md` | Procédure d'intégration pas à pas |
| `docs/tests-phase67/` | Plan de test et copies types pour le test de correction |

### 8.2 À modifier — frontend et configuration
| Fichier | Modification |
|---|---|
| `src/App.tsx` | 4 routes : `/prof/evaluations`, `/prof/evaluations/nouvelle`, `/prof/evaluations/:sessionId` (protégées prof), `/eleve/evaluations/:sessionId` (protégée élève, **sans** `<Layout>`) |
| `src/pages/ProfQuizPage.tsx` | Bouton « Évaluation surveillée » sur les quiz avancés |
| `src/components/prof/ProfDashboard.tsx` | Lien / widget « Évaluations surveillées » (à venir et en cours) |
| `src/components/student/StudentDashboard.tsx` | `CarteEvaluationEnCours` en tête |
| `src/services/quizAdvancedService.ts` | Importe `corrigerQuiz` depuis `utils/correctionQuizAvance.ts` (aucun changement de comportement) |
| `firestore.rules` **et** `firestore-rules-phase61-etape3.txt` | Bloc Phase 67 (§ 5), identique dans les deux |
| `scripts/verifier-regles-firestore.cjs` | Contrôles Phase 67 |
| `firestore.indexes.json` | Index du § 4.7 |
| Menu de navigation prof (composant du `Layout`) | Entrée « Évaluations surveillées » |

### 8.3 À créer / modifier — backend Railway (dépôt séparé, à me donner)
| Fichier (nom indicatif) | Contenu |
|---|---|
| `routes/evaluations.js` | Route `corriger` |
| `lib/correctionQuizAvance.js` | Copie du module de correction |
| `jobs/rattrapageCorrections.js` | Tâche planifiée |
| Point d'entrée du serveur | Montage de la route |

---

## 9. Découpage proposé du développement (après validation)
1. **Fondations** : types, `correctionQuizAvance` (extraction + test de non-régression), `sujetSansCorrige`, `melangeDeterministe`, règles + index → déploiement des règles seules et tests de règles.
2. **Configuration prof** : liste + création (session, sujet, clé, participants).
3. **Passage élève** : attente, démarrage, sauvegarde, hors-ligne, rechargement, remise, écrans de fin.
4. **Surveillance** : sorties de fenêtre, modale, seuil, plein écran, collage, présence.
5. **Salle de contrôle** : suivi en direct, filtres, fin forcée, arrêt global, prolongation, journal.
6. **Correction serveur** : route, rattrapage, bandeau prof, résultats dans le suivi élève, export feuille de notes (optionnel).
Chaque étape : fichiers complets commentés, procédure d'intégration, tests avec admin@pedaclic.sn et le compte élève de test.

---

## 10. Décisions (validées le 18/12/2026)
1. Maquettes : **validées** — https://claude.ai/artifact/GLsrtjvopqzmWsooVmjrUy
2. Seuil par défaut : **3 avertissements** ; marge hors-ligne : **2 min** après l'échéance.
3. Modification d'une évaluation programmée : **oui, jusqu'à l'ouverture** (cibles, créneau, options) ; ensuite seule la clôture est possible.
4. Export vers une feuille de notes : **plus tard** (après la Phase 67), les résultats étant déjà dans `quiz_results_v2` et le suivi de l'élève.
5. Backend : dépôt GitHub `pedaclic/pedaclic-backend` (Express, firebase-admin, node-cron). Routes dans `routes/`, tâche planifiée dans `cron/`.

## 11. Avancement
- ✅ **Étape 1 — Fondations** (18/12/2026) : voir `INTEGRATION-PHASE67.md`.
- ✅ **Étape 2 — Configuration professeur** (validée le 19/12/2026), derrière l'interrupteur `src/config/phase67.ts` (admin seul).
- ✅ **Étape 3 — Passage élève** (validée le 19/12/2026 en conditions réelles).
- ✅ **Étape 4 — Surveillance** (validée le 19/12/2026 en conditions réelles).
- ✅ **Étape 6 — Correction serveur, copies et revue des réponses écrites** (19/12/2026), avancée
  avant l'étape 5 à la demande de l'utilisateur : à tester (INTEGRATION-PHASE67.md, E6).
  Backend : PR #4 de `pedaclic-backend`.
- ✅ **Étape 6 validée** en conditions réelles le 19/12/2026 (correction serveur, revue, notes visibles côté élève).
- ✅ **Étape 5 — Salle de contrôle** (validée le 19/12/2026 en conditions réelles).
- ✅ **Ouverture à tous** (19/12/2026) : `EVALUATION_SURVEILLEE_ACTIVE = true`. Programmer :
  professeurs Premium actifs (et admin) ; consulter ses évaluations et copies : tout professeur.
