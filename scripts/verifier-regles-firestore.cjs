#!/usr/bin/env node
// ============================================================
// PedaClic — Garde-fou des règles Firestore (avant tout déploiement)
// ------------------------------------------------------------
// Lancé AUTOMATIQUEMENT par Firebase (firebase.json → firestore.predeploy)
// à chaque `firebase deploy` touchant Firestore : npm run deploy:prod,
// deploy:rules, deploy:full ou commande firebase directe.
// Si une vérification échoue, le déploiement est ANNULÉ (code de sortie 1).
//
// Il empêche :
//   1. de RÉINTRODUIRE une faille déjà corrigée (Phases 60, 61, codes_parent)
//      en déployant une ancienne sauvegarde ou un fichier mal fusionné ;
//   2. d'ouvrir une nouvelle écriture publique (`if true`) ;
//   3. de déployer les règles de l'étape 3 (Phase 61) avant l'étape 2
//      (interrupteur PHASE61_REQUETES_SCINDEES) — l'application casserait ;
//   3 bis. de mettre en ligne l'import de quiz externes (Phase 63) avant
//      l'étape 3 ;
//   4. que `firestore-rules-phase61-etape3.txt` se désynchronise de
//      `firestore.rules` : il ne doit différer QUE par la lecture des
//      blocs `quizzes` et `quizzes_v2`. Sinon, le jour où on le copie
//      (étape 3b), il effacerait des correctifs ajoutés entre-temps.
//
// Usage manuel : node scripts/verifier-regles-firestore.cjs [fichier.rules]
// Aucune dépendance, aucun accès réseau.
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');

// Racine du projet : fournie par Firebase ($PROJECT_DIR), sinon dossier parent du script
const RACINE = process.env.PROJECT_DIR || path.resolve(__dirname, '..');
const FICHIER_REGLES = path.resolve(RACINE, process.argv[2] || 'firestore.rules');
const FICHIER_ETAPE3 = path.join(RACINE, 'firestore-rules-phase61-etape3.txt');
const FICHIER_PHASE61 = path.join(RACINE, 'src', 'config', 'phase61.ts');
const FICHIER_PHASE63 = path.join(RACINE, 'src', 'config', 'phase63.ts');

// Collections dont la LECTURE publique (`allow read: if true`) est voulue
// (catalogues et paramètres affichés avant connexion). Toute autre est refusée.
const LECTURE_PUBLIQUE_AUTORISEE = new Set([
  'niveaux', 'classes', 'matieres', 'disciplines', 'chapitres',
  'settings', 'cours_sections',
]);

// ── Outils ──────────────────────────────────────────────────

/** Retire les commentaires `//` (un correctif commenté ne compte pas). */
function sansCommentaires(texte) {
  return texte.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
}

/** Espaces normalisés : la mise en forme n'influe pas sur la comparaison. */
function normaliser(texte) {
  return sansCommentaires(texte).replace(/\s+/g, ' ').trim();
}

/** Contenu du bloc `match /<chemin> { … }` (accolades équilibrées), ou null. */
function extraireBloc(texte, entete) {
  const debut = texte.indexOf(entete);
  if (debut < 0) return null;
  const ouverture = texte.indexOf('{', debut + entete.length - 1);
  let profondeur = 0;
  for (let i = ouverture; i < texte.length; i++) {
    if (texte[i] === '{') profondeur++;
    else if (texte[i] === '}' && --profondeur === 0) {
      return { debut, fin: i + 1, contenu: texte.slice(debut, i + 1) };
    }
  }
  return null;
}

/** Remplace les blocs quizzes / quizzes_v2 par un repère (comparaison étape 3). */
function sansBlocsQuiz(texteNormalise) {
  let t = texteNormalise;
  for (const entete of ['match /quizzes/{quizId} {', 'match /quizzes_v2/{quizId} {']) {
    const b = extraireBloc(t, entete);
    if (b) t = t.slice(0, b.debut) + `[[${entete}]]` + t.slice(b.fin);
  }
  return t;
}

// ── Correctifs de sécurité qui doivent TOUJOURS être présents ──
// Chaque entrée : collection (bloc), texte exigé (espaces normalisés), raison.
const INVARIANTS = [
  // Phase 60 — auto-promotion admin / Premium gratuit
  ['match /users/{userId} {', "request.resource.data.role in ['eleve', 'prof', 'parent']",
   'Phase 60 : rôle limité à élève / prof / parent à l\'inscription'],
  ['match /users/{userId} {', 'request.resource.data.isPremium == false',
   'Phase 60 : Premium interdit à l\'inscription autonome'],
  ['match /users/{userId} {', "affectedKeys() .hasAny(['role', 'isPremium', 'subscriptionEnd', 'subscriptionPlan', 'isActive', 'emailVerificationRequired', 'createdAt', 'profValide', 'profValideLe', 'profValidePar'])",
   'Phase 60 + audit 12/2026 : champs de privilège (dont la validation prof) non modifiables par l\'utilisateur'],
  // Audit sécurité 09/12/2026 — validation des comptes professeurs
  ['match /users/{userId} {', "request.resource.data.get('profValide', false) == false",
   'Audit 12/2026 : un professeur inscrit seul ne peut pas se valider lui-même'],
  ['match /users/{userId} {', "request.resource.data.get('createdAt', null) == request.time",
   'Audit 12/2026 : date de création d\'un professeur = heure serveur (pas d\'antidatage)'],
  ['function isProf() {', '!profEnAttente(getUserData())',
   'Audit 12/2026 : droits enseignant réservés aux comptes professeurs validés'],
  ['function profEnAttente(u) {', 'timestamp.date(2026, 12, 9)',
   'Audit 12/2026 : comptes professeurs créés depuis le 09/12/2026 en attente par défaut'],
  // Audit sécurité 09/12/2026 — corrections des règles seules (étape 2)
  ['match /notifications/{notifId} {', ".hasOnly(['statut', 'luAt'])",
   'Audit 12/2026 (C4) : un destinataire ne modifie que le statut de lecture'],
  ['match /notifications/{notifId} {', "request.resource.data.destinataireRole != 'tous'",
   'Audit 12/2026 (C4) : diffusion « tous » réservée à l\'admin'],
  ['match /cours_sections/{sectionId} {', 'auteurDuCours(request.resource.data.coursId)',
   'Audit 12/2026 (C5) : sections écrites par l\'auteur du cours seulement'],
  ['match /quiz_results_v2/{resultId} {', ".hasOnly(['detailsParQuestion', 'score', 'note20', 'correctionManuelle', 'updatedAt'])",
   'Audit 12/2026 (C3) : correction limitée aux champs de correction, par l\'auteur du quiz'],
  ['match /groupes_prof/{groupeId} {', ".hasOnly(['nombreInscrits', 'dateMiseAJour'])",
   'Audit 12/2026 (E3) : un élève ne modifie que le compteur d\'inscrits'],
  ['match /liens_parent_enfant/{lienId} {', 'documents/codes_parent/$(request.resource.data.codeInvitation)',
   'Audit 12/2026 (E2) : liaison parent-enfant vérifiée par le code parent'],
  ['match /chapitres/{chapitreId} {', 'allow create, update, delete: if isAdmin();',
   'Audit 12/2026 (E4) : catalogue commun réservé à l\'admin'],
  // Audit sécurité 09/12/2026 — étape 3 : accès parent vérifiable, notes par classe
  ['match /users/{userId} {', 'allow get: if isOwner(userId) || isAdmin() || isProf() || estParentDe(userId);',
   'Audit 12/2026 (étape 3) : un parent ne lit que le profil de ses enfants'],
  ['match /quiz_results_v2/{resultId} {', 'estParentDe(resource.data.userId)',
   'Audit 12/2026 (étape 3) : un parent ne lit que les résultats de ses enfants'],
  ['match /feuilles_notes/{feuilleId} {', 'membreDe(resource.data.groupeId)',
   'Audit 12/2026 (étape 3) : notes lisibles par la classe, son prof et ses parents seulement'],
  ['match /inscriptions_groupe/{inscriptionId} {', 'resource.data.eleveId == request.auth.uid',
   'Audit 12/2026 (étape 3) : un élève ne lit que ses propres inscriptions'],
  ['match /parents_eleves/{peId} {', "get(/databases/$(database)/documents/liens_parent_enfant/$(request.resource.data.lienId)).data.get('statut', '') == 'actif'",
   'Audit 12/2026 (étape 3) : accès parent justifié par un lien actif'],
  // Audit sécurité 09/12/2026 — lot 2 (E1) : codes d'invitation hors de groupes_prof
  ['match /groupes_prof/{groupeId} {', 'membreDe(groupeId) ||',
   'Audit 12/2026 (E1) : fiche de classe (et son code) lisible par ses membres seulement'],
  ['match /codes_invitation/{code} {', 'allow list: if isAdmin();',
   'Audit 12/2026 (E1) : aucune liste des codes d\'invitation hors admin'],
  ['match /inscriptions_groupe/{inscriptionId} {', 'membreDe(request.resource.data.groupeId)',
   'Audit 12/2026 (E1) : inscription d\'un élève réservée aux membres de la classe'],
  ['match /parents_groupes/{pgId} {', "exists(/databases/$(database)/documents/membres_groupe/$(request.resource.data.groupeId + '_' + request.resource.data.eleveId))",
   'Audit 12/2026 (étape 3) : accès parent à une classe justifié par l\'appartenance de l\'enfant'],
  ['match /users/{userId} {', 'allow list: if isAdmin() || isProf();',
   'Phase 60 : recherche dans les profils réservée admin / prof'],
  // Phase 61 — appartenance aux groupes avec code d'invitation valide
  ['match /membres_groupe/{membreId} {', 'codeInvitationValide(request.resource.data)',
   'Phase 61 : un élève ne rejoint un groupe qu\'avec le code en cours'],
  ['match /membres_groupe/{membreId} {', "d.keys().hasOnly(['groupeId', 'eleveId', 'source', 'codeInvitation', 'dateAjout'])",
   'Phase 61 : champs d\'appartenance limités'],
  ['match /membres_groupe/{membreId} {', "membreId == d.groupeId + '_' + d.eleveId",
   'Phase 61 : identifiant d\'appartenance déterministe'],
  // Correctif liaison parent (codes_parent)
  ['match /codes_parent/{code} {', 'allow list: if isAdmin();',
   'codes_parent : aucune liste des codes hors admin'],
  ['match /codes_parent/{code} {', "getUserData().get('codeParent', '') == code",
   'codes_parent : un élève n\'enregistre que SON code'],
  // Création de quiz réservée aux profs Premium, dans leurs propres groupes
  // ★ Phase 68 : création ouverte au plan Basique, mais SOUS CONDITIONS
  //   (Premium actif, OU jeton du serveur / quiz IA décompté + 10 questions max)
  ['match /quizzes/{quizId} {', "(isProfPremiumActif() || (quizBasiqueValide(request.resource.data) && (jetonProf('quiz', null) || quizIaAutorise(quizId, request.resource.data)))))",
   'Phase 68 : quiz classiques — Premium, ou jeton / quiz IA décompté et 10 questions max (Basique)'],
  ['match /quizzes/{quizId} {', '(isProfPremiumActif() || quizBasiqueValide(request.resource.data))',
   'Phase 68 : un quiz Basique ne dépasse pas 10 questions / 4 options, même modifié'],
  ['match /quizzes/{quizId} {', "groupeQuizAutorise(request.resource.data.get('groupeId', null))",
   'Quiz classiques : groupe cible appartenant au prof'],
  ['match /quizzes_v2/{quizId} {', 'isProfPremiumActif() &&',
   'Quiz avancés : création réservée aux profs Premium actifs'],
  ['match /quizzes_v2/{quizId} {', "groupeQuizAutorise(request.resource.data.get('groupeId', null))",
   'Quiz avancés : groupe cible appartenant au prof'],
  // ★ Phase 67 — évaluations surveillées
  ['match /cle/{docId} {', 'allow read: if false;',
   'Phase 67 : la clé des identifiants neutres n\'est lisible par aucun client'],
  ['match /sujet/{docId} {', 'request.time >= evalSession().debutLe',
   'Phase 67 : le sujet n\'est visible par l\'élève qu\'à partir de l\'ouverture'],
  ['match /evaluations_surveillees/{sid} {', "!request.resource.data.diff(resource.data).affectedKeys().hasAny(['correction'])",
   'Phase 67 : le suivi de correction est réservé au backend'],
  ['match /participants/{eleveId} {', 'dansLesTemps() &&',
   'Phase 67 : réponses refusées après l\'échéance (heure serveur)'],
  ['match /participants/{eleveId} {', "resource.data.etat == 'en_cours' && evalSession().etat == 'programmee'",
   'Phase 67 : réponses refusées après une fin forcée ou une clôture'],
  ['match /participants/{eleveId} {', 'request.resource.data.nbSorties >= resource.data.nbSorties',
   'Phase 67 : le compteur de sorties ne peut pas diminuer'],
  ['match /evenements/{evtId} {', 'allow update, delete: if false;',
   'Phase 67 : le journal des incidents est infalsifiable'],
  ['match /quiz_results_v2/{resultId} {', "!('modeEvaluation' in request.resource.data)",
   'Phase 67 : aucun navigateur ne crée de résultat d\'évaluation surveillée'],
  ['match /quiz_results_v2/{resultId} {', "resource.data.get('modeEvaluation', null) != 'surveillee'",
   'Phase 67 : aucun navigateur ne modifie la note d\'une évaluation surveillée'],
  // ★ Phase 68 — limites des formules professeurs (jetons du serveur)
  ['match /jetons_creation/{jetonId} {', 'allow create, update: if false;',
   'Phase 68 : aucun navigateur ne fabrique de jeton de création'],
  ['match /groupes_prof/{groupeId} {', "jetonProf('classe', request.resource.data.get('matiereNom', null))",
   'Phase 68 : classe Basique / Mensuel créée avec un jeton du serveur'],
  ['match /cahiers_textes/{cahierId} {', "jetonProf('cahier', request.resource.data.get('matiere', null))",
   'Phase 68 : cahier Basique / Mensuel créé avec un jeton du serveur'],
  ['match /etablissements_prof/{etabId} {', "jetonProf('etablissement', null)",
   'Phase 68 : établissement Basique / Mensuel créé avec un jeton du serveur'],
  ['match /inscriptions_groupe/{inscriptionId} {', 'classeSansLimiteEleves(request.resource.data.groupeId) ||',
   'Phase 68 : 8 élèves au plus dans une classe Basique (inscription)'],
  ['match /inscriptions_groupe/{inscriptionId} {', 'classeSansLimiteEleves(resource.data.groupeId) ||',
   'Phase 68 : 8 élèves au plus dans une classe Basique (réactivation)'],
  ['match /membres_groupe/{membreId} {', 'classeSansLimiteEleves(request.resource.data.groupeId) ||',
   'Phase 68 : 8 élèves au plus dans une classe Basique (adhésion par code)'],
  // ★ Phase 71 — suivi de séance
  ['match /suivi_seance/{suiviId} {', 'profDuGroupe(request.resource.data.groupeId) && suiviValide(request.resource.data)',
   'Phase 71 : suivi de séance enregistré par le professeur de la classe'],
  ['match /suivi_seance/{suiviId} {', 'allow read: if isSignedIn() && (resource.data.profId == request.auth.uid || isAdmin());',
   'Phase 71 : suivi de séance lisible par son auteur et l\'admin seulement'],
  // Refus par défaut
  ['match /{document=**} {', 'allow read, write: if false;',
   'Règle finale : tout ce qui n\'est pas prévu est refusé'],
];

// ── Vérification d'un fichier de règles ─────────────────────

function verifierFichier(fichier) {
  const erreurs = [];
  if (!fs.existsSync(fichier)) return [`Fichier introuvable : ${fichier}`];
  const brut = fs.readFileSync(fichier, 'utf8');
  const norm = normaliser(brut);

  if (!norm.includes("rules_version = '2';")) erreurs.push("rules_version = '2' absent.");

  // 1. Correctifs déjà acquis
  for (const [entete, exige, raison] of INVARIANTS) {
    const bloc = extraireBloc(norm, entete);
    if (!bloc) erreurs.push(`Bloc « ${entete.slice(0, -2)} » absent — ${raison}.`);
    else if (!bloc.contenu.includes(exige)) erreurs.push(`Correctif manquant — ${raison}.`);
  }

  // 2. Aucune écriture publique ; lecture publique seulement sur la liste blanche
  const lignes = sansCommentaires(brut).split('\n');
  let collection = '?';
  lignes.forEach((ligne, i) => {
    const m = ligne.match(/match\s+\/([A-Za-z0-9_]+)\//);
    if (m) collection = m[1];
    if (/allow\s+[^:;]*:\s*if\s+true\s*;/.test(ligne)) {
      const droits = ligne.match(/allow\s+([^:]+):/)[1].replace(/\s+/g, '');
      const lectureSeule = droits.split(',').every((d) => ['read', 'get', 'list'].includes(d));
      if (!lectureSeule) {
        erreurs.push(`Ligne ${i + 1} : écriture publique « if true » (${collection}).`);
      } else if (!LECTURE_PUBLIQUE_AUTORISEE.has(collection)) {
        erreurs.push(`Ligne ${i + 1} : lecture publique non prévue (${collection}). ` +
          'Si elle est voulue, ajoutez la collection à LECTURE_PUBLIQUE_AUTORISEE.');
      }
    }
  });

  return erreurs;
}

// ── Exécution ───────────────────────────────────────────────

const erreurs = verifierFichier(FICHIER_REGLES).map((e) => `[${path.basename(FICHIER_REGLES)}] ${e}`);

// 3. Étape 3 de la Phase 61 dans le fichier déployé → l'étape 2 doit être active
const reglesNorm = fs.existsSync(FICHIER_REGLES) ? normaliser(fs.readFileSync(FICHIER_REGLES, 'utf8')) : '';
const blocQuiz = extraireBloc(reglesNorm, 'match /quizzes/{quizId} {');
const etape3Deployee = Boolean(blocQuiz && blocQuiz.contenu.includes('membreDe(resource.data.groupeId)'));
if (etape3Deployee) {
  const config = fs.existsSync(FICHIER_PHASE61) ? sansCommentaires(fs.readFileSync(FICHIER_PHASE61, 'utf8')) : '';
  if (!/PHASE61_REQUETES_SCINDEES\s*=\s*true/.test(config)) {
    erreurs.push('Règles de l\'ÉTAPE 3 (Phase 61) avec PHASE61_REQUETES_SCINDEES = false : ' +
      'activez et déployez d\'abord l\'étape 2 (INTEGRATION-PHASE61.md § 4).');
  }
}

// 3 bis. Phase 63 : l'import de quiz externes n'est mis en ligne qu'avec
//        l'étape 3 (quiz de classe lisibles par leurs seuls membres).
const config63 = fs.existsSync(FICHIER_PHASE63) ? sansCommentaires(fs.readFileSync(FICHIER_PHASE63, 'utf8')) : '';
if (/IMPORT_QUIZ_EXTERNE_ACTIF\s*=\s*true/.test(config63) && !etape3Deployee) {
  erreurs.push('IMPORT_QUIZ_EXTERNE_ACTIF = true alors que les règles sont en étape 1 (Phase 61) : ' +
    'déployez d\'abord l\'étape 3 (INTEGRATION-PHASE61.md § 5), ou remettez l\'interrupteur à false.');
}

// 4. Le fichier de l'étape 3 doit rester synchronisé avec firestore.rules
if (fs.existsSync(FICHIER_ETAPE3) && path.basename(FICHIER_REGLES) === 'firestore.rules') {
  const etape3Norm = normaliser(fs.readFileSync(FICHIER_ETAPE3, 'utf8'));
  for (const e of verifierFichier(FICHIER_ETAPE3)) erreurs.push(`[${path.basename(FICHIER_ETAPE3)}] ${e}`);
  if (sansBlocsQuiz(etape3Norm) !== sansBlocsQuiz(reglesNorm)) {
    erreurs.push(`[${path.basename(FICHIER_ETAPE3)}] désynchronisé : il doit être identique à ` +
      'firestore.rules en dehors des blocs quizzes / quizzes_v2. Reportez-y les dernières modifications ' +
      '(sinon la copie de l\'étape 3b effacerait des correctifs).');
  }
}

if (erreurs.length > 0) {
  console.error('\n⛔ Garde-fou des règles Firestore — DÉPLOIEMENT ANNULÉ\n');
  for (const e of erreurs) console.error('  • ' + e);
  console.error('\nAucune règle n\'a été envoyée. Corrigez puis relancez.\n');
  process.exit(1);
}

console.log(`✅ Garde-fou des règles Firestore : ${INVARIANTS.length} correctifs présents, ` +
  `aucune écriture publique, étape Phase 61 = ${etape3Deployee ? '3 (lecture durcie)' : '1 (lecture historique)'}.`);
