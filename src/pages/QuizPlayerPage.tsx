/**
 * ============================================================
 * PEDACLIC — Phase 12 : Page Lecteur de Quiz (Élève)
 * Wrapper pour le composant QuizPlayer
 * Route: /quiz/:quizId
 * ============================================================
 */

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { QuizPlayer } from '../components/quiz/QuizPlayer';
import { getQuizAvance } from '../services/quizAdvancedService';
import AccesReserve from '../components/shared/AccesReserve'; // Phase 79
import type { QuizAvance } from '../types/quiz-advanced';

const QuizPlayerPage: React.FC = () => {
  const { quizId } = useParams<{ quizId: string }>();
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  const [quiz, setQuiz] = useState<QuizAvance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Phase 79 — visiteur : on ne sait pas encore s'il a droit à ce quiz */
  const [connexionRequise, setConnexionRequise] = useState(false);

  useEffect(() => {
    const loadQuiz = async () => {
      if (!quizId) {
        setError('ID du quiz manquant');
        setLoading(false);
        return;
      }

      setConnexionRequise(false);
      try {
        const data = await getQuizAvance(quizId);
        if (!data) {
          setError('Quiz introuvable');
          return;
        }

        // Vérifier accès Premium : OK si Premium OU si élève de la classe liée
        // OU (★ 06/12/2026) d'une classe du cahier dont une séance porte le quiz
        if (data.isPremium && !currentUser) {
          setConnexionRequise(true);
          return;
        }
        if (data.isPremium && !currentUser?.isPremium) {
          const qRattache = data as { groupeId?: string | null; cahierId?: string | null };
          let eleveDansClasse = false;
          if (currentUser?.uid && (qRattache.groupeId || qRattache.cahierId)) {
            const { getContexteEleve, quizRattacheAEleve } = await import('../services/contexteEleveService');
            eleveDansClasse = quizRattacheAEleve(qRattache, await getContexteEleve(currentUser.uid));
          }
          if (!eleveDansClasse) {
            setError('Ce quiz est réservé aux abonnés Premium');
            return;
          }
        }

        setQuiz(data);
      } catch (err: any) {
        console.error('Erreur chargement quiz:', err);
        // Quiz de classe : illisible sans compte (règles Firestore)
        if (err?.code === 'permission-denied' && !currentUser) {
          setConnexionRequise(true);
          return;
        }
        setError(err.message || 'Impossible de charger le quiz');
      } finally {
        setLoading(false);
      }
    };

    loadQuiz();
  }, [quizId, currentUser]);

  // ---- Chargement ----
  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem' }}>
        <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>📝</div>
        <p>Chargement du quiz...</p>
      </div>
    );
  }

  // ---- Visiteur non connecté (Phase 79) ----
  if (connexionRequise) {
    return (
      <AccesReserve
        titre="Connectez-vous pour ouvrir ce quiz"
        texte="Si ce quiz est destiné à votre classe, un compte élève gratuit, inscrit dans cette classe, suffit. Un quiz Premium demande sinon un abonnement."
        retour={{ to: '/quiz-gratuits', label: 'Voir les quiz gratuits' }}
      />
    );
  }

  // ---- Erreur ----
  if (error) {
    return (
      <div style={{ 
        textAlign: 'center', 
        padding: '3rem', 
        maxWidth: '500px', 
        margin: '2rem auto' 
      }}>
        <div style={{ 
          padding: '2rem',
          background: '#fef2f2',
          border: '1px solid #fecaca',
          borderRadius: '12px'
        }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>😕</div>
          <p style={{ color: '#991b1b', fontWeight: 600, marginBottom: '1rem' }}>
            {error}
          </p>
          {error.includes('Premium') && (
            <button
              onClick={() => navigate('/premium')}
              style={{
                padding: '0.6rem 1.5rem',
                background: 'var(--pc-600)',
                color: '#fff',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                marginRight: '0.5rem',
                fontWeight: 600,
              }}
            >
              🔒 Devenir Premium
            </button>
          )}
          <button
            onClick={() => navigate(-1)}
            style={{
              padding: '0.6rem 1.5rem',
              background: '#f3f4f6',
              color: '#374151',
              border: '1px solid #d1d5db',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            ← Retour
          </button>
        </div>
      </div>
    );
  }

  // ---- Quiz introuvable ----
  if (!quiz) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem' }}>
        <p>Quiz introuvable</p>
        <button onClick={() => navigate(-1)}>← Retour</button>
      </div>
    );
  }

  // ---- Rendu du player ----
  return (
    <QuizPlayer
      quiz={quiz}
      userId={currentUser?.uid || ''}
      onComplete={(result) => {
        console.log('✅ Quiz terminé — Note:', result.note20, '/20');
      }}
      onQuit={() => {
        const dash = currentUser?.role === 'eleve' ? '/eleve/dashboard'
          : currentUser?.role === 'prof' ? '/prof/dashboard'
          : currentUser?.role === 'parent' ? '/parent/dashboard'
          : '/admin';
        navigate(dash);
      }}
    />
  );
};

export default QuizPlayerPage;
