/**
 * ============================================================
 * PEDACLIC — Phase 12 : Service Firebase Quiz Avancé
 * CRUD complet pour les quiz multi-types
 * ============================================================
 */

import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  Timestamp,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import DisciplineService from './disciplineService';
// ★ Phase 61 — requêtes scindées (compatibles règles Phase 60 et Phase 61)
import { PHASE61_REQUETES_SCINDEES } from '../config/phase61';
import {
  lireQuizAvancesEleve,
  lireQuizAvancesGlobauxPublies,
  lireTousQuizVisiblesProf,
  type QuizBrut,
} from './quizAccesService';
import type {
  QuizAvance,
  QuizAvanceFormData,
  QuizAvanceResult,
  ReponseEleve,
  QuestionAvancee,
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

// ==================== RÉFÉRENCES COLLECTIONS ====================

const QUIZZES_COLLECTION = 'quizzes_v2';       // Nouvelle collection pour quiz avancés
const RESULTS_COLLECTION = 'quiz_results_v2';   // Résultats quiz avancés

// ==================== UTILITAIRE ANTI-UNDEFINED ====================

/**
 * Supprime récursivement toutes les clés dont la valeur est `undefined`.
 * Firestore (sans `ignoreUndefinedProperties`) rejette toute valeur
 * `undefined` : un champ optionnel laissé vide (description, groupeId,
 * nombreMotsMin d'un essai, etc.) faisait échouer addDoc()/updateDoc().
 * On préserve les valeurs `null`, les `Date` et les autres types tels quels.
 */
function nettoyerUndefined<T>(valeur: T): T {
  if (Array.isArray(valeur)) {
    return valeur.map((v) => nettoyerUndefined(v)) as unknown as T;
  }
  if (valeur && typeof valeur === 'object' && !(valeur instanceof Date)) {
    const sortie: Record<string, any> = {};
    for (const [cle, v] of Object.entries(valeur as Record<string, any>)) {
      if (v === undefined) continue;            // on retire la clé undefined
      sortie[cle] = nettoyerUndefined(v);       // récursion (objets/arrays imbriqués)
    }
    return sortie as T;
  }
  return valeur;
}

// ==================== CRUD QUIZ ====================

/**
 * Créer un nouveau quiz avancé
 * @param data Données du quiz
 * @param auteurId ID de l'auteur
 * @param asDraft Si true, enregistre comme brouillon (non visible aux élèves)
 */
export async function createQuizAvance(
  data: QuizAvanceFormData,
  auteurId: string,
  asDraft?: boolean
): Promise<string> {
  try {
    const status = asDraft ? 'draft' : (data.status || 'published');
    const nettoye = nettoyerUndefined(data) as Record<string, any>;
    // ★ Phase 61 — un quiz global porte TOUJOURS `groupeId: null` : la requête
    // élève where('groupeId', '==', null) ignore les documents sans ce champ.
    if (nettoye.groupeId === undefined || nettoye.groupeId === '') nettoye.groupeId = null;
    const docRef = await addDoc(collection(db, QUIZZES_COLLECTION), {
      ...nettoye,
      status,
      auteurId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    console.log('✅ Quiz avancé créé :', docRef.id);
    return docRef.id;
  } catch (error) {
    console.error('❌ Erreur création quiz avancé :', error);
    throw new Error('Impossible de créer le quiz');
  }
}

/**
 * Mettre à jour un quiz avancé
 * @param asDraft Si fourni, met à jour le statut (brouillon ou publié)
 */
export async function updateQuizAvance(
  quizId: string,
  data: Partial<QuizAvanceFormData>,
  options?: { asDraft?: boolean }
): Promise<void> {
  try {
    const docRef = doc(db, QUIZZES_COLLECTION, quizId);
    const updates: Record<string, any> = { ...nettoyerUndefined(data), updatedAt: serverTimestamp() };
    // ★ Phase 61 — « aucune classe » s'écrit null (undefined = champ inchangé)
    if (updates.groupeId === '') updates.groupeId = null;
    if (options?.asDraft !== undefined) {
      updates.status = options.asDraft ? 'draft' : 'published';
    }
    await updateDoc(docRef, updates);
    console.log('✅ Quiz avancé mis à jour :', quizId);
  } catch (error) {
    console.error('❌ Erreur mise à jour quiz :', error);
    throw new Error('Impossible de mettre à jour le quiz');
  }
}

/**
 * Supprimer un quiz avancé
 */
export async function deleteQuizAvance(quizId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, QUIZZES_COLLECTION, quizId));
    console.log('✅ Quiz avancé supprimé :', quizId);
  } catch (error) {
    console.error('❌ Erreur suppression quiz :', error);
    throw new Error('Impossible de supprimer le quiz');
  }
}

/**
 * Récupérer un quiz par ID
 */
export async function getQuizAvance(quizId: string): Promise<QuizAvance | null> {
  try {
    const docSnap = await getDoc(doc(db, QUIZZES_COLLECTION, quizId));
    if (!docSnap.exists()) return null;

    const data = docSnap.data() as Record<string, any>;
    return {
      id: docSnap.id,
      ...data,
      createdAt: data.createdAt?.toDate() || new Date(),
      updatedAt: data.updatedAt?.toDate() || undefined,
    } as QuizAvance;
  } catch (error) {
    console.error('❌ Erreur récupération quiz :', error);
    throw new Error('Impossible de récupérer le quiz');
  }
}

/**
 * Récupérer tous les quiz d'une discipline
 */
export async function getQuizzesByDiscipline(
  disciplineId: string
): Promise<QuizAvance[]> {
  try {
    const q = query(
      collection(db, QUIZZES_COLLECTION),
      where('disciplineId', '==', disciplineId),
      orderBy('createdAt', 'desc')
    );

    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, any>;
      return {
        id: docSnap.id,
        ...data,
        createdAt: data.createdAt?.toDate() || new Date(),
        updatedAt: data.updatedAt?.toDate() || undefined,
      } as QuizAvance;
    });
  } catch (error) {
    console.error('❌ Erreur récupération quiz par discipline :', error);
    throw new Error('Impossible de récupérer les quiz');
  }
}

/**
 * Récupérer tous les quiz (admin)
 */
export async function getAllQuizzes(): Promise<QuizAvance[]> {
  try {
    const q = query(
      collection(db, QUIZZES_COLLECTION),
      orderBy('createdAt', 'desc')
    );

    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, any>;
      return {
        id: docSnap.id,
        ...data,
        createdAt: data.createdAt?.toDate() || new Date(),
        updatedAt: data.updatedAt?.toDate() || undefined,
      } as QuizAvance;
    });
  } catch (error) {
    console.error('❌ Erreur récupération tous les quiz :', error);
    throw new Error('Impossible de récupérer les quiz');
  }
}

/**
 * Récupérer les quiz avancés créés par un professeur
 */
export async function getQuizzesAvanceByProf(profId: string): Promise<QuizAvance[]> {
  try {
    const q = query(
      collection(db, QUIZZES_COLLECTION),
      where('auteurId', '==', profId),
      orderBy('createdAt', 'desc')
    );

    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, any>;
      return {
        id: docSnap.id,
        ...data,
        createdAt: data.createdAt?.toDate() || new Date(),
        updatedAt: data.updatedAt?.toDate() || undefined,
      } as QuizAvance;
    });
  } catch (error) {
    console.error('❌ Erreur récupération quiz prof :', error);
    return [];
  }
}

/**
 * Récupérer les quiz avancés accessibles par un élève :
 *   • quiz globaux publiés ;
 *   • quiz liés à l'une de SES classes (groupeId) ;
 *   • ★ 06/12/2026 — quiz rattachés à une séance d'un cahier de textes
 *     partagé avec l'une de ses classes (cahierId) : un quiz rattaché à
 *     une séance est ainsi visible par TOUTES les classes du cahier.
 *
 * Requêtes ciblées status == 'published' (conformes aux règles Firestore).
 */
export async function getQuizzesAvanceForEleve(
  eleveId: string,
  isPremium: boolean
): Promise<QuizAvance[]> {
  try {
    const { getContexteEleve, quizRattacheAEleve } = await import('./contexteEleveService');

    // 1. Classes + cahiers partagés de l'élève (cache court partagé)
    const ctx = await getContexteEleve(eleveId);
    const { groupeIds, cahierIds } = ctx;

    // 2. Requête Firestore : quiz publiés uniquement (conforme aux règles de sécurité)
    let publishedQuizzes: QuizAvance[];
    if (PHASE61_REQUETES_SCINDEES) {
      // ★ Phase 61 — étape 2 : globaux + une requête par groupe et par cahier
      publishedQuizzes = (await lireQuizAvancesEleve({ groupeIds, cahierIds })).map(convertirQuizAvance);
    } else {
      const q = query(
        collection(db, QUIZZES_COLLECTION),
        where('status', '==', 'published'),
        orderBy('createdAt', 'desc'),
      );
      const snapshot = await getDocs(q);
      publishedQuizzes = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, any>;
        return {
          id: docSnap.id,
          ...data,
          createdAt: data.createdAt?.toDate() || new Date(),
          updatedAt: data.updatedAt?.toDate() || undefined,
        } as QuizAvance;
      });
    }

    // 3. Filtrage côté client : Premium + rattachement (classe ou cahier)
    return publishedQuizzes.filter((q) => {
      const rattache = quizRattacheAEleve(q as { groupeId?: string | null; cahierId?: string | null }, ctx);
      // Premium : accessible si non-premium OU élève Premium OU quiz de sa classe / de son cahier
      const premiumOk = !q.isPremium || isPremium || rattache;
      if (!premiumOk) return false;
      // Visibilité : quiz global, ou rattaché à l'élève
      return !q.groupeId || rattache;
    });
  } catch (error) {
    console.error('❌ Erreur récupération quiz élève :', error);
    return [];
  }
}

// ==================== ★ PHASE 61 — LISTES SELON LE RÔLE ====================

/** Convertit un document brut en QuizAvance (dates Firestore → Date). */
function convertirQuizAvance(d: QuizBrut): QuizAvance {
  return {
    ...d,
    createdAt: d.createdAt?.toDate?.() || new Date(),
    updatedAt: d.updatedAt?.toDate?.() || undefined,
  } as QuizAvance;
}

/**
 * Liste des quiz avancés pour la page /quizzes, selon le rôle :
 *   • admin  → tous (getAllQuizzes) ;
 *   • prof   → tous si les règles le permettent, sinon publiés + les siens ;
 *   • autres (parent…) → quiz globaux publiés.
 * Sans l'interrupteur Phase 61 : comportement historique (getAllQuizzes).
 */
export async function getQuizzesAvanceSelonRole(
  role: string | undefined,
  uid: string | undefined
): Promise<QuizAvance[]> {
  if (!PHASE61_REQUETES_SCINDEES || role === 'admin') return getAllQuizzes();
  const bruts =
    role === 'prof' && uid
      ? await lireTousQuizVisiblesProf('quizzes_v2', uid)
      : await lireQuizAvancesGlobauxPublies();
  return bruts
    .map(convertirQuizAvance)
    .sort((a, b) => (b.createdAt?.getTime?.() ?? 0) - (a.createdAt?.getTime?.() ?? 0));
}

// ==================== SOUMISSION & CORRECTION ====================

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

/**
 * Soumettre un quiz et enregistrer le résultat
 */
export async function soumettreQuiz(
  quiz: QuizAvance,
  userId: string,
  reponses: ReponseEleve[],
  tempsEcoule: number
): Promise<QuizAvanceResult> {
  try {
    // Correction automatique
    const { score, scoreMax, details } = corrigerQuiz(quiz, reponses);
    const note20 = scoreMax > 0 ? Math.round((score / scoreMax) * 20 * 100) / 100 : 0;
    const correctionManuelle = details.some((d) => d.correctionManuelleRequise);

    // Résolution du nom de discipline depuis la SOURCE DE RÉFÉRENCE
    // (collection `disciplines` via disciplineId) — exactement comme le
    // Quiz classique. On privilégie le champ dénormalisé déjà présent sur
    // le quiz, sinon on interroge la collection (compatibilité anciens quiz).
    let disciplineNom = quiz.disciplineNom || '';
    if (!disciplineNom && quiz.disciplineId) {
      try {
        const disc = await DisciplineService.getById(quiz.disciplineId);
        disciplineNom = disc?.nom || '';
      } catch {
        disciplineNom = '';
      }
    }

    const result: Omit<QuizAvanceResult, 'id'> = {
      quizId: quiz.id,
      userId,
      disciplineNom,
      reponses,
      score,
      scoreMax,
      note20,
      tempsEcoule,
      datePassage: new Date(),
      reussi: note20 >= quiz.noteMinimale,
      correctionManuelle,
      detailsParQuestion: details,
    };

    // Enregistrer dans Firestore (nettoyage anti-undefined inclus :
    // les réponses élève comportent de nombreux champs optionnels)
    const docRef = await addDoc(collection(db, RESULTS_COLLECTION), {
      ...nettoyerUndefined(result),
      datePassage: serverTimestamp(),
    });

    console.log('✅ Résultat quiz enregistré :', docRef.id);

    // ★ 06/12/2026 — Un quiz avancé réussi compte aussi dans l'onglet
    // « Progression » (auparavant seuls les quiz classiques y étaient reportés).
    // Non bloquant : le résultat est déjà enregistré.
    if (result.reussi && quiz.disciplineId) {
      try {
        const { enregistrerQuizReussi } = await import('./progressionService');
        await enregistrerQuizReussi(userId, quiz.disciplineId, disciplineNom || quiz.disciplineId, quiz.id);
      } catch (e) {
        console.warn('[progression] Mise à jour différée (sera rattrapée) :', e);
      }
    }

    return { id: docRef.id, ...result };
  } catch (error) {
    console.error('❌ Erreur soumission quiz :', error);
    throw new Error('Impossible d\'enregistrer le résultat');
  }
}

/**
 * Récupérer les résultats d'un élève pour un quiz
 */
export async function getResultatsEleve(
  userId: string,
  quizId?: string
): Promise<QuizAvanceResult[]> {
  try {
    let q;
    if (quizId) {
      q = query(
        collection(db, RESULTS_COLLECTION),
        where('userId', '==', userId),
        where('quizId', '==', quizId),
        orderBy('datePassage', 'desc')
      );
    } else {
      q = query(
        collection(db, RESULTS_COLLECTION),
        where('userId', '==', userId),
        orderBy('datePassage', 'desc')
      );
    }

    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, any>;
      return {
        id: docSnap.id,
        ...data,
        datePassage: data.datePassage?.toDate() || new Date(),
      } as QuizAvanceResult;
    });
  } catch (error) {
    console.error('❌ Erreur récupération résultats :', error);
    throw new Error('Impossible de récupérer les résultats');
  }
}

/**
 * Correction manuelle d'un essai par le professeur
 */
export async function corrigerEssai(
  resultId: string,
  questionId: string,
  pointsAccordes: number,
  commentaire: string
): Promise<void> {
  try {
    const docRef = doc(db, RESULTS_COLLECTION, resultId);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) throw new Error('Résultat introuvable');

    const data = docSnap.data() as QuizAvanceResult;
    const details = [...data.detailsParQuestion];
    const idx = details.findIndex((d) => d.questionId === questionId);

    if (idx === -1) throw new Error('Question introuvable dans le résultat');

    // Mettre à jour le détail
    const ancienPoints = details[idx].pointsObtenus;
    details[idx] = {
      ...details[idx],
      pointsObtenus: pointsAccordes,
      isCorrect: pointsAccordes === details[idx].pointsMax,
      isPartiel: pointsAccordes > 0 && pointsAccordes < details[idx].pointsMax,
      correctionManuelleRequise: false,
      commentaireProf: commentaire,
    };

    // Recalculer le score total
    const nouveauScore = data.score - ancienPoints + pointsAccordes;
    const note20 = data.scoreMax > 0
      ? Math.round((nouveauScore / data.scoreMax) * 20 * 100) / 100
      : 0;
    const correctionManuelle = details.some((d) => d.correctionManuelleRequise);

    await updateDoc(docRef, {
      detailsParQuestion: details,
      score: nouveauScore,
      note20,
      correctionManuelle,
      updatedAt: serverTimestamp(),
    });

    console.log('✅ Essai corrigé pour le résultat :', resultId);
  } catch (error) {
    console.error('❌ Erreur correction essai :', error);
    throw new Error('Impossible de corriger l\'essai');
  }
}
