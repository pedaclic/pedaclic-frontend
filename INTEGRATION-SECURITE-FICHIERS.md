# Sécurisation des fichiers Storage : URL publiques à jeton (déc. 2026)

## 1. Le problème

`getDownloadURL()` renvoie une URL de la forme
`https://firebasestorage.googleapis.com/v0/b/<bucket>/o/ebooks%2Fpdf%2F…pdf?alt=media&token=…`.
Ce **jeton contourne `storage.rules`** : quiconque possède l'URL ouvre le fichier, sans être connecté et pour toujours.

Conséquences constatées :
- un PDF ouvert en navigation privée s'affiche sans restriction ;
- un élève **gratuit** pouvait lire le `fichierURL` dans Firestore (devtools) et obtenir le PDF Premium complet ;
- l'ancien « aperçu limité » téléchargeait le PDF complet chez l'élève gratuit et masquait simplement les pages suivantes.

## 2. Le principe de la correction

| Avant | Après |
|---|---|
| URL à jeton enregistrée dans Firestore | URL **sans jeton** (`urlSansJeton`) : 403 si on l'ouvre directement |
| `<iframe src=URL>`, `<a href=URL>`, `pdfjs.getDocument({ url })` | `getBlob()` du SDK (requête **authentifiée**, règles appliquées), puis URL locale `blob:` |
| `ebooks/pdf` et `ebooks/html` lisibles par tout connecté | lisibles par **Premium actif, prof, admin** uniquement |
| Aperçu gratuit = PDF complet masqué | Aperçu = **PDF séparé** (N premières pages) dans `ebooks/previews`, généré automatiquement |

Les anciennes URL à jeton restent compatibles avec le code : `ref(storage, url)` extrait le chemin et ignore le jeton.

## 3. Fichiers modifiés ou créés

| Fichier | Rôle |
|---|---|
| `storage.rules` | Nouvelles fonctions `isPremiumActif()` / `peutLirePremium()` ; lecture `ebooks/pdf` et `ebooks/html` restreinte |
| `src/utils/fichierProtege.ts` *(nouveau)* | `urlSansJeton`, `chargerBlobProtege`, `chargerOctetsProtege`, `telechargerFichierProtege`, `ouvrirFichierProtege`, hook `useFichierProtege` |
| `src/utils/genererApercuPdf.ts` *(nouveau)* | Fabrique le PDF d'aperçu (pdf.js → images → jsPDF) |
| `src/components/MediaFichierProtege.tsx` *(nouveau)* | Affiche image / vidéo / PDF d'une ressource via URL `blob:` |
| `src/services/ebookService.ts` | URL sans jeton ; aperçu automatique à l'ajout et au remplacement du PDF ; `genererApercusManquants()` |
| `src/services/ResourceService.ts` | `uploadFile` renvoie une URL sans jeton |
| `src/pages/EbookViewer.tsx` | Suppression du rendu limité ; HTML chargé via `blob:` (sandbox **sans** `allow-same-origin`) ; téléchargement authentifié |
| `src/pages/EbookLibrary.tsx` | Bouton Télécharger : `<a href>` remplacé par un téléchargement authentifié |
| `src/components/eleve/EbookPdfReader.tsx`, `EbookPdfPreview.tsx` | pdf.js reçoit les octets (`data`) au lieu d'une URL |
| `src/pages/AdminEbooks.tsx` | Bouton **« 🖼️ Générer les aperçus manquants »** |
| `src/pages/ResourceView.tsx`, `src/components/admin/ResourceManager.tsx`, `src/utils/fichierRessource.ts` | Médias, « Ouvrir » et « Télécharger » passent par le chargement authentifié |
| `src/globals.css` | Styles `.media-protege__etat` (chargement / accès refusé) |
| `scripts/revoquer-jetons-storage.cjs` *(nouveau)* | Révoque les jetons existants (Storage) et nettoie `fichierURL` (Firestore) |

## 4. Intégration, étape par étape

> **L'ordre compte.** Si vous révoquez les jetons avant de déployer le nouveau code, l'ancienne version de l'application perd l'accès aux fichiers.

**Étape 1. Vérifier en local**
```bash
npm run dev
```
- Compte **Premium** : ouvrir un ebook PDF, puis un ebook HTML, puis télécharger → tout fonctionne.
- Compte **gratuit** : un ebook avec aperçu s'affiche ; un ebook sans aperçu affiche « Réservé Premium » (normal tant que l'étape 4 n'est pas faite).
- Ouvrir une ressource avec PDF/image/vidéo → affichage correct, puis « Ouvrir » et « Télécharger ».

**Étape 2. Committer et déployer code + règles**
```bash
npm run deploy:prod
```
(La commande déploie l'hébergement **et** `storage.rules`.)

**Étape 3. Vider le cache de l'application (PWA)**
Sur vos appareils de test, rechargez deux fois ou fermez/rouvrez l'onglet afin que le nouveau service worker prenne le relais.

**Étape 4. Générer les aperçus des ebooks existants**
Espace admin → *Gestion de la Bibliothèque* → **« 🖼️ Générer les aperçus manquants »**.
Gardez l'onglet ouvert pendant l'opération. Seuls les ebooks PDF sans aperçu et avec `pagesApercu > 0` sont traités. Les nouveaux ebooks reçoivent leur aperçu automatiquement à l'upload.

**Étape 5. Révoquer les jetons existants**
```bash
# a) Une seule fois : installer l'outil d'administration
npm install --save-dev firebase-admin

# b) Une seule fois : Console Firebase → ⚙️ Paramètres du projet →
#    Comptes de service → « Générer une nouvelle clé privée »
#    → enregistrer sous scripts/serviceAccount.json (ignoré par git, NE PAS partager)

# c) Simulation : liste ce qui sera révoqué, ne modifie rien
node scripts/revoquer-jetons-storage.cjs

# d) Révocation réelle
node scripts/revoquer-jetons-storage.cjs --appliquer
```

**Étape 6. Test final en navigation privée**
Collez une ancienne URL de PDF : vous devez obtenir une **erreur 403**.

## 5. Limites connues

- **Ce qui est affiché peut être copié.** Un abonné Premium peut toujours faire une capture ou enregistrer la page. La correction ferme le partage de liens et le contournement du Premium.
- **Jetons recréés à l'upload.** Firebase ajoute un jeton à chaque nouveau fichier. Il n'est plus exposé par l'application, mais un utilisateur autorisé pourrait l'extraire via les métadonnées. Relancez le script (étape 5 d) de temps en temps, par exemple une fois par trimestre.
- **Vidéos des ressources** : elles sont téléchargées entièrement avant la lecture, sans lecture progressive. C'est acceptable pour des vidéos courtes ; les longues vidéos relèvent de la Médiathèque.
- **Fiches HTML** : sans `allow-same-origin`, une fiche qui utilise `localStorage` ou les cookies ne pourra plus le faire. Les scripts, animations et polices Google fonctionnent.
- **Les ressources Premium** restent contrôlées seulement côté interface pour le fichier joint : la règle Storage `ressources/` exige une connexion, pas un abonnement. Les fichiers sont rangés sous un identifiant temporaire (`temp_…`), ce qui empêche de vérifier le statut Premium de la ressource dans la règle.
- Supports de quiz et réponses vocales : traités à la section 7.

## 6. Complément : pièces jointes des séances (cahier de textes)

### Ce qui change
- **Code :** les fichiers joints aux séances (PDF, images, audio, vidéo, Word…) sont enregistrés **sans jeton** et lus via le SDK authentifié.
- **Audio et vidéo :** ils ne se chargent qu'au clic sur **« ▶ Lire (taille) »**, pour éviter de consommer les données mobiles des élèves dès l'ouverture de la page.
- **Règle Storage `cahiers/`**, alignée sur Firestore : la lecture est autorisée au professeur propriétaire, aux admins et, **si le cahier est partagé**, à tout utilisateur connecté. Les fichiers d'un cahier non partagé ne sont plus lisibles que par leur auteur.
- **Bug corrigé :** supprimer une pièce jointe ne supprimait pas le fichier dans Storage, car le chemin visé était faux. C'est désormais corrigé.
- **Onglet « Médias » du cahier :** « Ouvrir » passe par le chargement authentifié. « Copier le lien » n'est plus proposé pour les fichiers : le lien ne fonctionnerait pas hors de PedaClic, et c'était justement la fuite. Il reste proposé pour les liens externes et les ebooks.
- **Script de révocation :** il traite aussi `cahiers/` et nettoie les `piecesJointes[].url` des séances.

### Fichiers concernés
`storage.rules` · `src/services/cahierTextesService.ts` · `src/components/prof/MediaPlayer.tsx` · `src/pages/EntreeEditorPage.tsx` · `src/components/cahier/OngletMediasCahier.tsx` · `src/components/MediaFichierProtege.tsx` (nouveau `LecteurMediaProtege`) · `src/globals.css` · `src/styles/CahierTextes.css` · `scripts/revoquer-jetons-storage.cjs`

### Tests à faire avant de déployer
1. **Prof :** ajouter un PDF et un audio à une séance, ouvrir le PDF, écouter l'audio, puis supprimer la pièce jointe.
2. **Élève, cahier partagé :** ouvrir le PDF, lancer l'audio et la vidéo, télécharger un fichier, ouvrir l'onglet Médias.
3. **Élève, cahier non partagé :** si l'élève connaît une ancienne URL, la règle doit la refuser. Testez après l'étape 5.

### Limite
La restriction **par classe** (seuls les élèves du groupe) n'est pas appliquée : un cahier partagé reste lisible par tout utilisateur connecté, comme ses séances dans Firestore. Pour la mettre en place, il faudrait d'abord modifier les règles Firestore (`cahiers_textes`, `entrees_cahier`), puis les règles Storage, en vérifiant que tous les cahiers partagés ont des `groupeIds` renseignés.

## 7. Complément : supports de quiz et réponses orales

### Ce qui change
- **Supports audio/vidéo des questions (`quiz-media/`)** : enregistrés sans jeton et lus via le SDK authentifié. L'audio se charge dès l'affichage de la question ; la vidéo au clic sur **« ▶ Charger la vidéo »**. Les liens externes (YouTube, Vimeo, MP3 hébergé ailleurs) ne changent pas.
- **Réponses orales des élèves (`quiz-reponses-audio/`)** : enregistrées sans jeton. La réécoute juste après l'enregistrement utilise la copie locale, sans nouveau téléchargement. Une réponse déjà envoyée est rechargée de façon authentifiée.
- **Correctif :** le lecteur de support est recréé à chaque question. Avant, le compteur d'écoutes (`lecturesMax`) pouvait se transmettre d'une question à la suivante.
- **Règles Storage inchangées :** elles étaient déjà correctes. `quiz-media` exige une connexion ; `quiz-reponses-audio` est réservé à l'élève lui-même et aux profs/admins.
- **Script de révocation :** il traite aussi ces deux dossiers.

### Fichiers concernés
`src/components/quiz/MediaSupport.tsx` · `src/components/quiz/AudioRecorder.tsx` · `src/components/quiz/QuizPlayer.tsx` · `scripts/revoquer-jetons-storage.cjs`

### Limite
Tout prof connecté peut techniquement lire la réponse orale de n'importe quel élève, pas seulement celle de ses propres élèves. Pour restreindre davantage, il faudrait relier chaque enregistrement au quiz et à la classe dans les règles.
