/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 6) : COPIES ET NOTES d'une évaluation surveillée
 * ============================================================================
 * Route : /prof/evaluations/:sessionId/copies
 * • Bilan : copies corrigées, à relire, validées, absents, moyenne.
 * • « Corriger les copies terminées » : appelle le serveur (le corrigé n'est
 *   jamais lu par le navigateur). Le serveur corrige aussi tout seul, toutes
 *   les 5 minutes, les évaluations dont le créneau est fermé.
 * • Tableau des élèves (mis à jour en direct) → « Ouvrir la copie ».
 * • Téléchargement des notes (CSV, lisible par Excel).
 *
 * Placement : src/pages/ProfEvaluationCopiesPage.tsx
 * ============================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { ecouterParticipants, ecouterSession, lancerCorrection } from '../services/evaluationCopiesService';
import { phaseSession } from '../services/evaluationSurveilleeService';
import type {
  EtatCorrectionParticipant,
  ParticipantEvaluation,
  SessionEvaluation,
} from '../types/evaluationSurveillee.types';
import { evaluationsSurveilleesVisibles } from '../config/phase67';
import '../styles/EvaluationSurveillee.css';

/* ── Libellés ── */
export function libelleEtatEleve(p: ParticipantEvaluation): string {
  switch (p.etat) {
    case 'en_attente': return 'Pas commencé';
    case 'en_cours': return 'En cours';
    case 'absent': return 'Absent';
    // Copie arrêtée par le professeur (étape 5) : une seule personne, ou tous
    case 'interrompu': return p.motifFin === 'cloture_globale' ? 'Arrêtée à la clôture' : 'Arrêtée par le professeur';
    case 'termine':
      switch (p.motifFin) {
        case 'echeance': return 'Temps écoulé';
        case 'seuil_sorties': return 'Remise auto (avertissements)';
        case 'fin_forcee': return 'Arrêtée par le professeur';
        case 'cloture_globale': return 'Arrêtée à la clôture';
        default: return 'Remise';
      }
    default: return '—';
  }
}

export const LIBELLE_CORRECTION: Record<EtatCorrectionParticipant | 'aucune', string> = {
  corrigee: 'Corrigée',
  a_revoir: 'À relire',
  validee: 'Validée',
  sans_copie: '—',
  erreur: 'Erreur',
  aucune: 'Non corrigée',
};

/** Note affichée à la française : 12,5 */
export const noteFr = (n?: number) => (typeof n === 'number' ? String(Math.round(n * 100) / 100).replace('.', ',') : '—');

/** Note définitive (visible par l'élève) ? */
const noteDefinitive = (p: ParticipantEvaluation) =>
  p.correction?.etat === 'corrigee' || p.correction?.etat === 'validee';

const ProfEvaluationCopiesPage: React.FC = () => {
  const { sessionId = '' } = useParams<{ sessionId: string }>();
  const { currentUser } = useAuth();
  const { toast } = useToast();

  // State
  const [session, setSession] = useState<SessionEvaluation | null | undefined>(undefined);
  const [participants, setParticipants] = useState<ParticipantEvaluation[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [correctionEnCours, setCorrectionEnCours] = useState(false);

  // Effects — écoutes en direct (session + copies)
  useEffect(() => {
    if (!sessionId) return;
    const surErreur = (e: Error) => setErreur(e.message || 'Lecture impossible.');
    const a = ecouterSession(sessionId, setSession, surErreur);
    const b = ecouterParticipants(sessionId, setParticipants, surErreur);
    return () => { a(); b(); };
  }, [sessionId]);

  // Bilan
  const bilan = useMemo(() => {
    const compte = (f: (p: ParticipantEvaluation) => boolean) => participants.filter(f).length;
    const definitives = participants.filter((p) => noteDefinitive(p) && typeof p.correction?.note20 === 'number');
    const moyenne = definitives.length
      ? definitives.reduce((t, p) => t + (p.correction!.note20 as number), 0) / definitives.length
      : null;
    return {
      total: participants.length,
      enCours: compte((p) => p.etat === 'en_cours' || p.etat === 'en_attente'),
      aCorriger: compte((p) => ['termine', 'interrompu'].includes(p.etat) && (!p.correction || p.correction.etat === 'erreur')),
      aRelire: compte((p) => p.correction?.etat === 'a_revoir'),
      definitives: definitives.length,
      absents: compte((p) => p.etat === 'absent'),
      moyenne,
    };
  }, [participants]);

  // Handlers
  const corriger = async () => {
    setCorrectionEnCours(true);
    try {
      const r = await lancerCorrection(sessionId);
      toast.success(
        r.nbCorriges > 0
          ? `${r.nbCorriges} copie(s) corrigée(s).${r.nbEnCours > 0 ? ` ${r.nbEnCours} élève(s) composent encore.` : ''}`
          : r.nbEnCours > 0
            ? `Aucune nouvelle copie : ${r.nbEnCours} élève(s) composent encore.`
            : 'Toutes les copies sont déjà corrigées.'
      );
    } catch (e: any) {
      toast.error(e?.message || 'Correction impossible.');
    } finally {
      setCorrectionEnCours(false);
    }
  };

  /** Notes au format CSV (point-virgule, BOM : s'ouvre correctement dans Excel). */
  const telechargerCsv = () => {
    const echapper = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const lignes = [
      ['Élève', 'Classe', 'État', 'Avertissements', 'Note /20', 'Correction'],
      ...participants.map((p) => [
        p.eleveNom || '',
        p.groupeNom || '',
        libelleEtatEleve(p),
        String(p.nbSorties || 0),
        typeof p.correction?.note20 === 'number' ? noteFr(p.correction.note20) : '',
        LIBELLE_CORRECTION[p.correction?.etat || 'aucune'],
      ]),
    ];
    const csv = '\uFEFF' + lignes.map((l) => l.map(echapper).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `notes-${(session?.titre || 'evaluation').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Render states
  if (!evaluationsSurveilleesVisibles(currentUser?.role, currentUser?.email)) {
    return <div className="evs-page"><p>Cette fonction n'est pas encore disponible.</p></div>;
  }
  if (erreur) return <div className="evs-page"><p className="evs-erreur">Erreur : {erreur}</p></div>;
  if (session === undefined) return <div className="evs-page"><p>Chargement…</p></div>;
  if (session === null) return <div className="evs-page"><p className="evs-erreur">Évaluation introuvable.</p></div>;

  const phase = phaseSession(session);

  return (
    <div className="evs-page">
      {/* ===== En-tête ===== */}
      <div className="evs-entete-ligne">
        <Link to="/prof/evaluations" className="evs-retour">← Évaluations surveillées</Link>
      </div>
      <h1 className="evs-titre-page">Copies et notes</h1>
      <p className="evs-chapeau">
        <strong>{session.titre}</strong> · {session.nbQuestions} questions · {session.pointsMax} points
        {Object.values(session.groupeNoms || {}).length > 0 ? ` · ${Object.values(session.groupeNoms).join(', ')}` : ''}
      </p>

      {/* ===== Bilan ===== */}
      <section className="evs-carte">
        <div className="evs-bilan">
          <div className="evs-bilan-case"><span className="evs-bilan-nombre">{bilan.total}</span><span>élèves</span></div>
          <div className="evs-bilan-case"><span className="evs-bilan-nombre">{bilan.enCours}</span><span>en cours / pas commencé</span></div>
          <div className="evs-bilan-case evs-bilan-case--attention"><span className="evs-bilan-nombre">{bilan.aRelire}</span><span>à relire</span></div>
          <div className="evs-bilan-case evs-bilan-case--ok"><span className="evs-bilan-nombre">{bilan.definitives}</span><span>notes définitives</span></div>
          <div className="evs-bilan-case"><span className="evs-bilan-nombre">{bilan.absents}</span><span>absents</span></div>
          <div className="evs-bilan-case"><span className="evs-bilan-nombre">{bilan.moyenne === null ? '—' : noteFr(bilan.moyenne)}</span><span>moyenne /20</span></div>
        </div>

        {phase === 'en_cours' && (
          <p className="evs-aide">
            L'évaluation est ouverte : chaque copie peut être corrigée dès que l'élève l'a remise.
            Les autres le seront à la fin de leur temps (correction automatique toutes les 5 minutes).
          </p>
        )}
        {session.correction?.message && <p className="evs-aide">{session.correction.message}</p>}
        <p className="evs-aide">
          Les réponses écrites (réponses courtes, textes à compléter, essais) sont à relire : l'élève voit sa note
          seulement quand vous avez validé sa copie. Une copie sans réponse écrite est validée d'office.
        </p>

        <div className="evs-carte-actions">
          <button type="button" className="evs-btn evs-btn--principal" onClick={corriger} disabled={correctionEnCours || phase === 'a_venir'}>
            {correctionEnCours ? 'Correction…' : `Corriger les copies terminées${bilan.aCorriger ? ` (${bilan.aCorriger})` : ''}`}
          </button>
          <button type="button" className="evs-btn evs-btn--secondaire" onClick={telechargerCsv} disabled={participants.length === 0}>
            Télécharger les notes (CSV)
          </button>
        </div>
      </section>

      {/* ===== Tableau des copies ===== */}
      <section className="evs-carte">
        <table className="evs-table-copies">
          <thead>
            <tr>
              <th scope="col">Élève</th>
              <th scope="col">Classe</th>
              <th scope="col">État</th>
              <th scope="col">Avert.</th>
              <th scope="col">Note /20</th>
              <th scope="col">Correction</th>
              <th scope="col"><span className="evs-invisible">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {participants.map((p) => {
              const etatCorr = p.correction?.etat || 'aucune';
              const ouvrable = Boolean(p.correction?.resultatId);
              return (
                <tr key={p.eleveId}>
                  <td data-label="Élève"><strong>{p.eleveNom || p.eleveId}</strong></td>
                  <td data-label="Classe">{p.groupeNom || '—'}</td>
                  <td data-label="État">{libelleEtatEleve(p)}</td>
                  <td data-label="Avertissements" className={p.nbSorties > 0 ? 'evs-avert' : ''}>{p.nbSorties || 0}</td>
                  <td data-label="Note /20">
                    {typeof p.correction?.note20 === 'number' ? (
                      <span className={noteDefinitive(p) ? 'evs-note' : 'evs-note evs-note--provisoire'}>
                        {noteFr(p.correction.note20)}
                      </span>
                    ) : '—'}
                  </td>
                  <td data-label="Correction">
                    <span className={`evs-etat-corr evs-etat-corr--${etatCorr}`}>{LIBELLE_CORRECTION[etatCorr]}</span>
                  </td>
                  <td>
                    {ouvrable && (
                      <Link className="evs-btn evs-btn--secondaire evs-btn--petit" to={`/prof/evaluations/${sessionId}/copies/${p.eleveId}`}>
                        {etatCorr === 'a_revoir' ? 'Relire la copie' : 'Ouvrir la copie'}
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {participants.length === 0 && <p className="evs-aide">Aucun élève dans cette évaluation.</p>}
      </section>
    </div>
  );
};

export default ProfEvaluationCopiesPage;
