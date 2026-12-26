/**
 * ============================================================================
 * PedaClic — Phase 69 : QCM À RÉPONSE JUSTIFIÉE (côté ÉLÈVE)
 * ============================================================================
 * Utilisé par les DEUX lecteurs :
 *   • quiz d'entraînement   → components/quiz/QuizPlayer.tsx
 *   • évaluation surveillée → components/evaluation/eleve/QuestionSurveillee.tsx
 * Affiché UNIQUEMENT si la question porte le réglage `justification` ; sinon les
 * QCM existants sont utilisés sans aucun changement.
 *
 * Deux présentations : « tableau » (réponse | explication) et « superpose »
 * (réponses, puis une seule explication). Sur téléphone, le tableau devient une
 * suite de cartes (voir styles/qcm-justifie.css).
 *
 * L'explication est du TEXTE SIMPLE : jamais interprétée comme du HTML.
 *
 * Placement : src/components/quiz/QCMJustifie.tsx
 * ============================================================================
 */

import React, { useId, useLayoutEffect, useRef } from 'react';
import type { JustificationQCM, ReponseEleve } from '../../types/quiz-advanced';
import { LIMITE_JUSTIFICATION, optionsChoisies, texteJustification } from '../../utils/justificationQcm';
import '../../styles/qcm-justifie.css';

/** Champs de la réponse modifiés par ce composant. */
export type ModificationQcm = Pick<
  ReponseEleve, 'selectedOptionId' | 'selectedOptionIds' | 'justification' | 'justifications'
>;

interface QCMJustifieProps {
  questionId: string;
  multiple: boolean;
  reglage: JustificationQCM;
  /** Options dans l'ordre d'affichage ; `html` est DÉJÀ nettoyé (htmlRiche / htmlSur). */
  options: { id: string; html: string }[];
  reponse?: ReponseEleve;
  /** saisie = true pour la frappe de texte (l'évaluation regroupe les écritures). */
  onChange: (modif: ModificationQcm, saisie: boolean) => void;
  /** Rappel du barème (évaluation surveillée), ajouté à la consigne. */
  rappelBareme?: string;
  /** Classe de la consigne, propre à chaque lecteur. */
  classeConsigne?: string;
  onCollage?: (e: React.ClipboardEvent) => void;
  /** Bloque copie et clic droit sur les réponses proposées (sujet surveillé). */
  surCopieSujet?: (e: React.SyntheticEvent) => void;
}

/* ── Champ d'explication : 500 caractères, compteur, hauteur ajustée au texte ── */
const ChampExplication: React.FC<{
  libelle: string;
  /** Précision pour les lecteurs d'écran (texte de la réponse concernée). */
  precision?: string;
  valeur: string;
  desactive?: boolean;
  onEcrire: (texte: string) => void;
  onCollage?: (e: React.ClipboardEvent) => void;
}> = ({ libelle, precision, valeur, desactive = false, onEcrire, onCollage }) => {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const n = valeur.length;
  const plein = n >= LIMITE_JUSTIFICATION;

  // Le champ grandit avec le texte : l'élève relit tout sans faire défiler
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight) el.style.height = `${el.scrollHeight + 2}px`;
  }, [valeur]);

  return (
    <div className="qj-champ">
      <label className="qj-champ__libelle" htmlFor={id}>
        {libelle}
        {precision && <span className="qj-masque"> : {precision}</span>}
      </label>
      <textarea
        ref={ref}
        id={id}
        className="qj-champ__texte"
        rows={3}
        maxLength={LIMITE_JUSTIFICATION}
        value={valeur}
        disabled={desactive}
        placeholder={desactive ? "Choisir d'abord une réponse." : 'Je choisis cette réponse parce que…'}
        aria-describedby={`${id}-info`}
        onPaste={onCollage}
        onChange={(e) => onEcrire(texteJustification(e.target.value))}
      />
      <div id={`${id}-info`} className="qj-champ__info">
        <span className="qj-champ__rappel">{!desactive && !valeur.trim() ? 'Explication à écrire' : ''}</span>
        <span className={`qj-champ__compteur${plein ? ' qj-champ__compteur--plein' : n >= 450 ? ' qj-champ__compteur--proche' : ''}`}>
          {plein ? 'Limite atteinte : ' : ''}{n} / {LIMITE_JUSTIFICATION}
        </span>
      </div>
    </div>
  );
};

/** HTML → texte court, pour les libellés des lecteurs d'écran. */
const enTexte = (html: string) =>
  html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

export const QCMJustifie: React.FC<QCMJustifieProps> = ({
  questionId, multiple, reglage, options, reponse, onChange,
  rappelBareme, classeConsigne, onCollage, surCopieSujet,
}) => {
  const choisies = optionsChoisies(reponse);
  const tableau = reglage.disposition !== 'superpose';
  const textes = reponse?.justifications || {};

  // Changer d'avis n'efface jamais une explication déjà écrite
  const choisir = (id: string) =>
    onChange(
      multiple
        ? { selectedOptionIds: choisies.includes(id) ? choisies.filter((x) => x !== id) : [...choisies, id] }
        : { selectedOptionId: id },
      false
    );

  const titreChoix = multiple ? 'Je coche les bonnes réponses' : 'Je choisis une réponse';
  const consigne = [
    multiple ? 'Plusieurs réponses possibles.' : 'Une seule réponse possible.',
    multiple && tableau
      ? `Expliquer chacun des choix en ${LIMITE_JUSTIFICATION} caractères au maximum.`
      : `Expliquer ensuite le choix en ${LIMITE_JUSTIFICATION} caractères au maximum.`,
    rappelBareme,
  ].filter(Boolean).join(' ');

  const option = (o: { id: string; html: string }) => (
    <label className="qj-choix" onCopy={surCopieSujet} onContextMenu={surCopieSujet}>
      <input
        type={multiple ? 'checkbox' : 'radio'}
        name={`qj-${questionId}`}
        checked={choisies.includes(o.id)}
        onChange={() => choisir(o.id)}
      />
      <span className="qj-choix__texte" dangerouslySetInnerHTML={{ __html: o.html }} />
    </label>
  );

  return (
    <fieldset className={`qj-bloc${surCopieSujet ? ' qj-bloc--sujet' : ''}`}>
      <legend className="qj-masque">{titreChoix}, puis explication</legend>
      <p className={classeConsigne || 'qj-consigne'}>{consigne}</p>

      {tableau ? (
        /* ── Présentation 1 : tableau à deux colonnes (cartes sur téléphone) ── */
        <div className="qj-tableau">
          <div className="qj-entete" aria-hidden="true">
            <span>{titreChoix}</span>
            <span>J'explique mon choix</span>
          </div>
          {options.map((o) => {
            const coche = choisies.includes(o.id);
            return (
              <div key={o.id} className={`qj-ligne${coche ? ' qj-ligne--choisie' : ''}`}>
                {option(o)}
                {coche ? (
                  <div className="qj-explication">
                    <ChampExplication
                      libelle="J'explique mon choix"
                      precision={enTexte(o.html)}
                      valeur={textes[o.id] || ''}
                      onEcrire={(t) => onChange({ justifications: { ...textes, [o.id]: t } }, true)}
                      onCollage={onCollage}
                    />
                  </div>
                ) : (
                  <div className="qj-explication qj-explication--fermee">
                    Le champ s'ouvre quand cette réponse est choisie.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* ── Présentation 2 : deux champs superposés ── */
        <div className="qj-superpose">
          <div className="qj-superpose__titre" aria-hidden="true">{titreChoix}</div>
          {options.map((o) => (
            <div key={o.id} className={`qj-option${choisies.includes(o.id) ? ' qj-option--choisie' : ''}`}>
              {option(o)}
            </div>
          ))}
          <div className="qj-superpose__explication">
            <ChampExplication
              libelle={multiple ? "J'explique mes choix" : "J'explique mon choix"}
              valeur={reponse?.justification || ''}
              desactive={choisies.length === 0}
              onEcrire={(t) => onChange({ justification: t }, true)}
              onCollage={onCollage}
            />
          </div>
        </div>
      )}
    </fieldset>
  );
};

export default QCMJustifie;
