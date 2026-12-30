/**
 * ============================================================================
 * APP.TSX - POINT D'ENTRÉE PRINCIPAL PEDACLIC
 * ============================================================================
 * Configuration du routing et structure de l'application.
 * Toutes les routes sont organisées par section :
 *   - Pages publiques (avec Header + Footer)
 *   - Authentification (sans Header/Footer)
 *   - Admin protégé (avec AdminLayout + sidebar)
 *   - Élève / Parent / Professeur
 *   - Premium (page + confirmation PayTech)
 *   - Catch-all 404
 *
 * @author PedaClic Team
 * @version 2.2.0
 */

import React, { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, AdminRoute, ProfRoute, EleveRoute, ProtectedRoute } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { ConfirmProvider } from './contexts/ConfirmContext';

/* ==================== LAYOUT (Header + Footer) ==================== */
import Layout from './components/Layout';

/* ==================== PAGES PUBLIQUES ==================== */
import Home               from './pages/Home';
import DisciplinesPage    from './pages/DisciplinesPage';
import DisciplineDetail   from './pages/DisciplineDetail';
import ResourceView       from './pages/ResourceView';

/* ==================== AUTH (sans Header/Footer) ==================== */
import LoginPage             from './pages/Auth/LoginPage';
import RegisterPage          from './pages/Auth/RegisterPage';
import ForgotPasswordPage    from './pages/Auth/ForgotPasswordPage';
import EmailVerificationPage from './pages/Auth/EmailVerificationPage';

/* ==================== PREMIUM — PayTech (backend sécurisé) ==================== */
import PremiumPage             from './pages/Premium/PremiumPage';
import PremiumCoursChoicePage   from './pages/PremiumCoursChoicePage';
import PremiumConfirmationPage from './pages/PremiumConfirmationPage';

/* ==================== COMPOSANTS ADMIN ==================== */
import AdminLayout    from './components/admin/AdminLayout';
import AdminDashboard from './components/admin/AdminDashboard';
import DisciplineManager from './components/admin/DisciplineManager';
import ChapitreManager   from './components/admin/ChapitreManager';
import ResourceManager   from './components/admin/ResourceManager';
import QuizManager       from './components/admin/QuizManager';
import UserManager       from './components/admin/UserManager';
import ResultsAdmin      from './components/admin/ResultsAdmin';
import SettingsAdmin     from './components/admin/SettingsAdmin';
import NiveauxManager    from './components/admin/NiveauxManager'; // Phase 44
import NiveauxEspacesAdmin from './components/admin/NiveauxEspacesAdmin'; // Phase 80
import EspaceFiche       from './components/admin/EspaceFiche'; // Phase 80
import AnneesScolairesManager from './components/admin/AnneesScolairesManager'; // Phase 45
import TypesSeanceAdmin from './components/admin/TypesSeanceAdmin'; // Phase 66

/* ==================== PAGES QUIZ ==================== */
import QuizEditorPage   from './pages/QuizEditorPage';
import QuizAdvancedList from './pages/QuizAdvancedList';
import QuizPlayerPage   from './pages/QuizPlayerPage';
import QuizListPage     from './pages/QuizListPage';
import QuizGratuitsPage from './pages/QuizGratuitsPage';

/* ==================== COMPOSANTS ÉLÈVE ==================== */
import QuizPlayer       from './components/student/QuizPlayer';
import StudentDashboard from './components/student/StudentDashboard';
import StudentSuivi     from './components/student/StudentSuivi';

/* ==================== COMPOSANTS PROF ==================== */
import ProfDashboard from './components/prof/ProfDashboard';

/* ==================== PHASE 21 — CAHIER DE TEXTES ==================== */
import CahierTextesPage from './pages/CahierTextesPage';
import CahierDetailPage from './pages/CahierDetailPage';
// Phase 49 — Cellules pédagogiques
import CellulesPage from './pages/CellulesPage';
import CelluleDetailPage from './pages/CelluleDetailPage';
import EntreeEditorPage from './pages/EntreeEditorPage';
import PlanificationPage from './pages/PlanificationPage';
import FeuilleNotesEditorPage from './pages/FeuilleNotesEditorPage';

/* ==================== PHASE 22 — VUE ÉLÈVE CAHIER ==================== */
import ElveCahiersListePage from './pages/ElveCahiersListePage';
import ElveCahierPage from './pages/ElveCahierPage';
// Phase 58 — lien direct vers une séance (/seance/:entreeId)
import SeanceLienPage from './pages/SeanceLienPage';

// Phase 54 — Espace classe (annonces, forum, messages privés)
import ProfCommunicationPage from './pages/ProfCommunicationPage';
import EleveCommunicationPage from './pages/EleveCommunicationPage';

/* ==================== JEU DE PLATEAU PÉDAGOGIQUE (élève) ==================== */
import JeuPlateauPage from './pages/JeuPlateauPage';

/* ==================== QUIZ PROF (Premium) ==================== */
import ProfQuizPage             from './pages/ProfQuizPage';
// ★ Phase 67 — évaluations surveillées (côté professeur)
import ProfEvaluationsPage        from './pages/ProfEvaluationsPage';
import ProfEvaluationNouvellePage from './pages/ProfEvaluationNouvellePage';
import ProfEvaluationCopiesPage   from './pages/ProfEvaluationCopiesPage';   // ★ Phase 67, étape 6
import ProfEvaluationCopiePage    from './pages/ProfEvaluationCopiePage';    // ★ Phase 67, étape 6
import ProfSalleControlePage      from './pages/ProfSalleControlePage';      // ★ Phase 67, étape 5
import EleveEvaluationPage        from './pages/EleveEvaluationPage';
import ProfQuizClassicCreatePage from './pages/ProfQuizClassicCreatePage';
import ProfQuizClassicEditPage   from './pages/ProfQuizClassicEditPage';
import ProfQuizAvanceCreatePage  from './pages/ProfQuizAvanceCreatePage';
import ProfQuizAvanceEditPage    from './pages/ProfQuizAvanceEditPage';

/* ==================== PHASE 23 — SÉQUENCES PÉDAGOGIQUES ==================== */
import SequencesPage      from './pages/SequencesPage';
import SequenceEditorPage from './pages/SequenceEditorPage';
import SequenceDetailPage from './pages/SequenceDetailPage';

/* ==================== PHASE 24 — COURS EN LIGNE ==================== */
import CoursPage       from './pages/CoursPage';
import CoursDetailPage from './pages/CoursDetailPage';
import CoursEditorPage from './pages/CoursEditorPage';
import ProfCoursPage   from './pages/ProfCoursPage';

/* ==================== BIBLIOTHÈQUE EBOOKS ==================== */
import EbooksPage  from './pages/EbooksPage';
import AdminEbooks from './pages/AdminEbooks';

/* ==================== PAGES NIVEAUX ==================== */
import NiveauPage       from './pages/NiveauPage';
import EspacePage       from './pages/EspacePage'; // Phase 80
import EspaceContenuPage from './pages/EspaceContenuPage'; // Phase 80
import NiveauSeriesPage from './pages/NiveauSeriesPage';
import NiveauCoursPage  from './pages/NiveauCoursPage';

/* ==================== PAGES LÉGALES ==================== */
import MentionsLegalesPage from './pages/MentionsLegalesPage';
import ConfidentialitePage from './pages/ConfidentialitePage';
import CGUPage from './pages/CGUPage';

/* ==================== BANDEAU COOKIES ==================== */
import CookieBanner from './components/CookieBanner';

/* ==================== PHASE 28 — SESSIONS LIVE ==================== */
import LivePage from './pages/LivePage';
import ProfLivePage from './pages/ProfLivePage';

/* ==================== PHASE 27 — MÉDIATHÈQUE ==================== */
import MediathequePage from './pages/MediathequePage';
import MediaDetailPage from './pages/MediaDetailPage';
import MediaAjoutPage from './pages/MediaAjoutPage';
import MediaEditPage from './pages/MediaEditPage';

/* ==================== PHASE 26 — NOTIFICATIONS ==================== */
import NotificationsPage    from './pages/NotificationsPage';
import NotificationComposer from './components/NotificationComposer';

/* ==================== COMPOSANTS PARENT ==================== */
import ParentDashboard from './components/parent/ParentDashboard';

/* ==================== GÉNÉRATEUR IA ==================== */
import AIGenerator from './components/generator/AIGenerator';

/* ==================== PWA ==================== */
import InstallPrompt    from './components/InstallPrompt';
import NetworkIndicator from './components/NetworkIndicator';

/* ==================== MODE MAINTENANCE ==================== */
import MaintenanceGate from './components/MaintenanceGate';

/* ==================== GÉNÉRATEUR IA — KEEP-ALIVE ==================== */
import { pingServeurIA } from './services/aiGeneratorService';

/* ==================== PHASE 40 — PERSISTANCE DE ROUTE ==================== */
/* Restaure la dernière route après un F5 (cf. useRoutePersistence). */
import { RoutePersistence } from './hooks/useRoutePersistence';

// ==================== APPLICATION ====================

const App: React.FC = () => {

  // Maintient le serveur IA Railway éveillé (évite le cold-start).
  useEffect(() => {
    pingServeurIA();
    const interval = setInterval(pingServeurIA, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <ThemeProvider>
    <ToastProvider>
    <ConfirmProvider>
    <AuthProvider>
      <MaintenanceGate>
        {/* Phase 40 — Sauvegarde et restaure le chemin courant après un F5 */}
        <RoutePersistence />
        <InstallPrompt />
        <NetworkIndicator />
        <CookieBanner />
        <Routes>

        {/* ========== PAGES PUBLIQUES (avec Header + Footer) ========== */}
        <Route path="/"              element={<Layout><Home /></Layout>} />
        <Route path="/disciplines"   element={<Layout><DisciplinesPage /></Layout>} />
        <Route path="/disciplines/:id" element={<Layout><DisciplineDetail /></Layout>} />
        <Route path="/ressources/:id" element={<Layout><ResourceView /></Layout>} />
        <Route path="/quiz-gratuits" element={<Layout><QuizGratuitsPage /></Layout>} />
        <Route path="/ebooks"        element={<Layout><EbooksPage /></Layout>} />

        {/* ========== NIVEAUX SCOLAIRES (public) ========== */}
        <Route path="/niveaux/lycee/:classeValue/:serie/cours" element={<Layout><NiveauCoursPage /></Layout>} />
        <Route path="/niveaux/lycee/:classeValue" element={<Layout><NiveauSeriesPage /></Layout>} />
        <Route path="/niveaux/:niveauSlug/:classeValue/cours" element={<Layout><NiveauCoursPage /></Layout>} />
        <Route path="/niveaux/:niveauSlug" element={<Layout><NiveauPage /></Layout>} />
        {/* ========== ESPACES THÉMATIQUES (public, Phase 80) ========== */}
        <Route path="/espaces/:espaceId" element={<Layout><EspacePage /></Layout>} />
        <Route path="/espaces/:espaceId/:contenuId" element={<Layout><EspaceContenuPage /></Layout>} />
        <Route path="/mediatheque"   element={<Layout><MediathequePage /></Layout>} />
        <Route path="/live"         element={
          <ProtectedRoute allowedRoles={['eleve', 'prof', 'admin', 'parent']}>
            <Layout><LivePage /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/live/:sessionId" element={
          <ProtectedRoute allowedRoles={['eleve', 'prof', 'admin', 'parent']}>
            <Layout><LivePage /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/mediatheque/ajouter" element={
          <ProtectedRoute allowedRoles={['admin', 'prof']}>
            <Layout><MediaAjoutPage /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/mediatheque/:mediaId/modifier" element={
          <ProtectedRoute allowedRoles={['admin', 'prof']}>
            <Layout><MediaEditPage /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/mediatheque/:mediaId" element={<Layout><MediaDetailPage /></Layout>} />

        {/* ========== COURS EN LIGNE (public — lecture) ========== */}
        <Route path="/cours"          element={<Layout><CoursPage /></Layout>} />
        <Route path="/cours/:coursId" element={<Layout><CoursDetailPage /></Layout>} />

        {/* ========== AUTH (sans Header/Footer) ========== */}
        <Route path="/connexion"           element={<LoginPage />} />
        <Route path="/inscription"         element={<RegisterPage />} />
        <Route path="/verification-email"   element={<EmailVerificationPage />} />
        <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />

        {/* ========== PREMIUM — PAYTECH ========== */}
        {/* /premium/confirmation doit être déclaré AVANT /premium (route plus spécifique) */}
        <Route path="/premium/confirmation" element={<PremiumConfirmationPage />} />
        <Route path="/premium/mes-cours"    element={<Layout><PremiumCoursChoicePage /></Layout>} />
        <Route path="/premium"              element={<Layout><PremiumPage /></Layout>} />

        {/* ========== QUIZ — LISTE + JOUEUR ========== */}
        <Route path="/quizzes" element={
          <ProtectedRoute allowedRoles={['eleve', 'prof', 'admin']}>
            <Layout><QuizListPage /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/quiz/:quizId"        element={<Layout><QuizPlayer /></Layout>} />
        <Route path="/quiz-avance/:quizId" element={<Layout><QuizPlayerPage /></Layout>} />

        {/* ========== GÉNÉRATEUR IA (Premium) ========== */}
        <Route path="/generateur" element={<Layout><AIGenerator /></Layout>} />

        {/* ========== ESPACE ÉLÈVE ========== */}
        <Route path="/eleve/dashboard" element={<Layout><StudentDashboard /></Layout>} />
        <Route path="/eleve/suivi"     element={<Layout><StudentSuivi /></Layout>} />
        {/* ★ Phase 67 — évaluation surveillée : plein écran, SANS <Layout> */}
        <Route path="/eleve/evaluations/:sessionId" element={
          <EleveRoute><EleveEvaluationPage /></EleveRoute>
        } />

        {/* Jeu de plateau pédagogique (outil ludique, accessible à tous les
            utilisateurs connectés ; conçu pour les élèves). */}
        <Route path="/eleve/jeu" element={<Layout><JeuPlateauPage /></Layout>} />

        {/* ========== PHASE 58 — LIEN DE SÉANCE ==========
            Lien unique partagé par le prof ; la page redirige vers
            la vue prof (propriétaire / admin) ou élève. */}
        <Route path="/seance/:entreeId" element={
          <ProtectedRoute allowedRoles={['prof', 'eleve', 'admin']}>
            <Layout><SeanceLienPage /></Layout>
          </ProtectedRoute>
        } />

        {/* ========== CAHIER ÉLÈVE (lecture seule) ========== */}
        <Route path="/eleve/cahiers" element={
          <EleveRoute><Layout><ElveCahiersListePage /></Layout></EleveRoute>
        } />
        <Route path="/eleve/cahiers/:cahierId" element={
          <EleveRoute><Layout><ElveCahierPage /></Layout></EleveRoute>
        } />
        {/* Phase 54 — Espace classe élève (annonces, forum, messages du prof) */}
        <Route path="/eleve/communication" element={
          <EleveRoute><Layout><EleveCommunicationPage /></Layout></EleveRoute>
        } />

        {/* ========== ESPACE PARENT ========== */}
        <Route path="/parent/dashboard" element={
          <ProtectedRoute allowedRoles={['parent', 'admin']}>
            <Layout><ParentDashboard /></Layout>
          </ProtectedRoute>
        } />

        {/* ========== ESPACE PROFESSEUR ========== */}
        <Route path="/prof/dashboard" element={
          <ProfRoute><Layout><ProfDashboard /></Layout></ProfRoute>
        } />

        {/* ========== CAHIER DE TEXTES (Prof Premium) ========== */}
        <Route path="/prof/cahiers" element={
          <ProfRoute><Layout><CahierTextesPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/cahiers/:cahierId" element={
          <ProfRoute><Layout><CahierDetailPage /></Layout></ProfRoute>
        } />
        {/* Phase 54 — Espace classe prof (déclarée avant les routes paramétrées voisines) */}
        <Route path="/prof/communication" element={
          <ProfRoute><Layout><ProfCommunicationPage /></Layout></ProfRoute>
        } />
        {/* « Voir comme un élève » : la page de l'élève, ouverte par le professeur */}
        <Route path="/prof/cahiers/:cahierId/apercu-eleve" element={
          <ProfRoute><Layout><ElveCahierPage apercu /></Layout></ProfRoute>
        } />
        <Route path="/prof/cahiers/:cahierId/nouvelle" element={
          <ProfRoute><Layout><EntreeEditorPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/cahiers/:cahierId/modifier/:entreeId" element={
          <ProfRoute><Layout><EntreeEditorPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/cahiers/:cahierId/planification" element={
          <ProfRoute><Layout><PlanificationPage /></Layout></ProfRoute>
        } />

        {/* ========== FEUILLES DE NOTES (Prof) ========== */}
        <Route path="/prof/feuilles/:feuilleId" element={
          <ProfRoute><Layout><FeuilleNotesEditorPage /></Layout></ProfRoute>
        } />

        {/* ========== QUIZ PROF (Prof Premium) ========== */}
        <Route path="/prof/quiz" element={
          <ProfRoute><Layout><ProfQuizPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/quiz/classique/nouveau" element={
          <ProfRoute><Layout><ProfQuizClassicCreatePage /></Layout></ProfRoute>
        } />
        <Route path="/prof/quiz/classique/:quizId/modifier" element={
          <ProfRoute><Layout><ProfQuizClassicEditPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/quiz/avance/nouveau" element={
          <ProfRoute><Layout><ProfQuizAvanceCreatePage /></Layout></ProfRoute>
        } />
        <Route path="/prof/quiz/avance/:quizId/modifier" element={
          <ProfRoute><Layout><ProfQuizAvanceEditPage /></Layout></ProfRoute>
        } />

        {/* ========== ÉVALUATIONS SURVEILLÉES (Phase 67) ========== */}
        {/* Visibilité réglée par src/config/phase67.ts (admin seul tant que false) */}
        <Route path="/prof/evaluations" element={
          <ProfRoute><Layout><ProfEvaluationsPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/evaluations/nouvelle" element={
          <ProfRoute><Layout><ProfEvaluationNouvellePage /></Layout></ProfRoute>
        } />
        {/* Étape 5 : salle de contrôle (suivi en direct, prolongation, fin forcée) */}
        <Route path="/prof/evaluations/:sessionId" element={
          <ProfRoute><Layout><ProfSalleControlePage /></Layout></ProfRoute>
        } />
        {/* Étape 6 : copies, notes et revue des réponses écrites */}
        <Route path="/prof/evaluations/:sessionId/copies" element={
          <ProfRoute><Layout><ProfEvaluationCopiesPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/evaluations/:sessionId/copies/:eleveId" element={
          <ProfRoute><Layout><ProfEvaluationCopiePage /></Layout></ProfRoute>
        } />

        {/* ========== CELLULES PÉDAGOGIQUES (Phase 49) ========== */}
        <Route path="/prof/cellules" element={
          <ProfRoute><Layout><CellulesPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/cellules/:celluleId" element={
          <ProfRoute><Layout><CelluleDetailPage /></Layout></ProfRoute>
        } />

        {/* ========== SÉQUENCES PÉDAGOGIQUES (Prof Premium) ========== */}
        <Route path="/prof/sequences" element={
          <ProfRoute><Layout><SequencesPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/sequences/nouvelle" element={
          <ProfRoute><Layout><SequenceEditorPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/sequences/:id" element={
          <ProfRoute><Layout><SequenceDetailPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/sequences/:id/modifier" element={
          <ProfRoute><Layout><SequenceEditorPage /></Layout></ProfRoute>
        } />

        {/* ========== SESSIONS LIVE (Phase 28) ========== */}
        <Route path="/prof/live" element={
          <ProfRoute><Layout><ProfLivePage /></Layout></ProfRoute>
        } />

        {/* ========== COURS EN LIGNE — GESTION ========== */}
        <Route path="/prof/cours" element={
          <ProfRoute><Layout><ProfCoursPage /></Layout></ProfRoute>
        } />
        {/* Création et modification réservées aux admins */}
        {/* Phase 43 — ouvert aux profs : l'éditeur vérifie lui-même Premium + propriété */}
        <Route path="/prof/cours/nouveau" element={
          <ProfRoute><Layout><CoursEditorPage /></Layout></ProfRoute>
        } />
        <Route path="/prof/cours/:coursId/modifier" element={
          <ProfRoute><Layout><CoursEditorPage /></Layout></ProfRoute>
        } />

        {/* ========== ADMIN PROTÉGÉ (avec AdminLayout + sidebar) ========== */}
        <Route path="/admin" element={
          <AdminRoute><AdminLayout><AdminDashboard /></AdminLayout></AdminRoute>
        } />
        {/* Phase 44 — contenu des cartes « niveaux » de l'accueil */}
        <Route path="/admin/niveaux" element={
          <AdminRoute><AdminLayout><NiveauxEspacesAdmin /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/niveaux/:niveauSlug" element={
          <AdminRoute><AdminLayout><NiveauxManager /></AdminLayout></AdminRoute>
        } />
        {/* Phase 80 — espaces thématiques */}
        <Route path="/admin/espaces/nouveau" element={
          <AdminRoute><AdminLayout><EspaceFiche /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/espaces/:espaceId" element={
          <AdminRoute><AdminLayout><EspaceFiche /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/disciplines" element={
          <AdminRoute><AdminLayout><DisciplineManager /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/chapitres" element={
          <AdminRoute><AdminLayout><ChapitreManager /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/ressources" element={
          <AdminRoute><AdminLayout><ResourceManager /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/quiz" element={
          <AdminRoute><AdminLayout><QuizManager /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/quiz/nouveau" element={
          <AdminRoute><AdminLayout><QuizEditorPage /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/quiz/modifier/:quizId" element={
          <AdminRoute><AdminLayout><QuizEditorPage /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/quiz-avance" element={
          <AdminRoute><AdminLayout><QuizAdvancedList /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/quiz-avance/nouveau" element={
          <AdminRoute><AdminLayout><QuizEditorPage /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/quiz-avance/modifier/:quizId" element={
          <AdminRoute><AdminLayout><QuizEditorPage /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/utilisateurs" element={
          <AdminRoute><AdminLayout><UserManager /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/resultats" element={
          <AdminRoute><AdminLayout><ResultsAdmin /></AdminLayout></AdminRoute>
        } />
        {/* Phase 45 — années scolaires (année en cours + années proposées) */}
        <Route path="/admin/annees-scolaires" element={
          <AdminRoute><AdminLayout><AnneesScolairesManager /></AdminLayout></AdminRoute>
        } />
        {/* Phase 66 — types de séance (catalogue commun des cahiers de textes) */}
        <Route path="/admin/types-seance" element={
          <AdminRoute><AdminLayout><TypesSeanceAdmin /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/settings" element={
          <AdminRoute><AdminLayout><SettingsAdmin /></AdminLayout></AdminRoute>
        } />
        <Route path="/admin/ebooks" element={
          <AdminRoute><AdminLayout><AdminEbooks /></AdminLayout></AdminRoute>
        } />
        {/* Abonnés premium → redirige vers Utilisateurs avec filtre */}
        <Route path="/admin/premium" element={
          <Navigate to="/admin/utilisateurs?filter=premium" replace />
        } />

        {/* ========== NOTIFICATIONS (Phase 26) ========== */}
        <Route path="/notifications" element={
          <ProtectedRoute allowedRoles={['eleve', 'prof', 'admin', 'parent']}>
            <Layout><NotificationsPage /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/prof/notifications/nouvelle" element={
          <ProfRoute><Layout><NotificationComposer /></Layout></ProfRoute>
        } />
        <Route path="/admin/notifications/nouvelle" element={
          <AdminRoute><AdminLayout><NotificationComposer /></AdminLayout></AdminRoute>
        } />

        {/* ========== PAGES LÉGALES (publiques) ========== */}
        <Route path="/mentions-legales" element={<Layout><MentionsLegalesPage /></Layout>} />
        <Route path="/confidentialite" element={<Layout><ConfidentialitePage /></Layout>} />
        <Route path="/cgu" element={<Layout><CGUPage /></Layout>} />

        {/* ========== ALIAS DE COMMODITÉ ========== */}
        {/* /cahiers → /prof/cahiers (évite la redirection vers l'accueil) */}
        <Route path="/cahiers"    element={<Navigate to="/prof/cahiers"    replace />} />
        <Route path="/sequences"  element={<Navigate to="/prof/sequences"  replace />} />

        {/* ========== 404 → redirection accueil ========== */}
        <Route path="*" element={<Navigate to="/" replace />} />

      </Routes>
      </MaintenanceGate>
    </AuthProvider>
    </ConfirmProvider>
    </ToastProvider>
    </ThemeProvider>
  );
};

export default App;
