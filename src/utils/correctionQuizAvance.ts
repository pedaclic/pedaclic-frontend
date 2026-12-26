/**
 * ============================================================================
 * PedaClic — Phase 67 : Correction des quiz avancés (module PUR)
 * ============================================================================
 * Contient `corrigerQuiz`, DÉPLACÉE telle quelle depuis
 * src/services/quizAdvancedService.ts (aucun changement de comportement).
 *
 * Pourquoi un module à part ?
 *   • Il n'importe RIEN de Firebase : il peut être copié à l'identique dans le
 *     backend Railway, qui corrige les évaluations surveillées côté serveur
 *     (le corrigé n'est jamais envoyé au navigateur de l'élève).
 *   • quizAdvancedService.ts le réexporte : les imports existants
 *     (`import { corrigerQuiz } from '../services/quizAdvancedService'`)
 *     continuent de fonctionner.
 *
 * ⚠ Toute modification ici doit être reportée dans le backend
 *   (lib/correctionQuizAvance.js) en augmentant VERSION_CORRECTION.
 *
 * Placement : src/utils/correctionQuizAvance.ts
 * ============================================================================
 */

import type {
  QuizAvance,
  ReponseEleve,
  DetailQuestionResult,
  QCMUniqueData,
  QCMMultipleData,
  DragDropData,
  MiseEnRelationData,
  TexteACompleterData,
  VraiFauxData,
  ReponseCourteData,
  TexteTrousMenuData,
  EssaiData,
} from '../types/quiz-advanced';

/** Version de la logique de correction (à comparer avec celle du backend).
 *  2 — Phase 69 : `corrigerQuiz` INCHANGÉE ; le serveur répartit ensuite les points
 *  des QCM justifiés (src/utils/justificationQcm.ts). */
export const VERSION_CORRECTION = 2;

/**
 * Corriger automatiquement les réponses d'un élève
 * Retourne le résultat détaillé
 */
export function corrigerQuiz(
  quiz: QuizAvance,
  reponses: ReponseEleve[]
): { score: number; scoreMax: number; details: DetailQuestionResult[] } {
  let score = 0;
  let scoreMax = 0;
  const details: DetailQuestionResult[] = [];

  for (const question of quiz.questions) {
    scoreMax += question.points;
    const reponse = reponses.find((r) => r.questionId === question.id);

    if (!reponse) {
      // Question non répondue
      details.push({
        questionId: question.id,
        type: question.type,
        pointsObtenus: 0,
        pointsMax: question.points,
        isCorrect: false,
      });
      continue;
    }

    let pointsObtenus = 0;
    let isCorrect = false;
    let isPartiel = false;
    let correctionManuelleRequise = false;

    switch (question.type) {
      // ---- QCM Choix Unique ----
      case 'qcm_unique': {
        const data = question.typeData as QCMUniqueData;
        const bonneOption = data.options.find((o) => o.isCorrect);
        if (bonneOption && reponse.selectedOptionId === bonneOption.id) {
          pointsObtenus = question.points;
          isCorrect = true;
        }
        break;
      }

      // ---- QCM Choix Multiple ----
      case 'qcm_multiple': {
        const data = question.typeData as QCMMultipleData;
        const bonnesIds = data.options
          .filter((o) => o.isCorrect)
          .map((o) => o.id);
        const mauvaisesIds = data.options
          .filter((o) => !o.isCorrect)
          .map((o) => o.id);
        const selected = reponse.selectedOptionIds || [];

        // Vérifier si aucune mauvaise réponse n'est cochée
        const aMauvaise = selected.some((id) => mauvaisesIds.includes(id));
        const bonnesTrouvees = selected.filter((id) =>
          bonnesIds.includes(id)
        ).length;

        if (!aMauvaise && bonnesTrouvees === bonnesIds.length) {
          // Tout correct
          pointsObtenus = question.points;
          isCorrect = true;
        } else if (data.scoringPartiel && bonnesTrouvees > 0 && !aMauvaise) {
          // Score partiel (proportionnel aux bonnes réponses trouvées)
          pointsObtenus = Math.round(
            (question.points * bonnesTrouvees) / bonnesIds.length * 100
          ) / 100;
          isPartiel = true;
        }
        break;
      }

      // ---- Drag & Drop (réordonner) ----
      case 'drag_drop': {
        const data = question.typeData as DragDropData;
        const ordrePropose = reponse.ordrePropose || [];
        const ordreCorrect = data.items
          .sort((a, b) => a.ordreCorrect - b.ordreCorrect)
          .map((item) => item.id);

        // Compter les positions correctes
        let positionsCorrectes = 0;
        for (let i = 0; i < ordreCorrect.length; i++) {
          if (ordrePropose[i] === ordreCorrect[i]) {
            positionsCorrectes++;
          }
        }

        if (positionsCorrectes === ordreCorrect.length) {
          pointsObtenus = question.points;
          isCorrect = true;
        } else if (positionsCorrectes > 0) {
          // Score partiel proportionnel
          pointsObtenus = Math.round(
            (question.points * positionsCorrectes) / ordreCorrect.length * 100
          ) / 100;
          isPartiel = true;
        }
        break;
      }

      // ---- Texte à compléter ----
      case 'texte_a_completer': {
        const data = question.typeData as TexteACompleterData;
        const remplissages = reponse.remplissages || [];
        const blanks = data.blanks || [];

        let corrects = 0;
        for (let i = 0; i < blanks.length; i++) {
          const reponseEleve = (remplissages[i] || '').trim().toLowerCase();
          const acceptees = blanks[i].reponsesAcceptees
            .map((r) => r.trim().toLowerCase())
            .filter(Boolean);
          if (acceptees.length === 0) continue;
          const isCorrect = acceptees.some((a) => a === reponseEleve);
          if (isCorrect) corrects++;
        }

        if (corrects === blanks.length && blanks.length > 0) {
          pointsObtenus = question.points;
          isCorrect = true;
        } else if (corrects > 0 && blanks.length > 0) {
          pointsObtenus = Math.round(
            (question.points * corrects) / blanks.length * 100
          ) / 100;
          isPartiel = true;
        }
        break;
      }

      // ---- Vrai / Faux ----
      case 'vrai_faux': {
        const data = question.typeData as VraiFauxData;
        const value = reponse.valueBool;
        if (value === data.bonneReponse) {
          pointsObtenus = question.points;
          isCorrect = true;
        }
        break;
      }

      // ---- Réponse courte ----
      case 'reponse_courte': {
        const data = question.typeData as ReponseCourteData;
        const rep = (reponse.reponseCourte || '').trim().toLowerCase();
        const acceptees = data.reponsesAcceptees.map((r) => r.trim().toLowerCase()).filter(Boolean);
        if (acceptees.length > 0 && acceptees.some((a) => a === rep)) {
          pointsObtenus = question.points;
          isCorrect = true;
        }
        break;
      }

      // ---- Ordre chronologique (même logique que drag_drop) ----
      case 'ordre_chronologique': {
        const data = question.typeData as DragDropData;
        const ordrePropose = reponse.ordrePropose || [];
        const ordreCorrect = data.items
          .sort((a, b) => a.ordreCorrect - b.ordreCorrect)
          .map((item) => item.id);
        let positionsCorrectes = 0;
        for (let i = 0; i < ordreCorrect.length; i++) {
          if (ordrePropose[i] === ordreCorrect[i]) positionsCorrectes++;
        }
        if (positionsCorrectes === ordreCorrect.length) {
          pointsObtenus = question.points;
          isCorrect = true;
        } else if (positionsCorrectes > 0) {
          pointsObtenus = Math.round((question.points * positionsCorrectes) / ordreCorrect.length * 100) / 100;
          isPartiel = true;
        }
        break;
      }

      // ---- Texte à trous avec menu ----
      case 'texte_trous_menu': {
        const data = question.typeData as TexteTrousMenuData;
        const remplissages = reponse.remplissages || [];
        const blanks = data.blanks || [];
        let corrects = 0;
        for (let i = 0; i < blanks.length; i++) {
          const repEleve = (remplissages[i] || '').trim().toLowerCase();
          const acceptees = blanks[i].reponsesAcceptees.map((r) => r.trim().toLowerCase()).filter(Boolean);
          if (acceptees.length === 0) continue;
          if (acceptees.some((a) => a === repEleve)) corrects++;
        }
        if (corrects === blanks.length && blanks.length > 0) {
          pointsObtenus = question.points;
          isCorrect = true;
        } else if (corrects > 0 && blanks.length > 0) {
          pointsObtenus = Math.round((question.points * corrects) / blanks.length * 100) / 100;
          isPartiel = true;
        }
        break;
      }

      // ---- Mise en Relation ----
      case 'mise_en_relation': {
        const data = question.typeData as MiseEnRelationData;
        const proposees = reponse.relationsProposees || {};

        // Construire la map correcte: paire.id (gauche) → paire.id (droite)
        // Les IDs droite mélangés sont les mêmes paire.id
        let pairesCorrectes = 0;
        for (const paire of data.paires) {
          if (proposees[paire.id] === paire.id) {
            pairesCorrectes++;
          }
        }

        if (pairesCorrectes === data.paires.length) {
          pointsObtenus = question.points;
          isCorrect = true;
        } else if (pairesCorrectes > 0) {
          pointsObtenus = Math.round(
            (question.points * pairesCorrectes) / data.paires.length * 100
          ) / 100;
          isPartiel = true;
        }
        break;
      }

      // ---- Enregistrement vocal ----
      // Réponse orale : correction toujours manuelle par le professeur.
      case 'enregistrement_vocal': {
        correctionManuelleRequise = true;
        break;
      }

      // ---- Essai ----
      case 'essai': {
        const data = question.typeData as EssaiData;
        const texte = reponse.texteReponse || '';

        if (data.correctionMode === 'mots_cles' && data.motsCles.length > 0) {
          // Correction par mots-clés
          const texteLower = texte.toLowerCase().replace(/<[^>]*>/g, ''); // Strip HTML
          let poidsTotal = 0;
          let poidsTrouve = 0;

          for (const mc of data.motsCles) {
            poidsTotal += mc.poids;
            if (texteLower.includes(mc.mot.toLowerCase())) {
              poidsTrouve += mc.poids;
            }
          }

          if (poidsTotal > 0) {
            pointsObtenus = Math.round(
              (question.points * poidsTrouve) / poidsTotal * 100
            ) / 100;
            isCorrect = poidsTrouve === poidsTotal;
            isPartiel = poidsTrouve > 0 && poidsTrouve < poidsTotal;
          }
        } else {
          // Correction manuelle requise
          correctionManuelleRequise = true;
        }
        break;
      }
    }

    score += pointsObtenus;
    details.push({
      questionId: question.id,
      type: question.type,
      pointsObtenus,
      pointsMax: question.points,
      isCorrect,
      isPartiel,
      correctionManuelleRequise,
    });
  }

  return { score, scoreMax, details };
}
