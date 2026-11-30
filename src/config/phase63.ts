// ============================================================
// PedaClic — Phase 63 : import de quiz conçus hors PedaClic
// ------------------------------------------------------------
//   IMPORT_QUIZ_EXTERNE_ACTIF
//     false → bouton « 📥 Importer un quiz externe » masqué partout.
//     true  → bouton affiché (onglet Quiz d'une séance + « Mes quiz »).
//
// ⚠️ Mise en production : seulement APRÈS l'étape 3 de la Phase 61
//    (lecture des quiz de classe réservée aux membres de la classe).
//    Le garde-fou scripts/verifier-regles-firestore.cjs REFUSE un
//    déploiement avec true tant que firestore.rules est en étape 1.
//    En local (npm run dev), vous pouvez le passer à true pour tester.
// ============================================================

export const IMPORT_QUIZ_EXTERNE_ACTIF = false;
