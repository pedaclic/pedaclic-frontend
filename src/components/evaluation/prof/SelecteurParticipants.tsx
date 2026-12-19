/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 2) : Sélecteur des participants
 * ============================================================================
 * Deux façons de cibler, combinables :
 *   ① cocher des CLASSES entières (classes actives du professeur) ;
 *   ② ajouter des ÉLÈVES précis (recherche par nom ou par classe).
 * Le total affiché est celui de calculerElevesCibles() (sans doublon).
 *
 * Placement : src/components/evaluation/prof/SelecteurParticipants.tsx
 * ============================================================================
 */

import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  calculerElevesCibles,
  type ClasseAvecEleves,
  type EleveCiblable,
} from '../../../services/evaluationSurveilleeService';

interface SelecteurParticipantsProps {
  classes: ClasseAvecEleves[];
  groupeIds: string[];
  eleveIdsIndividuels: string[];
  onChangeGroupes: (ids: string[]) => void;
  onChangeIndividuels: (ids: string[]) => void;
}

/** Normalise pour une recherche insensible aux accents et à la casse. */
const normaliser = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const SelecteurParticipants: React.FC<SelecteurParticipantsProps> = ({
  classes,
  groupeIds,
  eleveIdsIndividuels,
  onChangeGroupes,
  onChangeIndividuels,
}) => {
  // States
  const [recherche, setRecherche] = useState('');
  const [listeOuverte, setListeOuverte] = useState(false);

  // Données dérivées
  const tousLesEleves = useMemo(() => classes.flatMap((c) => c.eleves), [classes]);
  const cibles = useMemo(
    () => calculerElevesCibles(classes, groupeIds, eleveIdsIndividuels),
    [classes, groupeIds, eleveIdsIndividuels]
  );
  const idsCibles = useMemo(() => new Set(cibles.map((e) => e.eleveId)), [cibles]);

  /** Résultats de recherche : élèves pas encore ciblés, 8 au plus. */
  const resultats: EleveCiblable[] = useMemo(() => {
    const r = normaliser(recherche.trim());
    if (r.length < 2) return [];
    const vus = new Set<string>();
    return tousLesEleves
      .filter((e) => !idsCibles.has(e.eleveId))
      .filter((e) => normaliser(`${e.eleveNom} ${e.groupeNom}`).includes(r))
      .filter((e) => (vus.has(e.eleveId) ? false : (vus.add(e.eleveId), true)))
      .slice(0, 8);
  }, [recherche, tousLesEleves, idsCibles]);

  /** Élèves ajoutés individuellement (avec leur classe pour l'affichage). */
  const individuels = eleveIdsIndividuels
    .map((id) => tousLesEleves.find((e) => e.eleveId === id))
    .filter((e): e is EleveCiblable => Boolean(e));

  // Handlers
  const basculerClasse = (id: string) =>
    onChangeGroupes(groupeIds.includes(id) ? groupeIds.filter((g) => g !== id) : [...groupeIds, id]);

  const ajouterEleve = (id: string) => {
    onChangeIndividuels([...eleveIdsIndividuels, id]);
    setRecherche('');
  };

  const retirerEleve = (id: string) => onChangeIndividuels(eleveIdsIndividuels.filter((x) => x !== id));

  if (classes.length === 0) {
    return (
      <p className="eval-aide">
        Vous n'avez pas encore de classe active. Créez une classe et inscrivez-y vos élèves pour pouvoir les évaluer.
      </p>
    );
  }

  return (
    <div className="eval-participants">
      {/* ── ① Classes entières ── */}
      <div className="eval-sous-titre">Classes entières</div>
      {/* Cadre défilant : la liste peut être longue (ex. admin = toutes les classes) */}
      <div className="eval-liste-classes" role="group" aria-label="Classes entières">
      {classes.map((c) => (
        <label key={c.id} className="eval-case">
          <input
            type="checkbox"
            checked={groupeIds.includes(c.id)}
            onChange={() => basculerClasse(c.id)}
          />
          <span>
            {c.nom} <span className="eval-discret">({c.eleves.length} élève{c.eleves.length > 1 ? 's' : ''})</span>
          </span>
        </label>
      ))}
      </div>

      {/* ── ② Élèves précis ── */}
      <div className="eval-sous-titre">Élèves précis</div>
      <div className="eval-recherche">
        <label htmlFor="eval-recherche-eleve" className="eval-masque">Rechercher un élève</label>
        <input
          id="eval-recherche-eleve"
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher un élève par nom ou par classe…"
          autoComplete="off"
        />
        {/* Liste de résultats (2 caractères minimum) */}
        {resultats.length > 0 && (
          <ul className="eval-resultats" role="listbox" aria-label="Élèves trouvés">
            {resultats.map((e) => (
              <li key={e.eleveId}>
                <button type="button" onClick={() => ajouterEleve(e.eleveId)}>
                  {e.eleveNom} <span className="eval-discret">· {e.groupeNom}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {recherche.trim().length >= 2 && resultats.length === 0 && (
          <p className="eval-aide">Aucun élève trouvé (ou déjà ciblé).</p>
        )}
      </div>

      {/* Pastilles des élèves ajoutés un par un */}
      {individuels.length > 0 && (
        <div className="eval-pastilles">
          {individuels.map((e) => (
            <span key={e.eleveId} className="eval-pastille">
              {e.eleveNom} · {e.groupeNom}
              <button type="button" aria-label={`Retirer ${e.eleveNom}`} onClick={() => retirerEleve(e.eleveId)}>
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* ── Total ── */}
      <div className="eval-total">
        <span>
          <strong>{cibles.length} élève{cibles.length > 1 ? 's' : ''}</strong> ciblé{cibles.length > 1 ? 's' : ''}
        </span>
        {cibles.length > 0 && (
          <button type="button" className="eval-lien" onClick={() => setListeOuverte((o) => !o)}>
            {listeOuverte ? 'Masquer la liste' : 'Voir la liste'}
          </button>
        )}
      </div>
      {listeOuverte && (
        <ul className="eval-liste-cibles">
          {cibles.map((e) => (
            <li key={e.eleveId}>
              {e.eleveNom} <span className="eval-discret">· {e.groupeNom}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default SelecteurParticipants;
