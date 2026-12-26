/**
 * ============================================================================
 * PedaClic — Phase 69 : réglage « Réponse justifiée » dans l'éditeur (PROF)
 * ============================================================================
 * Bloc ajouté sous les options des QCM. Case DÉCOCHÉE par défaut : le QCM reste
 * ordinaire. Décocher la case retire entièrement le réglage de la question.
 *
 * Placement : src/components/quiz/JustificationEditor.tsx
 * ============================================================================
 */

import React from 'react';
import type { DispositionJustification, JustificationQCM } from '../../types/quiz-advanced';
import { LIMITE_JUSTIFICATION, pointsJustification } from '../../utils/justificationQcm';
import '../../styles/qcm-justifie.css';

interface JustificationEditorProps {
  questionId: string;
  /** Points de la question : la justification est prise sur ce total. */
  points: number;
  value?: JustificationQCM;
  /** null = retirer le réglage. */
  onChange: (value: JustificationQCM | null) => void;
}

const enPoints = (n: number) => `${String(n).replace('.', ',')} point${n >= 2 ? 's' : ''}`;

/* ── Petits schémas des deux présentations (décoratifs) ── */
const SchemaTableau: React.FC = () => (
  <svg viewBox="0 0 220 84" aria-hidden="true" className="qj-schema">
    <rect x="1" y="1" width="218" height="82" rx="6" fill="#fff" stroke="#a9b4e6" />
    <rect x="1" y="1" width="218" height="16" rx="6" fill="#1e2470" />
    <path d="M96 17V83M1 39H219M1 61H219" stroke="#c3caee" />
    <path d="M22 28H84M22 50H72M22 72H80" stroke="#7c8bd0" strokeWidth="4" />
    <rect x="9" y="24" width="8" height="8" rx="2" fill="#1e2470" />
    <rect x="9" y="46" width="8" height="8" rx="2" fill="#1e2470" />
    <rect x="9.5" y="68.5" width="7" height="7" rx="2" fill="none" stroke="#7c8bd0" />
    <rect x="103" y="22" width="109" height="12" rx="2" fill="#f1f4fd" stroke="#7c8bd0" />
    <rect x="103" y="44" width="109" height="12" rx="2" fill="#f1f4fd" stroke="#7c8bd0" />
  </svg>
);
const SchemaSuperpose: React.FC = () => (
  <svg viewBox="0 0 220 84" aria-hidden="true" className="qj-schema">
    <rect x="1" y="1" width="218" height="13" rx="4" fill="#f1f4fd" stroke="#1e2470" />
    <rect x="1" y="17" width="218" height="13" rx="4" fill="#fff" stroke="#c3caee" />
    <rect x="1" y="33" width="218" height="13" rx="4" fill="#fff" stroke="#c3caee" />
    <path d="M20 7.5H110M20 23.5H94M20 39.5H120" stroke="#7c8bd0" strokeWidth="4" />
    <circle cx="11" cy="7.5" r="3" fill="#1e2470" />
    <circle cx="11" cy="23.5" r="3" fill="none" stroke="#7c8bd0" />
    <circle cx="11" cy="39.5" r="3" fill="none" stroke="#7c8bd0" />
    <rect x="1" y="52" width="218" height="31" rx="4" fill="#f1f4fd" stroke="#7c8bd0" />
  </svg>
);

const PRESENTATIONS: { valeur: DispositionJustification; titre: string; aide: string; Schema: React.FC }[] = [
  { valeur: 'tableau', titre: 'Tableau à deux colonnes', aide: 'Une explication en face de chaque réponse choisie.', Schema: SchemaTableau },
  { valeur: 'superpose', titre: 'Deux champs superposés', aide: 'Une seule explication, placée sous les réponses.', Schema: SchemaSuperpose },
];

export const JustificationEditor: React.FC<JustificationEditorProps> = ({ questionId, points, value, onChange }) => {
  const pj = pointsJustification(points, value);
  const choix = Math.round((points - pj) * 100) / 100;

  return (
    <div className={`qj-reglage${value ? ' qj-reglage--actif' : ''}`}>
      {/* Activation */}
      <label className="qj-reglage__activer">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) =>
            onChange(e.target.checked ? { disposition: 'tableau', points: points >= 2 ? 1 : 0.5 } : null)
          }
        />
        <span>
          <strong>Demander à l'élève de justifier sa réponse</strong>
          <small>Il explique son choix dans un champ de {LIMITE_JUSTIFICATION} caractères au maximum.</small>
        </span>
      </label>

      {value && (
        <>
          {/* Présentation pour l'élève */}
          <fieldset className="qj-reglage__presentations">
            <legend>Présentation pour l'élève</legend>
            {PRESENTATIONS.map(({ valeur, titre, aide, Schema }) => (
              <label key={valeur} className={`qj-presentation${value.disposition === valeur ? ' qj-presentation--choisie' : ''}`}>
                <span className="qj-presentation__titre">
                  <input
                    type="radio"
                    name={`qj-disposition-${questionId}`}
                    checked={value.disposition === valeur}
                    onChange={() => onChange({ ...value, disposition: valeur })}
                  />
                  {titre}
                </span>
                <Schema />
                <small>{aide}</small>
              </label>
            ))}
          </fieldset>

          {/* Barème */}
          <div className="qj-reglage__bareme">
            <label htmlFor={`qj-points-${questionId}`}>Points réservés à la justification</label>
            <div>
              <input
                id={`qj-points-${questionId}`}
                type="number"
                min={0}
                max={points}
                step={0.25}
                value={value.points}
                onChange={(e) =>
                  onChange({ ...value, points: pointsJustification(points, { ...value, points: Number(e.target.value) }) })
                }
              />
              <span>sur {String(points).replace('.', ',')} : <strong>choix {enPoints(choix)}, justification {enPoints(pj)}</strong></span>
            </div>
            <small>
              Ces points s'appliquent aux évaluations surveillées, où vous notez l'explication.
              En entraînement, la note porte sur le choix seul.
            </small>
          </div>
        </>
      )}
    </div>
  );
};

export default JustificationEditor;
