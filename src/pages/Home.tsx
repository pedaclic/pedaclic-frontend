/**
 * ============================================
 * PAGE HOME - Accueil PedaClic
 * ============================================
 * 
 * Design « Tissage et Cahier » (décembre 2026).
 * Sections, dans l'ordre :
 *   1. Présentation + page de cahier (exemple)
 *   2. Bandeau « en cours de développement »
 *   3. Niveaux, en couvertures de cahiers (contenu : /admin/niveaux)
 *   4. Ce que PedaClic apporte aux élèves
 *   5. Ce que PedaClic apporte aux professeurs
 *   6. Tarifs, lus dans types/premiumPlans.ts
 *   7. Inscription (visiteurs seulement)
 *
 * @author PedaClic Team
 * @version 3.0.0
 */

import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNiveauxContenu } from '../hooks/useNiveauxContenu';
import { niveauxActifsTries } from '../services/niveauxService';
import { niveauVersSlug } from '../types/niveauxContenu.types';
import { PLANS_A_LA_CARTE, PLANS_CLASSIQUES } from '../types/premiumPlans';
import './Home.css';
import { useEspacesVisibles } from '../hooks/useEspacesVisibles'; // Phase 80
import '../styles/Espaces.css';

/* ==================== CONTENUS FIXES ==================== */

/** Couleurs des couvertures, attribuées dans l'ordre d'affichage */
const COULEURS_COUVERTURE = ['ciel', 'safran', 'vert', 'indigo', 'brique'];

/** Apports pour les élèves */
const POUR_LES_ELEVES = [
  { titre: 'Cours complets', texte: 'Des cours structurés, organisés selon le programme sénégalais.' },
  { titre: 'Quiz interactifs', texte: 'Des quiz adaptés à chaque niveau, avec un résultat immédiat.' },
  { titre: 'Suivi de progression', texte: 'Vos progrès et vos points faibles, pour savoir quoi réviser.' },
  { titre: 'Accessible 24/7', texte: 'À votre rythme, sur ordinateur, tablette ou téléphone.' },
];

/** Apports pour les professeurs */
const POUR_LES_PROFS = [
  { titre: 'Cahier de textes', texte: 'Il suit votre emploi du temps et vous signale les séances à saisir.' },
  { titre: 'Évaluations surveillées', texte: 'La classe suivie en direct, puis la relecture des réponses écrites avant les notes.' },
  { titre: 'Notes et appel', texte: 'Groupe par groupe, avec le suivi de chaque élève.' },
  { titre: 'Générateur IA', texte: 'Des quiz, des fiches et des sujets, à relire et à adapter.' },
];

/** « 10000 » → « 10 000 FCFA » */
const prixFCFA = (prix: number): string => `${prix.toLocaleString('fr-FR')} FCFA`;

/* ==================== COMPOSANT HOME ==================== */

const Home: React.FC = () => {
  const { currentUser } = useAuth();
  // Phase 44 — contenu des cartes « niveaux » (administrable)
  const { contenu: niveauxContenu } = useNiveauxContenu();

  // Phase 80 — espaces thématiques + « Formation libre », dans l'ordre choisi par l'admin
  const espaces = useEspacesVisibles();
  const formation = niveauxContenu.formation_libre;
  const cartesEspaces = [
    ...espaces.map((e) => ({ to: `/espaces/${e.id}`, nom: e.nom, sousTitre: e.sousTitre, lien: e.ctaLabel, ordre: e.ordre })),
    ...(formation.actif
      ? [{ to: `/niveaux/${niveauVersSlug('formation_libre')}`, nom: formation.titre, sousTitre: formation.sousTitre, lien: formation.ctaLabel, ordre: formation.ordre }]
      : []),
  ].sort((a, b) => a.ordre - b.ordre);

  // Tarifs affichés : toujours ceux des formules réelles
  const unCours = PLANS_A_LA_CARTE.find((p) => p.id === 'a_la_carte_1');
  const unAn = PLANS_CLASSIQUES.find((p) => p.id === 'illimite_1an');

  return (
    <div className="accueil">
      {/* ===== 1. PRÉSENTATION ===== */}
      <section className="accueil__hero">
        <div className="accueil__hero-texte">
          <h1>Chaque leçon est un fil.</h1>
          <p>
            Cours, quiz, cahier de textes et évaluations, de la 6ème à la Terminale.
            Le professeur écrit, la classe suit, l'année prend forme.
          </p>

          {/* Boutons : selon que la personne est connectée ou non */}
          <div className="accueil__actions">
            {currentUser ? (
              <Link to={currentUser.role === 'eleve' ? '/eleve/dashboard' : currentUser.role === 'prof' ? '/prof/dashboard' : currentUser.role === 'parent' ? '/parent/dashboard' : '/admin'} className="accueil__btn accueil__btn--plein">
                Accéder à mon espace
                <ArrowRight size={20} />
              </Link>
            ) : (
              <>
                <Link to="/inscription" className="accueil__btn accueil__btn--plein">
                  Commencer gratuitement
                  <ArrowRight size={20} />
                </Link>
                <Link to="/disciplines" className="accueil__btn accueil__btn--contour">
                  Découvrir les cours
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Page de cahier : simple illustration, sans donnée réelle */}
        <figure className="accueil__cahier couverture">
          <div className="accueil__lecon page-seyes">
            <p className="accueil__lecon-entete">
              <span>Mardi, 10:10</span>
              <span>2nde, Français</span>
            </p>
            <p className="accueil__lecon-titre ecriture-cursive">Explication de texte</p>
            <p>
              Troisième partie et conclusion.
              <br />
              Figures de style : question rhétorique, chiasme, antithèse.
            </p>
          </div>
          <figcaption>Exemple de séance dans un cahier de textes</figcaption>
        </figure>
      </section>

      {/* ===== 2. BANDEAU INFO DÉVELOPPEMENT ===== */}
      <div className="accueil__info">
        <p>
          Ce site est en cours de développement ; certains contenus affichés sont fournis
          à titre purement indicatif et peuvent être modifiés lors de mises à jour ultérieures.
        </p>
      </div>

      {/* ===== 3. NIVEAUX ===== */}
      <section className="accueil__section accueil__section--teinte">
        <div className="accueil__conteneur">
          <div className="accueil__entete">
            <h2>Votre classe</h2>
            <p>De la 6ème à la Terminale, accompagnons chaque élève vers la réussite</p>
          </div>

          {/* Phase 44 — Cartes générées depuis settings/niveaux (admin : /admin/niveaux) */}
          <div className="accueil__niveaux">
            {niveauxActifsTries(niveauxContenu).filter((n) => n !== 'formation_libre').map((niveau, rang) => {
              const n = niveauxContenu[niveau];
              const couleur = COULEURS_COUVERTURE[rang % COULEURS_COUVERTURE.length];
              return (
                <Link
                  key={niveau}
                  to={`/niveaux/${niveauVersSlug(niveau)}`}
                  className={`accueil__niveau couverture couverture--${couleur}`}
                >
                  <span className="accueil__niveau-icone" aria-hidden="true">{n.icone}</span>
                  <h3>{n.titre}</h3>
                  <p>{n.sousTitre}</p>
                  <ul>
                    {n.pointsForts.map((point, i) => (
                      <li key={i}><Check size={16} aria-hidden="true" /> {point}</li>
                    ))}
                  </ul>
                  <span className="accueil__niveau-lien">
                    {n.ctaLabel} <ArrowRight size={16} />
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Phase 80 — espaces thématiques (admin : /admin/niveaux) */}
          {cartesEspaces.length > 0 && (
            <>
              <div className="accueil__entete accueil__entete--suite">
                <h2>Pour aller plus loin</h2>
                <p>Des espaces ouverts, en dehors du programme des classes</p>
              </div>
              <div className="accueil__espaces">
                {cartesEspaces.map((e) => (
                  <Link key={e.to} to={e.to} className="accueil__espace">
                    <h3>{e.nom}</h3>
                    {e.sousTitre && <p>{e.sousTitre}</p>}
                    <span>{e.lien} <ArrowRight size={16} aria-hidden="true" /></span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* ===== 4. ÉLÈVES ===== */}
      <section className="accueil__section">
        <div className="accueil__conteneur accueil__deux-colonnes">
          <div>
            <h2>Élèves, révisez sans vous disperser</h2>
            <p>Une plateforme conçue par un professeur en exercice, à partir des besoins réels de la classe.</p>
          </div>
          <div className="accueil__apports">
            {POUR_LES_ELEVES.map((a) => (
              <div key={a.titre}>
                <h3>{a.titre}</h3>
                <p>{a.texte}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== 5. PROFESSEURS ===== */}
      <section className="accueil__section accueil__section--indigo">
        <div className="accueil__conteneur accueil__deux-colonnes">
          <div>
            <h2>Professeurs, gardez votre temps pour la classe</h2>
            <p>
              Votre compte est ouvert après validation par l'équipe PedaClic.
              La plupart de ces outils demandent un compte Premium.
            </p>
          </div>
          <div className="accueil__apports">
            {POUR_LES_PROFS.map((a) => (
              <div key={a.titre}>
                <h3>{a.titre}</h3>
                <p>{a.texte}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== 6. TARIFS ===== */}
      <section className="accueil__section">
        <div className="accueil__conteneur accueil__deux-colonnes">
          <div>
            <h2>Des prix clairs, sans renouvellement automatique</h2>
            <p>
              Des formules à la carte ou un accès illimité à tous les cours, avec les quiz
              réservés aux abonnés et la correction détaillée des exercices.
            </p>
            <Link to="/premium" className="accueil__btn accueil__btn--contour">
              Découvrir Premium
              <ArrowRight size={20} />
            </Link>
          </div>
          <div className="accueil__tarifs">
            <h3>Formules élèves</h3>
            <dl>
              {unCours && (
                <div>
                  <dt>1 cours au choix, {unCours.duree}</dt>
                  <dd>{prixFCFA(unCours.prix)}</dd>
                </div>
              )}
              {PLANS_CLASSIQUES.map((p) => (
                <div key={p.id}>
                  <dt>Accès illimité, {p.nom}</dt>
                  <dd>{prixFCFA(p.prix)}</dd>
                </div>
              ))}
            </dl>
            {unAn?.economie && (
              <p>Avec la formule 1 an, économisez {unAn.economie}.</p>
            )}
            <Link to="/premium" className="accueil__btn accueil__btn--plein">
              Voir les formules
            </Link>
          </div>
        </div>
      </section>

      {/* ===== 7. INSCRIPTION (visiteurs seulement) ===== */}
      {!currentUser && (
        <section className="accueil__section accueil__section--teinte accueil__final">
          <h2>Prêt à commencer ?</h2>
          <p>L'inscription est gratuite. Choisissez votre classe et ouvrez votre premier cours.</p>
          <Link to="/inscription" className="accueil__btn accueil__btn--plein">
            Créer mon compte gratuit
            <ArrowRight size={20} />
          </Link>
        </section>
      )}
    </div>
  );
};

export default Home;
