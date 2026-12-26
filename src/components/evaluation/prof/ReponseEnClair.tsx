/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 6) : RÉPONSE D'UN ÉLÈVE, EN CLAIR, AVEC LE CORRIGÉ
 * ============================================================================
 * Affiche, pour UNE question d'une copie :
 *   • la réponse de l'élève (identifiants d'origine, traduits par le serveur) ;
 *   • le corrigé (lu dans le quiz source, réservé au professeur) ;
 *   • ✓ / ✗ sur chaque élément quand c'est possible.
 * Tout le HTML saisi (énoncés, options, essais) passe par htmlRiche() (DOMPurify).
 *
 * Si le quiz source est introuvable (supprimé), la réponse brute est affichée
 * sans corrigé : la note calculée par le serveur reste valable.
 *
 * Placement : src/components/evaluation/prof/ReponseEnClair.tsx
 * ============================================================================
 */

import React from 'react';
import { htmlRiche } from '../../../utils/htmlSur';
// ★ Phase 69 — explications des QCM justifiés (texte simple)
import { justificationActive, nettoyerJustifications } from '../../../utils/justificationQcm';
import '../../../styles/qcm-justifie.css';
import type {
  DragDropData,
  EssaiData,
  MiseEnRelationData,
  QCMMultipleData,
  QCMUniqueData,
  QuestionAvancee,
  ReponseCourteData,
  ReponseEleve,
  TexteACompleterData,
  TexteTrousMenuData,
  VraiFauxData,
} from '../../../types/quiz-advanced';

/** Petit bloc HTML nettoyé. */
const Html: React.FC<{ html?: string; as?: 'span' | 'div'; className?: string }> = ({ html, as = 'span', className }) =>
  React.createElement(as, { className, dangerouslySetInnerHTML: { __html: htmlRiche(html || '') } });

/** Marque ✓ / ✗ (texte lisible par les lecteurs d'écran). */
const Marque: React.FC<{ juste: boolean }> = ({ juste }) => (
  <span className={`evs-marque ${juste ? 'evs-marque--juste' : 'evs-marque--faux'}`} aria-label={juste ? 'juste' : 'faux'}>
    {juste ? '✓' : '✗'}
  </span>
);

const normaliser = (s: string) => (s || '').trim().toLowerCase();
const MARQUEUR_TROU = /_{2,}/g;

/** ★ Phase 69 — explication écrite par l'élève : TEXTE, jamais interprété comme du HTML. */
const Explication: React.FC<{ texte: string }> = ({ texte }) => (
  <div className="qj-copie">
    <span className="qj-copie__titre">Explication de l'élève</span>
    <p className="qj-copie__texte">{texte}</p>
  </div>
);

interface Props {
  /** Question du quiz source (avec corrigé) ; null si introuvable. */
  question: QuestionAvancee | null;
  /** Réponse de l'élève ; undefined = pas de réponse. */
  reponse?: ReponseEleve;
}

const ReponseEnClair: React.FC<Props> = ({ question, reponse }) => {
  // ── Pas de réponse ──
  if (!reponse) return <p className="evs-copie-vide">Pas de réponse.</p>;

  // ── Quiz source introuvable : réponse brute ──
  if (!question) {
    return (
      <p className="evs-aide">
        Corrigé indisponible (quiz source supprimé). Réponse : {JSON.stringify(reponse)}
      </p>
    );
  }

  switch (question.type) {
    /* ── QCM (choix unique ou multiple) : toutes les options, cochées ou non ── */
    case 'qcm_unique':
    case 'qcm_multiple': {
      const data = question.typeData as QCMUniqueData | QCMMultipleData;
      const choisis = new Set(
        question.type === 'qcm_unique' ? [reponse.selectedOptionId] : reponse.selectedOptionIds || []
      );
      // ★ Phase 69 — justification demandée, ou explications déjà présentes dans la copie
      const propre = nettoyerJustifications(reponse);
      const justifiee = Boolean(justificationActive(question) || propre.justification || propre.justifications);
      return (
        <>
        <ul className="evs-copie-options">
          {(data.options || []).map((o) => {
            const coche = choisis.has(o.id);
            return (
              <li
                key={o.id}
                className={`evs-copie-option${coche ? ' evs-copie-option--cochee' : ''}${o.isCorrect ? ' evs-copie-option--attendue' : ''}`}
              >
                <span className="evs-copie-case" aria-hidden="true">{coche ? '■' : '□'}</span>
                <Html html={o.texte} />
                {o.isCorrect && <span className="evs-copie-etiquette">bonne réponse</span>}
                {coche && <Marque juste={o.isCorrect} />}
                {justifiee && !coche && o.isCorrect && <span className="qj-copie__oubli">oubliée</span>}
                {propre.justifications?.[o.id] && <Explication texte={propre.justifications[o.id]} />}
              </li>
            );
          })}
        </ul>
        {propre.justification && <Explication texte={propre.justification} />}
        {justifiee && !propre.justification && !propre.justifications && (
          <p className="evs-copie-vide">Aucune explication écrite.</p>
        )}
        {justifiee && question.explication && (
          <details className="evs-copie-modele">
            <summary>Votre explication de référence</summary>
            <Html as="div" html={question.explication} />
          </details>
        )}
        </>
      );
    }

    /* ── Vrai / Faux ── */
    case 'vrai_faux': {
      const data = question.typeData as VraiFauxData;
      const libelle = (b?: boolean) => (b === undefined ? '—' : b ? 'Vrai' : 'Faux');
      return (
        <div className="evs-copie-bloc">
          <Html as="div" html={data.affirmation} className="evs-copie-consigne" />
          <p>
            Réponse : <strong>{libelle(reponse.valueBool)}</strong>{' '}
            {reponse.valueBool !== undefined && <Marque juste={reponse.valueBool === data.bonneReponse} />}
            <span className="evs-copie-attendu"> · attendu : {libelle(data.bonneReponse)}</span>
          </p>
        </div>
      );
    }

    /* ── Réponse courte (relue par le correcteur) ── */
    case 'reponse_courte': {
      const data = question.typeData as ReponseCourteData;
      const acceptees = (data.reponsesAcceptees || []).filter(Boolean);
      const juste = acceptees.some((a) => normaliser(a) === normaliser(reponse.reponseCourte || ''));
      return (
        <div className="evs-copie-bloc">
          <Html as="div" html={data.question} className="evs-copie-consigne" />
          <p className="evs-copie-ecrit">
            {reponse.reponseCourte?.trim() ? reponse.reponseCourte : <em>(vide)</em>} <Marque juste={juste} />
          </p>
          <p className="evs-copie-attendu">Réponses acceptées : {acceptees.join(' · ') || '—'}</p>
        </div>
      );
    }

    /* ── Texte à compléter / à trous avec menu : trou par trou ── */
    case 'texte_a_completer':
    case 'texte_trous_menu': {
      const data = question.typeData as TexteACompleterData | TexteTrousMenuData;
      const morceaux = (data.phrase || '').split(MARQUEUR_TROU);
      const remplis = reponse.remplissages || [];
      return (
        <p className="evs-copie-phrase">
          {morceaux.map((m, i) => {
            const blanc = data.blanks?.[i];
            const val = remplis[i] || '';
            const acceptees = (blanc?.reponsesAcceptees || []).filter(Boolean);
            const juste = acceptees.some((a) => normaliser(a) === normaliser(val));
            return (
              <React.Fragment key={i}>
                <Html html={m} />
                {i < morceaux.length - 1 && (
                  <span className={`evs-copie-trou ${juste ? 'evs-copie-trou--juste' : 'evs-copie-trou--faux'}`}>
                    {val || '(vide)'}
                    {!juste && acceptees.length > 0 && <small> → {acceptees.join(' / ')}</small>}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </p>
      );
    }

    /* ── Remise en ordre : ordre proposé, position par position ── */
    case 'drag_drop':
    case 'ordre_chronologique': {
      const data = question.typeData as DragDropData;
      const parId = new Map((data.items || []).map((it) => [it.id, it]));
      const attendu = [...(data.items || [])].sort((a, b) => a.ordreCorrect - b.ordreCorrect).map((it) => it.id);
      const propose = reponse.ordrePropose || [];
      return (
        <div className="evs-copie-colonnes">
          <ol className="evs-copie-liste">
            <li className="evs-copie-liste-titre">Ordre de l'élève</li>
            {propose.map((id, i) => (
              <li key={id}>
                <Html html={parId.get(id)?.texte || id} /> <Marque juste={attendu[i] === id} />
              </li>
            ))}
          </ol>
          <ol className="evs-copie-liste evs-copie-liste--attendue">
            <li className="evs-copie-liste-titre">Ordre attendu</li>
            {attendu.map((id) => (
              <li key={id}><Html html={parId.get(id)?.texte || id} /></li>
            ))}
          </ol>
        </div>
      );
    }

    /* ── Mise en relation : chaque élément de gauche avec le choix de l'élève ── */
    case 'mise_en_relation': {
      const data = question.typeData as MiseEnRelationData;
      const proposees = reponse.relationsProposees || {};
      const droiteParId = new Map((data.paires || []).map((p) => [p.id, p.droite]));
      return (
        <ul className="evs-copie-paires">
          {(data.paires || []).map((p) => {
            const choix = proposees[p.id];
            const juste = choix === p.id;
            return (
              <li key={p.id}>
                <Html html={p.gauche} /> <span aria-hidden="true">→</span>{' '}
                {choix ? <Html html={droiteParId.get(choix) || choix} /> : <em>(non relié)</em>} <Marque juste={juste} />
                {!juste && (
                  <span className="evs-copie-attendu"> · attendu : <Html html={p.droite} /></span>
                )}
              </li>
            );
          })}
        </ul>
      );
    }

    /* ── Essai : texte de l'élève, réponse modèle et mots-clés pour le correcteur ── */
    case 'essai': {
      const data = question.typeData as EssaiData;
      const texte = reponse.texteReponse || '';
      const nbMots = texte.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
      return (
        <div className="evs-copie-bloc">
          <Html as="div" html={texte || '<em>(vide)</em>'} className="evs-copie-essai" />
          <p className="evs-aide">
            {nbMots} mot{nbMots > 1 ? 's' : ''}
            {data.nombreMotsMin ? ` · minimum ${data.nombreMotsMin}` : ''}
            {data.nombreMotsMax ? ` · maximum ${data.nombreMotsMax}` : ''}
          </p>
          {data.reponseModele && (
            <details className="evs-copie-modele">
              <summary>Réponse modèle</summary>
              <Html as="div" html={data.reponseModele} />
            </details>
          )}
          {(data.motsCles || []).length > 0 && (
            <p className="evs-copie-attendu">
              Mots-clés attendus : {data.motsCles.map((m) => m.mot).join(' · ')}
            </p>
          )}
        </div>
      );
    }

    default:
      return <p className="evs-aide">Type de question non affiché.</p>;
  }
};

export default ReponseEnClair;
