/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 3) : affichage d'UNE question du sujet surveillé
 * ============================================================================
 * Travaille sur QuestionSujet (sujet SANS corrigé, identifiants neutres) et
 * produit une ReponseEleve dans ces mêmes identifiants neutres : le serveur
 * les retraduit avant la correction (traduireReponses).
 *
 * • HTML des énoncés et des choix nettoyé par htmlSur() (DOMPurify).
 * • Copie, coupe et clic droit bloqués sur le sujet (étape 4 : journalisation).
 * • Les champs de texte signalent leurs changements « en différé » : le parent
 *   regroupe les frappes (≈ 0,8 s) avant d'écrire dans Firestore.
 *
 * Placement : src/components/evaluation/eleve/QuestionSurveillee.tsx
 * ============================================================================
 */

import React, { useMemo } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { ReponseEleve } from '../../../types/quiz-advanced';
import type { ChoixSujet, QuestionSujet } from '../../../types/evaluationSurveillee.types';
import { htmlSur } from '../../../utils/htmlSur';
import { MediaSupportPlayer } from '../../quiz/MediaSupport';
// ★ Phase 69 — QCM à réponse justifiée
import { QCMJustifie } from '../../quiz/QCMJustifie';
import { justificationActive } from '../../../utils/justificationQcm';

export interface QuestionSurveilleeProps {
  question: QuestionSujet;
  numero: number;
  /** Ordre figé des choix / éléments / colonne droite pour CET élève. */
  ordre?: string[];
  reponse?: ReponseEleve;
  /** differe = true pour la saisie de texte (le parent regroupe les frappes). */
  onReponse: (reponse: ReponseEleve, differe?: boolean) => void;
  collageAutorise: boolean;
  /** Tentative de collage bloquée (journalisée à l'étape 4). */
  onCollageBloque?: () => void;
}

/* ── Outils ── */
const MARQUEUR_TROU = /_{2,}/g;

/** Réordonne une liste de choix selon l'ordre figé (les inconnus restent à la fin). */
function ordonner(choix: ChoixSujet[], ordre?: string[]): ChoixSujet[] {
  if (!ordre) return choix;
  const parId = new Map(choix.map((c) => [c.id, c]));
  const r = ordre.map((id) => parId.get(id)).filter((c): c is ChoixSujet => Boolean(c));
  choix.forEach((c) => { if (!ordre.includes(c.id)) r.push(c); });
  return r;
}

/** HTML nettoyé, affiché dans l'élément demandé. */
const Html: React.FC<{ html?: string; className?: string; as?: 'div' | 'span' }> = ({ html, className, as = 'div' }) =>
  React.createElement(as, { className, dangerouslySetInnerHTML: { __html: htmlSur(html) } });

/** Une réponse est-elle « donnée » ? (pastille de la grille, compteur) */
export function reponseDonnee(r?: ReponseEleve): boolean {
  if (!r) return false;
  return Boolean(
    r.selectedOptionId ||
    (r.selectedOptionIds && r.selectedOptionIds.length) ||
    (r.ordrePropose && r.ordrePropose.length) ||
    (r.relationsProposees && Object.keys(r.relationsProposees).length) ||
    (r.remplissages && r.remplissages.some((x) => x && x.trim())) ||
    r.valueBool !== undefined ||
    (r.reponseCourte && r.reponseCourte.trim()) ||
    (r.texteReponse && r.texteReponse.trim())
  );
}

export const QuestionSurveillee: React.FC<QuestionSurveilleeProps> = ({
  question: q,
  numero,
  ordre,
  reponse,
  onReponse,
  collageAutorise,
  onCollageBloque,
}) => {
  const base = { questionId: q.id, type: q.type };
  const justifiee = justificationActive(q); // ★ Phase 69 (null = affichage habituel)

  // Bloque copier / couper / clic droit sur le SUJET (pas dans les champs de réponse)
  const bloquer = (e: React.SyntheticEvent) => e.preventDefault();
  // Collage dans les champs de réponse : interdit sauf option du professeur
  const surCollage = (e: React.ClipboardEvent) => {
    if (collageAutorise) return;
    e.preventDefault();
    onCollageBloque?.();
  };

  return (
    <article className="evse-question" aria-labelledby={`evse-q-${q.id}`}>
      <div id={`evse-q-${q.id}`} className="evse-question-entete">
        Question {numero} · {q.points} point{q.points > 1 ? 's' : ''}
      </div>

      {/* ── Sujet : non sélectionnable, non copiable ── */}
      <div className="evse-sujet" onCopy={bloquer} onCut={bloquer} onContextMenu={bloquer}>
        <Html html={q.enonce} className="evse-enonce" />
        {q.imageURL && <img className="evse-image" src={q.imageURL} alt="Illustration de la question" draggable={false} />}
        {q.media && <MediaSupportPlayer media={q.media} />}
      </div>

      {/* ── Zone de réponse selon le type ── */}
      {justifiee && (q.type === 'qcm_unique' || q.type === 'qcm_multiple') ? (
        <QCMJustifie
          questionId={q.id}
          multiple={q.type === 'qcm_multiple'}
          reglage={justifiee}
          options={ordonner(q.choix, ordre).map((c) => ({ id: c.id, html: htmlSur(c.texte) }))}
          reponse={reponse}
          // La réponse entière est réécrite à chaque fois : choix ET explications conservés
          onChange={(modif, saisie) => onReponse({ ...reponse, ...base, ...modif }, saisie)}
          rappelBareme={justifiee.points > 0
            ? `Justification notée sur ${String(justifiee.points).replace('.', ',')}.`
            : undefined}
          classeConsigne="evse-aide"
          onCollage={surCollage}
          surCopieSujet={bloquer}
        />
      ) : (
        <CorpsQuestion q={q} ordre={ordre} reponse={reponse} base={base} onReponse={onReponse} surCollage={surCollage} bloquer={bloquer} />
      )}
    </article>
  );
};

/* ═════════════════════════════════════════════════════════════
   Corps selon le type
   ═════════════════════════════════════════════════════════════ */
interface CorpsProps {
  q: QuestionSujet;
  ordre?: string[];
  reponse?: ReponseEleve;
  base: Pick<ReponseEleve, 'questionId' | 'type'>;
  onReponse: QuestionSurveilleeProps['onReponse'];
  surCollage: (e: React.ClipboardEvent) => void;
  bloquer: (e: React.SyntheticEvent) => void;
}

const CorpsQuestion: React.FC<CorpsProps> = ({ q, ordre, reponse, base, onReponse, surCollage, bloquer }) => {
  switch (q.type) {
    /* ── QCM à choix unique ── */
    case 'qcm_unique': {
      const choix = ordonner(q.choix, ordre);
      return (
        <fieldset className="evse-choix" onCopy={bloquer} onContextMenu={bloquer}>
          <legend className="evse-masque">Choisissez une réponse</legend>
          {choix.map((c) => {
            const coche = reponse?.selectedOptionId === c.id;
            return (
              <label key={c.id} className={`evse-option${coche ? ' evse-option--choisie' : ''}`}>
                <input type="radio" name={`q-${q.id}`} checked={coche} onChange={() => onReponse({ ...base, selectedOptionId: c.id })} />
                <Html as="span" html={c.texte} />
              </label>
            );
          })}
        </fieldset>
      );
    }

    /* ── QCM à choix multiple ── */
    case 'qcm_multiple': {
      const choix = ordonner(q.choix, ordre);
      const coches = reponse?.selectedOptionIds || [];
      const basculer = (id: string) =>
        onReponse({ ...base, selectedOptionIds: coches.includes(id) ? coches.filter((x) => x !== id) : [...coches, id] });
      return (
        <fieldset className="evse-choix" onCopy={bloquer} onContextMenu={bloquer}>
          <legend className="evse-aide">Plusieurs réponses possibles</legend>
          {choix.map((c) => {
            const coche = coches.includes(c.id);
            return (
              <label key={c.id} className={`evse-option${coche ? ' evse-option--choisie' : ''}`}>
                <input type="checkbox" checked={coche} onChange={() => basculer(c.id)} />
                <Html as="span" html={c.texte} />
              </label>
            );
          })}
        </fieldset>
      );
    }

    /* ── Vrai / Faux ── */
    case 'vrai_faux':
      return (
        <div className="evse-vf">
          <Html html={q.affirmation} className="evse-affirmation" />
          <div className="evse-vf-boutons" role="radiogroup" aria-label="Vrai ou faux">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={reponse?.valueBool === v}
                className={`evse-vf-bouton${reponse?.valueBool === v ? ' evse-vf-bouton--choisi' : ''}`}
                onClick={() => onReponse({ ...base, valueBool: v })}
              >
                {v ? 'Vrai' : 'Faux'}
              </button>
            ))}
          </div>
        </div>
      );

    /* ── Réponse courte ── */
    case 'reponse_courte':
      return (
        <div className="evse-texte">
          <Html html={q.question} className="evse-affirmation" />
          <label className="evse-champ">
            <span className="evse-masque">Votre réponse</span>
            <input
              type="text"
              defaultValue={reponse?.reponseCourte || ''}
              placeholder="Votre réponse"
              autoComplete="off"
              spellCheck={false}
              onPaste={surCollage}
              onChange={(e) => onReponse({ ...base, reponseCourte: e.target.value }, true)}
            />
          </label>
        </div>
      );

    /* ── Texte à compléter (champs libres) ── */
    case 'texte_a_completer': {
      const morceaux = q.phrase.split(MARQUEUR_TROU);
      const valeurs = reponse?.remplissages || [];
      const changer = (i: number, v: string) => {
        const r = Array.from({ length: q.nbBlancs }, (_, k) => valeurs[k] || '');
        r[i] = v;
        onReponse({ ...base, remplissages: r }, true);
      };
      return (
        <p className="evse-phrase">
          {morceaux.map((m, i) => (
            <React.Fragment key={i}>
              <Html as="span" html={m} />
              {i < morceaux.length - 1 && (
                <input
                  className="evse-trou"
                  aria-label={`Trou ${i + 1}`}
                  defaultValue={valeurs[i] || ''}
                  autoComplete="off"
                  spellCheck={false}
                  onPaste={surCollage}
                  onChange={(e) => changer(i, e.target.value)}
                />
              )}
            </React.Fragment>
          ))}
        </p>
      );
    }

    /* ── Texte à trous avec menu ── */
    case 'texte_trous_menu': {
      const morceaux = q.phrase.split(MARQUEUR_TROU);
      const valeurs = reponse?.remplissages || [];
      const changer = (i: number, v: string) => {
        const r = Array.from({ length: q.menus.length }, (_, k) => valeurs[k] || '');
        r[i] = v;
        onReponse({ ...base, remplissages: r });
      };
      return (
        <p className="evse-phrase">
          {morceaux.map((m, i) => (
            <React.Fragment key={i}>
              <Html as="span" html={m} />
              {i < morceaux.length - 1 && (
                <select className="evse-menu" aria-label={`Trou ${i + 1}`} value={valeurs[i] || ''} onChange={(e) => changer(i, e.target.value)}>
                  <option value="">— choisir —</option>
                  {(q.menus[i]?.choix || []).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </React.Fragment>
          ))}
        </p>
      );
    }

    /* ── Remise en ordre (glisser-déposer / chronologie) : boutons ↑ ↓ adaptés au téléphone ── */
    case 'drag_drop':
    case 'ordre_chronologique':
      return <Ordonnancement q={q} ordre={ordre} reponse={reponse} base={base} onReponse={onReponse} />;

    /* ── Mise en relation : un menu par élément de gauche ── */
    case 'mise_en_relation': {
      const droite = ordonner(q.droite, ordre);
      const rel = reponse?.relationsProposees || {};
      const changer = (g: string, d: string) => {
        const r = { ...rel };
        if (d) r[g] = d; else delete r[g];
        onReponse({ ...base, relationsProposees: r });
      };
      const texteBrut = (html: string) => htmlSur(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return (
        <div className="evse-relations">
          {q.gauche.map((g) => (
            <div key={g.id} className="evse-relation">
              <Html html={g.texte} className="evse-relation-gauche" />
              <span aria-hidden="true">→</span>
              <select aria-label="Élément associé" value={rel[g.id] || ''} onChange={(e) => changer(g.id, e.target.value)}>
                <option value="">— associer —</option>
                {droite.map((d) => <option key={d.id} value={d.id}>{texteBrut(d.texte)}</option>)}
              </select>
            </div>
          ))}
        </div>
      );
    }

    /* ── Essai (réponse longue) ── */
    case 'essai': {
      const texte = reponse?.texteReponse || '';
      const mots = texte.trim() ? texte.trim().split(/\s+/).length : 0;
      return (
        <div className="evse-texte">
          <label className="evse-champ">
            <span className="evse-masque">Votre réponse</span>
            <textarea
              rows={8}
              defaultValue={texte}
              placeholder="Rédigez votre réponse…"
              onPaste={surCollage}
              onChange={(e) => onReponse({ ...base, texteReponse: e.target.value }, true)}
            />
          </label>
          <div className="evse-aide">
            {mots} mot{mots > 1 ? 's' : ''}
            {q.nombreMotsMin ? ` · minimum ${q.nombreMotsMin}` : ''}
            {q.nombreMotsMax ? ` · maximum ${q.nombreMotsMax}` : ''}
          </div>
        </div>
      );
    }
    default:
      return <p className="evse-aide">Type de question non pris en charge.</p>;
  }
};

/* ── Remise en ordre ── */
const Ordonnancement: React.FC<Omit<CorpsProps, 'surCollage' | 'bloquer'>> = ({ q, ordre, reponse, base, onReponse }) => {
  // Hooks appelés sans condition (règle des hooks React)
  const items = q.type === 'drag_drop' || q.type === 'ordre_chronologique' ? q.items : [];
  const parId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  if (q.type !== 'drag_drop' && q.type !== 'ordre_chronologique') return null;
  // Ordre courant : celui de la réponse, sinon l'ordre de départ figé pour l'élève
  const courant = (reponse?.ordrePropose?.length ? reponse.ordrePropose : ordre || items.map((i) => i.id)).filter((id) => parId.has(id));
  const deplacer = (index: number, sens: -1 | 1) => {
    const cible = index + sens;
    if (cible < 0 || cible >= courant.length) return;
    const r = [...courant];
    [r[index], r[cible]] = [r[cible], r[index]];
    onReponse({ ...base, ordrePropose: r });
  };
  return (
    <div className="evse-ordre">
      {q.consigneOrdre && <p className="evse-aide">{q.consigneOrdre}</p>}
      <ol className="evse-ordre-liste">
        {courant.map((id, i) => (
          <li key={id} className="evse-ordre-element">
            <span className="evse-ordre-rang">{i + 1}</span>
            <Html as="span" html={parId.get(id)?.texte} className="evse-ordre-texte" />
            <span className="evse-ordre-fleches">
              <button type="button" aria-label="Monter" disabled={i === 0} onClick={() => deplacer(i, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
              <button type="button" aria-label="Descendre" disabled={i === courant.length - 1} onClick={() => deplacer(i, 1)}><ArrowDown size={18} aria-hidden="true" /></button>
            </span>
          </li>
        ))}
      </ol>
      {!reponse?.ordrePropose?.length && (
        <button type="button" className="evse-btn evse-btn--secondaire" onClick={() => onReponse({ ...base, ordrePropose: courant })}>
          Je garde cet ordre
        </button>
      )}
    </div>
  );
};

export default QuestionSurveillee;
