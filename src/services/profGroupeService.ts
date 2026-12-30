/**
 * ============================================================
 * SERVICE PROFESSEUR PHASE 11 — PedaClic (MAJ Phase 14b)
 * ============================================================
 * 
 * Service Firestore pour le Dashboard Analytics Professeurs.
 * Gère : création/gestion des groupes-classes, codes d'invitation
 * PROF-XXXX-XXXX, inscriptions élèves, calcul de statistiques,
 * détection des alertes, analyse par quiz, et export CSV.
 * 
 * ★ MAJ Phase 14b :
 *   - getQuizParMatiere() cherche dans quizzes ET quizzes_v2
 *   - getStatsQuizGroupe() supporte les 2 collections
 * 
 * Fichier : src/services/profGroupeService.ts
 * ============================================================
 */

import {
  collection,
  query,
  where,
  getDocs,
  getDoc,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  orderBy,
  limit,
  Timestamp,
  writeBatch,
  increment
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { noteSur20 } from '../utils/noteQuiz'; // Phase 75
// ★ Audit sécurité 09/12/2026 (lot 2, E1) — codes d'invitation hors de groupes_prof
import {
  codeInvitationLibre,
  resoudreCodeInvitation,
  enregistrerCodeInvitation,
  supprimerCodeInvitation,
  assurerCodesInvitation,
} from './codesInvitationService';

// ★ Phase 61 — requêtes compatibles avec les brouillons réservés à leur auteur
import { PHASE61_REQUETES_SCINDEES } from '../config/phase61';
// ★ Phase 68, étape 3b — jetons de création (limites Basique / Mensuel)
import { demanderJeton, consommerJeton } from './limitesService';
import { lireQuizParChampProf, trierParDateDesc } from './quizAccesService';

// ★ Phase 61 — appartenance déterministe aux groupes (règles Firestore)
import {
  ajouterMembre,
  retirerMembreSiPlusInscrit,
  retirerTousMembresGroupe
} from './membresGroupeService';

// ===== Imports depuis suiviService (Phase 9) =====
import {
  getSuiviComplet,
  getStreakData,
  detecterLacunes
} from './suiviService';
import { convertirResultatsAvances, fusionnerHistorique } from './progressionService'; // Phase 77
import type { QuizPasse } from '../utils/bilanFamille'; // Phase 78

// ===== Imports des types Phase 11 =====
import type {
  GroupeProf,
  GroupeFormData,
  InscriptionGroupe,
  StatsGroupe,
  EleveGroupeStats,
  StatsQuizGroupe,
  QuestionRatee,
  AlerteProf,
  LigneExportCSV,
  ValiditeCode
} from '../types/prof';


// ==================== CONSTANTES ====================

const CODE_PROF_PREFIX = 'PROF';
const CODE_SEGMENT_LENGTH = 4;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SEUIL_DIFFICULTE = 8;
const JOURS_INACTIVITE = 7;
const SEUIL_BAISSE = 3;
const SEUIL_FELICITATION = 16;


// ==================== UTILITAIRES ====================

function toDate(val: any): Date {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  if (val?.seconds) return new Timestamp(val.seconds, val.nanoseconds || 0).toDate();
  return new Date(val);
}

function diffJours(d1: Date, d2: Date): number {
  const msParJour = 24 * 60 * 60 * 1000;
  return Math.floor(Math.abs(d2.getTime() - d1.getTime()) / msParJour);
}


// ============================================================
// SECTION 1 : GESTION DES CODES D'INVITATION
// ============================================================

async function genererCodeProf(): Promise<string> {
  let tentatives = 0;
  const maxTentatives = 10;

  while (tentatives < maxTentatives) {
    let segment1 = '';
    let segment2 = '';
    for (let i = 0; i < CODE_SEGMENT_LENGTH; i++) {
      segment1 += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
      segment2 += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
    }
    const code = `${CODE_PROF_PREFIX}-${segment1}-${segment2}`;

    const q = query(
      collection(db, 'groupes_prof'),
      where('codeInvitation', '==', code),
      limit(1)
    );
    const snap = await getDocs(q);

    // ★ Audit 09/12/2026 : unicité vérifiée aussi dans codes_invitation
    if (snap.empty && (await codeInvitationLibre(code))) {
      return code;
    }

    tentatives++;
  }

  throw new Error('Impossible de générer un code unique après plusieurs tentatives');
}


// ============================================================
// SECTION 1 bis : VALIDITÉ DES CODES D'INVITATION (★ Phase 59)
// ============================================================
//
// Principe : aucune tâche planifiée côté serveur n'est nécessaire.
// L'échéance est enregistrée dans `groupes_prof/{id}.codeExpireLe` et
// vérifiée au moment où un élève saisit le code (rejoindreGroupe).
// Passé l'échéance, le code est donc révoqué automatiquement.
// Les groupes antérieurs (sans champ) restent illimités → aucune migration.

/** Options proposées au professeur (ordre d'affichage) */
export const OPTIONS_VALIDITE_CODE: { valeur: ValiditeCode; label: string }[] = [
  { valeur: 'illimitee', label: '♾️ Sans limite' },
  { valeur: '24h',       label: '24 heures' },
  { valeur: '48h',       label: '48 heures' },
  { valeur: '7j',        label: '7 jours' },
  { valeur: '15j',       label: '15 jours' },
  { valeur: '30j',       label: '30 jours' },
  { valeur: 'date',      label: '📅 Jusqu\'à une date précise' },
];

/** Durées relatives en millisecondes */
const HEURE_MS = 60 * 60 * 1000;
const DUREES_VALIDITE_MS: Partial<Record<ValiditeCode, number>> = {
  '24h': 24 * HEURE_MS,
  '48h': 48 * HEURE_MS,
  '7j':  7 * 24 * HEURE_MS,
  '15j': 15 * 24 * HEURE_MS,
  '30j': 30 * 24 * HEURE_MS,
};

/** Vrai si la validité est une durée relative (recomptée à la régénération) */
export function estValiditeRelative(validite?: ValiditeCode | null): boolean {
  return !!validite && DUREES_VALIDITE_MS[validite] !== undefined;
}

/**
 * Calcule l'échéance d'un code.
 * @param validite  politique choisie
 * @param dateFixe  'AAAA-MM-JJ' (champ <input type="date">), requis si validite = 'date'
 * @param depuis    point de départ des durées relatives (par défaut : maintenant)
 * @returns la date d'échéance, ou null si le code est illimité
 * @throws si la date fixe est absente, invalide ou déjà passée
 */
export function calculerExpirationCode(
  validite: ValiditeCode,
  dateFixe?: string | null,
  depuis: Date = new Date()
): Date | null {
  if (validite === 'illimitee') return null;

  if (validite === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateFixe || '');
    if (!m) throw new Error('Choisissez une date d\'expiration valide.');
    // Fin de journée, heure locale (Dakar = UTC+0)
    const echeance = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999);
    if (isNaN(echeance.getTime()) || echeance.getTime() <= depuis.getTime()) {
      throw new Error('La date d\'expiration doit être dans le futur.');
    }
    return echeance;
  }

  const duree = DUREES_VALIDITE_MS[validite];
  if (duree === undefined) return null; // valeur inconnue → prudence : illimité
  return new Date(depuis.getTime() + duree);
}

/**
 * Vrai si le code du groupe est expiré.
 * Accepte Date, Timestamp Firestore ou valeur absente (→ jamais expiré).
 */
export function estCodeExpire(
  groupe: { codeExpireLe?: any },
  maintenant: Date = new Date()
): boolean {
  if (!groupe?.codeExpireLe) return false;
  const echeance = toDate(groupe.codeExpireLe);
  if (isNaN(echeance.getTime())) return false;
  return echeance.getTime() <= maintenant.getTime();
}

/**
 * Définit (ou modifie) la validité du code d'un groupe, sans changer le code.
 * @returns la nouvelle échéance (null = illimité)
 */
export async function definirValiditeCode(
  groupeId: string,
  validite: ValiditeCode,
  dateFixe?: string | null
): Promise<Date | null> {
  // Validation AVANT le try : le message précis remonte à l'interface
  const codeExpireLe = calculerExpirationCode(validite, dateFixe);
  try {
    await updateDoc(doc(db, 'groupes_prof', groupeId), {
      codeValidite: validite,
      codeExpireLe,
      dateMiseAJour: new Date()
    });
    console.log(`✅ Validité du code du groupe ${groupeId} : ${validite}`);
    return codeExpireLe;
  } catch (error) {
    console.error('❌ Erreur réglage validité code:', error);
    throw new Error('Impossible d\'enregistrer la validité du code.');
  }
}


// ============================================================
// SECTION 2 : CRUD GROUPES-CLASSES
// ============================================================

export async function creerGroupe(
  profId: string,
  profNom: string,
  formData: GroupeFormData,
  // ★ Phase 59 — optionnel : sans ce paramètre, comportement inchangé (illimité)
  validiteCode?: { validite: ValiditeCode; dateFixe?: string | null }
): Promise<GroupeProf> {
  // ★ Phase 59 — validation hors du try pour conserver le message précis
  const codeExpireLe = validiteCode
    ? calculerExpirationCode(validiteCode.validite, validiteCode.dateFixe)
    : null;

  try {
    const codeInvitation = await genererCodeProf();

    const groupeData = {
      profId,
      profNom,
      nom: formData.nom.trim(),
      description: formData.description?.trim() || '',
      matiereId: formData.matiereId,
      matiereNom: formData.matiereNom,
      classeNiveau: formData.classeNiveau,
      codeInvitation,
      // ★ Phase 59 — champs écrits uniquement si une validité est fournie
      ...(validiteCode ? { codeValidite: validiteCode.validite, codeExpireLe } : {}),
      nombreInscrits: 0,
      statut: 'actif' as const,
      anneeScolaire: formData.anneeScolaire,
      dateCreation: new Date(),
      dateMiseAJour: new Date()
    };

    // ★ Phase 68 — jeton de création (null pour un professeur Annuel ou l'admin).
    //   La classe et la suppression du jeton partent dans le MÊME lot : la règle
    //   Firestore refuse une classe Basique / Mensuel créée sans jeton.
    const jetonId = await demanderJeton({ type: 'classe', matiere: formData.matiereNom });
    const docRef = doc(collection(db, 'groupes_prof'));
    const lot = writeBatch(db);
    lot.set(docRef, groupeData);
    consommerJeton(lot, jetonId);
    await lot.commit();
    console.log(`✅ Groupe "${formData.nom}" créé avec code: ${codeInvitation}`);

    // ★ Audit 09/12/2026 (E1) : correspondance code → classe, seule voie
    //   permettant à un élève de retrouver la classe (non bloquant : réparée
    //   à la prochaine ouverture des groupes ou par la migration admin).
    await enregistrerCodeInvitation(codeInvitation, docRef.id, profId).catch((e) =>
      console.warn('[groupes] Correspondance du code non créée :', e)
    );

    return {
      id: docRef.id,
      ...groupeData
    };
  } catch (error) {
    console.error('❌ Erreur création groupe:', error);
    throw new Error('Impossible de créer le groupe. Réessayez.');
  }
}

export async function getGroupesProf(profId: string): Promise<GroupeProf[]> {
  try {
    const q = query(
      collection(db, 'groupes_prof'),
      where('profId', '==', profId),
      orderBy('dateCreation', 'desc')
    );
    const snapshot = await getDocs(q);

    const groupes = snapshot.docs.map(docSnap => ({
      id: docSnap.id,
      ...docSnap.data(),
      dateCreation: toDate(docSnap.data().dateCreation),
      dateMiseAJour: docSnap.data().dateMiseAJour
        ? toDate(docSnap.data().dateMiseAJour)
        : undefined,
      // ★ Phase 59 — échéance du code (null si absente)
      codeExpireLe: docSnap.data().codeExpireLe
        ? toDate(docSnap.data().codeExpireLe)
        : null
    })) as GroupeProf[];

    // ★ Audit 09/12/2026 (E1) : auto-réparation des correspondances de codes
    //   (en arrière-plan, n'allonge pas l'affichage).
    void assurerCodesInvitation(groupes);

    return groupes;
  } catch (error) {
    console.error('❌ Erreur récupération groupes:', error);
    throw new Error('Impossible de charger vos groupes.');
  }
}

export async function getGroupeById(groupeId: string): Promise<GroupeProf | null> {
  try {
    const docSnap = await getDoc(doc(db, 'groupes_prof', groupeId));
    if (!docSnap.exists()) return null;

    const data = docSnap.data();
    return {
      id: docSnap.id,
      ...data,
      dateCreation: toDate(data.dateCreation),
      dateMiseAJour: data.dateMiseAJour ? toDate(data.dateMiseAJour) : undefined,
      // ★ Phase 59 — échéance du code (null si absente)
      codeExpireLe: data.codeExpireLe ? toDate(data.codeExpireLe) : null
    } as GroupeProf;
  } catch (error) {
    console.error('❌ Erreur récupération groupe:', error);
    return null;
  }
}

export async function modifierGroupe(
  groupeId: string,
  updates: Partial<GroupeFormData> & { statut?: string }
): Promise<void> {
  try {
    const ref = doc(db, 'groupes_prof', groupeId);
    await updateDoc(ref, {
      ...updates,
      dateMiseAJour: new Date()
    });
    console.log(`✅ Groupe ${groupeId} mis à jour`);
  } catch (error) {
    console.error('❌ Erreur modification groupe:', error);
    throw new Error('Impossible de modifier le groupe.');
  }
}

export async function supprimerGroupe(groupeId: string): Promise<void> {
  try {
    // ★ Phase 61 — retrait des appartenances AVANT la suppression du groupe :
    // la règle de `membres_groupe` vérifie que l'auteur est propriétaire du
    // groupe, ce qui suppose qu'il existe encore. Non bloquant.
    await retirerTousMembresGroupe(groupeId);

    const batch = writeBatch(db);

    const inscriptionsQ = query(
      collection(db, 'inscriptions_groupe'),
      where('groupeId', '==', groupeId)
    );
    const inscriptionsSnap = await getDocs(inscriptionsQ);
    inscriptionsSnap.docs.forEach(d => batch.delete(d.ref));

    batch.delete(doc(db, 'groupes_prof', groupeId));
    await batch.commit();

    console.log(`✅ Groupe ${groupeId} et ses inscriptions supprimés`);
  } catch (error) {
    console.error('❌ Erreur suppression groupe:', error);
    throw new Error('Impossible de supprimer le groupe.');
  }
}

export async function archiverGroupe(groupeId: string): Promise<void> {
  await modifierGroupe(groupeId, { statut: 'archive' });
}

/**
 * Restaure un groupe archivé (statut → actif)
 */
export async function restaurerGroupe(groupeId: string): Promise<void> {
  await modifierGroupe(groupeId, { statut: 'actif' });
}

export async function regenererCode(groupeId: string): Promise<string> {
  try {
    const nouveauCode = await genererCodeProf();

    // ★ Phase 59 — si le groupe a une validité RELATIVE (24h, 7j…), le
    // nouveau code repart pour la même durée. Validité fixe ('date') ou
    // illimitée : l'échéance existante est conservée telle quelle.
    const majValidite: Record<string, any> = {};
    let ancienCode: string | null = null;   // ★ Audit 09/12/2026 (E1)
    let profIdGroupe: string | null = null;
    try {
      const snap = await getDoc(doc(db, 'groupes_prof', groupeId));
      ancienCode = snap.exists() ? (snap.data().codeInvitation as string) || null : null;
      profIdGroupe = snap.exists() ? (snap.data().profId as string) || null : null;
      const validite = snap.exists() ? (snap.data().codeValidite as ValiditeCode | undefined) : undefined;
      if (estValiditeRelative(validite)) {
        majValidite.codeExpireLe = calculerExpirationCode(validite as ValiditeCode);
      }
    } catch (e) {
      console.warn('Lecture validité impossible, régénération simple :', e);
    }

    await updateDoc(doc(db, 'groupes_prof', groupeId), {
      codeInvitation: nouveauCode,
      ...majValidite,
      dateMiseAJour: new Date()
    });
    console.log(`✅ Nouveau code pour groupe ${groupeId}: ${nouveauCode}`);

    // ★ Audit 09/12/2026 (E1) : le nouveau code devient la seule entrée valide
    const profCourant = profIdGroupe || auth.currentUser?.uid;
    if (profCourant) {
      await enregistrerCodeInvitation(nouveauCode, groupeId, profCourant).catch((e) =>
        console.warn('[groupes] Correspondance du nouveau code non créée :', e)
      );
    }
    await supprimerCodeInvitation(ancienCode);
    return nouveauCode;
  } catch (error) {
    console.error('❌ Erreur régénération code:', error);
    throw new Error('Impossible de régénérer le code.');
  }
}


// ============================================================
// SECTION 3 : INSCRIPTIONS ÉLÈVES
// ============================================================

export async function rejoindreGroupe(
  eleveId: string,
  eleveNom: string,
  eleveEmail: string,
  codeInvitation: string
): Promise<InscriptionGroupe> {
  try {
    const codeNormalise = codeInvitation.trim().toUpperCase();

    // ★ Audit sécurité 09/12/2026 (lot 2, E1) — nouveau déroulé :
    //   1. code → classe via codes_invitation (lecture du code exact) ;
    //   2. appartenance (membres_groupe) : la RÈGLE vérifie le code, le statut
    //      actif et l'échéance → c'est elle qui accepte ou refuse ;
    //   3. l'élève, désormais membre, peut lire la classe puis s'inscrire.
    //   L'ancienne recherche de la classe par son code dans groupes_prof
    //   n'est plus possible : les classes ne sont lisibles que par leurs membres.
    const groupeIdTrouve = await resoudreCodeInvitation(codeNormalise);
    if (!groupeIdTrouve) {
      throw new Error('Code d\'invitation invalide. Vérifiez le code et réessayez.');
    }

    // ★ Phase 68 — classe d'un professeur Basique (8 élèves au plus) :
    //   le serveur vérifie la place et dépose un jeton ; la règle exige ce
    //   jeton pour l'appartenance puis le consomme avec l'inscription.
    //   (Professeur Mensuel / Annuel : aucun jeton, rien ne change.)
    const jetonEleveId = await demanderJeton({
      type: 'eleve',
      groupeId: groupeIdTrouve,
      eleveId,
      code: codeNormalise,
    });

    const membreOk = await ajouterMembre({
      groupeId: groupeIdTrouve,
      eleveId,
      source: 'code',
      codeInvitation: codeNormalise
    });
    if (!membreOk) {
      throw new Error(
        'Ce code n\'est plus valable (classe fermée ou code expiré). Demande un nouveau code à ton professeur.'
      );
    }

    const groupeSnapUnique = await getDoc(doc(db, 'groupes_prof', groupeIdTrouve));
    if (!groupeSnapUnique.exists()) {
      throw new Error('Code d\'invitation invalide. Vérifiez le code et réessayez.');
    }
    const groupeDoc = groupeSnapUnique;
    const groupeData = groupeSnapUnique.data();

    if (groupeData.statut !== 'actif') {
      throw new Error('Ce groupe n\'accepte plus de nouvelles inscriptions.');
    }

    // ★ Phase 59 — révocation automatique : code arrivé à échéance
    if (estCodeExpire(groupeData)) {
      throw new Error('Ce code d\'invitation a expiré. Demande un nouveau code à ton professeur.');
    }

    const inscriptionExistante = query(
      collection(db, 'inscriptions_groupe'),
      where('groupeId', '==', groupeDoc.id),
      where('eleveId', '==', eleveId),
      where('statut', '==', 'actif'),
      limit(1)
    );
    const existeSnap = await getDocs(inscriptionExistante);

    if (!existeSnap.empty) {
      throw new Error('Tu es déjà inscrit(e) dans ce groupe.');
    }

    // ── Dénormalisation du SEXE de l'élève sur l'inscription ──
    //   On lit `users/{eleveId}.sexe` (et `sexeAutre`) puis on les copie
    //   dans le document d'inscription afin que le prof puisse afficher
    //   les pictogrammes ♂/♀ et calculer les statistiques genrées sans
    //   relire la collection `users` pour chaque ligne. Champ optionnel :
    //   un compte sans sexe renseigné s'inscrira sans `eleveSexe`.
    let eleveSexe: 'M' | 'F' | 'autre' | undefined;
    let eleveSexeAutre: string | undefined;
    try {
      const userSnap = await getDoc(doc(db, 'users', eleveId));
      if (userSnap.exists()) {
        const u = userSnap.data();
        if (u.sexe === 'M' || u.sexe === 'F' || u.sexe === 'autre') {
          eleveSexe = u.sexe;
        }
        if (typeof u.sexeAutre === 'string' && u.sexeAutre.trim()) {
          eleveSexeAutre = u.sexeAutre.trim();
        }
      }
    } catch (e) {
      // Lecture facultative : on continue sans bloquer l'inscription si la
      // règle Firestore refuse l'accès au profil (rare mais possible).
      console.warn('Lecture sexe échouée, inscription poursuivie sans :', e);
    }

    const inscriptionData = {
      groupeId: groupeDoc.id,
      eleveId,
      eleveNom,
      eleveEmail,
      // On n'écrit `eleveSexe`/`eleveSexeAutre` que s'ils sont définis :
      // évite de polluer Firestore avec des champs `undefined` (Firestore
      // les rejette en `addDoc`).
      ...(eleveSexe ? { eleveSexe } : {}),
      ...(eleveSexeAutre ? { eleveSexeAutre } : {}),
      statut: 'actif' as const,
      dateInscription: new Date()
    };

    // ★ Phase 68 — inscription + compteur + consommation du jeton : UN seul lot
    const inscRef = doc(collection(db, 'inscriptions_groupe'));
    const lotInscription = writeBatch(db);
    lotInscription.set(inscRef, inscriptionData);
    lotInscription.update(doc(db, 'groupes_prof', groupeDoc.id), {
      nombreInscrits: increment(1),
      dateMiseAJour: new Date()
    });
    consommerJeton(lotInscription, jetonEleveId);
    await lotInscription.commit();

    // (★ Phase 61 — l'appartenance est désormais écrite AU DÉBUT de
    //  l'adhésion : c'est elle qui ouvre la lecture de la classe.)

    console.log(`✅ Élève ${eleveNom} inscrit au groupe "${groupeData.nom}"`);

    // Invalidation du cache : la liste des élèves a changé, les stats
    // doivent être recalculées au prochain affichage.
    invaliderCacheStatsEleves(groupeDoc.id);

    return {
      id: inscRef.id,
      ...inscriptionData
    };
  } catch (error: any) {
    console.error('❌ Erreur inscription groupe:', error);
    throw error;
  }
}

/**
 * 🆕 EFFECTIFS RÉELS À L'ÉCHELLE DE LA PLATEFORME
 * ───────────────────────────────────────────────
 * Les statistiques admin basées sur la collection `users` ne comptent QUE
 * les comptes élèves (auto-inscrits ou inscrits sur compte existant). Elles
 * ignorent les élèves « offline » inscrits par le prof SANS compte PedaClic
 * (eleveId synthétique préfixé « offline: », aucun document `users/{uid}`).
 *
 * Seules les classes ACTIVES comptent, comme sur le tableau de bord du
 * professeur (30/12/2026 : les classes archivées gonflaient les totaux).
 * Les autres inscriptions sont restituées à part, jamais modifiées.
 *   • inscriptionsActives      → somme des effectifs des classes actives
 *     (un élève dans 2 classes compte 2).
 *   • elevesDistincts          → un compte n'est compté qu'une fois ; un élève
 *     sans compte compte une fois par classe (rien ne permet de le reconnaître).
 *   • elevesSansCompte         → parmi les distincts, ceux sans compte.
 *   • inscriptionsArchivees    → dans une classe archivée ou suspendue.
 *   • inscriptionsSansClasse   → la classe n'existe plus.
 *
 * Lecture seule, non bloquante : en cas d'erreur on renvoie des zéros pour
 * ne jamais casser l'affichage des tableaux de bord.
 */
export interface EffectifsClasses {
  inscriptionsActives: number;
  elevesDistincts: number;
  elevesSansCompte: number;
  inscriptionsArchivees: number;
  inscriptionsSansClasse: number;
}

/** Calcul seul, sans lecture en base (testable) */
export function compterEffectifs(
  statutParGroupe: Map<string, string | undefined>,
  inscriptions: { groupeId?: string; eleveId?: string; sourceInscription?: string }[]
): EffectifsClasses {
  const distincts = new Set<string>();
  const sansCompte = new Set<string>();
  let inscriptionsActives = 0, inscriptionsArchivees = 0, inscriptionsSansClasse = 0;

  inscriptions.forEach(({ groupeId, eleveId, sourceInscription }) => {
    if (!groupeId || !statutParGroupe.has(groupeId)) { inscriptionsSansClasse++; return; }
    if (statutParGroupe.get(groupeId) !== 'actif') { inscriptionsArchivees++; return; }
    inscriptionsActives++;
    if (!eleveId) return;
    distincts.add(eleveId);
    if (sourceInscription === 'offline' || eleveId.startsWith('offline:')) sansCompte.add(eleveId);
  });

  return {
    inscriptionsActives, elevesDistincts: distincts.size, elevesSansCompte: sansCompte.size,
    inscriptionsArchivees, inscriptionsSansClasse,
  };
}

/** « + 57 dans des classes archivées » ; vide s'il n'y a rien à signaler */
export function detailHorsClassesActives(
  e: Pick<EffectifsClasses, 'inscriptionsArchivees' | 'inscriptionsSansClasse'>
): string {
  return [
    e.inscriptionsArchivees > 0 && `+ ${e.inscriptionsArchivees} dans des classes archivées`,
    e.inscriptionsSansClasse > 0 && `+ ${e.inscriptionsSansClasse} dans des classes supprimées`,
  ].filter(Boolean).join(', ');
}

export async function getEffectifsClasses(): Promise<EffectifsClasses> {
  try {
    const [inscriptions, groupes] = await Promise.all([
      getDocs(query(collection(db, 'inscriptions_groupe'), where('statut', '==', 'actif'))),
      getDocs(collection(db, 'groupes_prof')),
    ]);
    return compterEffectifs(
      new Map(groupes.docs.map((g) => [g.id, g.data().statut as string | undefined])),
      inscriptions.docs.map((d) => d.data())
    );
  } catch (error) {
    console.error('Erreur lors du calcul des effectifs de classe:', error);
    return { inscriptionsActives: 0, elevesDistincts: 0, elevesSansCompte: 0, inscriptionsArchivees: 0, inscriptionsSansClasse: 0 };
  }
}

export async function getElevesGroupe(
  groupeId: string,
  statut: string = 'actif'
): Promise<InscriptionGroupe[]> {
  try {
    const q = query(
      collection(db, 'inscriptions_groupe'),
      where('groupeId', '==', groupeId),
      where('statut', '==', statut),
      orderBy('dateInscription', 'asc')
    );
    const snapshot = await getDocs(q);

    return snapshot.docs.map(d => ({
      id: d.id,
      ...d.data(),
      dateInscription: toDate(d.data().dateInscription),
      dateRetrait: d.data().dateRetrait ? toDate(d.data().dateRetrait) : undefined
    })) as InscriptionGroupe[];
  } catch (error) {
    console.error('❌ Erreur récupération élèves groupe:', error);
    throw new Error('Impossible de charger les élèves du groupe.');
  }
}

/**
 * 🆕 Propage une mise à jour de sexe (faite côté profil élève) vers TOUTES
 *    les inscriptions actives de l'élève. Idempotent : appelable à chaque
 *    enregistrement du profil sans risque (writes fusionnés en batch).
 *
 *    `sexe = null` ou `undefined` → suppression du champ sur les inscriptions
 *    (cas rare : l'élève a vidé son sexe au profil).
 */
export async function syncSexeInscriptions(
  eleveId: string,
  sexe: 'M' | 'F' | 'autre' | null | undefined,
  sexeAutre?: string | null
): Promise<void> {
  try {
    const q = query(
      collection(db, 'inscriptions_groupe'),
      where('eleveId', '==', eleveId),
      where('statut', '==', 'actif')
    );
    const snap = await getDocs(q);
    if (snap.empty) return;

    const batch = writeBatch(db);
    snap.docs.forEach((d) => {
      const ref = doc(db, 'inscriptions_groupe', d.id);
      // Patch minimal : on met à jour eleveSexe / eleveSexeAutre.
      // Note : Firestore n'accepte pas `undefined`, donc pour supprimer un
      // champ on passe `null` (qui sera ensuite ignoré par le typage côté UI).
      const patch: Record<string, unknown> = {
        eleveSexe: sexe ?? null,
        eleveSexeAutre: sexe === 'autre' ? (sexeAutre || null) : null,
      };
      batch.update(ref, patch);
    });
    await batch.commit();
  } catch (error) {
    console.error('❌ Erreur synchronisation sexe inscriptions:', error);
    // Erreur non bloquante : la mise à jour du profil principal a déjà eu lieu.
  }
}

export async function getGroupesEleve(eleveId: string): Promise<GroupeProf[]> {
  try {
    const inscQ = query(
      collection(db, 'inscriptions_groupe'),
      where('eleveId', '==', eleveId),
      where('statut', '==', 'actif')
    );
    const inscSnap = await getDocs(inscQ);

    if (inscSnap.empty) return [];

    const groupes: GroupeProf[] = [];
    for (const inscDoc of inscSnap.docs) {
      const groupeId = inscDoc.data().groupeId;
      const groupe = await getGroupeById(groupeId);
      if (groupe && (!groupe.statut || groupe.statut === 'actif')) {
        groupes.push(groupe);
      }
    }

    return groupes;
  } catch (error) {
    console.error('❌ Erreur récupération groupes élève:', error);
    return [];
  }
}

/**
 * ✨ Met à jour le nom (eleveNom) d'une inscription existante.
 *
 *  Utilisé pour corriger une coquille (orthographe, prénom inversé, …)
 *  sans devoir retirer puis ré-inscrire l'élève — opération qui aurait
 *  cassé l'historique des notes / de l'appel.
 *
 *  Le `eleveNom` est dénormalisé dans le document d'inscription, donc
 *  une simple mise à jour de ce champ suffit : tous les calculs amont
 *  (feuilles de notes, alertes, exports) le relisent à chaque chargement.
 */
export async function modifierNomEleve(
  inscriptionId: string,
  nouveauNom: string
): Promise<void> {
  const trimmed = nouveauNom.trim();
  if (!trimmed) {
    throw new Error('Le nom de l\'élève ne peut pas être vide.');
  }
  try {
    await updateDoc(doc(db, 'inscriptions_groupe', inscriptionId), {
      eleveNom: trimmed,
      // On trace la dernière modif pour audit éventuel.
      dateMiseAJour: new Date(),
    });
    // Invalidation globale : on n'a pas le `groupeId` en paramètre et un
    // élève peut appartenir à plusieurs groupes — on est conservateur.
    // Coût négligeable (cache rebâti à la prochaine lecture, qui est elle-même
    // 10× plus rapide qu'avant grâce à la parallélisation).
    invaliderCacheStatsEleves();
    console.log(`✅ Nom de l'élève (inscription ${inscriptionId}) mis à jour: "${trimmed}"`);
  } catch (error) {
    console.error('❌ Erreur mise à jour nom élève:', error);
    throw new Error('Impossible de mettre à jour le nom de l\'élève.');
  }
}

export async function retirerEleve(
  inscriptionId: string,
  groupeId: string
): Promise<void> {
  try {
    // ★ Phase 61 — on mémorise l'élève concerné avant le retrait, pour
    // supprimer ensuite son appartenance (lecture tolérante aux erreurs).
    let eleveIdRetire: string | undefined;
    try {
      const inscSnap = await getDoc(doc(db, 'inscriptions_groupe', inscriptionId));
      eleveIdRetire = inscSnap.exists() ? (inscSnap.data().eleveId as string) : undefined;
    } catch (e) {
      console.warn('Lecture de l\'inscription avant retrait impossible :', e);
    }

    await updateDoc(doc(db, 'inscriptions_groupe', inscriptionId), {
      statut: 'retire',
      dateRetrait: new Date()
    });

    await updateDoc(doc(db, 'groupes_prof', groupeId), {
      nombreInscrits: increment(-1),
      dateMiseAJour: new Date()
    });

    // ★ Phase 61 — fin de l'accès aux quiz de la classe (non bloquant)
    if (eleveIdRetire) await retirerMembreSiPlusInscrit(groupeId, eleveIdRetire);

    console.log(`✅ Élève retiré du groupe`);
  } catch (error) {
    console.error('❌ Erreur retrait élève:', error);
    throw new Error('Impossible de retirer l\'élève du groupe.');
  } finally {
    // Toute écriture sur les inscriptions invalide le cache du groupe :
    // les statistiques élèves doivent être recalculées au prochain rendu.
    invaliderCacheStatsEleves(groupeId);
  }
}


// ============================================================
// SECTION 4 : STATISTIQUES PAR GROUPE
// ============================================================

/**
 * Réconciliation du compteur dénormalisé `nombreInscrits`.
 * ───────────────────────────────────────────────────────
 * Le champ `nombreInscrits` du document groupe (collection `groupes_prof`)
 * est maintenu par incrément/décrément (inscription, retrait…) et peut donc
 * DÉRIVER du nombre réel d'inscriptions actives (races, suppressions hors
 * flux, imports). On le réaligne ici sur le décompte réel `effectifReel`.
 *
 * Conçue pour être SÛRE :
 *   • lecture unique du doc groupe ;
 *   • écriture UNIQUEMENT si la valeur diverge (idempotent, rare) ;
 *   • « fire-and-forget » : toute erreur (droits Firestore, réseau) est
 *     avalée pour ne jamais bloquer le calcul des stats.
 */
async function reconcilierNombreInscrits(
  groupeId: string,
  effectifReel: number
): Promise<void> {
  try {
    const ref = doc(db, 'groupes_prof', groupeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const actuel = snap.data()?.nombreInscrits ?? 0;
    if (actuel !== effectifReel) {
      await updateDoc(ref, { nombreInscrits: effectifReel });
    }
  } catch (e) {
    // Non bloquant : la dérive du compteur ne doit pas empêcher l'affichage.
    console.warn('Réconciliation nombreInscrits ignorée pour', groupeId, e);
  }
}

/** Taille d'un lot de la clause `in` (maximum accepté par Firestore : 30). */
const TAILLE_LOT_IN = 30;

/** Résultat brut : document Firestore (classique ou avancé) et son identifiant. */
interface ResultatBrut {
  id: string;
  userId?: string;
  score?: number;
  totalPoints?: number;
  pourcentage?: number;
  datePassage?: any;
}

/** Lit les résultats de plusieurs élèves, par lots lancés en parallèle. */
async function lireResultatsEleves(
  nomCollection: 'quiz_results' | 'quiz_results_v2',
  eleveIds: string[],
): Promise<ResultatBrut[]> {
  const lots: string[][] = [];
  for (let i = 0; i < eleveIds.length; i += TAILLE_LOT_IN) {
    lots.push(eleveIds.slice(i, i + TAILLE_LOT_IN));
  }
  const snaps = await Promise.all(
    lots.map((lot) => getDocs(query(collection(db, nomCollection), where('userId', 'in', lot)))),
  );
  return snaps.flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ResultatBrut));
}

/** Statistiques globales d'une classe à partir de résultats déjà lus (aucune requête). */
function calculerStatsGroupe(
  groupeId: string,
  eleveIds: string[],
  tousResultats: ResultatBrut[],
): StatsGroupe {
  if (eleveIds.length === 0) {
    return {
      groupeId,
      nombreEleves: 0,
      moyenneClasse: 0,
      tauxReussite: 0,
      tauxParticipation: 0,
      totalQuizPasses: 0,
      elevesEnDifficulte: 0,
      meilleureNote: 0,
      pireNote: 0,
      derniereMiseAJour: new Date()
    };
  }

  // Calculer les statistiques par élève
  const statsParEleve = new Map<string, { total: number; somme: number; reussis: number }>();

  for (const result of tousResultats) {
    const uid = result.userId;
    if (!statsParEleve.has(uid)) {
      statsParEleve.set(uid, { total: 0, somme: 0, reussis: 0 });
    }
    const stat = statsParEleve.get(uid)!;
    stat.total++;
    // Phase 75 : `score` = points du quiz, ramenés sur 20 avant la moyenne
    const note = noteSur20(result);
    stat.somme += note;
    if (note >= 10) stat.reussis++;
  }

  // Agréger les statistiques globales
  let sommeMoyennes = 0;
  let elevesAvecQuiz = 0;
  let elevesEnDifficulte = 0;
  let meilleureNote = 0;
  let pireNote = 20;
  let totalQuiz = 0;

  for (const [, stat] of statsParEleve) {
    const moyenne = stat.total > 0 ? stat.somme / stat.total : 0;
    sommeMoyennes += moyenne;
    elevesAvecQuiz++;
    totalQuiz += stat.total;

    if (moyenne < SEUIL_DIFFICULTE) elevesEnDifficulte++;
    if (moyenne > meilleureNote) meilleureNote = moyenne;
    if (moyenne < pireNote) pireNote = moyenne;
  }

  if (elevesAvecQuiz === 0) pireNote = 0;

  return {
    groupeId,
    nombreEleves: eleveIds.length,
    moyenneClasse: elevesAvecQuiz > 0
      ? Math.round((sommeMoyennes / elevesAvecQuiz) * 10) / 10
      : 0,
    tauxReussite: totalQuiz > 0
      ? Math.round(
          (Array.from(statsParEleve.values()).reduce((s, v) => s + v.reussis, 0) / totalQuiz) * 100
        )
      : 0,
    tauxParticipation: Math.round((elevesAvecQuiz / eleveIds.length) * 100),
    totalQuizPasses: totalQuiz,
    elevesEnDifficulte,
    meilleureNote: Math.round(meilleureNote * 10) / 10,
    pireNote: Math.round(pireNote * 10) / 10,
    derniereMiseAJour: new Date()
  };
}

export async function getStatsGroupe(groupeId: string): Promise<StatsGroupe> {
  try {
    const eleveIds = (await getElevesGroupe(groupeId)).map((e) => e.eleveId);

    // Aligne le compteur stocké sur l'effectif réel (non bloquant).
    void reconcilierNombreInscrits(groupeId, eleveIds.length);

    return calculerStatsGroupe(groupeId, eleveIds, await lireResultatsEleves('quiz_results', eleveIds));
  } catch (error) {
    console.error('❌ Erreur calcul stats groupe:', error);
    throw new Error('Impossible de calculer les statistiques du groupe.');
  }
}

// ─────────────────────────────────────────────────────────────────────
//  Cache mémoire des résultats de quiz d'une classe (2 min).
//  Rouvrir la même classe ne relit que ses inscriptions. Les opérations qui
//  changent les élèves l'invalident via `invaliderCacheStatsEleves`, et une
//  liste d'élèves différente l'ignore d'office.
// ─────────────────────────────────────────────────────────────────────
const RESULTATS_CLASSE_TTL_MS = 2 * 60 * 1000;
interface ResultatsClasse {
  classiques: ResultatBrut[];
  avances: ResultatBrut[];
  /** Phase 78 — faux si les quiz avancés n'ont pas pu être lus */
  complet?: boolean;
}
const resultatsClasseCache = new Map<string, ResultatsClasse & { eleves: string; expire: number }>();

/** Invalide les résultats mémorisés d'un groupe (à appeler après écriture). */
export function invaliderCacheStatsEleves(groupeId?: string): void {
  if (groupeId) {
    resultatsClasseCache.delete(groupeId);
  } else {
    resultatsClasseCache.clear();
  }
}

async function lireResultatsClasse(groupeId: string, eleveIds: string[]): Promise<ResultatsClasse> {
  const eleves = [...eleveIds].sort().join(',');
  const hit = resultatsClasseCache.get(groupeId);
  if (hit && hit.expire > Date.now() && hit.eleves === eleves) return hit;

  let complet = true;
  const [classiques, avances] = await Promise.all([
    lireResultatsEleves('quiz_results', eleveIds),
    // Non bloquant : en cas d'échec, seuls les quiz classiques sont pris en compte.
    lireResultatsEleves('quiz_results_v2', eleveIds).catch((err) => {
      console.warn('⚠️ Quiz avancés illisibles pour le suivi de la classe :', err);
      complet = false;
      return [] as ResultatBrut[];
    }),
  ]);
  if (complet) {
    resultatsClasseCache.set(groupeId, {
      classiques, avances, eleves, expire: Date.now() + RESULTATS_CLASSE_TTL_MS,
    });
  }
  return { classiques, avances, complet };
}

/** Range des éléments par élève. */
function parEleve<T extends { userId?: string }>(liste: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const x of liste) {
    if (!x.userId) continue;
    const deja = map.get(x.userId);
    if (deja) deja.push(x);
    else map.set(x.userId, [x]);
  }
  return map;
}

/**
 * Statistiques par élève, à partir de résultats déjà lus.
 *   • moyenne, réussite, tendance : quiz CLASSIQUES seulement (inchangé) ;
 *   • lacunes, streak, score global : classiques ET avancés (inchangé) ;
 *   • dernier quiz : classique OU avancé (Phase 76).
 */
async function calculerStatsEleves(
  inscriptions: InscriptionGroupe[],
  { classiques, avances }: ResultatsClasse,
): Promise<EleveGroupeStats[]> {
  // Dernier quiz passé par élève (évaluation surveillée comprise)
  const dernierQuizParEleve = new Map<string, Date>();
  for (const { userId, datePassage } of [...classiques, ...avances]) {
    if (!userId || !datePassage) continue;
    const date = toDate(datePassage);
    const connue = dernierQuizParEleve.get(userId);
    if (!connue || date > connue) dernierQuizParEleve.set(userId, date);
  }

  // Tri descendant par date (les calculs de tendance supposent cet ordre)
  const classiquesParEleve = parEleve(classiques);
  for (const arr of classiquesParEleve.values()) {
    arr.sort((a, b) => toDate(b.datePassage).getTime() - toDate(a.datePassage).getTime());
  }
  const avancesParEleve = parEleve(
    await convertirResultatsAvances(avances.map((r) => ({ id: r.id, r }))).catch((err) => {
      console.warn('⚠️ Quiz avancés non convertis pour le suivi de la classe :', err);
      return [];
    }),
  );

  const statsEleves = await Promise.all(
    inscriptions.map(async (insc): Promise<EleveGroupeStats> => {
      const dernierQuiz = dernierQuizParEleve.get(insc.eleveId);
      try {
        const resultats = classiquesParEleve.get(insc.eleveId) || [];
        // Même historique que l'élève voit dans son propre suivi, sans relecture
        const historique = fusionnerHistorique(
          resultats.filter((r) => r.datePassage) as any[],
          avancesParEleve.get(insc.eleveId) || [],
        );
        const suivi = await getSuiviComplet(insc.eleveId, historique as any[]);

        let moyenne = 0;
        let tauxReussite = 0;
        if (resultats.length > 0) {
          const sommeScores = resultats.reduce((s, r) => s + noteSur20(r), 0);
          moyenne = Math.round((sommeScores / resultats.length) * 10) / 10;
          tauxReussite = Math.round(
            (resultats.filter((r) => noteSur20(r) >= 10).length / resultats.length) * 100,
          );
        }

        // Détection de tendance : split en moitié récente / ancienne
        let tendance: 'hausse' | 'baisse' | 'stable' = 'stable';
        if (resultats.length >= 4) {
          const milieu = Math.ceil(resultats.length / 2);
          const recents = resultats.slice(0, milieu);
          const anciens = resultats.slice(milieu);
          const moyRecente = recents.reduce((s, r) => s + noteSur20(r), 0) / recents.length;
          const moyAncienne = anciens.reduce((s, r) => s + noteSur20(r), 0) / anciens.length;
          if (moyRecente - moyAncienne > 1) tendance = 'hausse';
          else if (moyAncienne - moyRecente > 1) tendance = 'baisse';
        }

        const lacunes = suivi.lacunes.map((l) => ({
          disciplineNom: l.disciplineNom,
          chapitre: l.chapitre,
          moyenne: l.moyenne,
          niveauUrgence: l.niveauUrgence,
        }));

        return {
          eleveId: insc.eleveId,
          eleveNom: insc.eleveNom,
          eleveEmail: insc.eleveEmail,
          moyenne,
          totalQuiz: resultats.length,
          tauxReussite,
          scoreGlobal: suivi.scoreGlobal,
          streak: {
            actuel: suivi.streak.streakActuel,
            meilleur: suivi.streak.meilleurStreak,
          },
          lacunes,
          dernierQuiz,
          tendance,
        };
      } catch (err) {
        // Un élève en erreur ne doit pas casser tout le groupe.
        console.warn(`⚠️ Suivi incomplet pour élève ${insc.eleveNom}:`, err);
        return {
          eleveId: insc.eleveId,
          eleveNom: insc.eleveNom,
          eleveEmail: insc.eleveEmail,
          moyenne: 0,
          totalQuiz: 0,
          tauxReussite: 0,
          scoreGlobal: 0,
          streak: { actuel: 0, meilleur: 0 },
          lacunes: [],
          dernierQuiz, // Phase 76 : pas de fausse inactivité
          tendance: 'stable',
        };
      }
    }),
  );

  return statsEleves.sort((a, b) => b.moyenne - a.moyenne);
}

/** Tout ce qu'affiche le détail d'une classe. */
export interface DonneesGroupe {
  inscriptions: InscriptionGroupe[];
  statsGroupe: StatsGroupe;
  statsEleves: EleveGroupeStats[];
}

/**
 * ★ Phase 77 — Charge le détail d'une classe en deux temps seulement :
 *   1. les inscriptions ; 2. tous les résultats de la classe, groupés.
 * Avant : les inscriptions étaient lues trois fois, les résultats deux fois,
 * puis l'historique complet de CHAQUE élève était relu trois fois de suite
 * (plusieurs centaines de requêtes pour une classe de 54 élèves).
 */
export async function getDonneesGroupe(groupeId: string): Promise<DonneesGroupe> {
  const inscriptions = await getElevesGroupe(groupeId);
  const eleveIds = inscriptions.map((i) => i.eleveId);
  void reconcilierNombreInscrits(groupeId, eleveIds.length); // non bloquant

  const resultats = await lireResultatsClasse(groupeId, eleveIds);
  return {
    inscriptions,
    statsGroupe: calculerStatsGroupe(groupeId, eleveIds, resultats.classiques),
    statsEleves: await calculerStatsEleves(inscriptions, resultats),
  };
}

/**
 * ★ Phase 78 — Quiz passés par chaque élève d'une classe, notés sur 20
 * (« Bilan famille »). Réutilise la lecture de getDonneesGroupe tant qu'elle est
 * en mémoire. Une évaluation surveillée n'y figure qu'une fois sa note validée
 * (filtre de convertirResultatsAvances).
 */
export async function getQuizClasse(
  groupeId: string,
  eleveIds: string[],
): Promise<{ quiz: Record<string, QuizPasse[]>; complet: boolean }> {
  if (eleveIds.length === 0) return { quiz: {}, complet: true };
  const { classiques, avances, complet } = await lireResultatsClasse(groupeId, eleveIds);
  const convertis = await convertirResultatsAvances(avances.map((r) => ({ id: r.id, r })));

  const quiz: Record<string, QuizPasse[]> = {};
  for (const r of [...classiques, ...convertis] as any[]) {
    if (!r.userId || !r.datePassage) continue;
    const date = toDate(r.datePassage);
    if (Number.isNaN(date.getTime())) continue;
    (quiz[r.userId] ??= []).push({
      quizId: r.quizId || '',
      titre: r.quizTitre || 'Quiz',
      note: noteSur20(r),
      date: date.toISOString().slice(0, 10),
      instant: date.getTime(),
      disciplineId: r.disciplineId,
      disciplineNom: r.disciplineNom,
    });
  }
  return { quiz, complet: complet !== false };
}


// ============================================================
// SECTION 5 : ANALYSE PAR QUIZ (★ MAJ Phase 14b)
// ============================================================

/**
 * ★ Analyse les résultats d'un quiz au sein d'un groupe.
 * Supporte les quiz des 2 collections (quizzes + quizzes_v2).
 */
export async function getStatsQuizGroupe(
  groupeId: string,
  quizId: string,
  quizSource?: string
): Promise<StatsQuizGroupe | null> {
  try {
    // 1. Récupérer les élèves du groupe
    const inscriptions = await getElevesGroupe(groupeId);
    const eleveIds = inscriptions.map(i => i.eleveId);
    if (eleveIds.length === 0) return null;

    // 2. Récupérer le quiz (essayer les 2 collections)
    let quizData: any = null;
    let collectionResultats = 'quiz_results';

    if (quizSource === 'quizzes_v2') {
      const docSnap = await getDoc(doc(db, 'quizzes_v2', quizId));
      if (docSnap.exists()) {
        quizData = docSnap.data();
        collectionResultats = 'quiz_results_v2';
      }
    } else if (quizSource === 'quizzes') {
      const docSnap = await getDoc(doc(db, 'quizzes', quizId));
      if (docSnap.exists()) {
        quizData = docSnap.data();
        collectionResultats = 'quiz_results';
      }
    } else {
      const docV2 = await getDoc(doc(db, 'quizzes_v2', quizId));
      if (docV2.exists()) {
        quizData = docV2.data();
        collectionResultats = 'quiz_results_v2';
      } else {
        const docV1 = await getDoc(doc(db, 'quizzes', quizId));
        if (docV1.exists()) {
          quizData = docV1.data();
          collectionResultats = 'quiz_results';
        }
      }
    }

    if (!quizData) return null;

    // 3. Récupérer les résultats des élèves du groupe
    const resultats: any[] = [];
    const lots = [];
    for (let i = 0; i < eleveIds.length; i += 10) {
      lots.push(eleveIds.slice(i, i + 10));
    }

    for (const lot of lots) {
      const q = query(
        collection(db, collectionResultats),
        where('quizId', '==', quizId),
        where('userId', 'in', lot)
      );
      const snap = await getDocs(q);
      snap.docs.forEach(d => resultats.push(d.data()));
    }

    if (resultats.length === 0) return null;

    // 4. Calculer les statistiques
    const isV2 = collectionResultats === 'quiz_results_v2';

    const scores = resultats.map(r => {
      if (isV2) {
        return r.note20 || (r.scoreMax > 0 ? (r.score / r.scoreMax) * 20 : 0);
      }
      return noteSur20(r); // Phase 75
    });
    const temps = resultats.map(r => r.tempsEcoule || 0);

    // 5. Analyser les questions ratées
    const questionsRatees: QuestionRatee[] = [];

    if (isV2 && quizData.questions) {
      for (let qIdx = 0; qIdx < quizData.questions.length; qIdx++) {
        const question = quizData.questions[qIdx];
        let echecs = 0;
        let passages = 0;

        for (const result of resultats) {
          const detail = result.detailsParQuestion?.find(
            (d: any) => d.questionId === question.id
          );
          if (detail) {
            passages++;
            if (!detail.isCorrect) echecs++;
          }
        }

        const tauxEchec = passages > 0 ? Math.round((echecs / passages) * 100) : 0;
        const enonceTexte = question.enonce?.replace(/<[^>]*>/g, '').trim() || `Question ${qIdx + 1}`;

        questionsRatees.push({
          questionIndex: qIdx,
          questionTexte: enonceTexte,
          tauxEchec,
          reponseCorrecte: 'Voir correction détaillée',
          reponsesFrequentes: []
        });
      }
    } else if (quizData.questions) {
      for (let qIdx = 0; qIdx < quizData.questions.length; qIdx++) {
        const question = quizData.questions[qIdx];
        let echecs = 0;
        const compteurReponses = new Map<number, number>();

        for (const result of resultats) {
          const reponseEleve = result.reponses?.[qIdx];
          if (reponseEleve !== undefined) {
            compteurReponses.set(
              reponseEleve,
              (compteurReponses.get(reponseEleve) || 0) + 1
            );
            if (reponseEleve !== question.reponseCorrecte) {
              echecs++;
            }
          }
        }

        const tauxEchec = Math.round((echecs / resultats.length) * 100);
        const reponsesFrequentes = Array.from(compteurReponses.entries())
          .filter(([idx]) => idx !== question.reponseCorrecte)
          .map(([idx, nombre]) => ({
            reponse: question.options?.[idx] || `Option ${idx + 1}`,
            nombre
          }))
          .sort((a, b) => b.nombre - a.nombre);

        questionsRatees.push({
          questionIndex: qIdx,
          questionTexte: question.question,
          tauxEchec,
          reponseCorrecte: question.options?.[question.reponseCorrecte] || 'N/A',
          reponsesFrequentes
        });
      }
    }

    questionsRatees.sort((a, b) => b.tauxEchec - a.tauxEchec);

    return {
      quizId,
      quizTitre: quizData.titre || 'Quiz sans titre',
      disciplineNom: quizData.disciplineNom || quizData.matiereNom || '',
      totalPassages: resultats.length,
      moyenneScore: Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 10) / 10,
      tauxReussite: Math.round(
        (scores.filter(s => s >= 10).length / scores.length) * 100
      ),
      tempsEcouleMoyen: Math.round(
        temps.reduce((s, v) => s + v, 0) / temps.length
      ),
      questionsRatees
    };
  } catch (error) {
    console.error('❌ Erreur analyse quiz groupe:', error);
    return null;
  }
}

/**
 * ★ Récupère les quiz disponibles pour une discipline.
 * Cherche dans les 2 collections : quizzes (Phase 6) ET quizzes_v2 (Phase 12).
 * @param matiereId - ID de la discipline
 * @param groupeId - Optionnel : si fourni, filtre les quiz avancés pour n'inclure que
 *   les quiz globaux (sans groupeId) ou liés à ce groupe (affichage dans GroupeDetail)
 */
export async function getQuizParMatiere(
  matiereId: string,
  groupeId?: string
): Promise<{ id: string; titre: string; source?: string }[]> {
  try {
    const resultats: { id: string; titre: string; source?: string }[] = [];

    // ★ Phase 61 — étape 2 : sans orderBy (tri côté navigateur) et, si la
    // liste complète est refusée (brouillons d'autres profs), repli sur
    // « publiés » + « les miens ».
    if (PHASE61_REQUETES_SCINDEES) {
      const uid = auth.currentUser?.uid ?? null;
      const [classiques, avances] = await Promise.all([
        lireQuizParChampProf('quizzes', 'disciplineId', matiereId, uid).catch(() => []),
        lireQuizParChampProf('quizzes_v2', 'disciplineId', matiereId, uid).catch(() => []),
      ]);
      // Filtre groupe : quiz sans groupeId ou lié à ce groupe (inchangé)
      const garde = (data: Record<string, any>) =>
        !groupeId || data.groupeId == null || data.groupeId === '' || data.groupeId === groupeId;
      trierParDateDesc(classiques).filter(garde).forEach((d) =>
        resultats.push({ id: d.id, titre: d.titre || 'Quiz sans titre', source: 'quizzes' })
      );
      trierParDateDesc(avances).filter(garde).forEach((d) =>
        resultats.push({ id: d.id, titre: d.titre || 'Quiz avancé sans titre', source: 'quizzes_v2' })
      );
      return resultats;
    }

    // 1. Chercher dans 'quizzes' (quiz simples Phase 6)
    try {
      const q1 = query(
        collection(db, 'quizzes'),
        where('disciplineId', '==', matiereId),
        orderBy('createdAt', 'desc')
      );
      const snap1 = await getDocs(q1);
      snap1.docs.forEach(d => {
        const data = d.data();
        // Filtre groupe : quiz sans groupeId ou lié à ce groupe
        if (groupeId && (data.groupeId != null && data.groupeId !== '')) {
          if (data.groupeId !== groupeId) return;
        }
        resultats.push({
          id: d.id,
          titre: data.titre || 'Quiz sans titre',
          source: 'quizzes'
        });
      });
    } catch (err) {
      console.warn('⚠️ Recherche quizzes échouée (index manquant ?):', err);
    }

    // 2. Chercher dans 'quizzes_v2' (quiz avancés Phase 12)
    try {
      const q2 = query(
        collection(db, 'quizzes_v2'),
        where('disciplineId', '==', matiereId),
        orderBy('createdAt', 'desc')
      );
      const snap2 = await getDocs(q2);
      snap2.docs.forEach(d => {
        const data = d.data();
        // Filtre groupe : quiz sans groupeId ou lié à ce groupe
        if (groupeId && (data.groupeId != null && data.groupeId !== '')) {
          if (data.groupeId !== groupeId) return;
        }
        resultats.push({
          id: d.id,
          titre: data.titre || 'Quiz avancé sans titre',
          source: 'quizzes_v2'
        });
      });
    } catch (err) {
      console.warn('⚠️ Recherche quizzes_v2 échouée (index manquant ?):', err);
    }

    console.log(`✅ ${resultats.length} quiz trouvé(s) pour discipline ${matiereId}${groupeId ? ` (groupe ${groupeId})` : ''}`);
    return resultats;
  } catch (error) {
    console.error('❌ Erreur récupération quiz par matière:', error);
    return [];
  }
}


// ============================================================
// SECTION 6 : ALERTES PROFESSEUR
// ============================================================

export function genererAlertesProf(
  statsEleves: EleveGroupeStats[],
  groupeNom: string
): AlerteProf[] {
  const alertes: AlerteProf[] = [];
  const maintenant = new Date();

  for (const eleve of statsEleves) {
    // Alerte : Élève en difficulté
    if (eleve.totalQuiz > 0 && eleve.moyenne < SEUIL_DIFFICULTE) {
      alertes.push({
        id: `diff-${eleve.eleveId}`,
        type: 'difficulte',
        eleveNom: eleve.eleveNom,
        eleveId: eleve.eleveId,
        groupeNom,
        message: `${eleve.eleveNom} a une moyenne de ${eleve.moyenne}/20. `
          + `Lacunes : ${eleve.lacunes.map(l => l.disciplineNom).join(', ') || 'non détectées'}.`,
        niveauUrgence: eleve.moyenne < 5 ? 'critique' : 'important',
        dateCreation: maintenant
      });
    }

    // Alerte : Inactivité
    if (eleve.dernierQuiz) {
      const joursInactif = diffJours(eleve.dernierQuiz, maintenant);
      if (joursInactif >= JOURS_INACTIVITE) {
        alertes.push({
          id: `inact-${eleve.eleveId}`,
          type: 'inactivite',
          eleveNom: eleve.eleveNom,
          eleveId: eleve.eleveId,
          groupeNom,
          message: `${eleve.eleveNom} n'a pas fait de quiz depuis ${joursInactif} jours.`,
          niveauUrgence: joursInactif >= 14 ? 'important' : 'info',
          dateCreation: maintenant
        });
      }
    } else if (eleve.totalQuiz === 0) {
      alertes.push({
        id: `inact-${eleve.eleveId}`,
        type: 'inactivite',
        eleveNom: eleve.eleveNom,
        eleveId: eleve.eleveId,
        groupeNom,
        message: `${eleve.eleveNom} n'a encore passé aucun quiz.`,
        niveauUrgence: 'info',
        dateCreation: maintenant
      });
    }

    // Alerte : Baisse significative
    if (eleve.tendance === 'baisse' && eleve.totalQuiz >= 4) {
      alertes.push({
        id: `baisse-${eleve.eleveId}`,
        type: 'baisse',
        eleveNom: eleve.eleveNom,
        eleveId: eleve.eleveId,
        groupeNom,
        message: `${eleve.eleveNom} est en baisse de résultats (tendance négative).`,
        niveauUrgence: 'important',
        dateCreation: maintenant
      });
    }

    // Alerte : Félicitation
    if (eleve.moyenne >= SEUIL_FELICITATION && eleve.totalQuiz >= 3) {
      alertes.push({
        id: `felicite-${eleve.eleveId}`,
        type: 'felicitation',
        eleveNom: eleve.eleveNom,
        eleveId: eleve.eleveId,
        groupeNom,
        message: `${eleve.eleveNom} excelle avec ${eleve.moyenne}/20 ! 🌟`,
        niveauUrgence: 'info',
        dateCreation: maintenant
      });
    }
  }

  const ordreUrgence = { critique: 0, important: 1, info: 2 };
  alertes.sort((a, b) => ordreUrgence[a.niveauUrgence] - ordreUrgence[b.niveauUrgence]);

  return alertes;
}


// ============================================================
// SECTION 7 : EXPORT CSV
// ============================================================

export function genererExportCSV(
  statsEleves: EleveGroupeStats[],
  groupeNom: string
): string {
  const headers = [
    'Nom',
    'Email',
    'Moyenne (/20)',
    'Quiz passés',
    'Taux réussite (%)',
    'Streak (jours)',
    'Lacunes principales',
    'Tendance'
  ];

  const lignes = statsEleves.map(eleve => {
    const lacunesStr = eleve.lacunes
      .map(l => `${l.disciplineNom} (${l.moyenne}/20)`)
      .join(' | ') || 'Aucune';

    return [
      `"${eleve.eleveNom}"`,
      `"${eleve.eleveEmail}"`,
      eleve.moyenne.toString(),
      eleve.totalQuiz.toString(),
      eleve.tauxReussite.toString(),
      eleve.streak.actuel.toString(),
      `"${lacunesStr}"`,
      eleve.tendance
    ].join(',');
  });

  const bom = '\uFEFF';
  return bom + [headers.join(','), ...lignes].join('\n');
}

export function telechargerCSV(contenuCSV: string, nomFichier: string): void {
  const blob = new Blob([contenuCSV], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${nomFichier}.csv`;
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}
