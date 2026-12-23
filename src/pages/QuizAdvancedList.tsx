/**
 * ============================================================
 * PEDACLIC — Phase 12 : Liste des Quiz Avancés (Admin/Prof)
 * Affiche tous les quiz v2 avec actions : modifier, tester, supprimer
 * Route: /admin/quiz-avance
 * ============================================================
 */

import React, { useState, useEffect } from 'react';
import { X, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getAllQuizzes, deleteQuizAvance } from '../services/quizAdvancedService';
import type { QuizAvance } from '../types/quiz-advanced';
import { TYPE_QUESTION_LABELS } from '../types/quiz-advanced';
import { useToast } from '../contexts/ToastContext';
/* ★ Phase 60 — affichage de la classe / du groupe ciblé */
import { getCiblesQuiz, libelleCible } from '../services/quizCibleService';

const QuizAdvancedList: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { toast } = useToast();

  const [quizzes, setQuizzes] = useState<QuizAvance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  /* ★ Phase 60 — table id du groupe → libellé (archivés inclus) */
  const [libellesCibles, setLibellesCibles] = useState<Record<string, string>>({});

  // ==================== CHARGEMENT ====================

  useEffect(() => {
    loadQuizzes();
  }, []);

  const loadQuizzes = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getAllQuizzes();
      setQuizzes(data);
      // ★ Phase 60 — libellés des groupes liés (non bloquant)
      const ids = data.map((q) => q.groupeId).filter(Boolean) as string[];
      if (ids.length > 0) {
        getCiblesQuiz({ inclureIds: ids })
          .then((cibles) =>
            setLibellesCibles(Object.fromEntries(cibles.map((c) => [c.id, libelleCible(c, true)])))
          )
          .catch(() => undefined);
      }
    } catch (err: any) {
      console.error('Erreur chargement quiz:', err);
      setError('Impossible de charger les quiz');
    } finally {
      setLoading(false);
    }
  };

  // ==================== SUPPRESSION ====================

  const handleDelete = async (quizId: string) => {
    try {
      await deleteQuizAvance(quizId);
      setQuizzes(prev => prev.filter(q => q.id !== quizId));
      setDeleteConfirm(null);
    } catch (err: any) {
      console.error('Erreur suppression:', err);
      toast.error('Erreur lors de la suppression : ' + err.message);
    }
  };

  // ==================== HELPERS ====================

  /** Compte les types de questions dans un quiz */
  const getTypesResume = (quiz: QuizAvance): string => {
    const counts: Record<string, number> = {};
    quiz.questions.forEach(q => {
      counts[q.type] = (counts[q.type] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([type, count]) => `${count} ${TYPE_QUESTION_LABELS[type as keyof typeof TYPE_QUESTION_LABELS] || type}`)
      .join(', ');
  };

  /** Formater la date */
  const formatDate = (date: any): string => {
    if (!date) return '—';
    const d = date.toDate ? date.toDate() : new Date(date);
    return d.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  /** Calcul du score total */
  const getScoreTotal = (quiz: QuizAvance): number => {
    return quiz.questions.reduce((sum, q) => sum + q.points, 0);
  };

  // ==================== RENDU ====================

  return (
    <div>

      {/* ---- En-tête ---- */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem'
      }}>
        <div>
          <h1 className="admin-page-header__title">
            Quiz avancés
          </h1>
          <p style={{ color: 'var(--color-text-light)', margin: '0.25rem 0 0', fontSize: '0.9rem' }}>
            {quizzes.length} quiz créé{quizzes.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={() => navigate('/admin/quiz-avance/nouveau')}
          className="btn btn--primary"
        >
          Nouveau quiz avancé
        </button>
      </div>

      {/* ---- Erreur ---- */}
      {error && (
        <div style={{
          padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca',
          borderRadius: '8px', color: '#991b1b', marginBottom: '1rem'
        }}>
          {error}
          <button onClick={loadQuizzes} style={{
            marginLeft: '1rem', padding: '0.3rem 0.8rem', background: 'var(--color-bg)',
            border: '1px solid var(--color-border)', borderRadius: '6px', cursor: 'pointer'
          }}>
            Réessayer
          </button>
        </div>
      )}

      {/* ---- Chargement ---- */}
      {loading && (
        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-light)' }}>
          Chargement des quiz...
        </div>
      )}

      {/* ---- Liste vide ---- */}
      {!loading && quizzes.length === 0 && !error && (
        <div style={{
          textAlign: 'center', padding: '3rem', background: 'var(--color-bg-secondary)',
          borderRadius: '12px', border: '1px solid var(--color-border)'
        }}>
          <h3 style={{ color: 'var(--color-text)', marginBottom: '0.5rem' }}>Aucun quiz avancé</h3>
          <p style={{ color: 'var(--color-text-light)', marginBottom: '1.5rem' }}>
            Créez votre premier quiz multi-types avec l'éditeur riche !
          </p>
          <button
            onClick={() => navigate('/admin/quiz-avance/nouveau')}
            className="btn btn--primary"
          >
            Créer un quiz
          </button>
        </div>
      )}

      {/* ---- Liste des quiz ---- */}
      {!loading && quizzes.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {quizzes.map(quiz => (
            <div
              key={quiz.id}
              style={{
                background: 'var(--color-bg)', borderRadius: '12px', border: '1px solid var(--color-border)',
                padding: '1.25rem', boxShadow: 'none',
                transition: 'box-shadow 0.2s',
              }}
            >
              {/* ---- Ligne principale ---- */}
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
                flexWrap: 'wrap', gap: '1rem'
              }}>
                {/* Info quiz */}
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
                      {quiz.titre}
                    </h3>
                    {quiz.isPremium && (
                      <span className="badge">
                        Premium
                      </span>
                    )}
                    {/* ★ Phase 60 — classe / groupe ciblé */}
                    {quiz.groupeId && (
                      <span
                        title="Réservé aux élèves de ce groupe"
                        className="badge"
                      >
                        {libellesCibles[quiz.groupeId] ?? (Object.keys(libellesCibles).length > 0 ? 'Classe supprimée' : 'Classe liée')}
                      </span>
                    )}
                  </div>

                  {/* Badges info */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.5rem' }}>
                    <span className="badge">
                      {quiz.questions.length} question{quiz.questions.length !== 1 ? 's' : ''}
                    </span>
                    <span className="badge">
                      {getScoreTotal(quiz)} pts
                    </span>
                    <span className="badge">
                      {quiz.duree} min
                    </span>
                  </div>

                  {/* Types de questions */}
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-text-light)', margin: 0 }}>
                    Types : {getTypesResume(quiz)}
                  </p>
                  <p style={{ fontSize: '0.75rem', color: 'var(--color-text-light)', margin: '0.25rem 0 0' }}>
                    Créé le {formatDate(quiz.createdAt)}
                  </p>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0, flexWrap: 'wrap' }}>
                  {/* Tester le quiz (comme élève) */}
                  <button
                    onClick={() => navigate(`/quiz-avance/${quiz.id}`)}
                    title="Tester le quiz"
                    className="btn btn--outline btn--sm"
                  >
                    Tester
                  </button>

                  {/* Modifier */}
                  <button
                    onClick={() => navigate(`/admin/quiz-avance/modifier/${quiz.id}`)}
                    title="Modifier le quiz"
                    className="btn btn--outline btn--sm"
                  >
                    Modifier
                  </button>

                  {/* Copier le lien élève */}
                  <button
                    onClick={() => {
                      const url = `${window.location.origin}/quiz-avance/${quiz.id}`;
                      navigator.clipboard.writeText(url).then(() => {
                        toast.success('Lien copié ! Partagez-le aux élèves.');
                      });
                    }}
                    title="Copier le lien pour les élèves"
                    className="btn btn--outline btn--sm"
                  >
                    Lien
                  </button>

                  {/* Supprimer */}
                  {deleteConfirm === quiz.id ? (
                    <div style={{ display: 'flex', gap: '0.3rem' }}>
                      <button
                        onClick={() => handleDelete(quiz.id)}
                        className="btn btn--danger btn--sm"
                      >
                        Confirmer
                      </button>
                      <button
                        aria-label="Annuler la suppression"
                        onClick={() => setDeleteConfirm(null)}
                        className="btn btn--outline btn--sm"
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteConfirm(quiz.id)}
                      title="Supprimer le quiz"
                      className="table-action-btn table-action-btn--delete"
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default QuizAdvancedList;
