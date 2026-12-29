/**
 * ============================================================
 * COMPOSANT : BilanFamille (Phase 78)
 * ============================================================
 * Classe → « Bilan famille » : ce qu'il faut dire aux parents d'un
 * élève, réuni sur une seule fiche.
 *
 *  • Le travail        : en progrès, stable ou en baisse, avec les
 *                        points à renforcer (notes et quiz).
 *  • La discipline     : appels et observations de la feuille de suivi.
 *  • Recommandations   : proposées d'après ces faits ; le professeur
 *                        décoche ce qu'il ne retient pas et ajoute un mot.
 *
 *  • E-mail             : ouvert dans la messagerie de l'appareil, ou
 *                        partage de la fiche PDF (EnvoiBilanModal).
 *
 * LECTURE SEULE : rien n'est écrit en base et aucun parent n'est notifié.
 * Calculs : src/utils/bilanFamille.ts — PDF : src/utils/bilanFamillePDF.ts
 * Styles : src/styles/BilanFamille.css (classes préfixées « bf- »)
 * ============================================================
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileDown, Mail, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { useEcrireParams } from '../../hooks/useParamUrl';
import { useToast } from '../../contexts/ToastContext';
import { chargerDonneesBilan } from '../../services/bilanFamilleService';
import { buildLignesNotes } from '../../services/feuillesNotesService';
import {
  LIBELLES_DISCIPLINE, LIBELLES_EVOLUTION, LIBELLES_TONALITE,
  bilanEleve, dateFr, messageFamille, nombreFr, periodeBilan, phraseEvolution, preparerPeriode,
  type ChoixPeriode, type DonneesBilan, type Evolution,
} from '../../utils/bilanFamille';
import { compareParNomFamille, formatEleveNom } from '../../utils/formatNom';
import EnvoiBilanModal from './EnvoiBilanModal';
import type { GroupeProf } from '../../types/prof';
import '../../styles/BilanFamille.css';

interface BilanFamilleProps {
  groupe: GroupeProf;
  profId: string;
  profNom?: string;
  /** Élèves de la classe (déjà chargés par GroupeDetail) */
  eleves: { eleveId: string; eleveNom: string }[];
  /** Quiz de la discipline proposés à cette classe */
  quizIds: string[];
}

/** Retouches du professeur sur une fiche */
interface Retouches { retires: string[]; mot: string; adresse: string }
const SANS_RETOUCHE: Retouches = { retires: [], mot: '', adresse: '' };
/**
 * Gardées le temps de la visite (changement d'élève ou d'onglet), jamais
 * enregistrées. La clé contient le professeur : un autre compte ne les voit pas.
 */
const retouchesEnMemoire = new Map<string, Retouches>();

const PERIODES: { id: ChoixPeriode; label: string }[] = [
  { id: 'mois', label: '30 jours' },
  { id: 'trimestre', label: '3 mois' },
  { id: 'annee', label: 'Depuis la rentrée' },
];
const ICONES: Record<Evolution, typeof Minus | null> = {
  progres: TrendingUp, stable: Minus, baisse: TrendingDown, inconnue: null,
};
/** Au-delà, la liste se déplie à la demande */
const NB_VISIBLES = 6;

const BilanFamille: React.FC<BilanFamilleProps> = ({ groupe, profId, profNom, eleves, quizIds }) => {
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const ecrireParams = useEcrireParams();

  const [donnees, setDonnees] = useState<DonneesBilan | null>(null);
  const [choix, setChoix] = useState<ChoixPeriode>('annee');
  const [generation, setGeneration] = useState(false);
  const [envoiOuvert, setEnvoiOuvert] = useState(false);
  const [, rafraichir] = useState(0);

  const tries = useMemo(() => [...eleves].sort((a, b) => compareParNomFamille(a.eleveNom, b.eleveNom)), [eleves]);
  // Dépendance stable : une correction de nom ne relance pas la lecture
  const cleEleves = tries.map((e) => e.eleveId).sort().join(',');

  // ----- Lecture : une fois par ouverture de l'onglet -----
  const charger = useCallback(async () => {
    setDonnees(null);
    return chargerDonneesBilan(groupe, profId, cleEleves ? cleEleves.split(',') : []);
  }, [groupe.id, groupe.anneeScolaire, profId, cleEleves]);
  useEffect(() => {
    let perime = false;
    charger().then((d) => { if (!perime) setDonnees(d); });
    return () => { perime = true; };
  }, [charger]);

  // ----- Calculs : aucun accès au réseau -----
  const periode = useMemo(() => periodeBilan(choix, groupe.anneeScolaire), [choix, groupe.anneeScolaire]);
  const prep = useMemo(
    () => donnees && preparerPeriode(
      donnees, periode, tries, { matiereId: groupe.matiereId, matiereNom: groupe.matiereNom, quizIds }, buildLignesNotes),
    [donnees, periode, tries, groupe.matiereId, groupe.matiereNom, quizIds],
  );

  // Élève inscrit dans l'adresse (?eleve=), comme la fiche de l'onglet Élèves.
  // SÉCURITÉ : seul un élève de cette classe est accepté.
  const rang = Math.max(0, tries.findIndex((e) => e.eleveId === searchParams.get('eleve')));
  const eleve = tries[rang];
  const choisir = (id: string) => ecrireParams({ eleve: id, depuis: null });
  const bilan = useMemo(() => (prep && eleve ? bilanEleve(prep, eleve.eleveId) : null), [prep, eleve?.eleveId]);

  // ----- Retouches -----
  const cle = (eleveId: string) => `${profId}|${groupe.id}|${eleveId}`;
  const retouches = (eleveId: string): Retouches => retouchesEnMemoire.get(cle(eleveId)) ?? SANS_RETOUCHE;
  const retoucher = (modif: Partial<Retouches>) => {
    retouchesEnMemoire.set(cle(eleve.eleveId), { ...retouches(eleve.eleveId), ...modif });
    rafraichir((n) => n + 1);
  };

  // ----- PDF -----
  const entete = {
    classe: groupe.nom, matiere: groupe.matiereNom, anneeScolaire: groupe.anneeScolaire,
    profNom, periode, manquantes: donnees?.manquantes ?? [],
  };
  /** Contenu retenu par le professeur : le même pour le PDF et l'e-mail */
  const fiche = (e: (typeof tries)[number]) => {
    const b = bilanEleve(prep!, e.eleveId);
    const { retires, mot } = retouches(e.eleveId);
    return {
      nom: formatEleveNom(e.eleveNom), bilan: b, mot,
      conseils: b.conseils.filter((c) => !retires.includes(c.id)).map((c) => c.texte),
    };
  };
  const creerPdf = async (cibles: typeof tries) => {
    const { creerBilanFamillePDF } = await import('../../utils/bilanFamillePDF');
    return creerBilanFamillePDF(entete, cibles.map(fiche));
  };
  const telecharger = async (cibles: typeof tries) => {
    if (!prep) return;
    setGeneration(true);
    try {
      const { doc, nomFichier } = await creerPdf(cibles);
      doc.save(nomFichier);
    } catch (err) {
      console.error('[BilanFamille] PDF :', err);
      toast.error('La fiche PDF n’a pas pu être créée. Réessayez.');
    } finally {
      setGeneration(false);
    }
  };

  // ==================== RENDU ====================

  if (tries.length === 0) {
    return <div className="prof-empty-state"><p>Aucun élève inscrit. Partagez le code pour inviter des élèves.</p></div>;
  }

  const Icone = bilan && ICONES[bilan.evolution];
  const { retires, mot } = retouches(eleve.eleveId);

  return (
    <div className="bf">
      {/* ===== Choix de l'élève, de la période, PDF ===== */}
      <div className="bf-barre">
        <div className="bf-eleve">
          <button type="button" className="bf-fleche" aria-label="Élève précédent" disabled={rang === 0}
            onClick={() => choisir(tries[rang - 1].eleveId)}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <select className="prof-select" aria-label="Élève" value={eleve.eleveId} onChange={(e) => choisir(e.target.value)}>
            {tries.map((e) => <option key={e.eleveId} value={e.eleveId}>{formatEleveNom(e.eleveNom)}</option>)}
          </select>
          <button type="button" className="bf-fleche" aria-label="Élève suivant" disabled={rang === tries.length - 1}
            onClick={() => choisir(tries[rang + 1].eleveId)}>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="bf-periodes" role="group" aria-label="Période du bilan">
          {PERIODES.map((p) => (
            <button key={p.id} type="button" aria-pressed={choix === p.id} onClick={() => setChoix(p.id)}>{p.label}</button>
          ))}
        </div>

        <div className="bf-actions">
          <button type="button" className="prof-btn prof-btn-secondary" disabled={!bilan || generation} onClick={() => telecharger(tries)}>
            Toute la classe
          </button>
          <button type="button" className="prof-btn prof-btn-secondary" disabled={!bilan || generation} onClick={() => telecharger([eleve])}>
            <FileDown size={18} aria-hidden="true" /> {generation ? 'Création…' : 'Fiche PDF'}
          </button>
          <button type="button" className="prof-btn prof-btn-primary" disabled={!bilan} onClick={() => setEnvoiOuvert(true)}>
            <Mail size={18} aria-hidden="true" /> E-mail
          </button>
        </div>
      </div>

      {/* ===== Source illisible : une absence de donnée n'est pas un bon résultat ===== */}
      {donnees && donnees.manquantes.length > 0 && (
        <p className="groupe-suivi-alerte" role="alert">
          Bilan incomplet, données non lues : {donnees.manquantes.join(', ')}. Vérifiez votre connexion, puis{' '}
          <button type="button" className="bf-lien" onClick={() => charger().then(setDonnees)}>réessayez</button>.
        </p>
      )}

      {!bilan ? (
        <p className="text-muted" role="status">Préparation du bilan…</p>
      ) : (
        <article className="bf-fiche" aria-label={`Bilan de ${formatEleveNom(eleve.eleveNom)}`}>
          <header className="bf-tete">
            <h3>{formatEleveNom(eleve.eleveNom)}</h3>
            <p>{groupe.nom}, {groupe.matiereNom}. {periode.label}.</p>
          </header>

          {/* ===== 1. Le travail ===== */}
          <section className="bf-section">
            <h4>Le travail</h4>
            <div>
              <p className={`bf-verdict bf-verdict--${bilan.evolution}`}>
                {Icone && <Icone size={24} aria-hidden="true" />} {LIBELLES_EVOLUTION[bilan.evolution]}
              </p>
              <p className="bf-precision">{phraseEvolution(bilan)}</p>

              {(bilan.rubriques.length > 0 || bilan.quiz) ? (
                <table className="bf-notes">
                  <thead><tr><th scope="col">Résultats</th><th scope="col">Élève</th><th scope="col">Classe</th></tr></thead>
                  <tbody>
                    {bilan.rubriques.map((r, i) => (
                      <tr key={i}>
                        <th scope="row">
                          {r.nom}
                          {r.nbZerosAbsence > 0 && (
                            <small>{r.nbZerosAbsence} absence{r.nbZerosAbsence > 1 ? 's' : ''} non justifiée{r.nbZerosAbsence > 1 ? 's' : ''}, comptée{r.nbZerosAbsence > 1 ? 's' : ''} 0</small>
                          )}
                        </th>
                        <td className={r.moyenne < 10 ? 'bf-faible' : ''}>{nombreFr(r.moyenne)}</td>
                        <td>{r.moyenneClasse === null ? '–' : nombreFr(r.moyenneClasse)}</td>
                      </tr>
                    ))}
                    {bilan.quiz && (
                      <tr>
                        <th scope="row">Quiz PedaClic <small>{bilan.quiz.nb} quiz</small></th>
                        <td className={bilan.quiz.moyenne < 10 ? 'bf-faible' : ''}>{nombreFr(bilan.quiz.moyenne)}</td>
                        <td>–</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <p>Aucune note ni aucun quiz sur la période.</p>
              )}
              {bilan.nbQuizAutres > 0 && (
                <p className="bf-precision">
                  {bilan.nbQuizAutres} quiz d’une autre discipline {bilan.nbQuizAutres > 1 ? 'ne sont pas comptés' : 'n’est pas compté'} ici.
                </p>
              )}

              {bilan.lacunes.length > 0 && (
                <>
                  <h5>Points à renforcer</h5>
                  <Liste key={`${eleve.eleveId}-${choix}`} elements={bilan.lacunes.map((l, i) => (
                    <li key={i}>
                      <span>{l.libelle}</span>
                      <small>{l.source === 'compétence' ? 'compétence non acquise' : `${l.source}, ${nombreFr(l.note!)}/20`}</small>
                    </li>
                  ))} />
                </>
              )}
            </div>
          </section>

          {/* ===== 2. La discipline ===== */}
          <section className="bf-section">
            <h4>La discipline</h4>
            <div>
              <p className={`bf-verdict bf-verdict--${bilan.discipline}`}>{LIBELLES_DISCIPLINE[bilan.discipline]}</p>
              <dl className="bf-compteurs">
                {([
                  ['Absences', bilan.absences],
                  ['Retards', bilan.retards],
                  ['Exclusions', bilan.exclusions.map((x) => x.date)],
                  ['Matériel non amené', bilan.materiel],
                  ['Travail non fait', bilan.travailNonFait],
                ] as const).map(([libelle, dates]) => (
                  <div key={libelle} title={dates.length ? dates.map(dateFr).join(', ') : undefined}>
                    <dt>{libelle}</dt>
                    <dd className={dates.length ? 'est-note' : ''}>{bilan.discipline === 'inconnu' ? '–' : dates.length}</dd>
                  </div>
                ))}
              </dl>
              {bilan.exclusions.filter((x) => x.motif).map((x, i) => (
                <p key={i}>Exclusion du {dateFr(x.date)} : {x.motif}</p>
              ))}

              <h5>Observations du professeur</h5>
              {bilan.discipline === 'inconnu' && bilan.observations.length === 0 ? (
                <p className="bf-precision">Les appels ou les observations n’ont pas pu être lus.</p>
              ) : bilan.observations.length === 0 ? (
                <p className="bf-precision">
                  Aucune sur la période. Elles se notent dans l’onglet Appel, « Feuille de gestion &amp; suivi ».
                </p>
              ) : (
                <Liste key={`${eleve.eleveId}-${choix}`} elements={bilan.observations.map((o, i) => (
                  <li key={i} className={`bf-obs--${o.tonalite}`}>
                    <span>{o.texte || 'Sans précision'}</span>
                    <small>{dateFr(o.date)}, {LIBELLES_TONALITE[o.tonalite].toLowerCase()}</small>
                  </li>
                ))} />
              )}
            </div>
          </section>

          {/* ===== 3. Les recommandations ===== */}
          <section className="bf-section">
            <h4>Recommandations</h4>
            <div>
              {bilan.conseils.length === 0 ? (
                <p className="bf-precision">Pas encore assez d’éléments pour en proposer.</p>
              ) : (
                <>
                  <p className="bf-precision">Décochez celles que vous ne retenez pas : elles ne figureront pas sur la fiche.</p>
                  <div className="bf-conseils">
                    {bilan.conseils.map((c) => {
                      const garde = !retires.includes(c.id);
                      return (
                        <label key={c.id} className={garde ? '' : 'est-retire'}>
                          <input type="checkbox" checked={garde}
                            onChange={() => retoucher({ retires: garde ? [...retires, c.id] : retires.filter((x) => x !== c.id) })} />
                          <span>{c.texte} <small>D’après : {c.motif}.</small></span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}

              <h5><label htmlFor="bf-mot">Mot du professeur</label></h5>
              <textarea id="bf-mot" className="prof-textarea" rows={3} maxLength={800} value={mot}
                onChange={(e) => retoucher({ mot: e.target.value })} />
              <p className="bf-precision">Ce mot et vos choix figurent sur la fiche PDF et dans l’e-mail. Ils s’effacent quand la page est rechargée.</p>
            </div>
          </section>
        </article>
      )}

      {/* ===== Envoi à la famille ===== */}
      {envoiOuvert && bilan && (
        <EnvoiBilanModal
          nom={formatEleveNom(eleve.eleveNom)}
          message={messageFamille({ ...entete, ...fiche(eleve) })}
          adresse={retouches(eleve.eleveId).adresse}
          onAdresse={(adresse) => retoucher({ adresse })}
          creerPdf={() => creerPdf([eleve])}
          onFermer={() => setEnvoiOuvert(false)}
        />
      )}
    </div>
  );
};

/** Liste limitée aux premiers éléments, dépliable */
const Liste: React.FC<{ elements: React.ReactNode[] }> = ({ elements }) => {
  const [tout, setTout] = useState(false);
  const reste = elements.length - NB_VISIBLES;
  return (
    <>
      <ul className="bf-liste">{tout ? elements : elements.slice(0, NB_VISIBLES)}</ul>
      {reste > 0 && !tout && (
        <button type="button" className="bf-lien" onClick={() => setTout(true)}>
          Voir {reste > 1 ? `les ${reste} autres` : 'l’autre élément'}
        </button>
      )}
    </>
  );
};

export default BilanFamille;
