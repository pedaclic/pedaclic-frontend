// ============================================================
// PedaClic — Phase 63 : fenêtre « Importer un quiz externe »
// ------------------------------------------------------------
// 1. Le professeur choisit un fichier .html (2 Mo max.).
// 2. Le fichier est analysé DANS LE NAVIGATEUR, sans être exécuté
//    ni envoyé (services/importQuiz) ; un rapport s'affiche.
// 3. « Ouvrir dans l'éditeur » : le quiz converti pré-remplit la page
//    de création de quiz avancé, en BROUILLON. L'enregistrement et le
//    rattachement à la séance passent par le code existant (Phase 32),
//    sous les règles Firestore inchangées.
// ============================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  analyserFichier,
  convertirVersQuizAvance,
  deposerImport,
  type RapportImport,
  type SelectionImport,
  type TypeSource,
} from '../../services/importQuiz';
import '../../styles/ImportQuizExterne.css';

/** Contexte de séance (même forme que l'auto-rattachement de la Phase 32). */
export interface ContexteSeanceImport {
  cahierId: string;
  seanceId: string;
  groupeId?: string | null;
  disciplineId?: string | null;
  titreSeance?: string | null;
}

interface ImportQuizExterneModalProps {
  /** Fermeture de la fenêtre (Annuler, Échap, clic sur le voile). */
  onFermer: () => void;
  /** Séance d'origine : le quiz y sera rattaché à l'enregistrement. */
  seance?: ContexteSeanceImport | null;
}

/** Libellés des mécanismes du fichier, pour le rapport. */
const LIBELLES_TYPES: Record<TypeSource, string> = {
  qcm: 'choix unique',
  'multi-qcm': 'choix multiples',
  'text-input': 'réponses écrites',
  'word-select': 'repérages dans la phrase',
  'word-order': 'phrases à reconstruire',
  matching: 'associations',
};

export const ImportQuizExterneModal: React.FC<ImportQuizExterneModalProps> = ({ onFermer, seance = null }) => {
  const navigate = useNavigate();
  const champFichier = useRef<HTMLInputElement>(null);

  // States
  const [analyse, setAnalyse] = useState(false);
  const [rapport, setRapport] = useState<RapportImport | null>(null);
  const [selection, setSelection] = useState<string>('toutes'); // 'toutes' | 'parcours' | 'module:<clé>'

  // Effects : focus sur le choix du fichier, fermeture par Échap
  useEffect(() => {
    champFichier.current?.focus();
    const surTouche = (e: KeyboardEvent) => e.key === 'Escape' && onFermer();
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [onFermer]);

  /** Sélection typée à partir de la valeur du menu. */
  const selectionTypee: SelectionImport = useMemo(() => {
    if (selection === 'parcours') return { kind: 'parcours' };
    if (selection.startsWith('module:')) return { kind: 'module', cle: selection.slice(7) };
    return { kind: 'toutes' };
  }, [selection]);

  /** Aperçu de la conversion (instantané, aucune écriture). */
  const apercu = useMemo(() => {
    if (!rapport || rapport.erreurs.length > 0 || rapport.questions.length === 0) return null;
    return convertirVersQuizAvance({
      titre: rapport.titre,
      questions: rapport.questions,
      modules: rapport.modules,
      selection: selectionTypee,
      disciplineId: seance?.disciplineId ?? null,
      groupeId: seance?.groupeId ?? null,
    });
  }, [rapport, selectionTypee, seance]);

  /** Compteurs par mécanisme. */
  const compteurs = useMemo(() => {
    const c = new Map<TypeSource, number>();
    rapport?.questions.forEach((q) => c.set(q.type, (c.get(q.type) ?? 0) + 1));
    return [...c];
  }, [rapport]);

  // Handlers
  const surFichier = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichier = e.target.files?.[0];
    if (!fichier) return;
    setAnalyse(true);
    setRapport(null);
    setSelection('toutes');
    try {
      setRapport(await analyserFichier(fichier));
    } catch (err) {
      console.error('[ImportQuizExterne] Analyse impossible :', err);
      setRapport({
        nomFichier: fichier.name, titre: '', questions: [], modules: [], nbParcours: 0,
        erreurs: ['Ce fichier n’a pas pu être analysé.'],
      });
    } finally {
      setAnalyse(false);
    }
  };

  const ouvrirDansEditeur = () => {
    if (!apercu || !rapport) return;
    deposerImport({ ...apercu, nomFichier: rapport.nomFichier });
    navigate('/prof/quiz/avance/nouveau', {
      state: seance
        ? { attachement: { ...seance, nature: 'avance' as const } } // rattachement automatique (Phase 32)
        : undefined,
    });
  };

  const nbRetenues = apercu?.formData.questions.length ?? 0;

  return (
    <div className="iqe-overlay" onClick={onFermer}>
      {/* stopPropagation : un clic DANS la fenêtre ne la ferme pas */}
      <div
        className="iqe-fenetre"
        role="dialog"
        aria-modal="true"
        aria-labelledby="iqe-titre"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête : titre + rappel de sécurité */}
        <header className="iqe-entete">
          <h2 id="iqe-titre">📥 Importer un quiz externe</h2>
          <p className="iqe-aide">
            Le fichier est lu sur votre appareil : il n’est ni exécuté ni envoyé. Le quiz s’ouvrira
            en <strong>brouillon</strong> dans l’éditeur, pour relecture avant publication.
          </p>
        </header>

        {/* Choix du fichier : .html / .htm uniquement */}
        <label className="iqe-fichier">
          <span>Fichier du quiz (.html, 2 Mo maximum)</span>
          <input ref={champFichier} type="file" accept=".html,.htm,text/html" onChange={surFichier} disabled={analyse} />
        </label>

        {analyse && <p className="iqe-etat" role="status">Analyse du fichier…</p>}

        {/* Rapport d'analyse */}
        {rapport && (
          <section className="iqe-rapport" aria-live="polite">
            {rapport.titre && <h3 className="iqe-rapport__titre">{rapport.titre}</h3>}

            {rapport.questions.length > 0 && (
              <p className="iqe-rapport__resume">
                {rapport.questions.length} question{rapport.questions.length > 1 ? 's' : ''} reconnue
                {rapport.questions.length > 1 ? 's' : ''} :{' '}
                {compteurs.map(([t, n]) => `${n} ${LIBELLES_TYPES[t]}`).join(', ')}.
              </p>
            )}

            {/* ❌ Erreurs bloquantes */}
            {rapport.erreurs.length > 0 && (
              <ul className="iqe-liste iqe-liste--erreurs">
                {rapport.erreurs.map((m, i) => <li key={i}>❌ {m}</li>)}
              </ul>
            )}

            {/* Sélection des questions */}
            {apercu && (
              <label className="iqe-selection">
                <span>Questions à importer</span>
                <select value={selection} onChange={(e) => setSelection(e.target.value)}>
                  <option value="toutes">Toutes ({rapport.questions.length})</option>
                  {rapport.nbParcours > 0 && rapport.nbParcours < rapport.questions.length && (
                    <option value="parcours">Parcours complet ({rapport.nbParcours})</option>
                  )}
                  {rapport.modules.length > 1 && rapport.modules.map((m) => (
                    <option key={m.cle} value={`module:${m.cle}`}>
                      Module : {m.libelle} ({m.nbQuestions})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* ⚠️ Adaptations pour la sélection courante */}
            {apercu && apercu.avertissements.length > 0 && (
              <details className="iqe-adaptations">
                <summary>⚠️ {apercu.avertissements.length} adaptation{apercu.avertissements.length > 1 ? 's' : ''} au format PedaClic</summary>
                <ul className="iqe-liste iqe-liste--avertissements">
                  {apercu.avertissements.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </details>
            )}

            {seance && apercu && (
              <p className="iqe-aide">
                Le quiz sera rattaché à la séance{seance.titreSeance ? ` « ${seance.titreSeance} »` : ''} à
                l’enregistrement.
              </p>
            )}
          </section>
        )}

        {/* Actions */}
        <footer className="iqe-actions">
          <button type="button" className="iqe-btn iqe-btn--secondaire" onClick={onFermer}>
            Annuler
          </button>
          <button
            type="button"
            className="iqe-btn iqe-btn--principal"
            disabled={!apercu || nbRetenues === 0}
            onClick={ouvrirDansEditeur}
          >
            Ouvrir dans l’éditeur{nbRetenues > 0 ? ` (${nbRetenues})` : ''}
          </button>
        </footer>
      </div>
    </div>
  );
};

export default ImportQuizExterneModal;
