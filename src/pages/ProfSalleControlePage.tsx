/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 5) : SALLE DE CONTRÔLE d'une évaluation surveillée
 * ============================================================================
 * Route : /prof/evaluations/:sessionId
 * • À venir   : modification du titre, du créneau, de la durée et du seuil ;
 *               annulation ; liste des élèves ciblés.
 * • En cours  : suivi EN DIRECT de chaque élève (état, progression, temps
 *               écoulé / restant, avertissements, connexion), filtres, tri,
 *               recherche ; journal d'un élève ; fin forcée (un, une sélection,
 *               tous) ; prolongation (5, 10, 15 min ou autre).
 * • Terminée  : bilan et accès à « Copies et notes ».
 * L'heure de référence est l'heure du SERVEUR (useHorlogeServeur), comme chez l'élève.
 *
 * Placement : src/pages/ProfSalleControlePage.tsx
 * ============================================================================
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useHorlogeServeur } from '../hooks/useHorlogeServeur';
import { ecouterParticipants, ecouterSession } from '../services/evaluationCopiesService';
import { annulerEvaluation, phaseSession } from '../services/evaluationSurveilleeService';
import {
  PROLONGATION_MAX,
  arreterCopies,
  arreterPourTous,
  ecouterEvenements,
  modifierAvantOuverture,
  prolonger,
} from '../services/evaluationControleService';
import { libelleEtatEleve } from './ProfEvaluationCopiesPage';
import {
  SEUIL_DECONNEXION_MS,
  echeanceParticipant,
  type EvenementSurveillance,
  type ParticipantEvaluation,
  type PhaseSession,
  type SessionEvaluation,
} from '../types/evaluationSurveillee.types';
import { evaluationsSurveilleesVisibles } from '../config/phase67';
import '../styles/EvaluationSurveillee.css';

/* ─────────────────────────────────────────────────────────────
   Outils d'affichage
   ───────────────────────────────────────────────────────────── */

/** 75 000 ms → « 1:15 » ; 3 725 000 → « 1:02:05 » */
const chrono = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const heure = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const heureSec = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
/** Date → valeur d'un <input type="datetime-local"> (heure locale). */
const versChampDate = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

const LIBELLE_PHASE: Record<PhaseSession, string> = {
  en_cours: 'En cours', a_venir: 'À venir', terminee: 'Terminée', annulee: 'Annulée',
};
const LIBELLE_EVENEMENT: Record<string, string> = {
  onglet_cache: "A quitté l'onglet ou l'application",
  perte_focus: 'A quitté la fenêtre',
  sortie_plein_ecran: 'Est sorti du plein écran',
  collage: 'A tenté de coller du texte',
  reconnexion: 'Reconnexion après une coupure',
};

type Filtre = 'tous' | 'en_cours' | 'en_attente' | 'termines' | 'alertes' | 'deconnectes';
type Tri = 'nom' | 'alertes' | 'progression' | 'restant';

/** Élève modifiable (arrêt, prolongation) ? */
const actif = (p: ParticipantEvaluation) => p.etat === 'en_cours' || p.etat === 'en_attente';

/* ─────────────────────────────────────────────────────────────
   Fenêtre modale simple et accessible (Échap ferme, focus initial)
   ───────────────────────────────────────────────────────────── */
const Modale: React.FC<{ titre: string; onFermer: () => void; children: React.ReactNode }> = ({ titre, onFermer, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, button')?.focus();
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') onFermer(); };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [onFermer]);
  return (
    <div className="evs-voile" onClick={onFermer}>
      <div className="evs-modale" role="dialog" aria-modal="true" aria-label={titre} ref={ref} onClick={(e) => e.stopPropagation()}>
        <h2 className="evs-modale-titre">{titre}</h2>
        {children}
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────
   Page
   ───────────────────────────────────────────────────────────── */
const ProfSalleControlePage: React.FC = () => {
  const { sessionId = '' } = useParams<{ sessionId: string }>();
  const { currentUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { maintenant } = useHorlogeServeur();

  // State — données en direct
  const [session, setSession] = useState<SessionEvaluation | null | undefined>(undefined);
  const [participants, setParticipants] = useState<ParticipantEvaluation[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  // State — affichage
  const [filtre, setFiltre] = useState<Filtre>('tous');
  const [tri, setTri] = useState<Tri>('alertes');
  const [recherche, setRecherche] = useState('');
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [eleveOuvert, setEleveOuvert] = useState<string | null>(null);
  const [journal, setJournal] = useState<EvenementSurveillance[]>([]);
  // State — fenêtres et envois
  const [modale, setModale] = useState<null | 'arret_tous' | 'arret_selection' | 'prolonger' | 'annuler'>(null);
  const [ciblesModale, setCiblesModale] = useState<ParticipantEvaluation[]>([]);
  const [confirmation, setConfirmation] = useState('');
  const [minutes, setMinutes] = useState('10');
  const [envoi, setEnvoi] = useState(false);

  // Effects — écoutes en direct (session + fiches élèves)
  useEffect(() => {
    if (!sessionId) return;
    const surErreur = (e: Error) => setErreur(e.message || 'Lecture impossible.');
    const a = ecouterSession(sessionId, setSession, surErreur);
    const b = ecouterParticipants(sessionId, setParticipants, surErreur);
    return () => { a(); b(); };
  }, [sessionId]);

  // Effects — journal de l'élève ouvert, en direct
  useEffect(() => {
    if (!eleveOuvert) { setJournal([]); return; }
    return ecouterEvenements(sessionId, eleveOuvert, setJournal, () => setJournal([]));
  }, [sessionId, eleveOuvert]);

  // Effects — une sélection ne garde que des élèves encore modifiables
  useEffect(() => {
    setSelection((s) => {
      const garde = new Set([...s].filter((id) => participants.some((p) => p.eleveId === id && actif(p))));
      return garde.size === s.size ? s : garde;
    });
  }, [participants]);

  /* ── Valeurs calculées par élève ── */
  const lignes = useMemo(() => {
    if (!session) return [];
    return participants.map((p) => {
      const demarre = p.demarreLe?.toMillis?.() ?? null;
      const echeance = echeanceParticipant(session, p);
      const derniere = p.derniereActivite?.toMillis?.() ?? null;
      const deconnecteDepuis =
        p.etat === 'en_cours' && derniere !== null && maintenant - derniere > SEUIL_DECONNEXION_MS ? maintenant - derniere : null;
      return {
        p,
        ecoule: demarre !== null && p.etat === 'en_cours' ? maintenant - demarre : null,
        restant: echeance !== null && p.etat === 'en_cours' ? echeance - maintenant : null,
        duree: demarre !== null && p.termineLe?.toMillis ? p.termineLe.toMillis() - demarre : null,
        progression: session.nbQuestions > 0 ? Math.min(1, (p.nbRepondues || 0) / session.nbQuestions) : 0,
        deconnecteDepuis,
      };
    });
  }, [participants, session, maintenant]);

  const compteurs = useMemo(() => ({
    en_attente: lignes.filter((l) => l.p.etat === 'en_attente').length,
    en_cours: lignes.filter((l) => l.p.etat === 'en_cours').length,
    termines: lignes.filter((l) => l.p.etat === 'termine' || l.p.etat === 'interrompu').length,
    absents: lignes.filter((l) => l.p.etat === 'absent').length,
    alertes: lignes.filter((l) => (l.p.nbSorties || 0) > 0).length,
    deconnectes: lignes.filter((l) => l.deconnecteDepuis !== null).length,
  }), [lignes]);

  const affichees = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const garde = lignes.filter((l) => {
      if (q && !`${l.p.eleveNom} ${l.p.groupeNom || ''}`.toLowerCase().includes(q)) return false;
      switch (filtre) {
        case 'en_cours': return l.p.etat === 'en_cours';
        case 'en_attente': return l.p.etat === 'en_attente';
        case 'termines': return ['termine', 'interrompu', 'absent'].includes(l.p.etat);
        case 'alertes': return (l.p.nbSorties || 0) > 0;
        case 'deconnectes': return l.deconnecteDepuis !== null;
        default: return true;
      }
    });
    const nom = (a: typeof garde[0], b: typeof garde[0]) => (a.p.eleveNom || '').localeCompare(b.p.eleveNom || '', 'fr');
    return garde.sort((a, b) => {
      if (tri === 'alertes') return (b.p.nbSorties || 0) - (a.p.nbSorties || 0) || nom(a, b);
      if (tri === 'progression') return b.progression - a.progression || nom(a, b);
      if (tri === 'restant') return (a.restant ?? Infinity) - (b.restant ?? Infinity) || nom(a, b);
      return nom(a, b);
    });
  }, [lignes, filtre, tri, recherche]);

  const selectionnables = affichees.filter((l) => actif(l.p));
  const toutCoche = selectionnables.length > 0 && selectionnables.every((l) => selection.has(l.p.eleveId));
  const selectionnes = participants.filter((p) => selection.has(p.eleveId));

  /* ── Handlers ── */
  const basculer = (id: string) =>
    setSelection((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const basculerTout = () =>
    setSelection(toutCoche ? new Set() : new Set(selectionnables.map((l) => l.p.eleveId)));

  const ouvrirModale = (type: NonNullable<typeof modale>, cibles: ParticipantEvaluation[] = []) => {
    setCiblesModale(cibles);
    setConfirmation('');
    setModale(type);
  };
  const fermerModale = () => { if (!envoi) setModale(null); };

  const executer = async (action: () => Promise<string>) => {
    setEnvoi(true);
    try {
      toast.success(await action());
      setModale(null);
      setSelection(new Set());
    } catch (e: any) {
      toast.error(e?.message || 'Action impossible. Réessayez.');
    } finally {
      setEnvoi(false);
    }
  };

  const confirmerArretTous = () => executer(async () => {
    const n = await arreterPourTous(sessionId, participants, currentUser!.uid);
    return `Évaluation arrêtée pour tous (${n} copie(s) en cours). Correction lancée.`;
  });
  const confirmerArretSelection = () => executer(async () => {
    const n = await arreterCopies(sessionId, ciblesModale, currentUser!.uid);
    return n > 0 ? `${n} copie(s) arrêtée(s). Correction lancée.` : 'Aucune copie en cours parmi ces élèves.';
  });
  const confirmerProlongation = () => executer(async () => {
    const n = Number(minutes);
    const r = await prolonger(sessionId, ciblesModale, n);
    return `${r.prolonges} élève(s) : + ${n} min.` + (r.plafonnes ? ` ${r.plafonnes} déjà au maximum (${PROLONGATION_MAX} min).` : '');
  });
  const confirmerAnnulation = () => executer(async () => {
    await annulerEvaluation(sessionId);
    navigate('/prof/evaluations');
    return 'Évaluation annulée.';
  });

  /* ── Render states ── */
  if (!evaluationsSurveilleesVisibles(currentUser?.role, currentUser?.email)) {
    return <div className="evs-page"><p>Cette fonction n'est pas encore disponible.</p></div>;
  }
  if (erreur) return <div className="evs-page"><p className="evs-erreur">Erreur : {erreur}</p></div>;
  if (session === undefined) return <div className="evs-page"><p>Chargement…</p></div>;
  if (session === null) return <div className="evs-page"><p className="evs-erreur">Évaluation introuvable.</p></div>;

  const phase = phaseSession(session, maintenant);
  const debutMs = session.debutLe.toMillis();
  const finMs = session.finLe.toMillis();
  // Prolongations au-delà de la fermeture : l'épreuve continue pour ces élèves
  const enCoursApresFermeture = phase === 'terminee' && session.etat === 'programmee' && compteurs.en_cours > 0;
  const enDirect = phase === 'en_cours' || enCoursApresFermeture;
  const ouvert = lignes.find((l) => l.p.eleveId === eleveOuvert) || null;

  return (
    <div className="evs-page evs-page--controle">
      {/* ===== En-tête ===== */}
      <div className="evs-entete-ligne">
        <Link to="/prof/evaluations" className="evs-retour">← Évaluations surveillées</Link>
        {phase !== 'a_venir' && phase !== 'annulee' && (
          <Link to={`/prof/evaluations/${sessionId}/copies`} className="evs-retour">Copies et notes →</Link>
        )}
      </div>
      <div className="evs-controle-entete">
        <div>
          <div className="evs-carte-haut">
            <span className={`evs-badge evs-badge--${enCoursApresFermeture ? 'en_cours' : phase}`}>
              {enCoursApresFermeture ? 'Temps supplémentaire' : LIBELLE_PHASE[phase]}
            </span>
            <h1 className="evs-titre-page evs-titre-page--compact">{session.titre}</h1>
          </div>
          <p className="evs-chapeau">
            {Object.values(session.groupeNoms || {}).join(', ') || 'Élèves choisis'} · {session.eleveIds.length} élève(s) ciblé(s) ·{' '}
            {session.nbQuestions} questions{session.dureeMinutes ? ` · ${session.dureeMinutes} min par élève` : ''}
          </p>
        </div>
        <div className="evs-controle-horloge" aria-live="off">
          {phase === 'a_venir' && <>Ouvre à {heure(debutMs)}<span>dans {chrono(debutMs - maintenant)}</span></>}
          {phase === 'en_cours' && <>Ferme à {heure(finMs)}<span>dans {chrono(finMs - maintenant)}</span></>}
          {phase === 'terminee' && !enCoursApresFermeture && <>Fermée à {heure(finMs)}</>}
          {enCoursApresFermeture && <>Fermée à {heure(finMs)}<span>{compteurs.en_cours} élève(s) avec du temps en plus</span></>}
        </div>
      </div>

      {/* ===== À venir : modification avant l'ouverture ===== */}
      {phase === 'a_venir' && (
        <FormulaireModification
          session={session}
          onAnnuler={() => ouvrirModale('annuler')}
          onEnregistre={() => toast.success('Évaluation modifiée.')}
          onErreur={(m) => toast.error(m)}
        />
      )}

      {/* ===== Compteurs ===== */}
      <section className="evs-carte">
        <div className="evs-bilan">
          {([
            ['en_attente', compteurs.en_attente, 'en attente', ''],
            ['en_cours', compteurs.en_cours, 'en cours', ''],
            ['termines', compteurs.termines, 'remis / arrêtés', 'evs-bilan-case--ok'],
            ['termines', compteurs.absents, 'absents', ''],
            ['alertes', compteurs.alertes, 'avec avertissement', compteurs.alertes ? 'evs-bilan-case--attention' : ''],
            ['deconnectes', compteurs.deconnectes, 'déconnectés', compteurs.deconnectes ? 'evs-bilan-case--attention' : ''],
          ] as [Filtre, number, string, string][]).map(([f, n, libelle, cls], i) => (
            <button
              key={i}
              type="button"
              className={`evs-bilan-case evs-bilan-case--bouton ${cls} ${filtre === f ? 'evs-bilan-case--actif' : ''}`}
              onClick={() => setFiltre(filtre === f ? 'tous' : f)}
              aria-pressed={filtre === f}
            >
              <span className="evs-bilan-nombre">{n}</span><span>{libelle}</span>
            </button>
          ))}
        </div>
        {enDirect && (
          <div className="evs-carte-actions">
            <button type="button" className="evs-btn evs-btn--danger" onClick={() => ouvrirModale('arret_tous')}>
              Arrêter pour tous
            </button>
            <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => ouvrirModale('prolonger', participants.filter(actif))}>
              Ajouter du temps à tous
            </button>
          </div>
        )}
        {phase === 'terminee' && !enCoursApresFermeture && (
          <div className="evs-carte-actions">
            <Link className="evs-btn evs-btn--principal" to={`/prof/evaluations/${sessionId}/copies`}>Copies et notes</Link>
          </div>
        )}
      </section>

      {/* ===== Filtres ===== */}
      <section className="evs-carte">
        <div className="evs-filtres">
          <label className="evs-champ evs-champ--ligne">
            Afficher
            <select value={filtre} onChange={(e) => setFiltre(e.target.value as Filtre)}>
              <option value="tous">Tous les élèves</option>
              <option value="en_cours">En cours</option>
              <option value="en_attente">En attente</option>
              <option value="termines">Remis, arrêtés, absents</option>
              <option value="alertes">Avec avertissement</option>
              <option value="deconnectes">Déconnectés</option>
            </select>
          </label>
          <label className="evs-champ evs-champ--ligne">
            Trier par
            <select value={tri} onChange={(e) => setTri(e.target.value as Tri)}>
              <option value="alertes">Avertissements</option>
              <option value="nom">Nom</option>
              <option value="progression">Progression</option>
              <option value="restant">Temps restant</option>
            </select>
          </label>
          <label className="evs-champ evs-champ--ligne evs-champ--large">
            Rechercher
            <input type="search" value={recherche} placeholder="Nom ou classe…" onChange={(e) => setRecherche(e.target.value)} />
          </label>
        </div>

        {/* ===== Tableau des élèves (cartes sur téléphone) ===== */}
        <table className="evs-table-copies evs-table-controle">
          <thead>
            <tr>
              <th scope="col">
                {enDirect || phase === 'a_venir' ? (
                  <input type="checkbox" aria-label="Tout sélectionner" checked={toutCoche} onChange={basculerTout} disabled={selectionnables.length === 0} />
                ) : <span className="evs-invisible">Sélection</span>}
              </th>
              <th scope="col">Élève</th>
              <th scope="col">État</th>
              <th scope="col">Progression</th>
              <th scope="col">Temps</th>
              <th scope="col">Avert.</th>
              <th scope="col">Connexion</th>
            </tr>
          </thead>
          <tbody>
            {affichees.map((l) => {
              const p = l.p;
              const choisissable = actif(p) && (enDirect || phase === 'a_venir');
              return (
                <tr
                  key={p.eleveId}
                  className={`evs-ligne-eleve${eleveOuvert === p.eleveId ? ' evs-ligne-eleve--ouverte' : ''}`}
                  onClick={() => setEleveOuvert(p.eleveId)}
                >
                  <td onClick={(e) => e.stopPropagation()}>
                    {choisissable && (
                      <input type="checkbox" aria-label={`Sélectionner ${p.eleveNom}`} checked={selection.has(p.eleveId)} onChange={() => basculer(p.eleveId)} />
                    )}
                  </td>
                  <td data-label="Élève">
                    <button type="button" className="evs-lien evs-lien--nom" onClick={(e) => { e.stopPropagation(); setEleveOuvert(p.eleveId); }}>
                      {p.eleveNom || p.eleveId}
                    </button>
                    <span className="evs-aide"> {p.groupeNom || ''}</span>
                  </td>
                  <td data-label="État">
                    {libelleEtatEleve(p)}
                    {(p.prolongationMinutes || 0) > 0 && <span className="evs-aide"> (+{p.prolongationMinutes} min)</span>}
                  </td>
                  <td data-label="Progression">
                    {p.etat === 'en_attente' || p.etat === 'absent' ? '—' : (
                      <span className="evs-progression">
                        <span className="evs-progression-barre" aria-hidden="true">
                          <span style={{ width: `${Math.round(l.progression * 100)}%` }} />
                        </span>
                        {p.nbRepondues || 0}/{session.nbQuestions}
                      </span>
                    )}
                  </td>
                  <td data-label="Temps">
                    {l.ecoule !== null && l.restant !== null ? (
                      <span className={l.restant < 2 * 60_000 ? 'evs-temps evs-temps--fin' : 'evs-temps'}>
                        {chrono(l.ecoule)} · reste {chrono(l.restant)}
                      </span>
                    ) : l.duree !== null ? chrono(l.duree) : '—'}
                  </td>
                  <td data-label="Avertissements" className={(p.nbSorties || 0) > 0 ? 'evs-avert' : ''}>
                    {p.nbSorties || 0}
                    {p.derniereSortieLe?.toMillis && <span className="evs-aide"> {heure(p.derniereSortieLe.toMillis())}</span>}
                  </td>
                  <td data-label="Connexion">
                    {p.etat !== 'en_cours' ? '—' : l.deconnecteDepuis !== null ? (
                      <span className="evs-reseau evs-reseau--hors">Déconnecté · {Math.floor(l.deconnecteDepuis / 60_000)} min</span>
                    ) : (
                      <span className="evs-reseau evs-reseau--ok">Connecté</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {affichees.length === 0 && <p className="evs-aide">Aucun élève ne correspond à ce filtre.</p>}
      </section>

      {/* ===== Barre d'actions de la sélection (collante) ===== */}
      {selection.size > 0 && (
        <div className="evs-actions evs-actions--copie">
          <span className="evs-aide">{selection.size} élève(s) sélectionné(s)</span>
          <div className="evs-carte-actions">
            <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => setSelection(new Set())}>Désélectionner</button>
            <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => ouvrirModale('prolonger', selectionnes)}>Ajouter du temps</button>
            {enDirect && (
              <button type="button" className="evs-btn evs-btn--danger" onClick={() => ouvrirModale('arret_selection', selectionnes)}>
                Arrêter ({selectionnes.filter((p) => p.etat === 'en_cours').length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== Panneau « Journal de l'élève » ===== */}
      {ouvert && (
        <aside className="evs-panneau" aria-label={`Journal de ${ouvert.p.eleveNom}`}>
          <div className="evs-panneau-haut">
            <div>
              <strong>{ouvert.p.eleveNom}</strong>
              <div className="evs-aide">{ouvert.p.groupeNom || ''} · {libelleEtatEleve(ouvert.p)}</div>
            </div>
            <button type="button" className="evs-lien" onClick={() => setEleveOuvert(null)}>Fermer</button>
          </div>
          <p className="evs-aide">
            {ouvert.p.nbSorties || 0} avertissement(s) · {ouvert.p.nbCollages || 0} tentative(s) de collage
            {(ouvert.p.prolongationMinutes || 0) > 0 ? ` · +${ouvert.p.prolongationMinutes} min` : ''}
          </p>
          {journal.length === 0 ? (
            <p className="evs-aide">Aucun incident enregistré.</p>
          ) : (
            <ul className="evs-journal">
              {journal.map((ev) => (
                <li key={ev.id}>
                  <span className="evs-journal-heure">{ev.survenuLe?.toMillis ? heureSec(ev.survenuLe.toMillis()) : '…'}</span>
                  <span>
                    {LIBELLE_EVENEMENT[ev.type] || ev.type}
                    {typeof ev.dureeAbsenceSec === 'number' && ev.dureeAbsenceSec > 0 ? ` (${ev.dureeAbsenceSec} s)` : ''}
                    {ev.compteDansSeuil ? ' — avertissement' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {actif(ouvert.p) && (enDirect || phase === 'a_venir') && (
            <div className="evs-panneau-actions">
              <span className="evs-aide">Ajouter du temps :</span>
              {[5, 10, 15].map((n) => (
                <button key={n} type="button" className="evs-btn evs-btn--secondaire evs-btn--petit" disabled={envoi}
                  onClick={() => executer(async () => {
                    const r = await prolonger(sessionId, [ouvert.p], n);
                    return r.prolonges ? `${ouvert.p.eleveNom} : + ${n} min.` : `Maximum atteint (${PROLONGATION_MAX} min).`;
                  })}>
                  + {n} min
                </button>
              ))}
              {ouvert.p.etat === 'en_cours' && enDirect && (
                <button type="button" className="evs-btn evs-btn--danger evs-btn--petit" onClick={() => ouvrirModale('arret_selection', [ouvert.p])}>
                  Mettre fin pour cet élève
                </button>
              )}
            </div>
          )}
        </aside>
      )}

      {/* ===== Fenêtres de confirmation ===== */}
      {modale === 'arret_tous' && (
        <Modale titre="Arrêter l'évaluation pour tous ?" onFermer={fermerModale}>
          <p>
            {compteurs.en_cours} élève(s) en cours vont être arrêtés ; {compteurs.en_attente} élève(s) qui n'ont pas commencé
            ne pourront plus entrer. Les réponses déjà enregistrées seront corrigées. <strong>Cette action est définitive.</strong>
          </p>
          <label className="evs-champ">
            Tapez ARRÊTER pour confirmer
            <input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" />
          </label>
          <div className="evs-carte-actions evs-modale-actions">
            <button type="button" className="evs-btn evs-btn--secondaire" onClick={fermerModale} disabled={envoi}>Annuler</button>
            <button type="button" className="evs-btn evs-btn--danger" onClick={confirmerArretTous}
              disabled={envoi || !['ARRÊTER', 'ARRETER'].includes(confirmation.trim().toUpperCase())}>
              {envoi ? 'Arrêt…' : 'Arrêter pour tous'}
            </button>
          </div>
        </Modale>
      )}

      {modale === 'arret_selection' && (
        <Modale titre="Mettre fin à ces copies ?" onFermer={fermerModale}>
          <p>{ciblesModale.filter((p) => p.etat === 'en_cours').map((p) => p.eleveNom).join(', ') || 'Aucun élève en cours.'}</p>
          <p className="evs-aide">Les réponses déjà enregistrées seront corrigées. L'élève voit un écran de fin.</p>
          <div className="evs-carte-actions evs-modale-actions">
            <button type="button" className="evs-btn evs-btn--secondaire" onClick={fermerModale} disabled={envoi}>Annuler</button>
            <button type="button" className="evs-btn evs-btn--danger" onClick={confirmerArretSelection}
              disabled={envoi || !ciblesModale.some((p) => p.etat === 'en_cours')}>
              {envoi ? 'Arrêt…' : 'Mettre fin'}
            </button>
          </div>
        </Modale>
      )}

      {modale === 'prolonger' && (
        <Modale titre="Ajouter du temps" onFermer={fermerModale}>
          <p>{ciblesModale.length > 6 ? `${ciblesModale.length} élèves` : ciblesModale.map((p) => p.eleveNom).join(', ')}</p>
          <div className="evs-choix-minutes" role="radiogroup" aria-label="Minutes à ajouter">
            {['5', '10', '15', '30'].map((n) => (
              <label key={n} className={`evs-pastille-choix${minutes === n ? ' evs-pastille-choix--actif' : ''}`}>
                <input type="radio" name="minutes" value={n} checked={minutes === n} onChange={() => setMinutes(n)} /> {n} min
              </label>
            ))}
            <label className="evs-champ evs-champ--ligne">
              Autre
              <input className="evs-nombre" type="number" min={1} max={PROLONGATION_MAX} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </label>
          </div>
          <p className="evs-aide">
            Le temps ajouté peut dépasser la fermeture du créneau. Maximum {PROLONGATION_MAX} min au total par élève.
            Un élève qui a déjà remis sa copie n'est pas concerné.
          </p>
          <div className="evs-carte-actions evs-modale-actions">
            <button type="button" className="evs-btn evs-btn--secondaire" onClick={fermerModale} disabled={envoi}>Annuler</button>
            <button type="button" className="evs-btn evs-btn--principal" onClick={confirmerProlongation}
              disabled={envoi || !(Number(minutes) >= 1 && Number(minutes) <= PROLONGATION_MAX && Number.isInteger(Number(minutes)))}>
              {envoi ? 'Enregistrement…' : `Ajouter ${minutes} min`}
            </button>
          </div>
        </Modale>
      )}

      {modale === 'annuler' && (
        <Modale titre="Annuler l'évaluation ?" onFermer={fermerModale}>
          <p>Elle ne sera plus proposée aux élèves. Cette action est définitive.</p>
          <div className="evs-carte-actions evs-modale-actions">
            <button type="button" className="evs-btn evs-btn--secondaire" onClick={fermerModale} disabled={envoi}>Non</button>
            <button type="button" className="evs-btn evs-btn--danger" onClick={confirmerAnnulation} disabled={envoi}>Oui, annuler</button>
          </div>
        </Modale>
      )}
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────
   Formulaire « Modifier avant l'ouverture »
   ───────────────────────────────────────────────────────────── */
const FormulaireModification: React.FC<{
  session: SessionEvaluation;
  onAnnuler: () => void;
  onEnregistre: () => void;
  onErreur: (m: string) => void;
}> = ({ session, onAnnuler, onEnregistre, onErreur }) => {
  const [ouvert, setOuvert] = useState(false);
  const [titre, setTitre] = useState(session.titre);
  const [debut, setDebut] = useState(versChampDate(session.debutLe.toDate()));
  const [fin, setFin] = useState(versChampDate(session.finLe.toDate()));
  const [dureeActive, setDureeActive] = useState(session.dureeMinutes !== null);
  const [duree, setDuree] = useState(String(session.dureeMinutes ?? 30));
  const [seuil, setSeuil] = useState(String(session.options?.seuilSorties ?? 3));
  const [notifier, setNotifier] = useState(true);
  const [envoi, setEnvoi] = useState(false);

  const enregistrer = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnvoi(true);
    try {
      await modifierAvantOuverture(session, {
        titre,
        debut: new Date(debut),
        fin: new Date(fin),
        dureeMinutes: dureeActive ? Number(duree) : null,
        seuilSorties: Number(seuil),
        notifier,
      });
      onEnregistre();
      setOuvert(false);
    } catch (err: any) {
      onErreur(err?.message || 'Modification impossible.');
    } finally {
      setEnvoi(false);
    }
  };

  if (!ouvert) {
    return (
      <section className="evs-carte">
        <p className="evs-aide">
          Ouverture le {session.debutLe.toDate().toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })},
          fermeture à {heure(session.finLe.toMillis())}. Vous pouvez encore tout modifier.
        </p>
        <div className="evs-carte-actions">
          <button type="button" className="evs-btn evs-btn--principal" onClick={() => setOuvert(true)}>Modifier l'horaire ou les réglages</button>
          <button type="button" className="evs-btn evs-btn--secondaire" onClick={onAnnuler}>Annuler l'évaluation</button>
        </div>
      </section>
    );
  }

  return (
    <form className="evs-carte" onSubmit={enregistrer}>
      <h2 className="evs-section">Modifier avant l'ouverture</h2>
      <label className="evs-champ">
        Titre affiché aux élèves
        <input value={titre} maxLength={150} onChange={(e) => setTitre(e.target.value)} required />
      </label>
      <div className="evs-deux-champs">
        <label className="evs-champ">
          Ouverture
          <input type="datetime-local" value={debut} onChange={(e) => setDebut(e.target.value)} required />
        </label>
        <label className="evs-champ">
          Fermeture
          <input type="datetime-local" value={fin} onChange={(e) => setFin(e.target.value)} required />
        </label>
      </div>
      <div className="evs-case">
        <input id="evs-mod-duree" type="checkbox" checked={dureeActive} onChange={(e) => setDureeActive(e.target.checked)} />
        <label htmlFor="evs-mod-duree">Durée limitée par élève :</label>
        <input className="evs-nombre" type="number" min={1} max={600} aria-label="Durée en minutes"
          value={duree} disabled={!dureeActive} onChange={(e) => setDuree(e.target.value)} />
        <span>min</span>
      </div>
      <div className="evs-case">
        <label htmlFor="evs-mod-seuil">Remise automatique au</label>
        <input id="evs-mod-seuil" className="evs-nombre" type="number" min={0} max={20} value={seuil} onChange={(e) => setSeuil(e.target.value)} />
        <span>e avertissement (0 = illimité)</span>
      </div>
      <label className="evs-case">
        <input type="checkbox" checked={notifier} onChange={(e) => setNotifier(e.target.checked)} />
        Prévenir les élèves du changement
      </label>
      <div className="evs-carte-actions">
        <button type="button" className="evs-btn evs-btn--secondaire" onClick={() => setOuvert(false)} disabled={envoi}>Fermer</button>
        <button type="submit" className="evs-btn evs-btn--principal" disabled={envoi}>{envoi ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>
    </form>
  );
};

export default ProfSalleControlePage;
