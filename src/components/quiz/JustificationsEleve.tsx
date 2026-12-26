/**
 * ============================================================================
 * PedaClic — Phase 69 : réponses et explications de l'élève, en LECTURE SEULE
 * ============================================================================
 * Affichées dans le détail des résultats d'un quiz d'entraînement, au-dessus de
 * l'explication du professeur : l'élève compare les deux.
 * Les explications sont du texte simple (jamais du HTML).
 *
 * Placement : src/components/quiz/JustificationsEleve.tsx
 * ============================================================================
 */

import React from 'react';
import type { QCMMultipleData, QCMUniqueData, QuestionAvancee, ReponseEleve } from '../../types/quiz-advanced';
import { nettoyerJustifications, optionsChoisies } from '../../utils/justificationQcm';
import { htmlRiche } from '../../utils/htmlSur';
import '../../styles/qcm-justifie.css';

export const JustificationsEleve: React.FC<{ question: QuestionAvancee; reponse?: ReponseEleve }> = ({ question, reponse }) => {
  const r = reponse ? nettoyerJustifications(reponse) : undefined;
  const choisies = optionsChoisies(r);
  const options = ((question.typeData as QCMUniqueData | QCMMultipleData).options || []).filter((o) => choisies.includes(o.id));
  const tableau = question.justification?.disposition !== 'superpose';

  return (
    <div className="qj-lecture">
      <strong>{options.length > 1 ? 'Mes réponses' : 'Ma réponse'}</strong>
      {options.length === 0 && <p className="qj-lecture__vide">Aucune réponse choisie.</p>}
      {options.map((o) => (
        <div key={o.id} className="qj-lecture__ligne">
          <div className="qj-lecture__choix" dangerouslySetInnerHTML={{ __html: htmlRiche(o.texte) }} />
          {tableau && (
            r?.justifications?.[o.id]
              ? <p className="qj-lecture__texte">{r.justifications[o.id]}</p>
              : <p className="qj-lecture__vide">Pas d'explication.</p>
          )}
        </div>
      ))}
      {!tableau && options.length > 0 && (
        r?.justification
          ? <p className="qj-lecture__texte">{r.justification}</p>
          : <p className="qj-lecture__vide">Pas d'explication.</p>
      )}
      <small>
        La note porte sur le choix{question.explication ? " : comparez votre explication à celle du professeur." : '.'}
      </small>
    </div>
  );
};

export default JustificationsEleve;
