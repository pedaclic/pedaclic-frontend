/**
 * ============================================
 * PAGE HOME - Accueil PedaClic
 * ============================================
 * 
 * Page d'accueil avec :
 * - Hero section avec CTA
 * - Section fonctionnalités
 * - Section CTA Premium
 * 
 * @author PedaClic Team
 * @version 2.0.0
 */

import { Link } from 'react-router-dom';
import {
  GraduationCap,
  BookOpen,
  Trophy,
  CheckCircle,
  ArrowRight,
  Play,
  Zap,
  Shield,
  Clock
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNiveauxContenu } from '../hooks/useNiveauxContenu';
import { niveauxActifsTries } from '../services/niveauxService';
import { niveauVersSlug } from '../types/niveauxContenu.types';
import './Home.css';

/* ==================== COMPOSANT HOME ==================== */

const Home: React.FC = () => {
  const { currentUser } = useAuth();
  // Phase 44 — contenu des cartes « niveaux » (administrable)
  const { contenu: niveauxContenu } = useNiveauxContenu();

  return (
    <div className="home-page">
      {/* ===== HERO SECTION ===== */}
      <section className="home-page__hero">
        <div className="home-page__hero-content">
          {/* Titre principal */}
          <h1 className="home-page__hero-title">
            Prépare tes examens avec
            <span className="home-page__hero-highlight"> PedaClic</span>
          </h1>

          {/* Sous-titre */}
          <p className="home-page__hero-subtitle">
            La plateforme éducative qui accompagne les élèves sénégalais 
            du collège au lycée avec des cours, exercices et quiz de qualité.
          </p>

          {/* Boutons CTA */}
          <div className="home-page__hero-cta">
            {currentUser ? (
<Link to={currentUser.role === 'eleve' ? '/eleve/dashboard' : currentUser.role === 'prof' ? '/prof/dashboard' : currentUser.role === 'parent' ? '/parent/dashboard' : '/admin'} className="home-page__btn home-page__btn--primary">
                Accéder à mon espace
                <ArrowRight size={20} />
              </Link>
            ) : (
              <>
                <Link to="/inscription" className="home-page__btn home-page__btn--primary">
                  Commencer gratuitement
                  <ArrowRight size={20} />
                </Link>
                <Link to="/disciplines" className="home-page__btn home-page__btn--outline">
                  <Play size={18} />
                  Découvrir les cours
                </Link>
              </>
            )}
          </div>

        </div>

        {/* Image/Illustration */}
        <div className="home-page__hero-image">
          <div className="home-page__hero-illustration">
            <GraduationCap size={120} />
            <div className="home-page__hero-floating home-page__hero-floating--1">📚</div>
            <div className="home-page__hero-floating home-page__hero-floating--2">✨</div>
            <div className="home-page__hero-floating home-page__hero-floating--3">🎓</div>
          </div>
        </div>
      </section>

      {/* ===== BANDEAU INFO DÉVELOPPEMENT ===== */}
      <div className="home-page__dev-banner">
        <div className="home-page__container">
          <p>
            Ce site est en cours de développement ; certains contenus affichés sont fournis
            à titre purement indicatif et peuvent être modifiés lors de mises à jour ultérieures.
          </p>
        </div>
      </div>

      {/* ===== SECTION NIVEAUX ===== */}
      <section className="home-page__levels">
        <div className="home-page__container">
          <h2 className="home-page__section-title">
            Tous les niveaux, toutes les matières
          </h2>
          <p className="home-page__section-subtitle">
            De la maternelle au lycée, accompagnons chaque élève vers la réussite
          </p>

          {/* Phase 44 — Cartes générées depuis settings/niveaux (admin : /admin/niveaux).
              Valeurs par défaut identiques à l'ancien contenu codé en dur. */}
          <div className="home-page__levels-grid home-page__levels-grid--5">
            {niveauxActifsTries(niveauxContenu).map((niveau) => {
              const n = niveauxContenu[niveau];
              return (
                <Link key={niveau} to={`/niveaux/${niveauVersSlug(niveau)}`} className="home-page__level-card">
                  {/* Icône — classe CSS d'origine conservée (maternelle, college…, formation) */}
                  <div className={`home-page__level-icon home-page__level-icon--${niveau === 'formation_libre' ? 'formation' : niveau}`}>
                    {n.icone}
                  </div>
                  <h3>{n.titre}</h3>
                  <p>{n.sousTitre}</p>
                  <ul>
                    {n.pointsForts.map((point, i) => (
                      <li key={i}><CheckCircle size={16} /> {point}</li>
                    ))}
                  </ul>
                  <span className="home-page__level-link">
                    {n.ctaLabel} <ArrowRight size={16} />
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===== SECTION FONCTIONNALITÉS ===== */}
      <section className="home-page__features">
        <div className="home-page__container">
          <h2 className="home-page__section-title">
            Pourquoi choisir PedaClic ?
          </h2>
          <p className="home-page__section-subtitle">
            Des outils modernes pour une éducation de qualité
          </p>

          <div className="home-page__features-grid">
            {/* Feature 1 */}
            <div className="home-page__feature-card">
              <div className="home-page__feature-icon">
                <BookOpen size={28} />
              </div>
              <h3>Cours complets</h3>
              <p>
                Des cours structurés, organisés selon le programme sénégalais.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="home-page__feature-card">
              <div className="home-page__feature-icon home-page__feature-icon--secondary">
                <Zap size={28} />
              </div>
              <h3>Quiz interactifs</h3>
              <p>
                Testez vos connaissances avec des quiz adaptés à chaque niveau 
                et obtenez un feedback instantané.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="home-page__feature-card">
              <div className="home-page__feature-icon home-page__feature-icon--warning">
                <Trophy size={28} />
              </div>
              <h3>Suivi de progression</h3>
              <p>
                Visualisez vos progrès et identifiez vos points faibles 
                pour cibler vos révisions.
              </p>
            </div>

            {/* Feature 4 */}
            <div className="home-page__feature-card">
              <div className="home-page__feature-icon home-page__feature-icon--success">
                <Shield size={28} />
              </div>
              <h3>Pensé par un enseignant</h3>
              <p>
                Une plateforme conçue par un professeur en exercice, à partir 
                des besoins réels de la classe.
              </p>
            </div>

            {/* Feature 5 */}
            <div className="home-page__feature-card">
              <div className="home-page__feature-icon home-page__feature-icon--info">
                <Clock size={28} />
              </div>
              <h3>Accessible 24/7</h3>
              <p>
                Étudiez à votre rythme, où que vous soyez, 
                sur ordinateur, tablette ou smartphone.
              </p>
            </div>

          </div>
        </div>
      </section>

      {/* ===== SECTION CTA PREMIUM ===== */}
      <section className="home-page__premium">
        <div className="home-page__container">
          <div className="home-page__premium-content">
            <div className="home-page__premium-text">
              <span className="home-page__premium-badge">⭐ Premium</span>
              <h2>Passez à la vitesse supérieure</h2>
              <p>
                Des formules à la carte ou un accès illimité à tous les cours,{' '}
                <strong>dès 10 000 FCFA pour 3 mois</strong>.
              </p>
              <ul className="home-page__premium-features">
                <li><CheckCircle size={18} /> Quiz réservés aux abonnés</li>
                <li><CheckCircle size={18} /> Corrections détaillées des exercices</li>
                <li><CheckCircle size={18} /> Sans renouvellement automatique</li>
              </ul>
              <Link to="/premium" className="home-page__btn home-page__btn--premium">
                Découvrir Premium
                <ArrowRight size={20} />
              </Link>
            </div>
            <div className="home-page__premium-pricing">
              <div className="home-page__pricing-card">
                <h3>Accès illimité 1 an</h3>
                <div className="home-page__pricing-price">
                  <span className="home-page__pricing-amount">30 000</span>
                  <span className="home-page__pricing-currency">FCFA</span>
                  <span className="home-page__pricing-period">/an</span>
                </div>
                <p className="home-page__pricing-save">
                  Économisez 10 000 FCFA par rapport à 4 × 3 mois
                </p>
                <Link to="/premium" className="home-page__btn home-page__btn--primary home-page__btn--block">
                  Voir les formules
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== SECTION CTA FINAL ===== */}
      <section className="home-page__final-cta">
        <div className="home-page__container">
          <h2>Prêt à commencer ?</h2>
          <p>L'inscription est gratuite. Choisissez votre classe et ouvrez votre premier cours.</p>
          {!currentUser && (
            <Link to="/inscription" className="home-page__btn home-page__btn--large">
              Créer mon compte gratuit
              <ArrowRight size={24} />
            </Link>
          )}
        </div>
      </section>
    </div>
  );
};

export default Home;
