/**
 * ============================================================
 * PedaClic — Phase 14 : StudentDashboard.tsx (ENRICHI)
 * ============================================================
 * Tableau de bord complet de l'élève :
 *  - Carte de bienvenue avec stats globales
 *  - ★ NOUVEAU : Streak de connexion + ressources consultées
 *  - Graphique d'évolution des scores (recharts)
 *  - ★ NOUVEAU : Progression par discipline avec ProgressBar
 *  - Historique des quiz récents
 *  - ★ NOUVEAU : Badges catégorisés avec filtrage
 *  - Quiz disponibles à passer
 *  - Code Parent + Groupes
 *
 * Placement : src/components/student/StudentDashboard.tsx
 * ============================================================
 */

import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useParamUrl } from '../../hooks/useParamUrl'; // Phase 74
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  Award,
  BookOpen,
  BookMarked,
  Clock,
  TrendingUp,
  TrendingDown,
  Minus,
  Star,
  Target,
  Zap,
  ChevronRight,
  Trophy,
  Play,
  CheckCircle,
  XCircle,
  Lock,
  BarChart3,
  Calendar,
  Flame,
  Eye,
  Filter,
  FileSpreadsheet,
  PenLine,
} from 'lucide-react';

/* ── Imports services ── */
import {
  getStudentProgress,
  getDisciplineProgress,
  getProgressionTemporelle,
  getQuizHistory,
  calculateBadges,
  formatTemps,
  getScoreColor,
  getScoreLabel,
  getProgressionGlobale,                    // ★ NOUVEAU Phase 14
  mettreAJourStreak,                         // ★ NOUVEAU Phase 14
  StudentProgress,
  DisciplineProgress,
  ProgressionTemporelle,
  QuizResult,
} from '../../services/progressionService';
import type { BadgeDefinition, ProgressionGlobale } from '../../types'; // ★ Phase 14
/* ──────────────────────────────────────────────────────────────────
   ★ FIX (avril 2026) — Affichage des Quiz IA rattachés à une séance
   ──────────────────────────────────────────────────────────────────
   Avant : on appelait deux services séparés (getQuizzesForEleve +
   getQuizzesAvanceForEleve), tous deux limités au filtrage par
   `groupeId`. Conséquences :
     1. Les quiz rattachés à une séance d'un cahier partagé pouvaient
        être manqués si leur `groupeId` n'était pas (encore) renseigné.
     2. Le tri était alphabétique (`titre asc`), donc un Quiz IA
        nouvellement créé (titre « Quiz IA — … ») se retrouvait en
        bas de liste et était tronqué par le `slice(0, 6)`.

   Correctif : on utilise getQuizzesAccessiblesEleve (quizUnifiedService)
   qui :
     • Agrège quizzes (Classic) + quizzes_v2 (Avancé) en une seule liste.
     • Inclut les quiz liés à une séance d'un cahier partagé à la classe
       de l'élève (origine 'seance'), même sans groupeId direct.
     • Trie par createdAt desc → le dernier quiz IA passé apparaît
       en tête du dashboard.
   ────────────────────────────────────────────────────────────────── */
import {
  getQuizzesAccessiblesEleve,
  type QuizUnifie,
} from '../../services/quizUnifiedService';
import { useAuth } from '../../contexts/AuthContext';
import { getCodeInvitation } from '../../services/parentService';
import { getGroupesEleve } from '../../services/profGroupeService';
import { getTravauxForEleve } from '../../services/travauxAFaireService';
import { getCahiersPartagesForEleve } from '../../services/cahierTextesService';
import { estFormuleALaCarte } from '../../types/premiumPlans';
import type { Resource } from '../../types';
import RejoindreGroupe from './RejoindreGroupe';
import FeuillesNotesView from '../shared/FeuillesNotesView';
import ProgressBar from '../shared/ProgressBar';                        // ★ Phase 14
// ★ Phase 67 — évaluations surveillées à venir / en cours
import { CarteEvaluationEnCours } from '../evaluation/eleve/CarteEvaluationEnCours';
// ★ 19/12/2026 — HTML des professeurs nettoyé avant affichage (anti-XSS)
import { htmlRiche } from '../../utils/htmlSur';
import type { CahierTextes } from '../../types/cahierTextes.types';
import { couleurCahier } from '../../utils/couleurCahier';
import '../../styles/EleveDesign.css'; // charte « Tissage et Cahier », espace élève

/* ══════════════════════════════════════════════
   TYPES LOCAUX
   ══════════════════════════════════════════════ */

type DashboardTab = 'overview' | 'progression' | 'history' | 'badges';
const ONGLETS_ELEVE: readonly DashboardTab[] = ['overview', 'progression', 'history', 'badges'];
type BadgeFilter = 'all' | 'ressources' | 'quiz' | 'performance' | 'discipline' | 'streak';

/* ══════════════════════════════════════════════
   COMPOSANT PRINCIPAL : StudentDashboard
   ══════════════════════════════════════════════ */
const StudentDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  /* ── États de données (Phase 7) ── */
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [disciplineProgress, setDisciplineProgress] = useState<DisciplineProgress[]>([]);
  const [chartData, setChartData] = useState<ProgressionTemporelle[]>([]);
  const [recentResults, setRecentResults] = useState<QuizResult[]>([]);
  /**
   * ★ FIX avril 2026 — Liste UNIFIÉE des quiz accessibles à l'élève
   * (Classic + Avancé), incluant ceux rattachés à une séance d'un
   * cahier de textes partagé. Triée par createdAt décroissant.
   * Remplace les anciens états `availableQuizzes` (Quiz[]) et
   * `availableQuizzesAvances` (QuizAvance[]).
   */
  const [availableQuizUnifies, setAvailableQuizUnifies] = useState<QuizUnifie[]>([]);

  /* ── États Phase 14 (NOUVEAU) ── */
  const [progressionGlobale, setProgressionGlobale] = useState<ProgressionGlobale | null>(null);
  const [badges, setBadges] = useState<BadgeDefinition[]>([]);
  const [badgeFilter, setBadgeFilter] = useState<BadgeFilter>('all');

  /* ── États UI ── */
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useParamUrl<DashboardTab>('onglet', 'overview', ONGLETS_ELEVE); // Phase 74 : dans l'adresse

  /* ── États Code Parent ── */
  const [codeParent, setCodeParent] = useState<string | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  /* ── États Travaux de ma classe ──
   *
   * ★ 06/12/2026 — LISTE UNIFIÉE. Tous les travaux viennent d'une source
   * unique (`travaux_a_faire`) ; le type n'est qu'un FILTRE :
   *   - `tous`     : (défaut) tous les travaux de la classe ;
   *   - `domicile` : exercices à domicile (rattachés à une séance → `seanceId`,
   *                  auto-créés depuis le cahier de textes) ;
   *   - `autres`   : travaux assignés depuis l'onglet « Travaux » de la classe.
   * Auparavant, deux onglets séparés laissaient croire à deux sources et
   * affichaient « Travaux 0 » à côté d'exercices pourtant présents.
   * Même présentation que côté professeur et parent (liste unique).
   */
  const [travaux, setTravaux] = useState<Array<{ id: string; titre: string; description?: string; dateEcheance: Date; heureEcheance?: string; groupeId: string; groupeNom: string; matiere?: string; rubriqueId?: string; rubriqueNom?: string; corrige?: boolean; seanceId?: string; profNom?: string }>>([]);
  const [travauxTab, setTravauxTab] = useState<'tous' | 'domicile' | 'autres'>('tous');
  /** Affiche tous les travaux (sinon les 12 premiers) */
  const [travauxTousVisibles, setTravauxTousVisibles] = useState(false);
  const [filtreTravailEcheance, setFiltreTravailEcheance] = useState<'tous' | 'aujourdhui' | 'semaine' | 'mois'>('tous');
  const [filtreTravailRubrique, setFiltreTravailRubrique] = useState<string>('tous');
  /**
   * Filtre « Classe » — permet à l'élève inscrit dans plusieurs
   * groupes-classes de restreindre l'affichage à une classe précise.
   * Valeur `'tous'` = aucune restriction (toutes les classes).
   * La valeur correspond à un `groupeId`.
   */
  const [filtreTravailGroupe, setFiltreTravailGroupe] = useState<string>('tous');
  /**
   * Liste des groupes-classes dans lesquels l'élève est inscrit
   * (indépendamment de la présence de travaux). Utilisée pour
   * alimenter le sélecteur "Classe" dès qu'il y a ≥ 2 classes,
   * même si certaines n'ont encore aucun travail assigné —
   * sinon l'élève n'aurait aucun moyen de comprendre pourquoi
   * seule une de ses classes remonte des travaux.
   */
  const [mesGroupesIds, setMesGroupesIds] = useState<Array<{ id: string; nom: string }>>([]);

  /* ── États Cahier de textes ── */
  // Déjà chargés avec le tableau de bord, du plus récent au plus ancien :
  // aucune lecture supplémentaire en base.
  const [cahiers, setCahiers] = useState<CahierTextes[]>([]);

  /** Génère ou récupère le code d'invitation parent */
  const handleGenererCode = async () => {
    if (!currentUser) return;
    setCodeLoading(true);
    try {
      const code = await getCodeInvitation(currentUser.uid);
      setCodeParent(code);
    } catch (err) {
      console.error('Erreur génération code parent :', err);
    } finally {
      setCodeLoading(false);
    }
  };

  /** Copie le code dans le presse-papiers */
  const handleCopierCode = () => {
    if (!codeParent) return;
    navigator.clipboard.writeText(codeParent);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  };

  /* ══════════════════════════════════════════════
     CHARGEMENT DES DONNÉES
     ══════════════════════════════════════════════ */
  useEffect(() => {
    const loadDashboard = async () => {
      if (!currentUser) return;
      setLoading(true);

      try {
        /* ── Mettre à jour le streak dès l'arrivée sur le dashboard ── */
        await mettreAJourStreak(currentUser.uid);

        /* ── Charger toutes les données en parallèle ── */
        const [
          progressData,
          discProgress,
          temporal,
          history,
          quizUnifies,           // ★ FIX avril 2026 — liste unifiée Classic + Avancé
          progGlobale,           // ★ Phase 14
        ] = await Promise.all([
          getStudentProgress(currentUser.uid),
          getDisciplineProgress(currentUser.uid),
          getProgressionTemporelle(currentUser.uid, 20),
          getQuizHistory(currentUser.uid, 10),
          // ★ FIX — Source unique pour les quiz disponibles : agrège
          //   Classic (collection `quizzes`) + Avancé (collection `quizzes_v2`),
          //   inclut les quiz rattachés à une séance d'un cahier partagé,
          //   et trie par createdAt desc (le dernier Quiz IA en tête).
          getQuizzesAccessiblesEleve(
            currentUser.uid,
            currentUser?.isPremium ?? false,
          ).catch(() => [] as QuizUnifie[]),
          getProgressionGlobale(currentUser.uid),  // ★ Phase 14
        ]);

        setProgress(progressData);
        setDisciplineProgress(discProgress);
        setChartData(temporal);
        setRecentResults(history);
        setAvailableQuizUnifies(quizUnifies);      // ★ FIX avril 2026
        setProgressionGlobale(progGlobale);        // ★ Phase 14

        /* ── Calculer les badges (Phase 14 enrichi) ── */
        const badgesList = calculateBadges(progressData, discProgress, progGlobale);
        setBadges(badgesList);

        /* ── Travaux à faire + Cahiers (groupes de l'élève) ── */
        const mesGroupes = await getGroupesEleve(currentUser.uid);
        const groupeIds = mesGroupes.map(g => g.id);
        // Mémorise la liste complète des groupes-classes de l'élève
        // pour alimenter le sélecteur "Classe" (même pour les groupes
        // qui n'ont encore aucun travail).
        setMesGroupesIds(mesGroupes.map(g => ({ id: g.id, nom: g.nom })));
        const [travauxData, cahiersListe] = await Promise.all([
          // ★ Inclut les travaux des 30 derniers jours pour que l'élève
          //   puisse encore consulter les exercices à domicile récemment
          //   échus (notamment ceux auto-créés depuis une séance) et voir
          //   leur statut "corrigé".
          getTravauxForEleve(groupeIds, { lookbackDays: 30 }),
          getCahiersPartagesForEleve(groupeIds).catch(() => []),
        ]);
        setCahiers(cahiersListe);
        setTravaux(travauxData.map(t => ({
          id: t.id,
          titre: t.titre,
          description: t.description,
          dateEcheance: t.dateEcheance instanceof Date ? t.dateEcheance : new Date(t.dateEcheance),
          heureEcheance: t.heureEcheance,
          groupeId: t.groupeId,
          groupeNom: t.groupeNom,
          matiere: t.matiere,
          rubriqueId: t.rubriqueId,
          rubriqueNom: t.rubriqueNom,
          corrige: t.corrige,
          seanceId: t.seanceId,
          profNom: t.profNom,
        })));
      } catch (error) {
        console.error('Erreur chargement dashboard :', error);
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, [currentUser]);

  /* ══════════════════════════════════════════════
     RENDU : CHARGEMENT
     ══════════════════════════════════════════════ */
  if (loading) {
    return (
      <div className="sd-loading">
        <div className="admin-spinner" />
        <p>Chargement de votre tableau de bord...</p>
      </div>
    );
  }

  /* ── Raccourcis ── */
  const badgesObtenus = badges.filter((b) => b.obtenu);
  const badgesTotal = badges.length;
  const displayName = currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Élève';

  /* ── Filtrage des badges par catégorie ── */
  const badgesFiltres = badgeFilter === 'all'
    ? badges
    : badges.filter((b) => b.categorie === badgeFilter);

  /* ══════════════════════════════════════════════
     RENDU PRINCIPAL
     ══════════════════════════════════════════════ */
  return (
    <div className="student-dashboard">

      {/* ══════════════════════════════════════════════
          EN-TÊTE DE BIENVENUE
          ══════════════════════════════════════════════ */}
      <div className="sd-welcome">
        <div className="sd-welcome-text">
          <h1>Bonjour {displayName}</h1>
          <p className="sd-date">
            {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <p>
            {progress && progress.totalQuizPasses > 0
              ? `Vous avez passé ${progress.totalQuizPasses} quiz avec une moyenne de ${progress.moyenneGenerale}%. Continuez !`
              : 'Commencez par consulter une ressource ou passer un quiz !'}
          </p>
        </div>
        <div className="sd-welcome-badges-row">
          {currentUser?.isPremium && (
            <span className="sd-premium-badge"><Star size={14} /> Premium</span>
          )}
          {/* ★ Phase 14 : Streak affiché dans l'en-tête */}
          {progressionGlobale && progressionGlobale.streakActuel > 0 && (
            <span className="sd-streak-badge">
              {progressionGlobale.streakActuel} jour{progressionGlobale.streakActuel > 1 ? 's' : ''} de suite
            </span>
          )}
        </div>
      </div>

      {/* ★ Phase 67 — carte « Évaluation surveillée » (rien si aucune) */}
      <CarteEvaluationEnCours uid={currentUser?.uid} />

      {/* Sans classe, la première chose à faire est d'en rejoindre une */}
      {mesGroupesIds.length === 0 && (
        <section className="sd-chart-card"><RejoindreGroupe /></section>
      )}

      {/* ══════════════════════════════════════════════
          À LA UNE : dernier cahier mis à jour + prochain travail
          ══════════════════════════════════════════════ */}
      {(() => {
        const cahier = cahiers[0]; // liste triée par date de mise à jour
        const debutJour = new Date(); debutJour.setHours(0, 0, 0, 0);
        const prochain = travaux
          .filter(t => !t.corrige && t.dateEcheance >= debutJour)
          .sort((a, b) => a.dateEcheance.getTime() - b.dateEcheance.getTime())[0];
        if (!cahier && !prochain) return null;
        return (
          <div className="sd-une">
            {cahier && (
              <section
                className={`sd-une__cahier${couleurCahier(cahier.couleur) === '#1e2470' ? ' sd-une__cahier--indigo' : ''}`}
                style={{ '--c-tranche': couleurCahier(cahier.couleur) } as React.CSSProperties}
                aria-label="Dernier cahier mis à jour"
              >
                <div className="sd-une__page">
                  <p>Dernière mise à jour{cahier.updatedAt?.toDate ? `, ${cahier.updatedAt.toDate().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : ''}</p>
                  <h2 className="ecriture-cursive">{cahier.matiere}</h2>
                  <Link to={`/eleve/cahiers/${cahier.id}`} className="sd-btn sd-btn-primary">Ouvrir le cahier</Link>
                </div>
              </section>
            )}
            {prochain && (
              <a href="#mes-travaux" className="sd-une__travail"
                onClick={e => { e.preventDefault(); document.getElementById('mes-travaux')?.scrollIntoView({ behavior: 'smooth' }); }}>
                <span>
                  <strong>{prochain.titre.replace(/^\s*(🏠|📋)\s*/u, '')}</strong>
                  À rendre {prochain.dateEcheance.toDateString() === new Date().toDateString()
                    ? "aujourd'hui"
                    : prochain.dateEcheance.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                  {prochain.matiere ? `, ${prochain.matiere}` : ''}
                </span>
                <strong>Voir</strong>
              </a>
            )}
          </div>
        );
      })()}

      <div className="sd-colonnes">
      {/* ══════════════════════════════════════════════
          CAHIER DE TEXTES (Phase 22 — accès élève)
          Un liseré par cahier : l'avancée de l'année dans cette matière.
          ══════════════════════════════════════════════ */}
      <section className="sd-chart-card">
        <h2 className="sd-section-title">Mes cahiers</h2>
        {cahiers.length > 0 ? (
          <ul className="sd-cahiers">
            {cahiers.map(c => {
              const faites = c.nombreSeancesRealise ?? 0;
              const prevues = c.nombreSeancesPrevu ?? 0;
              const pct = prevues > 0 ? Math.min(100, Math.round((faites / prevues) * 100)) : 0;
              return (
                <li key={c.id}>
                  <Link to={`/eleve/cahiers/${c.id}`}>
                    <span className="sd-cahiers__ligne">
                      <strong>{c.matiere}</strong>
                      <span>{faites > 0 && prevues > 0 ? `${faites} séances sur ${prevues}` : c.classe}</span>
                    </span>
                    {faites > 0 && prevues > 0 && (
                      <span className="sd-lisere" aria-hidden="true">
                        <span style={{ width: `${pct}%`, backgroundColor: couleurCahier(c.couleur) }} />
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="sd-aide">
            Aucun cahier partagé pour le moment. Vos professeurs pourront en partager avec vos groupes.
          </p>
        )}
        <button
          className="sd-btn sd-btn-contour"
          onClick={() => navigate('/eleve/cahiers')}
        >
          Accéder aux cahiers de textes
        </button>
      </section>

      {/* ══════════════════════════════════════════════
          TRAVAUX DE MA CLASSE (onglet Travaux de la classe)
          ══════════════════════════════════════════════ */}
      <section className="sd-chart-card" id="mes-travaux">
        <h2 className="sd-section-title">Travaux de ma classe</h2>

        {(() => {
          // ── Une seule liste, filtrable par type ─────────────
          //   • domicile : travail rattaché à une séance (seanceId renseigné)
          //   • autres   : travail assigné manuellement (sans séance)
          const travauxDomicile = travaux.filter(t => !!t.seanceId);
          const travauxAutres = travaux.filter(t => !t.seanceId);
          // Liste de l'onglet actif, restreinte par le filtre Classe.
          // Le filtre Classe est appliqué AVANT la construction des
          // listes de filtres dérivés (rubriques) pour qu'elles ne
          // mélangent pas les rubriques d'autres classes.
          const activeBrut =
            travauxTab === 'domicile' ? travauxDomicile
              : travauxTab === 'autres' ? travauxAutres
              : travaux;
          const active = filtreTravailGroupe === 'tous'
            ? activeBrut
            : activeBrut.filter(t => t.groupeId === filtreTravailGroupe);

          // Filtres appliqués à la liste active (groupe déjà filtré)
          const travauxFiltres = active.filter(t => {
            if (filtreTravailRubrique !== 'tous') {
              if (filtreTravailRubrique === '__sans_rubrique__') {
                if (t.rubriqueId) return false;
              } else if (t.rubriqueId !== filtreTravailRubrique) {
                return false;
              }
            }
            if (filtreTravailEcheance !== 'tous') {
              const now = new Date();
              const echeance = t.dateEcheance;
              if (filtreTravailEcheance === 'aujourdhui') {
                if (echeance.toDateString() !== now.toDateString()) return false;
              } else if (filtreTravailEcheance === 'semaine') {
                const dans7j = new Date(now); dans7j.setDate(dans7j.getDate() + 7);
                if (echeance > dans7j) return false;
              } else if (filtreTravailEcheance === 'mois') {
                const dans30j = new Date(now); dans30j.setDate(dans30j.getDate() + 30);
                if (echeance > dans30j) return false;
              }
            }
            return true;
          });

          // Rubriques disponibles dans la liste active (pour le filtre)
          const rubriquesUniques = new Map<string, string>();
          active.forEach(t => { if (t.rubriqueId && t.rubriqueNom) rubriquesUniques.set(t.rubriqueId, t.rubriqueNom); });

          // Classes (groupes) disponibles dans le sélecteur "Classe".
          // On part de TOUS les groupes-classes de l'élève (même ceux
          // qui n'ont pas encore de travail), puis on enrichit avec les
          // noms éventuellement plus à jour remontés dans les travaux.
          // Objectif : l'élève voit bien toutes ses classes, et peut
          // constater explicitement qu'une classe n'a aucun travail.
          const groupesUniques = new Map<string, string>();
          mesGroupesIds.forEach(g => groupesUniques.set(g.id, g.nom));
          travaux.forEach(t => { if (t.groupeId) groupesUniques.set(t.groupeId, t.groupeNom || groupesUniques.get(t.groupeId) || t.groupeId); });

          const renderEmpty = () => (
            <p className="sd-aide">
              {active.length === 0
                ? (travauxTab === 'domicile'
                    ? <>Aucun exercice à domicile pour le moment. Votre professeur peut en ajouter depuis l&apos;&laquo;&nbsp;Exercice à domicile&nbsp;&raquo; d&apos;une séance du cahier de textes.</>
                    : travauxTab === 'autres'
                      ? <>Aucun travail assigné pour le moment. Votre professeur peut en ajouter dans l&apos;onglet «&nbsp;Travaux&nbsp;» de la classe.</>
                      : <>Aucun travail pour le moment. Les exercices à domicile et les travaux assignés par votre professeur apparaîtront ici.</>)
                : 'Aucun travail ne correspond aux filtres.'}
            </p>
          );

          const now = new Date();
          const nowTime = now.getTime();

          return (
            <>
              {/* ── ★ 06/12/2026 — Type de travail : simple FILTRE d'une liste
                  unique (Tous par défaut), avec le nombre de travaux par type ── */}
              <div
                role="radiogroup"
                aria-label="Type de travail"
                className="sd-travaux-types"
              >
                {([
                  { id: 'tous', libelle: 'Tous', nb: travaux.length },
                  { id: 'domicile', libelle: 'À domicile', nb: travauxDomicile.length },
                  { id: 'autres', libelle: 'Assignés', nb: travauxAutres.length },
                ] as const).map((o) => {
                  const actif = travauxTab === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={actif}
                      onClick={() => { setTravauxTab(o.id); setTravauxTousVisibles(false); }}
                      className={actif ? 'actif' : ''}
                    >
                      {o.libelle}
                      <span>{o.nb}</span>
                    </button>
                  );
                })}
              </div>

              {/* Phase 31 — Filtres travaux côté élève.
                  Le filtre "Classe" est visible dès que l'élève est
                  inscrit dans 2 groupes-classes ou plus (même si
                  l'onglet actif est vide), pour qu'il puisse revenir
                  vers la classe qui a effectivement des travaux. */}
              {(active.length > 0 || groupesUniques.size > 1) && (
                <div className="sd-travaux-filtres">
                  {groupesUniques.size > 1 && (
                    <select
                      value={filtreTravailGroupe}
                      onChange={(e) => setFiltreTravailGroupe(e.target.value)}
                      title="Filtrer par classe"
                    >
                      <option value="tous">Toutes les classes</option>
                      {[...groupesUniques.entries()].map(([id, nom]) => (
                        <option key={id} value={id}>{nom}</option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label="Filtrer par échéance"
                    value={filtreTravailEcheance}
                    onChange={(e) => setFiltreTravailEcheance(e.target.value as any)}
                  >
                    <option value="tous">Toutes échéances</option>
                    <option value="aujourdhui">Aujourd&apos;hui</option>
                    <option value="semaine">Cette semaine</option>
                    <option value="mois">Ce mois</option>
                  </select>
                  {rubriquesUniques.size > 0 && (
                    <select
                      aria-label="Filtrer par rubrique"
                      value={filtreTravailRubrique}
                      onChange={(e) => setFiltreTravailRubrique(e.target.value)}
                    >
                      <option value="tous">Toutes rubriques</option>
                      {[...rubriquesUniques.entries()].map(([id, nom]) => (
                        <option key={id} value={id}>{nom}</option>
                      ))}
                      <option value="__sans_rubrique__">Sans rubrique</option>
                    </select>
                  )}
                  {(filtreTravailEcheance !== 'tous' || filtreTravailRubrique !== 'tous' || filtreTravailGroupe !== 'tous') && (
                    <button
                      type="button"
                      className="sd-btn sd-btn-contour"
                      onClick={() => { setFiltreTravailEcheance('tous'); setFiltreTravailRubrique('tous'); setFiltreTravailGroupe('tous'); }}
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>
              )}

              {travauxFiltres.length === 0 ? renderEmpty() : (
                <div className="sd-travaux-liste">
                  {(travauxTousVisibles ? travauxFiltres : travauxFiltres.slice(0, 12)).map((t) => {
                    const echuNonCorrige = !t.corrige && t.dateEcheance.getTime() < nowTime;
                    // Certains titres enregistrés commencent par une icône : on ne garde que le texte.
                    const titreAffiche = t.titre.replace(/^\s*(🏠|📋)\s*/u, '');
                    return (
                      <div
                        key={t.id}
                        className={`sd-travaux-item${t.corrige ? ' sd-travaux-item--fait' : echuNonCorrige ? ' sd-travaux-item--retard' : ''}`}
                      >
                        <div className="sd-travaux-item__tete">
                          <strong>{titreAffiche}</strong>
                          {t.corrige && <span className="sd-travaux-etat sd-travaux-etat--fait">Fait et corrigé</span>}
                          {echuNonCorrige && <span className="sd-travaux-etat">Échéance passée</span>}
                        </div>
                        {t.description && (
                          <div
                            className="sd-travaux-desc sd-travaux-desc--html"
                            dangerouslySetInnerHTML={{ __html: htmlRiche(t.description) }}
                          />
                        )}
                        <span className="sd-travaux-item__meta">
                          <strong>Pour le {t.dateEcheance.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                          {t.heureEcheance && `, ${t.heureEcheance}`}</strong>
                          {[t.seanceId ? 'Exercice à domicile' : 'Travail assigné', t.matiere, t.rubriqueNom, t.groupeNom, t.profNom].filter(Boolean).join(', ')}
                        </span>
                      </div>
                    );
                  })}
                  {travauxFiltres.length > 12 && (
                    <button
                      type="button"
                      onClick={() => setTravauxTousVisibles((v) => !v)}
                      className="sd-btn sd-btn-contour"
                    >
                      {travauxTousVisibles ? 'Afficher moins' : `Afficher tout (${travauxFiltres.length})`}
                    </button>
                  )}
                </div>
              )}
            </>
          );
        })()}
      </section>

      </div>

      {/* ══════════════════════════════════════════════
          MES NOTES
          ══════════════════════════════════════════════ */}
      {currentUser?.uid && (
        <section className="sd-chart-card">
          <h2 className="sd-section-title">Mes notes</h2>
          <FeuillesNotesView eleveIds={[currentUser.uid]} showGroupeNom={true} filterForEleves={true} listLayout="grid"
            nomsEleves={{ [currentUser.uid]: currentUser.displayName || 'Moi' }} />
        </section>
      )}

      <div className="sd-colonnes sd-colonnes--trois">
      {/* ══════════════════════════════════════════════
          COURS EN LIGNE (Phase 24) — Non-premium : accès + CTA formules
          Premium : matières formule + classes + lien Choisir mes cours
          ══════════════════════════════════════════════ */}
      <section className="sd-chart-card">
        <h2 className="sd-section-title">Cours en ligne</h2>
        <p className="sd-aide">
          Des cours complets du programme sénégalais, accessibles partout.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <button
            className="sd-btn sd-btn-primary"
            onClick={() => navigate('/cours')}
          >
            Accéder aux cours
          </button>
          {currentUser?.isPremium && estFormuleALaCarte(currentUser.subscriptionPlan) && (
            <button
              className="sd-btn sd-btn-contour"
              onClick={() => navigate('/premium/mes-cours')}
            >
              Choisir mes cours
            </button>
          )}
        </div>
        {!currentUser?.isPremium && (
          <div className="sd-premium-appel">
            <strong>Passer Premium</strong>
            <p>
              Accédez aux cours et aux quiz Premium, à la carte ou en illimité.
            </p>
            <button
              className="sd-btn sd-btn-primary"
              onClick={() => navigate('/premium')}
            >
              Découvrir les formules
            </button>
          </div>
        )}
      </section>

      {/* ══════════════════════════════════════════════
          MES GROUPES-CLASSES (Phase 11)
          ══════════════════════════════════════════════ */}
      {mesGroupesIds.length > 0 && (
      <section className="sd-chart-card">
        <RejoindreGroupe />
      </section>
      )}

      {/* ══════════════════════════════════════════════
          CODE PARENT
          ══════════════════════════════════════════════ */}
      <section className="sd-chart-card">
        <h2 className="sd-section-title">Code parent</h2>
        <p className="sd-aide">
          Partagez ce code avec vos parents pour qu'ils puissent suivre votre progression.
        </p>
        {!codeParent ? (
          <button
            className="sd-btn sd-btn-primary"
            onClick={handleGenererCode}
            disabled={codeLoading}
          >
            {codeLoading ? (
              <><span className="admin-spinner" style={{ width: '16px', height: '16px' }} /> Génération...</>
            ) : (
              <>Générer mon code</>
            )}
          </button>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <span className="sd-code">
              {codeParent}
            </span>
            <button
              className="sd-btn sd-btn-contour"
              onClick={handleCopierCode}
            >
              {codeCopied ? 'Copié' : 'Copier'}
            </button>
          </div>
        )}
      </section>

      </div>

      {/* ══════════════════════════════════════════════
          CARTES STATISTIQUES (enrichies Phase 14)
          ══════════════════════════════════════════════ */}
      <div className="sd-stats-grid">
        {/* Quiz passés */}
        <div className="sd-stat-card">
          <div className="sd-stat-content">
            <span className="sd-stat-value">{progress?.totalQuizPasses || 0}</span>
            <span className="sd-stat-label">Quiz passés</span>
          </div>
        </div>

        {/* Moyenne générale */}
        <div className="sd-stat-card">
          <div className="sd-stat-content">
            <span className="sd-stat-value" style={{ color: getScoreColor(progress?.moyenneGenerale || 0) }}>
              {progress?.moyenneGenerale || 0}%
            </span>
            <span className="sd-stat-label">Moyenne générale</span>
          </div>
        </div>

        {/* ★ Phase 14 : Ressources consultées */}
        <div className="sd-stat-card">
          <div className="sd-stat-content">
            <span className="sd-stat-value">{progressionGlobale?.totalRessourcesVues || 0}</span>
            <span className="sd-stat-label">Ressources vues</span>
          </div>
        </div>

        {/* ★ Phase 14 : Streak de connexion */}
        <div className="sd-stat-card">
          <div className="sd-stat-content">
            <span className="sd-stat-value">
              {progressionGlobale?.streakActuel || 0}
            </span>
            <span className="sd-stat-label">Jours consécutifs</span>
          </div>
        </div>

        {/* Meilleur score */}
        <div className="sd-stat-card">
          <div className="sd-stat-content">
            <span className="sd-stat-value">{progress?.meilleurScore || 0}%</span>
            <span className="sd-stat-label">Meilleur score</span>
          </div>
        </div>

        {/* ★ Phase 14 : Disciplines complétées */}
        <div className="sd-stat-card">
          <div className="sd-stat-content">
            <span className="sd-stat-value">
              {progressionGlobale?.disciplinesCompletees || 0}/{progressionGlobale?.disciplinesCommencees || 0}
            </span>
            <span className="sd-stat-label">Disciplines complétées</span>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════
          ONGLETS (ajout de "Progression")
          ══════════════════════════════════════════════ */}
      <div className="sd-tabs">
        <button
          className={`sd-tab ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          Vue d'ensemble
        </button>

        {/* ★ Phase 14 : Nouvel onglet Progression */}
        <button
          className={`sd-tab ${activeTab === 'progression' ? 'active' : ''}`}
          onClick={() => setActiveTab('progression')}
        >
          Progression
        </button>

        <button
          className={`sd-tab ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          Historique
        </button>
        <button
          className={`sd-tab ${activeTab === 'badges' ? 'active' : ''}`}
          onClick={() => setActiveTab('badges')}
        >
          Badges ({badgesObtenus.length}/{badgesTotal})
        </button>
      </div>

      {/* ══════════════════════════════════════════════
          CONTENU PAR ONGLET
          ══════════════════════════════════════════════ */}

      {/* ────────────────────────────────────────────
          Onglet : Vue d'ensemble (Phase 7 conservé)
          ──────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="sd-overview">

          {/* Graphique d'évolution */}
          {chartData.length > 1 && (
            <div className="sd-chart-card">
              <h3 className="sd-section-title">
                <TrendingUp size={18} /> Évolution de vos scores
              </h3>
              <div className="sd-chart-container">
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#6b7280' }} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#6b7280' }} tickLine={false} unit="%" />
                    <Tooltip
                      formatter={(value: number) => [`${value}%`, 'Score']}
                      labelFormatter={(label: string) => `Date : ${label}`}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 4px 6px rgba(0,0,0,0.07)' }}
                    />
                    <Line type="monotone" dataKey="score" stroke="#3c45a3" strokeWidth={2.5}
                      dot={{ r: 4, fill: '#3c45a3', stroke: '#fff', strokeWidth: 2 }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Progression par discipline (barres recharts) */}
          {disciplineProgress.length > 0 && (
            <div className="sd-chart-card">
              <h3 className="sd-section-title">
                <BarChart3 size={18} /> Moyennes par discipline
              </h3>
              <div className="sd-chart-container">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={disciplineProgress} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 12, fill: '#6b7280' }} unit="%" />
                    <YAxis type="category" dataKey="disciplineNom" width={120} tick={{ fontSize: 12, fill: '#374151' }} />
                    <Tooltip
                      formatter={(value: number) => [`${value}%`, 'Moyenne']}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 4px 6px rgba(0,0,0,0.07)' }}
                    />
                    <Bar dataKey="moyenne" radius={[0, 6, 6, 0]} barSize={24}>
                      {disciplineProgress.map((entry, index) => (
                        <Cell key={index} fill={getScoreColor(entry.moyenne)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════
              Quiz disponibles — liste UNIFIÉE
              ──────────────────────────────────────────────
              ★ FIX avril 2026 — Le rendu se base désormais sur
              `availableQuizUnifies` (QuizUnifie[]) qui combine :
                - Quiz Classic (collection `quizzes`)
                - Quiz Avancé (collection `quizzes_v2`)
                - Quiz rattachés à une séance d'un cahier partagé
                  (cas typique des Quiz IA générés depuis l'onglet
                  « Quiz » du Cahier de textes).
              La liste est triée par createdAt décroissant : un Quiz
              IA fraîchement généré apparaît donc en tête, et le
              plafond a été relevé de 6 → 12 pour éviter de masquer
              les quiz récents.
              ══════════════════════════════════════════════ */}
          {availableQuizUnifies.length > 0 && (
            <div className="sd-chart-card">
              <h3 className="sd-section-title"><Play size={18} /> Quiz disponibles</h3>
              <div className="sd-quiz-grid">
                {availableQuizUnifies.slice(0, 12).map((quiz) => {
                  // Détermine si l'élève peut lancer le quiz (Premium / non-premium)
                  const isLocked = quiz.isPremium && !currentUser?.isPremium;
                  // Route player adaptée à la nature du quiz
                  const route = quiz.nature === 'classic'
                    ? `/quiz/${quiz.id}`
                    : `/quiz-avance/${quiz.id}`;
                  return (
                    <div
                      key={`${quiz.nature}-${quiz.id}`}
                      className={`sd-quiz-card ${isLocked ? 'locked' : ''}`}
                      onClick={() => !isLocked && navigate(route)}
                    >
                      {/* Badge Avancé (uniquement pour les quiz multi-types) */}
                      {quiz.nature === 'avance' && (
                        <span className="sd-quiz-badge-avance">
                          <Star size={10} /> Quiz avancé
                        </span>
                      )}
                      {/* ★ Badge Séance — visibilité du rattachement Cahier de textes */}
                      {quiz.origine === 'seance' && (
                        <span
                          className="sd-quiz-badge-avance"
                          title="Quiz rattaché à une séance de votre cahier de textes"
                        >
                          <BookMarked size={10} /> Séance
                        </span>
                      )}
                      {/* Badge Premium */}
                      {quiz.isPremium && (
                        <span className="sd-quiz-badge-premium">
                          {isLocked ? <Lock size={10} /> : <Star size={10} />} Premium
                        </span>
                      )}
                      <h4 className="sd-quiz-title">{quiz.titre}</h4>
                      <div className="sd-quiz-meta">
                        <span>
                          <BookOpen size={12} /> {quiz.nombreQuestions} questions
                        </span>
                        <span>
                          <Clock size={12} /> {quiz.duree} min
                        </span>
                      </div>
                      {!isLocked && (
                        <button className="sd-quiz-play-btn">
                          <Play size={14} /> Commencer
                        </button>
                      )}
                      {isLocked && (
                        <button
                          className="sd-quiz-unlock-btn"
                          onClick={(e) => { e.stopPropagation(); navigate('/premium'); }}
                        >
                          <Lock size={14} /> Débloquer
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* Lien vers la page complète si la liste a été tronquée */}
              {availableQuizUnifies.length > 12 && (
                <div style={{ textAlign: 'center', marginTop: '0.75rem' }}>
                  <button
                    className="sd-btn sd-btn-secondary"
                    onClick={() => navigate('/quiz-gratuits')}
                  >
                    Voir tous les quiz ({availableQuizUnifies.length}) →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Aucune donnée — propose le 1er quiz disponible (toutes natures confondues) */}
          {progress && progress.totalQuizPasses === 0 && (!progressionGlobale || progressionGlobale.totalRessourcesVues === 0) && (
            <div className="sd-empty-state">
              <Target size={48} />
              <h3>Commencez votre parcours !</h3>
              <p>Consultez une ressource ou passez un quiz pour voir votre progression.</p>
              {availableQuizUnifies.length > 0 && (() => {
                // ★ FIX avril 2026 — Premier quiz de la liste unifiée
                //   (le plus récent, IA inclus). On choisit la route player
                //   selon la nature du quiz.
                const first = availableQuizUnifies[0];
                const route = first.nature === 'classic'
                  ? `/quiz/${first.id}`
                  : `/quiz-avance/${first.id}`;
                return (
                  <button
                    className="sd-btn sd-btn-primary"
                    onClick={() => navigate(route)}
                  >
                    <Play size={18} /> Passer un quiz
                  </button>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────
          ★ Onglet : Progression (NOUVEAU Phase 14)
          ──────────────────────────────────────────── */}
      {activeTab === 'progression' && (
        <div className="sd-progression">

          {/* ── Résumé global ── */}
          <div className="sd-chart-card sd-prog-summary">
            <h3 className="sd-section-title">
              <TrendingUp size={18} /> Avancement global
            </h3>

            {/* Barre de progression globale */}
            <ProgressBar
              pourcentage={progressionGlobale?.pourcentageMoyen || 0}
              label="Progression moyenne"
              size="lg"
              showCheck
            />

            {/* Stats en ligne */}
            <div className="sd-prog-stats-row">
              <div className="sd-prog-stat-item">
                <span className="sd-prog-stat-number">{progressionGlobale?.totalRessourcesVues || 0}</span>
                <span className="sd-prog-stat-text">Ressources consultées</span>
              </div>
              <div className="sd-prog-stat-item">
                <span className="sd-prog-stat-number">{progressionGlobale?.totalQuizReussis || 0}</span>
                <span className="sd-prog-stat-text">Quiz réussis</span>
              </div>
              <div className="sd-prog-stat-item">
                <span className="sd-prog-stat-number">{progressionGlobale?.disciplinesCommencees || 0}</span>
                <span className="sd-prog-stat-text">Disciplines</span>
              </div>
              <div className="sd-prog-stat-item">
                <span className="sd-prog-stat-number">
                  {progressionGlobale?.streakActuel || 0}
                </span>
                <span className="sd-prog-stat-text">Jours de suite (record : {progressionGlobale?.meilleurStreak || 0})</span>
              </div>
            </div>
          </div>

          {/* ── Progression par discipline avec ProgressBar ── */}
          {progressionGlobale && progressionGlobale.parDiscipline.length > 0 ? (
            <div className="sd-chart-card">
              <h3 className="sd-section-title">
                <BarChart3 size={18} /> Par discipline
              </h3>

              <div className="sd-prog-disciplines">
                {progressionGlobale.parDiscipline.map((prog) => (
                  <div key={prog.disciplineId} className="sd-prog-disc-card">
                    {/* En-tête de la discipline */}
                    <div className="sd-prog-disc-header">
                      <span className="sd-prog-disc-name">{prog.disciplineNom}</span>
                      {prog.pourcentage >= 100 && <span className="sd-prog-complete-tag">Complété</span>}
                    </div>

                    {/* Barre de progression */}
                    <ProgressBar
                      pourcentage={prog.pourcentage}
                      size="md"
                      showPercent
                    />

                    {/* Détails */}
                    <div className="sd-prog-disc-details">
                      <span>
                        <Eye size={12} /> {prog.ressourcesVues.length}/{Math.max(prog.totalRessources, prog.ressourcesVues.length)} ressources
                      </span>
                      <span>
                        <CheckCircle size={12} /> {prog.quizReussis.length}/{Math.max(prog.totalQuiz, prog.quizReussis.length)} quiz réussis
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="sd-empty-state">
              <Eye size={48} />
              <h3>Aucune progression enregistrée</h3>
              <p>Consultez des ressources ou passez des quiz pour voir votre avancement ici.</p>
            </div>
          )}

          {/* ── Cartes disciplines existantes (quiz) ── */}
          {disciplineProgress.length > 0 && (
            <div className="sd-chart-card">
              <h3 className="sd-section-title">
                <Target size={18} /> Performance quiz par discipline
              </h3>
              <div className="sd-disc-list">
                {disciplineProgress.map((disc) => (
                  <div key={disc.disciplineId} className="sd-disc-card">
                    <div className="sd-disc-header">
                      <span className="sd-disc-name">{disc.disciplineNom}</span>
                      <span className="sd-disc-tendance">
                        {disc.tendance === 'up' && <TrendingUp size={16} className="tendance-up" />}
                        {disc.tendance === 'down' && <TrendingDown size={16} className="tendance-down" />}
                        {disc.tendance === 'stable' && <Minus size={16} className="tendance-stable" />}
                      </span>
                    </div>
                    <div className="sd-disc-stats">
                      <div className="sd-disc-stat">
                        <span className="sd-disc-stat-value" style={{ color: getScoreColor(disc.moyenne) }}>
                          {disc.moyenne}%
                        </span>
                        <span className="sd-disc-stat-label">Moyenne</span>
                      </div>
                      <div className="sd-disc-stat">
                        <span className="sd-disc-stat-value">{disc.nombreQuiz}</span>
                        <span className="sd-disc-stat-label">Quiz</span>
                      </div>
                      <div className="sd-disc-stat">
                        <span className="sd-disc-stat-value">{disc.meilleurScore}%</span>
                        <span className="sd-disc-stat-label">Meilleur</span>
                      </div>
                      <div className="sd-disc-stat">
                        <span className="sd-disc-stat-value">{disc.quizReussis}/{disc.nombreQuiz}</span>
                        <span className="sd-disc-stat-label">Réussis</span>
                      </div>
                    </div>
                    <div className="sd-disc-bar">
                      <div className="sd-disc-bar-fill"
                        style={{ width: `${disc.moyenne}%`, background: getScoreColor(disc.moyenne) }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────
          Onglet : Historique (Phase 7 — inchangé)
          ──────────────────────────────────────────── */}
      {activeTab === 'history' && (
        <div className="sd-history">
          {recentResults.length === 0 ? (
            <div className="sd-empty-state">
              <Calendar size={48} />
              <h3>Aucun quiz passé</h3>
              <p>Votre historique apparaîtra ici après avoir passé des quiz.</p>
            </div>
          ) : (
            <div className="sd-history-list">
              {recentResults.map((result) => {
                const date = result.datePassage?.toDate
                  ? result.datePassage.toDate()
                  : new Date(result.datePassage);

                return (
                  <div key={result.id} className={`sd-history-item ${result.reussi ? 'success' : 'fail'}`}>
                    <div className={`sd-history-icon ${result.reussi ? 'success' : 'fail'}`}>
                      {result.reussi ? <CheckCircle size={20} /> : <XCircle size={20} />}
                    </div>
                    <div className="sd-history-content">
                      <div className="sd-history-top">
                        <span className="sd-history-title">{result.quizTitre}</span>
                        <span className="sd-history-discipline">{result.disciplineNom}</span>
                      </div>
                      <div className="sd-history-meta">
                        <span>
                          <Calendar size={12} />
                          {date.toLocaleDateString('fr-SN', { day: '2-digit', month: 'long', year: 'numeric' })}
                        </span>
                        <span><Clock size={12} /> {formatTemps(result.tempsEcoule)}</span>
                        <span><CheckCircle size={12} /> {result.bonnesReponses}/{result.nombreQuestions}</span>
                      </div>
                    </div>
                    <div className="sd-history-score" style={{ color: getScoreColor(result.pourcentage) }}>
                      <span className="sd-history-score-value">{result.pourcentage}%</span>
                      <span className="sd-history-score-label">{getScoreLabel(result.pourcentage)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────
          ★ Onglet : Badges (ENRICHI Phase 14)
          ──────────────────────────────────────────── */}
      {activeTab === 'badges' && (
        <div className="sd-badges">

          {/* Résumé badges */}
          <div className="sd-badges-summary">
            <div className="sd-badges-circle">
              <span className="sd-badges-count">{badgesObtenus.length}</span>
              <span className="sd-badges-total">/ {badgesTotal}</span>
            </div>
            <p>badges obtenus</p>
            <div className="sd-badges-progress">
              <div className="sd-badges-progress-fill"
                style={{ width: `${(badgesObtenus.length / badgesTotal) * 100}%` }}
              />
            </div>
          </div>

          {/* ★ Phase 14 : Filtres par catégorie */}
          <div className="sd-badges-filters">
            {([
              { key: 'all', label: 'Tous' },
              { key: 'ressources', label: 'Ressources' },
              { key: 'quiz', label: 'Quiz' },
              { key: 'performance', label: 'Performance' },
              { key: 'discipline', label: 'Disciplines' },
              { key: 'streak', label: 'Assiduité' },
            ] as { key: BadgeFilter; label: string }[]).map((f) => (
              <button
                key={f.key}
                className={`sd-badge-filter-btn ${badgeFilter === f.key ? 'active' : ''}`}
                onClick={() => setBadgeFilter(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Grille de badges filtrée */}
          <div className="sd-badges-grid">
            {badgesFiltres.map((badge) => (
              <div
                key={badge.id}
                className={`sd-badge-card ${badge.obtenu ? 'obtained' : 'locked'}`}
              >
                <span className="sd-badge-icon">{badge.icone}</span>
                <h4 className="sd-badge-name">{badge.nom.replace(/\s*\p{Extended_Pictographic}\uFE0F?\s*$/u, '')}</h4>
                <p className="sd-badge-description">{badge.description}</p>
                <span className="sd-badge-condition">{badge.condition}</span>
                {badge.obtenu && (
                  <span className="sd-badge-obtained-tag">Obtenu</span>
                )}
                {/* ★ Phase 14 : Catégorie affichée */}
                <span className="sd-badge-category">{badge.categorie}</span>
              </div>
            ))}
          </div>

          {badgesFiltres.length === 0 && (
            <div className="sd-empty-state" style={{ marginTop: '1rem' }}>
              <Filter size={36} />
              <h3>Aucun badge dans cette catégorie</h3>
              <p>Essayez un autre filtre.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default StudentDashboard;
