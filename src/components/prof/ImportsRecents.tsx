// ============================================================
// PedaClic — Phase 70 : imports récents d'une classe
// ------------------------------------------------------------
// Annule un import, juste après ou bien plus tard. Avant toute
// suppression, le professeur voit ce qui sera retiré ; les élèves sur
// lesquels il a travaillé depuis sont conservés, sauf s'il les coche.
// ============================================================
import React, { useCallback, useEffect, useState } from 'react';
import { annulerImportEnregistre, getImportsRecents, preparerAnnulation } from '../../services/importSheetsService';
import type { ImportRecent, PlanAnnulation } from '../../utils/annulationImport';

interface Props {
  groupeId: string;
  profId: string;
  /** Bilan d'import : n'afficher que celui-ci */
  seulement?: string;
  occupe: boolean;
  setOccupe: (message: string | null) => void;
  onAnnule: (message: string) => void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Une erreur est survenue.');
const date = (ms: number) => new Date(ms).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const ImportsRecents: React.FC<Props> = ({ groupeId, profId, seulement, occupe, setOccupe, onAnnule }) => {
  const [imports, setImports] = useState<ImportRecent[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<{ importId: string; plan: PlanAnnulation } | null>(null);
  /** Élèves protégés que le professeur accepte de retirer */
  const [forces, setForces] = useState<ReadonlySet<string>>(new Set());

  const charger = useCallback(async () => {
    try {
      setImports(await getImportsRecents(groupeId));
    } catch (e) {
      console.error('[ImportsRecents]', e);
      setErreur('Liste des imports récents indisponible.');
    }
  }, [groupeId]);
  useEffect(() => { charger(); }, [charger]);

  const preparer = async (importId: string) => {
    setErreur(null);
    setForces(new Set());
    setOccupe('Recherche de ce qui a été saisi depuis…');
    try {
      setOuvert({ importId, plan: await preparerAnnulation(groupeId, profId, importId) });
    } catch (e) {
      setErreur(`Rien n’a été retiré : ${message(e)}`);
    } finally {
      setOccupe(null);
    }
  };

  const confirmer = async () => {
    if (!ouvert) return;
    setErreur(null);
    setOccupe('Annulation…');
    try {
      const p = await annulerImportEnregistre(groupeId, profId, ouvert.importId, forces);
      const gardes = p.proteges.filter((x) => !p.retires.includes(x.inscription)).length;
      setOuvert(null);
      await charger();
      onAnnule(`Import annulé : ${p.retires.length} élève(s) et ${p.nbNotesRetirees} note(s) retirés` +
        `${gardes ? `, ${gardes} élève(s) conservé(s)` : ''}.`);
    } catch (e) {
      setErreur(`Annulation incomplète : ${message(e)} Vous pouvez la relancer.`);
      setOuvert(null);
    } finally {
      setOccupe(null);
    }
  };

  const basculer = (eleveId: string) => setForces((p) => {
    const n = new Set(p);
    if (!n.delete(eleveId)) n.add(eleveId);
    return n;
  });

  const visibles = imports.filter((i) => !seulement || i.importId === seulement);
  if (!visibles.length && !erreur) return null;

  return (
    <section className="imp-recents" aria-label="Imports récents">
      {!seulement && <h3 className="imp-sous-titre">Imports récents</h3>}
      {erreur && <p className="imp-message imp-message--erreur" role="alert">{erreur}</p>}

      {visibles.map((i) => (
        <React.Fragment key={i.importId}>
          {/* Une ligne par import */}
          <div className="imp-recent">
            <div>
              <strong>{date(i.le)}</strong>
              <p className="imp-detail">
                {i.nbEleves} élève(s) inscrit(s), {i.nbNotes} note(s){i.titres.length > 0 && ` — ${i.titres.join(', ')}`}
              </p>
            </div>
            {ouvert?.importId !== i.importId && (
              <button type="button" className="idm-btn idm-btn--retirer" onClick={() => preparer(i.importId)} disabled={occupe}>
                Annuler cet import
              </button>
            )}
          </div>

          {/* Détail avant confirmation : rien n'est encore retiré */}
          {ouvert?.importId === i.importId && (() => {
            const { plan } = ouvert;
            const sansSaisie = plan.retires.length;
            const nbSupprimables = sansSaisie + forces.size;
            const rien = nbSupprimables === 0 && plan.nbNotesRetirees === 0 && plan.feuilles.every((f) => f.journal !== null);
            return (
              <div className="imp-annulation" role="group" aria-label="Confirmer l’annulation">
                <p className="imp-detail">
                  {sansSaisie > 0 && <>{sansSaisie} élève(s) inscrit(s) par cet import seront retirés avec leurs notes. </>}
                  {plan.nbNotesModifiees > 0 && <>{plan.nbNotesModifiees} note(s) corrigée(s) depuis resteront dans PedaClic. </>}
                  Les élèves qui étaient déjà dans la classe y restent ; seules les notes importées sont effacées.
                </p>
                {plan.proteges.length > 0 && (
                  <>
                    <p className="imp-message imp-message--attention">
                      Vous avez travaillé sur {plan.proteges.length} élève(s) depuis l’import. Ils sont conservés avec leurs notes.
                      Cochez seulement ceux à retirer quand même : leurs notes seront perdues.
                    </p>
                    <ul className="imp-proteges">
                      {plan.proteges.map(({ inscription, motifs }) => (
                        <li key={inscription.id}>
                          <label>
                            <input type="checkbox" checked={forces.has(inscription.eleveId)} onChange={() => basculer(inscription.eleveId)} disabled={occupe} />
                            <span>{inscription.eleveNom}<span className="imp-detail"> — {motifs.join(', ')}</span></span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <div className="imp-actions">
                  <button type="button" className="idm-btn idm-btn--secondaire" onClick={() => setOuvert(null)} disabled={occupe}>Garder l’import</button>
                  <button type="button" className="imp-btn imp-btn--danger" onClick={confirmer} disabled={occupe || rien}>
                    {nbSupprimables ? `Retirer ${nbSupprimables} élève(s)` : 'Retirer les notes importées'}
                  </button>
                </div>
              </div>
            );
          })()}
        </React.Fragment>
      ))}
    </section>
  );
};

export default ImportsRecents;
