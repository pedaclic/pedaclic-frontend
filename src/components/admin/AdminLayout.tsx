/**
 * ============================================================================
 * COMPOSANT ADMIN LAYOUT - PedaClic
 * ============================================================================
 * Layout principal de l'interface d'administration avec sidebar de navigation.
 * Utilise React Router <Link> pour la navigation client-side (SPA).
 * 
 * CORRECTION : Remplacement de <a href> par <Link to> pour éviter
 * le rechargement complet de la page sur GitHub Pages.
 * 
 * @author PedaClic Team
 * @version 2.0.0 (corrigé navigation sidebar)
 */

import React, { useEffect, useState } from 'react';
import {
  BookMarked, BookOpen, CalendarDays, ChartColumn, CircleHelp, Clapperboard, FileText, GraduationCap, LayoutDashboard, Library, ListChecks, Lock, LogOut, Menu, Radio, Scale, School, ScrollText, Send, Settings, Sparkles, Star, Tags, Users, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import LogoPedaClic from '../shared/LogoPedaClic';

import '../../styles/AdminDesign.css'; // charte « Tissage et Cahier »

// ==================== INTERFACES ====================

interface AdminLayoutProps {
  children: React.ReactNode;
  currentPage?: string;
}

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Info-bulle au survol : à quoi sert la page */
  aide: string;
  href: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

// ==================== DONNÉES DE NAVIGATION ====================

const navigationSections: NavSection[] = [
  {
    title: 'Principal',
    items: [
      { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard, href: '/admin', aide: "Chiffres de la plateforme et raccourcis" },
      { id: 'niveaux', label: 'Niveaux et espaces', icon: School, href: '/admin/niveaux', aide: "Niveaux scolaires et espaces thématiques affichés à l'accueil" }, // Phase 44
      { id: 'disciplines', label: 'Disciplines', icon: Library, href: '/admin/disciplines', aide: "Ajouter, modifier ou supprimer des matières" },
      { id: 'chapitres', label: 'Chapitres', icon: BookOpen, href: '/admin/chapitres', aide: "Regrouper les ressources d'une matière par chapitres" },
      { id: 'ressources', label: 'Ressources', icon: FileText, href: '/admin/ressources', aide: "Cours, exercices, vidéos et documents" },
      { id: 'cours', label: 'Cours en ligne', icon: GraduationCap, href: '/prof/cours', aide: "Créer et gérer les cours en ligne" },
      { id: 'ebooks', label: 'Bibliothèque Ebooks', icon: BookMarked, href: '/admin/ebooks', aide: "Ajouter des ebooks et gérer leur accès" },
      { id: 'mediatheque', label: 'Médiathèque', icon: Clapperboard, href: '/mediatheque', aide: "Vidéos, podcasts et webinaires" },
      { id: 'live', label: 'Sessions Live', icon: Radio, href: '/prof/live', aide: "Créer et gérer les sessions en direct et leurs replays" },
    ]
  },
 
{
    title: 'Évaluation',
    items: [
      { id: 'quiz', label: 'Quiz', icon: CircleHelp, href: '/admin/quiz', aide: "Créer et modifier les quiz classiques" },
      { id: 'quiz-avance', label: 'Quiz Avancés', icon: ListChecks, href: '/admin/quiz-avance', aide: "Quiz à plusieurs types de questions" },
      { id: 'resultats', label: 'Résultats', icon: ChartColumn, href: '/admin/resultats', aide: "Résultats des élèves aux quiz" },
    ]
  },

  {
    title: 'Utilisateurs',
    items: [
      { id: 'utilisateurs', label: 'Tous les utilisateurs', icon: Users, href: '/admin/utilisateurs', aide: "Comptes, rôles, abonnements et professeurs à valider" },
      { id: 'premium', label: 'Abonnés Premium', icon: Star, href: '/admin/premium', aide: "Utilisateurs dont l'abonnement Premium est actif" },
      { id: 'notification', label: 'Envoyer une notification', icon: Send, href: '/admin/notifications/nouvelle', aide: "Écrire à un rôle, à une classe ou à une personne" }, // page existante, jusqu'ici sans lien
    ]
  },
   {
    title: 'Outils IA',
    items: [
      { id: 'generateur', label: 'Générateur IA', icon: Sparkles, href: '/generateur', aide: "Préparer des contenus avec l'intelligence artificielle" },
    ]
  },
   {
    title: 'Paramètres',
    items: [
      { id: 'settings', label: 'Configuration', icon: Settings, href: '/admin/settings', aide: "Paramètres généraux, export PDF et mode maintenance" },
      { id: 'annees-scolaires', label: 'Années scolaires', icon: CalendarDays, href: '/admin/annees-scolaires', aide: "Année en cours et années proposées aux professeurs" }, // Phase 45
      { id: 'types-seance', label: 'Types de séance', icon: Tags, href: '/admin/types-seance', aide: "Types proposés dans les cahiers de textes" }, // Phase 66
      { id: 'mentions-legales', label: 'Mentions légales', icon: Scale, href: '/mentions-legales', aide: "Lire la page publique des mentions légales" },
      { id: 'cgu', label: 'CGU', icon: ScrollText, href: '/cgu', aide: "Lire les conditions générales d'utilisation" },
      { id: 'confidentialite', label: 'Confidentialité', icon: Lock, href: '/confidentialite', aide: "Lire la politique de confidentialité" },
    ]
  }
];

// ==================== COMPOSANT PRINCIPAL ====================

const AdminLayout: React.FC<AdminLayoutProps> = ({ children, currentPage = 'dashboard' }) => {
  // ==================== ÉTAT ====================
  
  const { currentUser, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(
    // Téléphone et tablette étroite : menu fermé au départ, ouvert par le bouton « Menu »
    () => typeof window === 'undefined' || window.innerWidth > 768
  );
  const [loggingOut, setLoggingOut] = useState(false);
  
  /* useLocation pour détecter automatiquement la page active
     (alternative au prop currentPage, plus fiable) */
  const location = useLocation();

  /* Fenêtre élargie ou rétrécie : le menu repasse dans son état normal
     (ouvert avec ses noms sur ordinateur, fermé sur téléphone) */
  useEffect(() => {
    const etroit = window.matchMedia('(max-width: 768px)');
    const ajuster = () => setSidebarOpen(!etroit.matches);
    etroit.addEventListener('change', ajuster);
    return () => etroit.removeEventListener('change', ajuster);
  }, []);

  /* Téléphone : le menu se referme dès qu'une page a été choisie */
  useEffect(() => {
    if (window.innerWidth <= 768) setSidebarOpen(false);
  }, [location.pathname]);

  // ==================== HANDLERS ====================

  /**
   * Gère la déconnexion de l'utilisateur
   * CORRIGÉ : Utilise navigate au lieu de window.location.href
   */
  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await logout();
      /* Redirection vers la page de connexion.
         On utilise window.location.href ici car après logout,
         le contexte Auth est détruit, donc navigate() ne fonctionnerait
         pas de manière fiable. */
      window.location.href = '/connexion';
    } catch (error) {
      console.error('Erreur lors de la déconnexion:', error);
      setLoggingOut(false);
    }
  };

  /**
   * Obtient les initiales de l'utilisateur pour l'avatar
   */
  const getUserInitials = (): string => {
    if (currentUser?.displayName) {
      return currentUser.displayName
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
    }
    return 'AD';
  };

  /**
   * Obtient le label du rôle en français
   */
  const getRoleLabel = (): string => {
    switch (currentUser?.role) {
      case 'admin':
        return 'Administrateur';
      case 'prof':
        return 'Professeur';
      case 'eleve':
        return 'Élève';
      default:
        return 'Utilisateur';
    }
  };

  /**
   * Détermine si un lien de navigation est actif
   * Utilise le pathname actuel pour une détection automatique
   * Le prop currentPage est utilisé comme fallback
   *
   * CORRECTION BUG (sélection multiple sidebar) :
   * Auparavant on utilisait `pathname.startsWith(item.href)`.
   * Problème : `/admin/quiz-avance` commence par `/admin/quiz`,
   * donc les deux items « Quiz » et « Quiz Avancés » étaient
   * marqués actifs en même temps.
   *
   * Solution : on exige que le caractère qui suit le préfixe
   * soit la fin de la chaîne OU un « / » (séparateur de segment).
   * Ainsi `/admin/quiz` ne matche que `/admin/quiz` et
   * `/admin/quiz/...`, mais pas `/admin/quiz-avance`.
   */
  const isLinkActive = (item: NavItem): boolean => {
    const pathname = location.pathname;
    const href = item.href;

    /* Cas spécial : le dashboard ne doit être actif que sur /admin
       exactement, sinon il le serait pour toutes les pages /admin/* */
    if (href === '/admin') {
      return pathname === '/admin' || pathname === '/admin/';
    }

    /* Match exact */
    if (pathname === href) return true;

    /* Match par segment : on vérifie que le caractère suivant est un « / »
       pour éviter qu'un préfixe partiel (ex: /admin/quiz vs /admin/quiz-avance)
       ne matche un autre lien. */
    return pathname.startsWith(href + '/');
  };

  // ==================== RENDU ====================

  return (
    <div className="admin-layout">
      {/* ==================== SIDEBAR ==================== */}
      <aside id="menu-admin" className={`admin-sidebar ${!sidebarOpen ? 'admin-sidebar--collapsed' : ''}`}>
        
        {/* En-tête avec logo */}
        <header className="admin-sidebar__header">
          {/* CORRIGÉ : <Link> au lieu de <a href> pour le logo */}
          <Link to="/" className="admin-sidebar__logo">
            <LogoPedaClic taille={38} variante="clair" />
            <span>PedaClic</span>
          </Link>
        </header>

        {/* Fermer le menu (téléphone) */}
        <button type="button" className="admin-sidebar__fermer" onClick={() => setSidebarOpen(false)} aria-label="Fermer le menu">
          <X size={22} aria-hidden="true" />
        </button>

        {/* Navigation principale */}
        <nav className="admin-sidebar__nav">
          {navigationSections.map((section, index) => (
            <div key={index} className="admin-nav__section">
              {/* Titre de la section */}
              <h3 className="admin-nav__title">{section.title}</h3>
              
              {/* Liste des liens */}
              <ul className="admin-nav__list">
                {section.items.map((item) => (
                  <li key={item.id} className="admin-nav__item">
                    {/* ============================================
                        CORRECTION PRINCIPALE : <Link> au lieu de <a>
                        ============================================
                        <a href> provoquait un rechargement complet
                        de la page, ce qui causait une page blanche
                        sur GitHub Pages car :
                        1. La requête HTTP vers /admin/xxx retournait 404
                        2. Le 404.html redirigeait vers index.html
                        3. L'app se réinitialisait complètement
                        4. Firebase Auth perdait le contexte → redirection
                        
                        <Link to> fait une navigation client-side
                        sans rechargement → pas de perte de contexte.
                        ============================================ */}
                    <Link
                      to={item.href}
                      title={item.aide}
                      className={`admin-nav__link ${
                        isLinkActive(item) ? 'admin-nav__link--active' : ''
                      }`}
                    >
                      <item.icon size={20} className="admin-nav__icon" aria-hidden="true" />
                      <span className="admin-nav__label">{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Footer avec infos utilisateur */}
        <footer className="admin-sidebar__footer">
          <div className="admin-user">
            {/* Avatar */}
            <div className="admin-user__avatar">
              {getUserInitials()}
            </div>
            
            {/* Infos utilisateur */}
            <div className="admin-user__info">
              <div className="admin-user__name">
                {currentUser?.displayName || 'Administrateur'}
              </div>
              <div className="admin-user__role">
                {getRoleLabel()}
              </div>
            </div>

            {/* Bouton de déconnexion */}
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="admin-logout-btn"
              title="Se déconnecter"
              aria-label="Se déconnecter"
            >
              {loggingOut ? '…' : <LogOut size={20} aria-hidden="true" />}
            </button>
          </div>
        </footer>
      </aside>

      {/* ==================== CONTENU PRINCIPAL ==================== */}
      <main className="admin-content">
        {/* Bouton toggle sidebar (mobile) */}
        <button
          className="admin-sidebar-toggle"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-expanded={sidebarOpen}
          aria-controls="menu-admin"
        >
          <Menu size={22} aria-hidden="true" />
          Menu
        </button>

        {/* Contenu de la page */}
        {children}
      </main>

      {/* ==================== STYLES SPÉCIFIQUES AU LAYOUT ==================== */}
      <style>{`
        /* Bouton de déconnexion */
        .admin-logout-btn {
          width: 36px;
          height: 36px;
          border: none;
          background: rgba(255, 255, 255, 0.1);
          color: white;
          border-radius: var(--radius-md);
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all var(--transition-base);
          font-size: var(--text-lg);
        }

        .admin-logout-btn:hover {
          background: rgba(255, 255, 255, 0.2);
        }

        .admin-logout-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        /* Bouton toggle sidebar (mobile) */
        .admin-sidebar-toggle {
          display: none;
          position: fixed;
          top: var(--spacing-md);
          left: var(--spacing-md);
          z-index: var(--z-fixed);
          width: 44px;
          height: 44px;
          border: none;
          background: var(--color-primary);
          color: white;
          border-radius: var(--radius-md);
          cursor: pointer;
          font-size: var(--text-xl);
        }

        @media (max-width: 768px) {
          .admin-sidebar-toggle {
            display: flex;
            align-items: center;
            justify-content: center;
          }

          .admin-sidebar {
            transform: translateX(-100%);
            transition: transform var(--transition-base);
          }

          .admin-sidebar:not(.admin-sidebar--collapsed) {
            transform: translateX(0);
          }

          .admin-content {
            padding-top: calc(var(--spacing-xl) + 44px);
          }
        }
      `}</style>
    </div>
  );
};

export default AdminLayout;
