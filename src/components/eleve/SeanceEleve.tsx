// ============================================================
// PedaClic — SeanceEleve : une séance telle que l'élève la voit
// ------------------------------------------------------------
// UN SEUL affichage, utilisé à trois endroits :
//   • ElveCahierPage            → la page de l'élève
//   • ElveCahierPage « aperçu » → « Voir comme un élève » (professeur)
//   • ApercuSeanceEleve         → aperçu depuis l'éditeur de séance
// Ce que voit le professeur ne peut donc pas s'écarter de ce que
// voit l'élève. Lecture seule ; ni notes privées, ni statut.
// À placer dans un parent de classe « eleve-cahier ».
// ============================================================

import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { EntreeCahier, RubriqueCahier } from '../../types/cahierTextes.types';
import LienExterneEditor from '../prof/LienExterneEditor';
import EbookSelector from '../prof/EbookSelector';
import MediaPlayer from '../prof/MediaPlayer';
import QuizsDeSeance from './QuizsDeSeance';
// ★ 19/12/2026 — HTML des professeurs nettoyé avant affichage (anti-XSS)
import { htmlRiche } from '../../utils/htmlSur';
import { couleurCahier } from '../../utils/couleurCahier';
import '../../styles/CahierEnrichi.css';
import '../../styles/Phase32.css';
import '../../styles/EleveDesign.css'; // charte « Tissage et Cahier » : toujours en dernier

/** Identifiant provisoire d'une séance pas encore enregistrée */
export const ID_NOUVELLE_SEANCE = 'nouvelle-seance';

/** ex: "Lundi 12 janvier 2025" */
function formatDateLongue(ts: { toDate: () => Date }): string {
  return ts.toDate().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

interface SeanceEleveProps {
  entree: EntreeCahier;
  rubrique?: RubriqueCahier;
  cahierId?: string;
  profId: string;
  estOuverte: boolean;
  onBasculer: () => void;
  /** Vue du professeur : les quiz sont montrés, mais ne se lancent pas */
  apercu?: boolean;
}

const SeanceEleve: React.FC<SeanceEleveProps> = ({
  entree, rubrique, cahierId, profId, estOuverte, onBasculer, apercu = false,
}) => {
  const aMedias = (entree.piecesJointes?.length ?? 0) > 0;
  const aLiens = (entree.liens?.length ?? 0) > 0;
  const aEbooks = (entree.ebooksLies?.length ?? 0) > 0;

  const ligneDate =
    `${formatDateLongue(entree.date as { toDate: () => Date })}` +
    (entree.heureDebut
      ? `, ${entree.heureDebut}${entree.heureFin ? ` à ${entree.heureFin}` : ''}`
      : '');

  return (
    <article className={`seance-card-eleve${estOuverte ? ' seance-card-eleve--ouverte' : ''}`} data-entree-id={entree.id /* Phase 58 : ancre du lien */}>
      <button
        type="button"
        onClick={onBasculer}
        className="seance-card-eleve-entete"
        aria-expanded={estOuverte}
        aria-controls={`seance-corps-${entree.id}`}
      >
        <div className="seance-card-eleve-date">{ligneDate}</div>

        <div className="seance-card-eleve-ligne">
          <div>
            {/* Leçon ouverte : son titre s'écrit à la plume, comme sur le cahier */}
            <h3 className={estOuverte ? 'ecriture-cursive' : ''}>{entree.chapitre}</h3>
            {/* ★ 13/12/2026 — activités complémentaires de la séance */}
            {Array.isArray(entree.activitesSecondaires) && entree.activitesSecondaires.length > 0 && (
              <ul className="seance-card-eleve-activites">
                {entree.activitesSecondaires.map((a, i) => <li key={i}>+ {a.titre}</li>)}
              </ul>
            )}

            {rubrique && (
              <span
                className="seance-card-eleve-rubrique"
                style={{ '--c-rubrique': couleurCahier(rubrique.couleur) } as React.CSSProperties}
              >
                {rubrique.nom}
              </span>
            )}
          </div>

          <ChevronDown size={22} className={estOuverte ? 'est-ouvert' : ''} aria-hidden="true" />
        </div>

        {/* Ce que contient la séance, en toutes lettres */}
        {(aLiens || aEbooks || aMedias) && (
          <p className="seance-card-eleve-contient">
            Avec {[aLiens && 'des ressources', aEbooks && 'des ebooks', aMedias && 'des médias'].filter(Boolean).join(', ')}
          </p>
        )}
      </button>

      {estOuverte && (
        <div
          id={`seance-corps-${entree.id}`}
          className="seance-card-eleve-corps"
        >
          {entree.objectifs && (
            <p className="seance-card-eleve-objectifs">
              <strong>Objectif :</strong> {entree.objectifs}
            </p>
          )}

          {entree.contenu && (
            <div
              className="seance-card-eleve-contenu rte-content rte-content--lecture"
              dangerouslySetInnerHTML={{ __html: htmlRiche(entree.contenu) }}
            />
          )}

          {/* Phase 34 — Exercices liés à la leçon (côté élève, lecture seule) */}
          {entree.exerciceJour && (
            <section
              className="seance-card-eleve-exercice"
              aria-label="Exercice du jour"
            >
              <h4>
                Exercice du jour
              </h4>
              <div
                className="rte-content rte-content--lecture"
                dangerouslySetInnerHTML={{ __html: htmlRiche(entree.exerciceJour) }}
              />
            </section>
          )}

          {entree.exerciceDomicile && (
            <section
              className="seance-card-eleve-exercice seance-card-eleve-exercice--domicile"
              aria-label="Exercice à domicile"
            >
              <div className="seance-card-eleve-exercice__tete">
                <h4>
                  Exercice à domicile
                </h4>
                {/* Phase 35 — pastille d'échéance si définie */}
                {entree.echeanceDomicile?.date && (
                  <span
                    title="Date et heure limite de remise"
                  >
                    À rendre le {(() => {
                      const [y, m, d] = entree.echeanceDomicile.date.split('-');
                      return `${d}/${m}/${y}`;
                    })()}
                    {entree.echeanceDomicile.heure ? ` à ${entree.echeanceDomicile.heure}` : ''}
                  </span>
                )}
              </div>
              <div
                className="rte-content rte-content--lecture"
                dangerouslySetInnerHTML={{ __html: htmlRiche(entree.exerciceDomicile) }}
              />
            </section>
          )}

          {aLiens && (
            <LienExterneEditor liens={entree.liens ?? []} onChange={() => {}} readonly />
          )}
          {aEbooks && (
            <EbookSelector ebooksLies={entree.ebooksLies ?? []} onChange={() => {}} readonly />
          )}
          {aMedias && (
            <MediaPlayer
              piecesJointes={entree.piecesJointes ?? []}
              entreeId={entree.id}
              profId={profId}
              onChange={() => {}}
              readonly
            />
          )}

          {/* Phase 32 — Quiz rattachés à cette séance.
              Le composant gère son propre état (loading/vide) :
              s'il n'y a aucun quiz, il ne rend rien. */}
          {/* Séance pas encore enregistrée (aperçu) : aucun quiz possible */}
          {entree.id !== ID_NOUVELLE_SEANCE && (
            <QuizsDeSeance seanceId={entree.id} cahierId={cahierId} compact apercu={apercu} />
          )}
        </div>
      )}
    </article>
  );
};

export default SeanceEleve;
