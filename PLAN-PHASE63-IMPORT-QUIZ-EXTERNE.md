# PedaClic — Phase 63 (proposée) : importer un quiz conçu hors PedaClic, le lier à une classe et suivre ses résultats

> **Statut : lot A développé le 29/11/2026 — voir INTEGRATION-PHASE63.md.** Lot B (statistiques agrégées) à venir.
> Numérotation : « Phase 62 » étant réservée aux codes d'invitation (INTEGRATION-PHASE61.md § 8), ce plan prend le n° 63 (à ajuster).
> Fichier de référence analysé : `Quiz_interactif_-_Formes_de_phrases__6_me_.html` (« Atelier des formes de phrases », 20 questions, 6 mécanismes).

---

## 0. Résumé — l'approche retenue en une phrase

**On n'intègre pas le fichier HTML : on en extrait les questions, sans jamais exécuter son code, et on les convertit en quiz avancé PedaClic natif (`quizzes_v2`).**
Le quiz importé s'ouvre **en brouillon** dans l'éditeur existant ; le professeur le relit, choisit la classe, le publie et le rattache à la séance par les chemins déjà en place. L'élève le passe avec le lecteur PedaClic ; le résultat est enregistré dans `quiz_results_v2`, déjà lu par les statistiques par quiz, le tableau de bord parent et l'admin. Un second lot (B) fait entrer les quiz avancés dans les statistiques **agrégées** de la classe et de l'élève, qui aujourd'hui ne lisent que `quiz_results`.

| Exigence | Comment elle est tenue |
|---|---|
| Lier à une classe | Champ natif `groupeId` + `attacherQuizASeance` (Phase 32), classe obligatoire pour publier (Phase 60) |
| Résultats dans les statistiques | `quiz_results_v2` (existant) ; lot B : lecture unifiée v1 + v2 dans les statistiques agrégées |
| Ne perturber aucune fonctionnalité | Uniquement des **ajouts** : 1 prop optionnelle dans `QuizEditor`, 1 bouton dans l'onglet Quiz, des fichiers nouveaux ; 2 interrupteurs de mise en service |
| Aucune nouvelle faille | Aucun code tiers exécuté, aucun fichier hébergé, toutes les chaînes échappées, **aucune nouvelle collection**, **aucune règle modifiée** |
| Ne pas faire ressurgir les failles corrigées | `firestore.rules` / `storage.rules` inchangés ; contrôle préalable obligatoire de l'état des règles en production (§ 1) |

---

## 1. ⚠️ Constat préalable — à régler AVANT toute mise en production

Pendant l'analyse du dépôt `PedaClic-deploy` (dernier commit `807a187`, arbre propre) :

- `firestore.rules` contient encore la **lecture des quiz de l'étape 1** de la Phase 61 (quiz publiés lisibles par tout utilisateur connecté, brouillons lisibles par tout prof) ;
- `firestore-rules-phase61-etape3.txt` (lecture durcie) **diffère** de `firestore.rules` ;
- `src/config/phase61.ts` : `PHASE61_REQUETES_SCINDEES = false`.

Or `npm run deploy:prod` **redéploie systématiquement** `firestore.rules`. Deux cas :

| Situation réelle en production | Conséquence d'un `deploy:prod` de la Phase 63 sans précaution |
|---|---|
| Étape 1 de la Phase 61 en production (le plus probable) | Aucune régression, mais un quiz importé « de classe » serait lisible par tout élève connecté **comme tous les quiz actuels** |
| Étape 3 déjà déployée à la main (`cp … && deploy:rules`) sans mise à jour du dépôt | **Retour silencieux aux règles étape 1 → réouverture des failles corrigées** (lecture des brouillons et des quiz d'autres classes) |

**Action obligatoire (5 min) :** console Firebase → Firestore → *Règles* → comparer la règle `match /quizzes/{quizId}` publiée avec `firestore.rules` du dépôt. Si la production est en étape 3, recopier `firestore-rules-phase61-etape3.txt` dans `firestore.rules` **avant** tout déploiement.
**Recommandation :** terminer la Phase 61 (étapes 2 → 3a → 3b) **avant** la Phase 63, pour que les quiz importés et liés à une classe ne soient lisibles que par ses membres.

---

## 2. Approches comparées

| Critère | **A. Intégrer le HTML tel quel** (iframe sandbox + `postMessage` du score) | **B. Convertir en quiz natif** ✅ | **C. Régénérer via le générateur IA** |
|---|---|---|---|
| Code tiers exécuté | **Oui**, dans le navigateur de chaque élève | **Jamais** | Non |
| Hébergement du fichier | Storage ou Hosting à créer (+ règles Storage nouvelles) | Aucun : lu en mémoire chez le prof, puis oublié | Aucun |
| Score enregistré | Annoncé par le fichier → falsifiable par la console **et** par le fichier lui-même | Calculé par `soumettreQuiz` (moteur PedaClic) | idem B |
| Détail par question (stats) | Non (score global seulement, sauf contrat spécifique) | Oui (`detailsParQuestion`) | Oui |
| Nouvelle collection / nouvelles règles | Oui (résultats « externes ») → surface d'attaque | **Non** | Non |
| Dépendances réseau (Google Fonts, `api-shim`) | Oui (réseau sénégalais, vie privée) | Non | Non |
| Fidélité au fichier | Totale (apparence comprise) | Questions, corrigés, explications ; 2 mécanismes adaptés (§ 4) | Variable (risque d'erreurs IA), coût API |
| Lien classe / séance, Phase 61 | À reconstruire | **Natif** | Natif |

**Pourquoi A est écartée** : PedaClic n'a pas de CSP configurable sur GitHub Pages ; un HTML tiers servi depuis une origine PedaClic (Hosting) avec `allow-scripts` donnerait à un fichier malveillant la main sur la session de l'élève, et un HTML servi depuis Storage avec `allow-same-origin` (schéma déjà utilisé par `EbookViewer`) reste une page active sur un domaine du projet. Enfin, le score provient du code du fichier : impossible de garantir qu'il est juste. A créerait donc précisément le type de faille que la règle du projet interdit.
**C** reste une option complémentaire pour des formats illisibles (PDF, Word), hors de ce plan.

---

## 3. Analyse du fichier fourni

Le fichier est un « outil » autonome (React non utilisé, JavaScript inline). Les données sont dans deux littéraux JavaScript **statiques** :

- `const CATEGORY_META = { … }` : 5 modules (négation, restriction, coordination, double négation, emphase) ;
- `const QUESTION_BANK = [ … ]` : 20 objets ; chaînes entre accents graves **sans `${}`** ; clés non entre guillemets.

Ce n'est pas du JSON : un `JSON.parse` échoue. On lit donc le **code source comme du texte**, on le transforme en arbre syntaxique (bibliothèque `acorn`), et on ne retient **que** des valeurs littérales (§ 5.2). Rien n'est évalué.

### 3.1 Correspondance des 6 mécanismes avec les types `quizzes_v2`

| Fichier (`type`) | Questions | Type PedaClic | Conversion | Perte / écart |
|---|---|---|---|---|
| `qcm` | q4, q8, q12, q14, q16, q19 (6) | `qcm_unique` | options → `QCMOption { id, texte, isCorrect }` | aucune |
| `multi-qcm` | q1 (1) | `qcm_multiple` | `correctIndices` → `isCorrect` ; `scoringPartiel: false` (tout-ou-rien, comme l'original) | aucune |
| `text-input` | q2, q5, q7, q9, q11, q15 (6) | `reponse_courte` | `accepted` → `reponsesAcceptees` **+ variantes typographiques** (§ 5.4) | voir § 5.4 |
| `matching` | q13 (1) | `mise_en_relation` | `correctPairs` → `paires { gauche, droite }` | aucune |
| `word-order` | q3, q6, q10, q20 (4) | `drag_drop` | `correctTokens` → `items` avec `ordreCorrect` | ⚠️ **distracteur retiré** (non géré par `drag_drop`) ; crédit partiel par position (l'original : tout-ou-rien) |
| `word-select` | q17, q18 (2) | `qcm_multiple` | chaque mot = une option, `correctIndices` → `isCorrect`, `scoringPartiel: false` | ⚠️ affichage en liste et non dans la phrase ; impose `melangerOptions: false` |

Champs communs : `enonce` = consigne + phrase de départ ; `explication` = `explanation` ; `points: 1` ; `difficulte: 'moyen'` ; `ordre` = rang ; `source` (« Ex. 14 ») ajouté en fin d'explication.

Champs du quiz : `titre` ← `<title>` ; `description` ← texte du « Mémo de cours » (facultatif) ; `isPremium: false` (quiz de classe) ; `melangerOptions: false` si un `word-select` est présent ; `duree` = 45 s × nombre de questions arrondi à la minute (modifiable) ; les autres réglages reprennent les valeurs par défaut de l'éditeur. Le chronomètre « 45 s / question » et la mémorisation de partie du fichier ne sont pas repris (le lecteur PedaClic a sa propre durée).

### 3.2 Sélection proposée à l'import
- **Toutes les questions** (20), **« Parcours complet »** (les 15 marquées `inFullQuiz`), ou **un module** (4 questions).
- Le rapport d'import affiche les écarts ci-dessus avant toute ouverture dans l'éditeur.

---

## 4. Parcours utilisateur (professeur Premium)

1. Cahier de textes → séance → onglet **Quiz** → bouton **« 📥 Importer un quiz externe (.html) »** (également dans « Mes quiz »).
2. Fenêtre d'import : choix du fichier (`.html`, `.htm`, 2 Mo max). Le fichier est lu **dans le navigateur** ; rien n'est envoyé.
3. **Rapport** : titre détecté, nombre de questions par type, ⚠️ adaptations, ❌ erreurs bloquantes (avec l'identifiant de la question), choix de la sélection (§ 3.2).
4. **« Ouvrir dans l'éditeur »** → page de création de quiz avancé **pré-remplie**, classe et discipline pré-sélectionnées depuis le cahier.
5. Le prof relit, corrige si besoin, puis **« Enregistrer le brouillon »** ou **« Publier »** → rattachement automatique à la séance (code Phase 32 existant).
6. Élèves membres de la classe : quiz visible dans « 🧩 Quiz proposés » de la séance et sur leur tableau de bord ; passage, correction, résultat `quiz_results_v2`.
7. Prof : statistiques du quiz (existant) ; avec le lot B, moyenne de classe, élèves en difficulté et suivi individuel incluent ce quiz.

Professeur **non Premium** : bouton visible mais désactivé avec le même message que la création de quiz (la règle `create` exige `isProfPremiumActif()` ; on ne la contourne pas).

---

## 5. Conception technique

### 5.1 Fichiers

**Lot A — Import (aucune écriture nouvelle dans Firestore)**

| Fichier | Statut | Rôle |
|---|---|---|
| `src/config/phase63.ts` | **nouveau** | Interrupteurs `IMPORT_QUIZ_EXTERNE_ACTIF`, `STATS_INCLURE_QUIZ_AVANCES` (false par défaut) |
| `src/services/importQuiz/types.ts` | **nouveau** | `RapportImport`, `ErreurImport`, `QuestionSource` (format du fichier) |
| `src/services/importQuiz/lecteurLitteraux.ts` | **nouveau** | Arbre syntaxique → valeur, **liste blanche** de nœuds (§ 5.2) |
| `src/services/importQuiz/extraireBanque.ts` | **nouveau** | `DOMParser` (document inerte) → scripts inline → `QUESTION_BANK`, `CATEGORY_META`, `<title>` |
| `src/services/importQuiz/validerQuestionBankV1.ts` | **nouveau** | Validation stricte du format (types, indices, longueurs, cohérence) |
| `src/services/importQuiz/convertirVersQuizAvance.ts` | **nouveau** | Conversion § 3.1, échappement, variantes de réponses |
| `src/services/importQuiz/tamponImport.ts` | **nouveau** | Transmission en mémoire (lecture unique) du quiz converti vers l'éditeur |
| `src/components/prof/ImportQuizExterneModal.tsx` | **nouveau** | Fenêtre d'import + rapport |
| `src/styles/ImportQuizExterne.css` | **nouveau** | Styles commentés, préfixe `.iqe-`, mobile ≤ 640 px, mode sombre |
| `src/components/quiz/QuizEditor.tsx` | modifié | + prop **optionnelle** `donneesInitiales` (pré-remplissage d'une création) |
| `src/pages/ProfQuizAvanceCreatePage.tsx` | modifié | Lit le tampon d'import et le transmet à l'éditeur |
| `src/components/prof/OngletQuizSeance.tsx` | modifié | Bouton « 📥 Importer » (affiché si l'interrupteur est actif) |
| `src/pages/ProfQuizPage.tsx` | modifié | Même bouton (hors séance) |
| `package.json` | modifié | `acorn` en dépendance **explicite**, version figée (déjà présent en 8.16.0 via `terser`) |

**Lot B — Statistiques (lecture seule)**

| Fichier | Statut | Rôle |
|---|---|---|
| `src/services/resultatsUnifiesService.ts` | **nouveau** | Lit `quiz_results` + `quiz_results_v2` par lots de 10 en parallèle et normalise |
| `src/services/profGroupeService.ts` | modifié | `getStatsGroupe` et `getStatsElevesGroupe` utilisent la lecture unifiée si l'interrupteur est actif |
| `src/services/suiviService.ts` | modifié | `getResultatsEleve` : idem |
| `src/services/quizAdvancedService.ts` | modifié | `soumettreQuiz` ajoute `quizTitre` et `disciplineId` au résultat (champs **ajoutés**, rien de retiré) |

**Non modifiés** : `firestore.rules`, `storage.rules`, `firestore.indexes.json`, règle `users` (Phase 60), `membres_groupe` / `codes_parent` (Phase 61), routes, authentification, lecteur de quiz, moteur de correction.

### 5.2 Lecture sans exécution — `lecteurLitteraux.ts`

Principe : `acorn.parse()` ne fait que **lire** le texte ; on parcourt l'arbre et on refuse tout ce qui n'est pas une valeur littérale. Pas d'`eval`, pas de `new Function`, pas de `innerHTML`, pas d'`<iframe>`.

```ts
// ============================================================
// PedaClic — Phase 63 : lecteur de littéraux (AUCUNE exécution)
// ------------------------------------------------------------
// Transforme un nœud d'arbre syntaxique (acorn / ESTree) en valeur
// JavaScript, en n'acceptant QUE : chaînes, nombres, booléens, null,
// tableaux, objets simples et gabarits `…` SANS ${}.
// Tout le reste (appel de fonction, variable, opérateur, getter,
// spread, regex…) lève une ErreurImport : le fichier est refusé.
// ============================================================
import type { Node } from 'acorn';
import { ErreurImport } from './types';

const PROFONDEUR_MAX = 8;           // { banque: [ { options: [ … ] } ] } → 4 suffit
const LONGUEUR_CHAINE_MAX = 2000;   // une consigne ne dépasse pas 2 000 caractères
const CLES_INTERDITES = new Set(['__proto__', 'constructor', 'prototype']);

export function lireLitteral(noeud: any, profondeur = 0): unknown {
  if (profondeur > PROFONDEUR_MAX) {
    throw new ErreurImport('Structure trop imbriquée.');
  }

  switch (noeud.type) {
    // ── Valeurs simples ────────────────────────────────────
    case 'Literal': {
      const v = noeud.value;
      // Refuse regex (/x/) et BigInt (10n) : ni l'un ni l'autre n'est attendu
      if (noeud.regex || typeof v === 'bigint') {
        throw new ErreurImport('Valeur non autorisée.');
      }
      if (typeof v === 'string') return verifierChaine(v);
      return v; // number | boolean | null
    }

    // ── `texte` : accepté seulement SANS expression ${…} ──
    case 'TemplateLiteral': {
      if (noeud.expressions.length > 0) {
        throw new ErreurImport('Gabarit dynamique (${…}) refusé.');
      }
      const cuit = noeud.quasis[0].value.cooked;
      if (cuit == null) throw new ErreurImport('Séquence d’échappement invalide.');
      return verifierChaine(cuit);
    }

    // ── Nombre négatif (-1) uniquement ─────────────────────
    case 'UnaryExpression': {
      if (noeud.operator === '-' && noeud.argument.type === 'Literal'
          && typeof noeud.argument.value === 'number') {
        return -noeud.argument.value;
      }
      throw new ErreurImport('Expression non autorisée.');
    }

    // ── Tableau : ni trou ([1,,2]) ni « ...spread » ────────
    case 'ArrayExpression':
      return noeud.elements.map((el: any) => {
        if (!el || el.type === 'SpreadElement') {
          throw new ErreurImport('Tableau non autorisé.');
        }
        return lireLitteral(el, profondeur + 1);
      });

    // ── Objet : propriétés simples « cle: valeur » ─────────
    case 'ObjectExpression': {
      // Object.create(null) : aucun prototype → pas de pollution possible
      const objet: Record<string, unknown> = Object.create(null);
      for (const p of noeud.properties) {
        const simple = p.type === 'Property' && p.kind === 'init'
          && !p.computed && !p.method && !p.shorthand;
        if (!simple) throw new ErreurImport('Propriété non autorisée.');
        const cle = p.key.type === 'Identifier' ? p.key.name
                  : (p.key.type === 'Literal' && typeof p.key.value === 'string') ? p.key.value
                  : null;
        if (cle === null || CLES_INTERDITES.has(cle)) {
          throw new ErreurImport('Clé non autorisée.');
        }
        objet[cle] = lireLitteral(p.value, profondeur + 1);
      }
      return objet;
    }

    // ── Tout le reste est refusé (CallExpression, Identifier…) ──
    default:
      throw new ErreurImport(`Élément non autorisé : ${noeud.type}.`);
  }
}

function verifierChaine(s: string): string {
  if (s.length > LONGUEUR_CHAINE_MAX) throw new ErreurImport('Texte trop long.');
  // Retire les caractères de contrôle (sauf saut de ligne / tabulation)
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}
```

`extraireBanque.ts` (extrait commenté) :

```ts
// DOMParser crée un document INERTE : ses <script> ne s'exécutent pas,
// ses images ne se chargent pas, aucune requête réseau n'est émise.
const doc = new DOMParser().parseFromString(texteHtml, 'text/html');
const titre = (doc.querySelector('title')?.textContent ?? '').trim().slice(0, 200);

// Seuls les scripts INLINE nous intéressent ; un <script src> est ignoré (jamais chargé).
for (const script of Array.from(doc.querySelectorAll('script:not([src])'))) {
  // Chargement différé : acorn n'alourdit pas le bundle principal
  const { parse } = await import('acorn');
  const arbre = parse(script.textContent ?? '', { ecmaVersion: 2022, sourceType: 'script' });
  // On ne regarde QUE les déclarations de premier niveau : rien à l'intérieur des fonctions.
  for (const instr of arbre.body as any[]) {
    if (instr.type !== 'VariableDeclaration') continue;
    for (const decl of instr.declarations) {
      if (decl.id?.type === 'Identifier' && decl.id.name === 'QUESTION_BANK' && decl.init) {
        banque = lireLitteral(decl.init);          // ← liste blanche § 5.2
      }
    }
  }
}
if (!banque) throw new ErreurImport('Format non reconnu : aucune « QUESTION_BANK » trouvée.');
```

Un format non reconnu est **refusé** avec un message clair ; il n'existe aucun mode « dégradé » qui afficherait le HTML.

### 5.3 Validation puis échappement

`validerQuestionBankV1.ts` vérifie, question par question (message d'erreur avec l'`id`) :
- `type` ∈ {`qcm`, `multi-qcm`, `text-input`, `word-select`, `word-order`, `matching`} ;
- 2 à 8 options ; `correctIndex` / `correctIndices` entiers **dans les bornes**, sans doublon ;
- `accepted` non vide ; `correctTokens` ⊂ `tokens` (multi-ensemble) ; `correctPairs` = bijection entre `leftItems` et `rightItems` ;
- au plus 200 questions ; fichier ≤ 2 Mo ; estimation du document Firestore < 900 Ko.

Le lecteur PedaClic affiche `enonce`, `options`, `paires`, `items` avec `dangerouslySetInnerHTML`. **Toute chaîne importée est donc échappée**, et le convertisseur n'ajoute lui-même que des balises fixes :

```ts
// Échappe les 5 caractères spéciaux HTML : le texte importé ne peut
// JAMAIS devenir une balise (ex. <img onerror=…> s'affichera tel quel).
export const echapper = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Énoncé : seules les balises <p> et <strong> sont produites par PedaClic.
const enonce = `<p>${echapper(q.instruction)}</p>`
  + (q.prompt ? `<p><strong>${echapper(q.prompt)}</strong></p>` : '');
```

Les objets produits sont **reconstruits champ par champ** (liste blanche) : un champ inconnu du fichier (`isPremium`, `auteurId`, `groupeId`…) n'est jamais recopié.

### 5.4 Réponses écrites — variantes générées à l'import

Le moteur (`reponse_courte`) compare `trim().toLowerCase()` **à l'identique** ; le fichier, lui, normalisait apostrophes et espaces. Pour ne **pas** modifier le moteur (ce qui changerait la correction de tous les quiz existants), on génère les variantes acceptées à l'import :

- apostrophe droite `'` **et** typographique `’` ;
- avec / sans point final ; `?` `!` `:` `;` avec / sans espace avant ;
- dédoublonnage, plafond de 12 variantes par réponse.

Exemple — q11 : `N'avez-vous ni stylo ni crayon ?` → `… crayon ?`, `… crayon?`, `… crayon`, et les mêmes avec `N’avez-vous`.
Écart résiduel connu : un double espace saisi par l'élève reste refusé (comportement actuel du moteur, inchangé).

### 5.5 Ordre des étiquettes (`drag_drop`)
Les `items` sont **enregistrés dans un ordre mélangé** (la solution est portée par `ordreCorrect`) : l'élève ne voit jamais la réponse dans l'ordre initial, que le lecteur mélange ou non.

### 5.6 Pré-remplissage de l'éditeur — `QuizEditor.tsx`

Modification minimale et rétro-compatible :

```tsx
interface QuizEditorProps {
  existingQuiz?: QuizAvanceFormData & { id: string };
  /**
   * ★ Phase 63 — données d'un quiz IMPORTÉ (création pré-remplie).
   * Ignoré si existingQuiz est fourni. N'a pas d'id : l'enregistrement
   * passe donc par createQuizAvance (règle `create` inchangée).
   */
  donneesInitiales?: QuizAvanceFormData;
  // … props existantes inchangées
}

// Dans le composant : une seule source pour les valeurs initiales.
const init = existingQuiz ?? donneesInitiales;
const [titre, setTitre] = useState(init?.titre || '');
// … idem pour description, disciplineId, duree, isPremium, questions…
// Les décisions « créer ou mettre à jour » restent fondées sur existingQuiz?.id.
```

Transmission page à page : `tamponImport.ts` garde le quiz converti **en mémoire** et le restitue **une seule fois** (`deposer()` / `retirer()`). Pas de `sessionStorage` ni d'état d'historique : les corrigés ne restent pas dans le navigateur après la création, et un rechargement de page vide simplement l'éditeur.

### 5.7 Fenêtre d'import — structure et styles commentés

```tsx
{/* ============================================================
    PedaClic — Phase 63 : fenêtre d'import d'un quiz externe
    ============================================================ */}
<div className="iqe-overlay" role="dialog" aria-modal="true" aria-labelledby="iqe-titre">
  <div className="iqe-fenetre">
    {/* En-tête : titre + rappel de sécurité */}
    <header className="iqe-entete">
      <h2 id="iqe-titre">📥 Importer un quiz externe</h2>
      <p className="iqe-aide">
        Le fichier est lu sur votre appareil : il n’est ni exécuté ni envoyé.
        Le quiz s’ouvrira en brouillon pour relecture.
      </p>
    </header>

    {/* Choix du fichier : seuls .html / .htm sont proposés */}
    <label className="iqe-fichier">
      <span>Fichier du quiz (.html, 2 Mo max.)</span>
      <input type="file" accept=".html,.htm,text/html" onChange={surFichier} />
    </label>

    {/* Rapport : affiché après analyse, sinon masqué */}
    {rapport && (
      <section className="iqe-rapport" aria-live="polite">
        <h3>{rapport.titre}</h3>
        <ul className="iqe-compteurs">{/* 6 QCM, 1 choix multiple… */}</ul>
        {/* ⚠️ Adaptations (distracteur retiré, repérage converti en QCM…) */}
        <ul className="iqe-avertissements">{/* … */}</ul>
        {/* ❌ Erreurs bloquantes : le bouton « Ouvrir » reste désactivé */}
        <ul className="iqe-erreurs">{/* … */}</ul>
        {/* Sélection : toutes / parcours complet / un module */}
        <select className="iqe-selection" value={selection} onChange={…}>…</select>
      </section>
    )}

    {/* Actions */}
    <footer className="iqe-actions">
      <button type="button" className="iqe-btn iqe-btn--secondaire" onClick={onFermer}>Annuler</button>
      <button type="button" className="iqe-btn iqe-btn--principal"
              disabled={!rapport || rapport.erreurs.length > 0} onClick={ouvrirDansEditeur}>
        Ouvrir dans l’éditeur
      </button>
    </footer>
  </div>
</div>
```

```css
/* ============================================================
   PedaClic — Phase 63 : import de quiz externe (préfixe .iqe-)
   ============================================================ */

/* Voile plein écran derrière la fenêtre */
.iqe-overlay {
  position: fixed;
  inset: 0;
  background: rgb(15 23 42 / 0.55);
  display: grid;
  place-items: center;
  padding: 1rem;
  z-index: 1000;                 /* au-dessus de l'éditeur de séance */
}

/* Fenêtre : largeur bornée, défilement interne si le rapport est long */
.iqe-fenetre {
  width: min(640px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  background: var(--surface, #fff);
  color: var(--text, #1f2937);
  border-radius: 12px;
  padding: 1.5rem;
  display: grid;
  gap: 1rem;
}

/* Avertissements (adaptations) en orange, erreurs bloquantes en rouge */
.iqe-avertissements li { color: #92400e; }
.iqe-erreurs li       { color: #c00000; font-weight: 600; }

/* Boutons alignés à droite, cible tactile ≥ 44 px */
.iqe-actions { display: flex; justify-content: flex-end; gap: .5rem; }
.iqe-btn     { min-height: 44px; padding: .5rem 1.25rem; border-radius: 8px; }
.iqe-btn--principal  { background: #1f3864; color: #fff; border: none; }
.iqe-btn--principal:disabled { opacity: .5; cursor: not-allowed; }
.iqe-btn--secondaire { background: transparent; border: 1px solid currentColor; }

/* Mobile : boutons empilés pleine largeur */
@media (max-width: 640px) {
  .iqe-actions { flex-direction: column-reverse; }
  .iqe-btn     { width: 100%; }
}

/* Mode sombre (même convention que les phases précédentes) */
[data-theme='dark'] .iqe-fenetre { background: #111827; color: #e5e7eb; }
```

> À aligner sur le sélecteur de mode sombre réellement utilisé par le projet (`[data-theme='dark']` ou classe `.dark`) au moment du développement.

### 5.8 Lot B — statistiques agrégées

Constat : `getStatsGroupe`, `getStatsElevesGroupe` (`profGroupeService.ts`) et `getResultatsEleve` (`suiviService.ts`) ne lisent que `quiz_results`. Les quiz avancés — importés ou créés dans PedaClic — n'entrent donc pas dans la moyenne de classe, les élèves en difficulté ni le suivi individuel. Le lot B corrige cela **en lecture seule** :

```ts
// resultatsUnifiesService.ts — normalise un résultat v2 au format lu par les stats
function depuisV2(d: any): ResultatUnifie {
  return {
    userId: d.userId,
    quizId: d.quizId,
    quizTitre: d.quizTitre ?? '',                   // présent pour les nouveaux résultats
    disciplineId: d.disciplineId ?? '',             // idem (absent → hors « lacunes par discipline »)
    disciplineNom: d.disciplineNom ?? '',
    // Les statistiques interprètent `score` sur 20 (seuil de réussite >= 10) :
    score: typeof d.note20 === 'number' ? d.note20
         : d.scoreMax > 0 ? (d.score / d.scoreMax) * 20 : 0,
    datePassage: d.datePassage,
    source: 'v2',
  };
}
```

- Requêtes `where('userId', 'in', lot)` sur `quiz_results_v2` : autorisées par la règle actuelle (prof, parent, propriétaire) — **aucune règle modifiée** ; pas d'`orderBy` → **aucun index** nouveau (tri en mémoire, comme aujourd'hui).
- Un échec de lecture v2 est **non bloquant** (`Promise.allSettled`) : les statistiques v1 s'affichent comme avant.
- Le cache `statsElevesCache` et sa durée sont conservés.
- ⚠️ **Effet visible** : dans les classes qui ont déjà passé des quiz avancés, les moyennes affichées vont changer (elles deviennent complètes). D'où l'interrupteur distinct `STATS_INCLURE_QUIZ_AVANCES` et la décision n° 2 (§ 10).

---

## 6. Analyse de sécurité

| # | Menace | Parade | Vérification |
|---|---|---|---|
| S1 | Code malveillant dans le fichier (XSS, vol de session) | Aucun code exécuté : `DOMParser` inerte + `acorn` (lecture) + liste blanche § 5.2 ; ni `eval`, ni `Function`, ni iframe | Test T1–T3 |
| S2 | HTML injecté via les textes (lecteur en `innerHTML`) | Échappement systématique ; balises produites uniquement par le convertisseur | Test T4 |
| S3 | Pollution de prototype | `Object.create(null)`, clés `__proto__`/`constructor`/`prototype` refusées, reconstruction par liste blanche | Test T5 |
| S4 | Fichier énorme / déni de service navigateur | 2 Mo, 200 questions, 2 000 car./chaîne, profondeur 8 | Test T6 |
| S5 | Élévation de droits (écrire pour une autre classe, publier en global) | Aucune nouvelle écriture : `createQuizAvance` sous la règle actuelle (`isProfPremiumActif`, `auteurId == uid`, `groupeQuizAutorise`) ; classe obligatoire pour publier (Phase 60) | Test T9 |
| S6 | Champs forcés par le fichier (`isPremium`, `groupeId`, `auteurId`, `status`) | Jamais lus : valeurs fixées par PedaClic et l'éditeur | Test T7 |
| S7 | Réouverture de failles corrigées | Aucune règle touchée ; contrôle § 1 avant déploiement ; `git diff firestore.rules storage.rules` vide | Check-list § 8 |
| S8 | Chaîne d'approvisionnement | `acorn` (largement utilisé, déjà installé) figé, importé à la demande ; Dependabot actif | `npm ls acorn` |
| S9 | Requêtes réseau vers des tiers (polices, `api-shim`) | Le fichier n'est jamais affiché ni exécuté | Onglet Réseau vide pendant l'import |
| S10 | Corrigé erroné dans le fichier tiers | Brouillon obligatoire + relecture dans l'éditeur | — |

**Limites préexistantes, ni créées ni aggravées** (à traiter dans des phases dédiées) :
1. Un document de quiz contient ses corrigés (`isCorrect`, `reponsesAcceptees`) et il est lisible par l'élève qui le passe — vrai pour **tous** les quiz PedaClic.
2. `quiz_results` / `quiz_results_v2` : la règle `create` ne contrôle que `userId` ; un élève averti peut écrire un score arbitraire depuis la console — vrai pour **tous** les quiz. Correction durable : correction côté serveur (`api.pedaclic.sn`) et écriture des résultats réservée au serveur.
3. Les énoncés saisis par un prof dans l'éditeur sont affichés sans nettoyage (`dangerouslySetInnerHTML`) : un nettoyage DOMPurify dans le lecteur serait une amélioration générale.
4. Quiz classiques : `score` est enregistré en **points** mais les statistiques le lisent **sur 20** (exact seulement si le quiz totalise 20 points). Le lot B n'y touche pas (pour ne pas modifier les chiffres actuels) ; correction proposée séparément.

---

## 7. Tests

### 7.1 Sécurité (fichiers d'essai à créer dans `docs/tests-phase63/`, jamais déployés)
- [ ] **T1** `QUESTION_BANK = [ fetch('https://x') ]` → refus « Élément non autorisé : CallExpression ».
- [ ] **T2** `` instruction: `${alert(1)}` `` → refus « Gabarit dynamique refusé ».
- [ ] **T3** Fichier avec `<script>alert(1)</script>`, `<img src=x onerror=…>` et `<script src="https://…">` hors banque → aucune alerte, aucune requête (onglet Réseau).
- [ ] **T4** Option `<img src=x onerror=alert(document.cookie)>` → texte affiché **littéralement** dans l'éditeur **et** dans le lecteur élève.
- [ ] **T5** Clé `__proto__: { isAdmin: true }` → refus.
- [ ] **T6** Fichier de 5 Mo ; 500 questions ; chaîne de 10 000 caractères → refus avec message.
- [ ] **T7** Question avec `isPremium: true, groupeId: 'autre', auteurId: 'x'` → champs ignorés ; le document créé porte l'`auteurId` du prof.
- [ ] **T8** Fichier sans `QUESTION_BANK` ; indices hors bornes ; `correctPairs` incohérent → erreur claire avec l'`id`, bouton désactivé.
- [ ] **T9** Prof non Premium : bouton désactivé ; via la console, `createQuizAvance` → **permission-denied** (règle inchangée).

### 7.2 Fonctionnels (fichier « Formes de phrases »)
- [ ] Rapport : 20 questions — 6 choix unique, 3 choix multiples (dont 2 issues du repérage), 6 réponses courtes, 4 remises en ordre, 1 association ; ⚠️ 4 distracteurs retirés, 2 repérages convertis, mélange des options désactivé.
- [ ] Sélection « Parcours complet » → 15 questions ; « Module emphase » → 4.
- [ ] Éditeur pré-rempli ; classe et discipline du cahier pré-sélectionnées ; publication refusée sans classe.
- [ ] Publier depuis la séance → quiz rattaché (onglet Quiz), `groupeId` = classe, `cahierId`, `seanceId` renseignés.
- [ ] Élève de la classe : quiz visible, jouable sur mobile ; q11 acceptée avec `?`, sans `?`, avec `’`.
- [ ] Résultat dans `quiz_results_v2` avec `quizTitre` et `disciplineId` ; statistiques du quiz (prof) ; tableau de bord parent ; Résultats (admin).
- [ ] Élève d'une autre classe : quiz invisible (si Phase 61 étape 3 en place).
- [ ] Rechargement de la page éditeur après import → éditeur vide, aucune donnée résiduelle.

### 7.3 Lot B
- [ ] Classe avec quiz classiques seulement : chiffres **identiques** avant / après activation.
- [ ] Classe avec quiz avancés : moyenne, élèves en difficulté, tendance incluent les résultats v2 (contrôle manuel sur 2 élèves).
- [ ] Lecture v2 refusée (simulée) → statistiques v1 affichées, avertissement console seulement.

### 7.4 Non-régression
- [ ] Création / édition / brouillon de quiz avancé **sans** import : inchangées.
- [ ] Rattacher / détacher un quiz existant à une séance ; génération IA.
- [ ] Inscription, connexion, codes d'invitation (Phase 59), règle `users` (Phase 60 : `role: 'admin'` par un élève → refusé), liaison parent (`codes_parent`), appel, notes, cahier, médiathèque.
- [ ] `npm run build` sans erreur TypeScript ; taille du bundle principal inchangée (acorn dans un fragment séparé).

---

## 8. Mise en production pas à pas

```bash
cd /Users/Papa/Developer/PedaClic-deploy

# 0. Contrôle préalable (§ 1) : la console Firebase confirme l'étape des règles
#    en production ; firestore.rules du dépôt doit être IDENTIQUE à la production.

# 1. Branche de travail
git checkout -b phase63-import-quiz-externe

# 2. Dépendance explicite (version figée, déjà présente via terser)
npm install --save-exact acorn@8.16.0

# 3. Développement du lot A, interrupteurs à false (src/config/phase63.ts)
npm run dev                      # tests § 7.1 et § 7.2 avec IMPORT_QUIZ_EXTERNE_ACTIF = true en local

# 4. Garde-fou : aucune règle ne doit avoir changé
git diff --stat main -- firestore.rules storage.rules firestore.indexes.json   # → doit être VIDE

# 5. Build local
npm run build && npm run preview

# 6. Mise en ligne du lot A (interrupteur à true)
npm run deploy:prod
```

Puis lot B : `STATS_INCLURE_QUIZ_AVANCES = true` → tests § 7.3 → `npm run deploy:prod` (même garde-fou à l'étape 4).

| # | Action | Retour arrière (sans migration, sans perte) |
|---|---|---|
| 1 | Lot A en ligne | `IMPORT_QUIZ_EXTERNE_ACTIF = false` + `deploy:prod` ; les quiz déjà importés restent des quiz normaux |
| 2 | Lot B en ligne | `STATS_INCLURE_QUIZ_AVANCES = false` + `deploy:prod` |

Aucune donnée à migrer : les champs `quizTitre` / `disciplineId` ajoutés aux nouveaux résultats sont ignorés par l'ancien code.

---

## 9. Évolutions possibles (hors périmètre)
- **Format pivot PedaClic** (`.json` documenté) : tout générateur externe, y compris un assistant IA, pourrait produire ce format, lu par le même validateur.
- Nouveau type natif « repérage dans la phrase » et option « distracteurs » pour `drag_drop`, afin d'importer sans adaptation (touche le lecteur et le moteur : phase dédiée).
- Mise à jour de `progressions` (Phase 14) par les quiz avancés réussis.
- Correction des résultats côté serveur (limite préexistante n° 2).

---

## 10. Décisions à valider avant développement

1. **Ordre des phases** : terminer la Phase 61 (étapes 2 → 3b) avant la Phase 63 ? *(recommandé)*
2. **Lot B** : intégrer les quiz avancés dans les statistiques agrégées, sachant que les moyennes affichées changeront dans les classes concernées ?
3. **Remise en ordre avec distracteur** : `drag_drop` sans distracteur (proposé) ou conversion en QCM « choisissez la phrase correcte » (garde la difficulté du distracteur, perd la manipulation) ?
4. **Sélection** : un quiz par import (proposé) ou option « un quiz par module » (5 quiz créés en une fois) ?
