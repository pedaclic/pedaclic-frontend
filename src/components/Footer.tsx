import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin, Facebook, Twitter, Instagram, Linkedin, Youtube, Heart, FileText, Scale, Shield, PlayCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import LogoPedaClic from './shared/LogoPedaClic';
import './Footer.css';

const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();
  const { currentUser } = useAuth();

  // Résout la route du tableau de bord selon le rôle de l'utilisateur connecté.
  // Non connecté → page de connexion avec redirection post-login.
  const getDashboardPath = (): string => {
    if (!currentUser) return '/connexion';
    switch (currentUser.role) {
      case 'eleve':  return '/eleve/dashboard';
      case 'prof':   return '/prof/dashboard';
      case 'parent': return '/parent/dashboard';
      case 'admin':  return '/admin';
      default:       return '/connexion';
    }
  };

  const platformLinks = [
    { label: 'Accueil', path: '/' },
    { label: 'Disciplines', path: '/disciplines' },
    { label: 'Quiz Avancés', path: '/quizzes' },
    { label: 'Tarifs', path: '/premium' },
    { label: 'Tableau de bord', path: getDashboardPath() }
  ];

  const resourceLinks = [
    { label: 'Cours en ligne', path: '/cours', badge: 'Nouveau', icon: <PlayCircle size={14} /> },
    { label: 'Exercices corrigés', path: '/disciplines' },
    { label: 'Annales examens', path: '/ebooks' },
    { label: 'Guides de révision', path: '/ebooks' }
  ];

  const socialLinks = [
    { name: 'Facebook', url: 'https://facebook.com/pedaclic', icon: <Facebook size={20} /> },
    { name: 'Twitter', url: 'https://twitter.com/pedaclic', icon: <Twitter size={20} /> },
    { name: 'Instagram', url: 'https://instagram.com/pedaclic', icon: <Instagram size={20} /> },
    { name: 'LinkedIn', url: 'https://linkedin.com/company/pedaclic', icon: <Linkedin size={20} /> },
    { name: 'YouTube', url: 'https://youtube.com/@pedaclic', icon: <Youtube size={20} /> }
  ];

  return (
    <footer className="footer">
      {/* Liseré tissé (décoratif) — voir styles/charte.css */}
      <div className="lisere-tisse" aria-hidden="true" />
      <div className="footer__main">
        <div className="footer__container">
          <div className="footer__column footer__column--about">
            <Link to="/" className="footer__logo">
              <LogoPedaClic className="footer__logo-icon" taille={38} variante="clair" />
              <div className="footer__logo-text">
                <span className="footer__logo-name">PedaClic</span>
                <span className="footer__logo-tagline">L'école en un clic</span>
              </div>
            </Link>
            <p className="footer__description">
              PedaClic est une plateforme éducative sénégalaise. Elle accompagne les élèves de la 6ème à la Terminale avec des cours, des exercices et des quiz.
            </p>
          </div>

          <div className="footer__column">
            <h3 className="footer__title">Plateforme</h3>
            <nav className="footer__nav">
              <ul className="footer__list">
                {platformLinks.map((link, index) => (
                  <li key={index} className="footer__item">
                    <Link to={link.path} className="footer__link">{link.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="footer__column">
            <h3 className="footer__title">Ressources</h3>
            <nav className="footer__nav">
              <ul className="footer__list">
                {resourceLinks.map((link, index) => (
                  <li key={index} className="footer__item">
                    <Link
                      to={link.path}
                      className={`footer__link${link.badge ? ' footer__link--new' : ''}`}
                    >
                      {link.icon && <span className="footer__link-icon">{link.icon}</span>}
                      {link.label}
                      {link.badge && <span className="footer__badge">{link.badge}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="footer__column">
            <h3 className="footer__title">Contact</h3>
            <div className="footer__contact">
              <a href="mailto:contact@pedaclic.sn" className="footer__contact-item">
                <Mail size={16} className="footer__contact-icon" /><span>contact@pedaclic.sn</span>
              </a>
              <a href="tel:+221788732222" className="footer__contact-item">
                <Phone size={16} className="footer__contact-icon" /><span>78 873 22 22</span>
              </a>
              <div className="footer__contact-item">
                <MapPin size={16} className="footer__contact-icon" /><span>Dakar, Sénégal</span>
              </div>
            </div>
            <div className="footer__social">
              <h4 className="footer__social-title">Suivez-nous</h4>
              <div className="footer__social-links">
                {socialLinks.map((social, index) => (
                  <a key={index} href={social.url} target="_blank" rel="noopener noreferrer" className="footer__social-link" title={social.name}>
                    {social.icon}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="footer__bottom">
        <div className="footer__container footer__bottom-content">
          <p className="footer__copyright">© {currentYear} PedaClic. Tous droits réservés.</p>
          <p className="footer__made-with">Fait avec <Heart size={14} className="footer__heart" /> au Sénégal 🇸🇳</p>
          <nav className="footer__legal">
            <Link to="/mentions-legales" className="footer__legal-link"><FileText size={14} /> Mentions légales</Link>
            <Link to="/cgu" className="footer__legal-link"><Scale size={14} /> CGU</Link>
            <Link to="/confidentialite" className="footer__legal-link"><Shield size={14} /> Confidentialité</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
