/**
 * Point d'entrée du module partagé avec le backend Railway (Phase 67, étape 6).
 * Ne contient AUCUN code : il regroupe les fonctions pures déjà utilisées par le site.
 */
export { corrigerQuiz, VERSION_CORRECTION } from '../../src/utils/correctionQuizAvance';
// ★ Phase 69 — QCM à réponse justifiée
export { repartirPoints, nettoyerJustifications } from '../../src/utils/justificationQcm';
export { traduireReponses, sansUndefined } from '../../src/utils/sujetSansCorrige';
export { TYPES_EXCLUS } from '../../src/types/evaluationSurveillee.types';
