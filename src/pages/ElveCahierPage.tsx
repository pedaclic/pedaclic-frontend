// ============================================================
// PedaClic — Phase 22 + Phase 30 : ElveCahierPage
// Vue lecture seule pour les élèves des groupes liés.
// Route : /eleve/cahiers/:cahierId
// Filtres période (semaine, mois, mois choisi) + rubrique (Phase 30).
// Affiche uniquement les séances "réalisées", sans notes privées.
// ============================================================

import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import type { CahierTextes, EntreeCahier, RubriqueCahier } from '../types/cahierTextes.types';
import { TYPE_EVAL_LABELS } from '../types/cahierTextes.types';
import {
  COULEURS_RUBRIQUES,
  getCahierPartageById,
  getEntreesRealisees,
  getEntreesEvaluationCahier,
} from '../services/cahierTextesService';
import LienExterneEditor from '../components/prof/LienExterneEditor';
import EbookSelector from '../components/prof/EbookSelector';
import MediaPlayer from '../components/prof/MediaPlayer';
import ElveCahierFiltres, {
  FILTRES_DEFAUT,
  filtresActifs,
  type FiltresCahier,
} from '../components/eleve/ElveCahierFiltres';
// Phase 32 — Quiz rattachés à la séance (vue élève)
import QuizsDeSeance from '../components/eleve/QuizsDeSeance';

import '../styles/CahierEnrichi.css';
// Phase 58 — lien de séance (?seance=) + onglet Médias (lecture seule)
import OngletMediasCahier from '../components/cahier/OngletMediasCahier';
import { PARAM_SEANCE, defilerVersSeance } from '../utils/lienSeance';
// ★ 19/12/2026 — HTML des professeurs nettoyé avant affichage (anti-XSS)
import { htmlRiche } from '../utils/htmlSur';
import { comparerSeancesAffichage } from '../utils/ordreSeances'; // ★ 13/12/2026
import '../styles/Phase58.css';
import '../styles/ElveCahierFiltres.css';
import '../styles/Phase32.css';
import '../styles/EleveDesign.css'; // charte « Tissage et Cahier » : toujours en dernier
import { couleurCahier } from '../utils/couleurCahier';
import { ChevronDown } from 'lucide-react';

// ─────────────────────────────────────────────────────────────
// UTILITAIRES DE DATE
// ─────────────────────────────────────────────────────────────

function tsToDate(ts: { toDate: () => Date }): Date {
  return ts.toDate();
}

/** ex: "Lundi 12 janvier 2025" */
function formatDateLongue(ts: { toDate: () => Date }): string {
  return tsToDate(ts).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function lundiDeLaSemaine(d: Date): Date {
  const date = new Date(d);
  const jour = date.getDay();
  const diff = jour === 0 ? -6 : 1 - jour;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function dimancheDeLaSemaine(d: Date): Date {
  const lundi = lundiDeLaSemaine(d);
  const dim = new Date(lundi);
  dim.setDate(lundi.getDate() + 6);
  dim.setHours(23, 59, 59, 999);
  return dim;
}

function labelMois(date: Date): string {
  return date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function cleMois(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function couleurRubrique(r: RubriqueCahier, idx: number): string {
  return r.couleur ?? COULEURS_RUBRIQUES[idx % COULEURS_RUBRIQUES.length];
}

// ─────────────────────────────────────────────────────────────
// FILTRAGE (client-side)
// ─────────────────────────────────────────────────────────────

/**
 * Construit l'ensemble des noms de titres "achevés" du cahier.
 * Normalise la casse et les espaces pour un matching robuste avec
 * le `chapitre` de chaque séance (qui peut être saisi librement).
 */
function buildTitresAchevesSet(rubriques: RubriqueCahier[]): Set<string> {
  const set = new Set<string>();
  rubriques.forEach((r) => {
    (r.titres ?? []).forEach((t) => {
      if (t.statut === 'acheve' && t.nom) {
        set.add(t.nom.trim().toLowerCase());
      }
    });
  });
  return set;
}

function filtrerEntrees(
  entrees: EntreeCahier[],
  filtres: FiltresCahier,
  titresAchevesNoms: Set<string>,
): EntreeCahier[] {
  const maintenant = new Date();

  return entrees.filter((e) => {
    const dateEntree = tsToDate(e.date as { toDate: () => Date });

    if (filtres.periode === 'semaine') {
      const debut = lundiDeLaSemaine(maintenant);
      const fin = dimancheDeLaSemaine(maintenant);
      if (dateEntree < debut || dateEntree > fin) return false;
    }

    if (filtres.periode === 'mois') {
      if (
        dateEntree.getFullYear() !== maintenant.getFullYear() ||
        dateEntree.getMonth() !== maintenant.getMonth()
      ) {
        return false;
      }
    }

    if (filtres.periode === 'mois_choisi' && filtres.moisChoisi) {
      const [an, mo] = filtres.moisChoisi.split('-').map(Number);
      if (dateEntree.getFullYear() !== an || dateEntree.getMonth() + 1 !== mo) return false;
    }

    if (filtres.rubriqueId !== null) {
      if (filtres.rubriqueId === '__sans_rubrique__') {
        if (e.rubriqueId) return false;
      } else if (e.rubriqueId !== filtres.rubriqueId) {
        return false;
      }
    }

    // Filtre « Titres réalisés uniquement » :
    //   on matche le chapitre (normalisé) avec la liste des titres achevés.
    if (filtres.titresAchevesSeuls) {
      const chapitreNorm = (e.chapitre ?? '').trim().toLowerCase();
      if (!chapitreNorm || !titresAchevesNoms.has(chapitreNorm)) return false;
    }

    return true;
  });
}

interface GroupeMois {
  cle: string;
  label: string;
  entrees: EntreeCahier[];
}

function grouperParMois(entrees: EntreeCahier[]): GroupeMois[] {
  const map = new Map<string, GroupeMois>();

  entrees.forEach((e) => {
    const d = tsToDate(e.date as { toDate: () => Date });
    const cle = cleMois(d);
    if (!map.has(cle)) {
      map.set(cle, { cle, label: labelMois(d), entrees: [] });
    }
    map.get(cle)!.entrees.push(e);
  });

  // ★ 13/12/2026 — dans chaque mois : jours du plus récent au plus ancien,
  // et séances d'un même jour dans l'ordre des heures
  map.forEach((g) => g.entrees.sort((a, b) => comparerSeancesAffichage(a, b, 'desc')));
  return [...map.values()].sort((a, b) => b.cle.localeCompare(a.cle));
}

// ─────────────────────────────────────────────────────────────
// COMPOSANT
// ─────────────────────────────────────────────────────────────

const ElveCahierPage: React.FC = () => {
  const { cahierId } = useParams<{ cahierId: string }>();
  const navigate = useNavigate();

  const [cahier, setCahier] = useState<CahierTextes | null>(null);
  const [entrees, setEntrees] = useState<EntreeCahier[]>([]);
  // Leçons marquées « signet d'évaluation » (révisions à préparer).
  const [signets, setSignets] = useState<EntreeCahier[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [entreeOuverte, setEntreeOuverte] = useState<string | null>(null);

  const [rubriques, setRubriques] = useState<RubriqueCahier[]>([]);
  const [filtres, setFiltres] = useState<FiltresCahier>(FILTRES_DEFAUT);

  useEffect(() => {
    async function charger() {
      if (!cahierId) return;
      setChargement(true);

      try {
        const c = await getCahierPartageById(cahierId);
        if (!c) {
          setErreur("Ce cahier n'est pas accessible ou n'existe pas.");
          return;
        }
        setCahier(c);
        setRubriques(c.rubriques ?? []);

        const e = await getEntreesRealisees(cahierId);
        setEntrees(e);

        // Signets d'évaluation (non bloquant : un échec n'empêche pas
        // l'affichage des séances réalisées).
        try {
          const sig = await getEntreesEvaluationCahier(cahierId);
          setSignets(sig);
        } catch {
          setSignets([]);
        }
      } catch {
        setErreur('Une erreur est survenue lors du chargement.');
      } finally {
        setChargement(false);
      }
    }
    charger();
  }, [cahierId]);

  // Ensemble des titres "achevés" (normalisés) — recalculé à chaque
  // changement de rubriques pour prise en compte immédiate.
  const titresAchevesNoms = useMemo(
    () => buildTitresAchevesSet(rubriques),
    [rubriques],
  );

  const entreesFiltrees = useMemo(
    () => filtrerEntrees(entrees, filtres, titresAchevesNoms),
    [entrees, filtres, titresAchevesNoms],
  );

  const groupes = useMemo(() => grouperParMois(entreesFiltrees), [entreesFiltrees]);

  /* ─────────────────────────────────────────────────────────────
     PHASE 58 — Lien de séance & Médias partagés (lecture seule)
       • vueEleve     : bascule « Séances / Médias »
       • ?seance=<id> : filtres effacés, séance ouverte, défilement
                        + halo ; si la séance n'est pas visible par
                        l'élève → bandeau « pas encore disponible ».
     ───────────────────────────────────────────────────────────── */
  const [searchParams, setSearchParams] = useSearchParams();
  const seanceParam = searchParams.get(PARAM_SEANCE);
  const [vueEleve, setVueEleve] = useState<'seances' | 'medias'>('seances');
  const [seanceCiblee, setSeanceCiblee] = useState<string | null>(null);
  const [bandeauLien, setBandeauLien] = useState<'ok' | 'indisponible' | null>(null);

  // Étape 1 : traiter le paramètre une fois les séances chargées
  useEffect(() => {
    if (!seanceParam || chargement) return;
    setSearchParams(prev => { prev.delete(PARAM_SEANCE); return prev; }, { replace: true });
    if (!entrees.some(e => e.id === seanceParam)) {
      setBandeauLien('indisponible'); // planifiée, non partagée ou supprimée
      return;
    }
    setVueEleve('seances');
    setFiltres(FILTRES_DEFAUT);
    setEntreeOuverte(seanceParam);
    setSeanceCiblee(seanceParam);
    setBandeauLien('ok');
  }, [seanceParam, chargement, entrees, setSearchParams]);

  // Étape 2 : défiler une fois la carte rendue (jusqu'à ~1 s d'attente)
  useEffect(() => {
    if (!seanceCiblee || vueEleve !== 'seances') return;
    let essais = 0;
    let rafId = 0;
    const tenter = () => {
      if (defilerVersSeance(seanceCiblee) || ++essais > 60) { setSeanceCiblee(null); return; }
      rafId = requestAnimationFrame(tenter);
    };
    rafId = requestAnimationFrame(tenter);
    return () => cancelAnimationFrame(rafId);
  }, [seanceCiblee, vueEleve]);

  // ─── Signets d'évaluation triés (date d'évaluation prévue croissante) ───
  //   Les leçons à venir (date >= aujourd'hui) sont placées en premier ;
  //   celles sans date passent en fin de liste.
  const signetsOrdonnes = useMemo(() => {
    const valeurDate = (e: EntreeCahier): number => {
      const d = e.dateEvaluationPrevue?.toDate?.();
      return d ? d.getTime() : Number.POSITIVE_INFINITY;
    };
    return [...signets].sort((a, b) => valeurDate(a) - valeurDate(b));
  }, [signets]);

  const rubriquesAvecCouleur = useMemo(
    () =>
      rubriques.map((r, idx) => ({
        ...r,
        couleur: couleurRubrique(r, idx),
      })),
    [rubriques],
  );

  const rubriquesMap = useMemo(() => {
    const m = new Map<string, RubriqueCahier & { couleur: string }>();
    rubriquesAvecCouleur.forEach((r) => {
      m.set(r.id, { ...r, couleur: r.couleur! });
    });
    return m;
  }, [rubriquesAvecCouleur]);

  function toggleEntree(id: string) {
    setEntreeOuverte((prev) => (prev === id ? null : id));
  }

  function renderSeance(entree: EntreeCahier) {
    const estOuverte = entreeOuverte === entree.id;
    const aMedias = (entree.piecesJointes?.length ?? 0) > 0;
    const aLiens = (entree.liens?.length ?? 0) > 0;
    const aEbooks = (entree.ebooksLies?.length ?? 0) > 0;
    const rubrique = entree.rubriqueId ? rubriquesMap.get(entree.rubriqueId) : undefined;

    const ligneDate =
      `${formatDateLongue(entree.date as { toDate: () => Date })}` +
      (entree.heureDebut
        ? `, ${entree.heureDebut}${entree.heureFin ? ` à ${entree.heureFin}` : ''}`
        : '');

    return (
      <article key={entree.id} className={`seance-card-eleve${estOuverte ? ' seance-card-eleve--ouverte' : ''}`} data-entree-id={entree.id /* Phase 58 : ancre du lien */}>
        <button
          type="button"
          onClick={() => toggleEntree(entree.id)}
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
                profId={cahier.profId}
                onChange={() => {}}
                readonly
              />
            )}

            {/* Phase 32 — Quiz rattachés à cette séance.
                Le composant gère son propre état (loading/vide) :
                s'il n'y a aucun quiz, il ne rend rien. */}
            <QuizsDeSeance seanceId={entree.id} cahierId={cahierId} compact />
          </div>
        )}
      </article>
    );
  }

  if (chargement) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 20px', color: '#6b7280' }}>
        <p>Chargement du cahier de textes…</p>
      </div>
    );
  }

  if (erreur || !cahier) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 20px' }}>
        <p style={{ color: '#dc2626', fontWeight: 600 }}>{erreur || 'Accès non autorisé'}</p>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => navigate(-1)}
          style={{ marginTop: 12 }}
        >
          ← Retour
        </button>
      </div>
    );
  }

  const aFiltreActif = filtresActifs(filtres);

  return (
    <main className="eleve-cahier" style={{ '--c-tranche': couleurCahier(cahier.couleur) } as React.CSSProperties}>
      <header className={`eleve-cahier-header${couleurCahier(cahier.couleur) === '#1e2470' ? ' eleve-cahier-header--indigo' : ''}`}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="eleve-cahier-retour"
        >
          ← Retour
        </button>
        <h1>{cahier.titre}</h1>
        <p>
          {cahier.matiere}, {cahier.classe}, {cahier.anneeScolaire}
        </p>
        <span className="badge-lecture-seule">Séances réalisées, en lecture seule</span>
      </header>

      {cahier.description && (
        <p className="eleve-cahier-description">{cahier.description}</p>
      )}

      {/* ─────────────────────────────────────────────────────────────
           SIGNETS D'ÉVALUATION — leçons à réviser pour les évaluations
           Affiche les leçons marquées par le professeur, avec la date
           d'évaluation prévue. Aide l'élève à anticiper ses révisions.
           ───────────────────────────────────────────────────────────── */}
      {signetsOrdonnes.length > 0 && (
        <section
          aria-label="Leçons à réviser pour les évaluations"
          className="eleve-revisions"
        >
          <h2>
            À réviser pour les évaluations
            <span>
              ({signetsOrdonnes.length} leçon{signetsOrdonnes.length > 1 ? 's' : ''})
            </span>
          </h2>

          <div>
            {signetsOrdonnes.map((s) => {
              // Date d'évaluation prévue (peut être absente).
              const dEval = s.dateEvaluationPrevue?.toDate?.() ?? null;
              const aujourdhui = new Date();
              aujourdhui.setHours(0, 0, 0, 0);
              const estPassee = dEval ? dEval < aujourdhui : false;
              const typeLabel = s.typeEvaluation
                ? TYPE_EVAL_LABELS[s.typeEvaluation]
                : null;
              return (
                <div
                  key={s.id}
                  className={`eleve-revision${estPassee ? ' eleve-revision--passee' : ''}`}
                >
                  <strong>{s.chapitre}</strong>

                  {/* Type d'évaluation (interro, DS, examen…) */}
                  {typeLabel && (
                    <span>
                      {typeLabel}
                    </span>
                  )}

                  {/* Date d'évaluation prévue (badge coloré selon échéance) */}
                  <span
                    title="Date d'évaluation prévue"
                  >
                    {dEval
                      ? dEval.toLocaleDateString('fr-FR', {
                          weekday: 'short', day: 'numeric', month: 'long', year: 'numeric',
                        })
                      : 'Date à préciser'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Phase 58 — bandeau d'arrivée par un lien de séance */}
      {bandeauLien && (
        <div className={`seance-cible-bandeau${bandeauLien === 'indisponible' ? ' seance-cible-bandeau--alerte' : ''}`} role="status">
          <span>
            {bandeauLien === 'ok'
              ? 'Votre professeur vous a envoyé cette séance. Les filtres ont été effacés pour l\u2019afficher.'
              : 'Cette séance n\u2019est pas encore disponible. Voici les séances déjà réalisées.'}
          </span>
          <button type="button" onClick={() => setBandeauLien(null)}>Fermer</button>
        </div>
      )}

      {/* Phase 58 — bascule Séances / Médias */}
      {entrees.length > 0 && (
        <div className="eleve-bascule-vue" role="group" aria-label="Affichage">
          <button type="button" className={vueEleve === 'seances' ? 'is-actif' : ''}
                  aria-pressed={vueEleve === 'seances'} onClick={() => setVueEleve('seances')}>
            Séances
          </button>
          <button type="button" className={vueEleve === 'medias' ? 'is-actif' : ''}
                  aria-pressed={vueEleve === 'medias'} onClick={() => setVueEleve('medias')}>
            Médias
          </button>
        </div>
      )}

      {vueEleve === 'medias' ? (
        <OngletMediasCahier
          entrees={entrees}
          mode="eleve"
          onOuvrirSeance={id => {
            // Retour à la liste : filtres effacés, séance ouverte puis ciblée
            setVueEleve('seances');
            setFiltres(FILTRES_DEFAUT);
            setEntreeOuverte(id);
            setSeanceCiblee(id);
          }}
        />
      ) : (<>
      {entrees.length > 0 && (
        <ElveCahierFiltres
          filtres={filtres}
          onChangeFiltres={setFiltres}
          rubriques={rubriquesAvecCouleur}
          totalEntrees={entrees.length}
          entreesFiltrees={entreesFiltrees.length}
        />
      )}

      {!aFiltreActif && (
        <p className="eleve-cahier-compte">
          {entrees.length === 0
            ? "Aucune séance réalisée pour l'instant."
            : `${entrees.length} séance${entrees.length > 1 ? 's' : ''} réalisée${entrees.length > 1 ? 's' : ''}`}
        </p>
      )}

      {entrees.length === 0 && (
        <div className="eleve-vide">
          <p>Votre professeur n'a pas encore enregistré de séance réalisée.</p>
          <p style={{ fontSize: '0.8rem' }}>Revenez plus tard !</p>
        </div>
      )}

      {entrees.length > 0 && entreesFiltrees.length === 0 && (
        <div className="filtres-vide">
          <p className="filtres-vide-titre">Aucune séance pour cette sélection</p>
          <p className="filtres-vide-sub">
            Aucune séance réalisée ne correspond à vos critères de filtrage. Essayez une autre période ou
            une autre rubrique.
          </p>
          <button type="button" className="filtres-vide-btn" onClick={() => setFiltres(FILTRES_DEFAUT)}>
            Effacer les filtres
          </button>
        </div>
      )}

      {entreesFiltrees.length > 0 && (
        <>
          {groupes.map((groupe, gi) => (
            <React.Fragment key={groupe.cle}>
              <div
                className="seances-mois-header"
                style={{ marginTop: gi === 0 ? 0 : undefined }}
                aria-label={`Séances de ${groupe.label}`}
              >
                <span>{groupe.label}</span>
              </div>
              {groupe.entrees.map((e) => renderSeance(e))}
            </React.Fragment>
          ))}
        </>
      )}
      </>)}
    </main>
  );
};

export default ElveCahierPage;
