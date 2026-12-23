// ============================================================
// PedaClic — Phase 48 + Phase 52 : bandeau « Aujourd'hui » (/prof/cahiers)
// ------------------------------------------------------------
// Affiche les cours d'un jour, TOUS établissements confondus, dans
// l'ordre chronologique.
//
// Phase 52 :
//   • navigation « ‹ Semaine précédente / Semaine suivante › » + retour
//     à aujourd'hui, et onglets Lun → Sam pour choisir le jour ;
//   • chaque cours indique si la séance est déjà saisie dans le cahier :
//       - saisie      → un clic OUVRE la séance existante ;
//       - non saisie  → un clic ouvre une NOUVELLE séance pré-remplie
//                       (date du jour choisi + horaires du créneau).
// Rien n'est affiché si le professeur n'a aucun créneau.
//
// Phase 54 : code couleur du statut — bleu (à venir / en cours),
//   rouge (passée non saisie), orange (planifiée à l'avance).
//
// Phase 55 : créneaux DATÉS — chaque jour n'affiche que les créneaux
//   valables à CETTE date. Après un changement d'horaire, les semaines
//   passées gardent donc l'ancien emploi du temps (et leurs séances),
//   sans fausse alerte « séance à saisir ».
// ============================================================

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { subscribeEmploisProfAnnee } from '../../services/emploiDuTempsService';
import { getEntreesCahierPeriode } from '../../services/cahierTextesService';
import type { EmploiDuTempsProf, JourSemaine } from '../../types/emploiDuTemps.types';
import { JOURS_SEMAINE } from '../../types/emploiDuTemps.types';
import type { EtablissementProf } from '../../types/etablissement.types';
import { libelleCourtEtablissement } from '../../types/etablissement.types';
import type { CahierTextes, EntreeCahier } from '../../types/cahierTextes.types';
import { aplatirCreneaux, trierCreneaux, enMinutes, jourCourant, creneauValideLe } from '../../utils/emploiDuTempsUtils';
import {
  lundiDeSemaine, dateDuJour, cleJourLocal, cleJourEntree,
  trouverCahierPourCreneau, associerSeancesAuxCreneaux,
} from '../../utils/liensSeances';
import type { OuvrirCahierInfo } from './EmploiDuTempsDrawer';
import '../../styles/EmploiDuTemps.css';

interface EdtAujourdhuiProps {
  profId: string;
  annee: string;
  etablissements: EtablissementProf[];
  /** Phase 52 — cahiers du professeur (pour savoir si la séance est saisie) */
  cahiers: CahierTextes[];
  onOuvrirCahier: (info: OuvrirCahierInfo) => void;
  onVoirSemaine: () => void;
  /**
   * Phase 65 (optionnel) — motif si la date est sans cours pour ce cours
   * (jour férié, vacances, congé de l'établissement…), sinon null.
   * Absent : comportement identique aux phases précédentes.
   */
  motifSansCours?: (cle: string, ctx: { cahierId: string; etablissementId: string | null }) => string | null;
}

/* Formats d'affichage (français) */
const fmtJourMois = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const fmtJourComplet = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

const EdtAujourdhui: React.FC<EdtAujourdhuiProps> = ({
  profId, annee, etablissements, cahiers, onOuvrirCahier, onVoirSemaine, motifSansCours,
}) => {
  const [emplois, setEmplois] = useState<EmploiDuTempsProf[]>([]);

  // ── Phase 52 — Semaine affichée (0 = semaine en cours) et jour choisi ──
  const [semaineOffset, setSemaineOffset] = useState(0);
  const [jourSel, setJourSel] = useState<JourSemaine>(jourCourant());

  // Séances de la semaine affichée, par cahier (null = chargement en cours)
  const [seancesSemaine, setSeancesSemaine] = useState<Map<string, EntreeCahier[]> | null>(null);

  useEffect(() => {
    if (!profId || !annee) return;
    // Erreur silencieuse : le bandeau est un raccourci, pas un écran clé
    const unsub = subscribeEmploisProfAnnee(profId, annee, setEmplois, () => setEmplois([]));
    return () => unsub();
  }, [profId, annee]);

  const etabsParId = useMemo(() => new Map(etablissements.map(e => [e.id, e])), [etablissements]);
  const tousCreneaux = useMemo(() => aplatirCreneaux(emplois), [emplois]);

  // ── Bornes de la semaine affichée ──
  const lundi = useMemo(() => lundiDeSemaine(semaineOffset), [semaineOffset]);
  const samedi = useMemo(() => dateDuJour(lundi, 'samedi'), [lundi]);
  const dateSel = useMemo(() => dateDuJour(lundi, jourSel), [lundi, jourSel]);
  const cleAujourdhui = cleJourLocal(new Date());
  const cleSel = cleJourLocal(dateSel);
  const estAujourdhui = cleSel === cleAujourdhui;

  // ── Cours du jour choisi + cahier correspondant à chaque cours ──
  //    Phase 55 : uniquement les créneaux valables à la date affichée
  const coursDuJour = useMemo(
    () => trierCreneaux(tousCreneaux.filter(c => c.jour === jourSel && creneauValideLe(c, cleSel))).map(c => ({
      creneau: c,
      cahier: trouverCahierPourCreneau(cahiers, {
        classe: c.classe, matiere: c.matiere, groupeId: c.groupeId, etablissementId: c.etablissementId,
      }),
    })),
    [tousCreneaux, jourSel, cleSel, cahiers]
  );

  // Nombre de cours par jour (pastilles des onglets)
  //    Phase 55 : compté à la date de chaque jour de la semaine affichée
  const nbParJour = useMemo(() => {
    const m = new Map<JourSemaine, number>();
    tousCreneaux.forEach(c => {
      if (creneauValideLe(c, cleJourLocal(dateDuJour(lundi, c.jour)))) m.set(c.jour, (m.get(c.jour) ?? 0) + 1);
    });
    return m;
  }, [tousCreneaux, lundi]);

  // ── Phase 52 — Chargement des séances de la semaine (cahiers concernés uniquement) ──
  //    Requête par cahier (cahierId + profId + date) : index Firestore déjà présent.
  const cahiersSemaine = useMemo(() => {
    const ids = new Map<string, CahierTextes>();
    tousCreneaux.forEach(c => {
      const cah = trouverCahierPourCreneau(cahiers, {
        classe: c.classe, matiere: c.matiere, groupeId: c.groupeId, etablissementId: c.etablissementId,
      });
      if (cah) ids.set(cah.id, cah);
    });
    return [...ids.values()];
  }, [tousCreneaux, cahiers]);

  useEffect(() => {
    if (cahiersSemaine.length === 0) { setSeancesSemaine(new Map()); return; }
    let annule = false;
    setSeancesSemaine(null);
    // Marge d'un jour de chaque côté : les séances sont stockées à minuit UTC
    const debut = new Date(lundi); debut.setDate(debut.getDate() - 1);
    const fin = new Date(samedi); fin.setDate(fin.getDate() + 1); fin.setHours(23, 59, 59);
    Promise.all(cahiersSemaine.map(c =>
      getEntreesCahierPeriode(c.id, c.profId, debut, fin)
        .then(liste => [c.id, liste] as const)
        .catch(() => [c.id, [] as EntreeCahier[]] as const) // un cahier en erreur ne bloque pas les autres
    )).then(paires => { if (!annule) setSeancesSemaine(new Map(paires)); });
    return () => { annule = true; };
  }, [cahiersSemaine, lundi, samedi]);

  // ── Séance saisie pour chaque créneau du jour choisi (Map cle créneau → séance) ──
  const seanceParCreneau = useMemo(() => {
    const res = new Map<string, EntreeCahier>();
    if (!seancesSemaine) return res;
    // Regroupe les créneaux du jour par cahier, puis apparie avec les séances de ce jour
    const parCahier = new Map<string, typeof coursDuJour>();
    coursDuJour.forEach(x => {
      if (x.cahier) parCahier.set(x.cahier.id, [...(parCahier.get(x.cahier.id) ?? []), x]);
    });
    parCahier.forEach((liste, cahierId) => {
      const duJour = (seancesSemaine.get(cahierId) ?? []).filter(e => cleJourEntree(e) === cleSel);
      associerSeancesAuxCreneaux(liste.map(x => x.creneau), duJour).forEach((e, cle) => res.set(cle, e));
    });
    return res;
  }, [seancesSemaine, coursDuJour, cleSel]);

  // Aucun créneau du tout : le bandeau reste masqué (comportement Phase 48)
  if (tousCreneaux.length === 0) return null;

  // Heure actuelle en minutes : repère « maintenant » / « passé »
  const maintenant = new Date().getHours() * 60 + new Date().getMinutes();
  const estPasse = cleSel < cleAujourdhui; // comparaison lexicographique YYYY-MM-DD

  /** Revenir à la semaine et au jour courants */
  const allerAujourdhui = () => { setSemaineOffset(0); setJourSel(jourCourant()); };

  return (
    <section className="edt-aujourdhui" aria-label="Mes cours de la semaine">
      {/* ── Ligne 1 : titre du jour + raccourci « Ma semaine » ── */}
      <div className="edt-aujourdhui-titre">
        <h2>
          {estAujourdhui
            ? `Aujourd'hui, ${fmtJourComplet(dateSel)}`
            : fmtJourComplet(dateSel).replace(/^./, m => m.toUpperCase())}
        </h2>
        <button type="button" className="edt-aujourdhui-lien" onClick={onVoirSemaine}>
          Ma semaine →
        </button>
      </div>

      {/* ── Ligne 2 (Phase 52) : navigation semaine + onglets des jours ── */}
      <nav className="edt-semaine-nav" aria-label="Navigation par semaine">
        <button
          type="button"
          className="edt-semaine-btn"
          onClick={() => setSemaineOffset(o => o - 1)}
          title="Semaine précédente"
          aria-label="Semaine précédente"
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>

        <span className="edt-semaine-libelle" aria-live="polite">
          Du {fmtJourMois(lundi)} au {fmtJourMois(samedi)}
        </span>

        <button
          type="button"
          className="edt-semaine-btn"
          onClick={() => setSemaineOffset(o => o + 1)}
          title="Semaine suivante"
          aria-label="Semaine suivante"
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>

        {/* Retour rapide, visible seulement si on s'est éloigné du jour courant */}
        {!estAujourdhui && (
          <button type="button" className="edt-semaine-btn edt-semaine-btn--auj" onClick={allerAujourdhui}>
            Aujourd'hui
          </button>
        )}

        {/* Onglets des jours (Lun → Sam) avec date et nombre de cours */}
        <div className="edt-semaine-jours" role="tablist" aria-label="Jours de la semaine">
          {JOURS_SEMAINE.map(j => {
            const d = dateDuJour(lundi, j.valeur);
            const nb = nbParJour.get(j.valeur) ?? 0;
            const actif = j.valeur === jourSel;
            const auj = cleJourLocal(d) === cleAujourdhui;
            // Phase 65 — jour sans cours pour TOUS les cours (férié, vacances, « tous mes cours »)
            const motifJour = motifSansCours?.(cleJourLocal(d), { cahierId: '', etablissementId: null }) ?? null;
            return (
              <button
                key={j.valeur}
                type="button"
                role="tab"
                aria-selected={actif}
                className={`edt-semaine-jour${actif ? ' edt-semaine-jour--actif' : ''}${auj ? ' edt-semaine-jour--auj' : ''}${motifJour ? ' edt-semaine-jour--off' : ''}`}
                onClick={() => setJourSel(j.valeur)}
                title={motifJour ? `${j.label} ${fmtJourMois(d)} — pas de cours (${motifJour})` : `${j.label} ${fmtJourMois(d)} — ${nb} cours`}
              >
                <span className="edt-semaine-jour-nom">{j.court} {d.getDate()}</span>
                {/* Nombre de cours en toutes lettres ; « Libre » si aucun */}
                <span className="edt-semaine-jour-nb">{motifJour ? 'Congé' : nb > 0 ? `${nb} cours` : 'Libre'}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ── Ligne 3 : cours du jour choisi ── */}
      {coursDuJour.length === 0 ? (
        <p className="edt-aujourdhui-vide">Aucun cours prévu ce jour-là.</p>
      ) : (
        <div className="edt-aujourdhui-liste">
          {coursDuJour.map(({ creneau: c, cahier }) => {
            const etab = c.etablissementId ? etabsParId.get(c.etablissementId) : undefined;
            const debut = enMinutes(c.heureDebut), fin = enMinutes(c.heureFin);
            // État visuel : relatif à l'heure actuelle UNIQUEMENT pour aujourd'hui
            const etat = estAujourdhui
              ? (maintenant >= fin ? 'passe' : maintenant >= debut ? 'maintenant' : 'avenir')
              : (estPasse ? 'passe' : 'avenir');
            const seance = seanceParCreneau.get(c.cle);
            // Phase 65 — ce cours tombe-t-il un jour sans cours ?
            const motif = cahier && motifSansCours
              ? motifSansCours(cleSel, { cahierId: cahier.id, etablissementId: c.etablissementId ?? null })
              : null;

            // Libellé de statut de la séance (Phase 52 + Phase 54)
            //   Phase 54 — code couleur :
            //     • bleu   (a-saisir)   : séance non saisie, en cours ou à venir ;
            //     • rouge  (en-retard)  : séance non saisie dont l'horaire est PASSÉ ;
            //     • orange (planifiee)  : séance saisie à l'avance (statut « planifié ») ;
            //     • vert   (saisie)     : séance saisie (réalisée, annulée, reportée).
            const statut = !cahier
              ? { cls: 'sans-cahier', txt: 'Créer le cahier', aide: 'Aucun cahier pour cette classe — créer le cahier' }
              : seancesSemaine === null
                ? { cls: 'chargement', txt: '…', aide: 'Vérification de la séance' }
                : seance
                  ? seance.statut === 'planifie'
                    ? { cls: 'planifiee', txt: `Planifiée : ${seance.chapitre || 'sans titre'}`, aide: `Séance planifiée « ${seance.chapitre} » — l'ouvrir pour la valider` }
                    : { cls: 'saisie', txt: `Saisie : ${seance.chapitre || 'sans titre'}`, aide: `Ouvrir la séance « ${seance.chapitre} »` }
                  : motif
                    ? { cls: 'sans-cours', txt: `Pas de cours, ${motif}`, aide: `Jour sans cours (${motif}) : aucune séance n'est réclamée` }
                  : etat === 'passe'
                    ? { cls: 'en-retard', txt: 'À saisir', aide: 'Séance passée non saisie — la saisir maintenant' }
                    : { cls: 'a-saisir', txt: 'À préparer', aide: 'Créer la séance de ce cours' };

            return (
              <button
                key={c.cle}
                type="button"
                className={`edt-aujourdhui-item edt-aujourdhui-item--${etat} edt-aujourdhui-item--s-${statut.cls}`}
                style={etab ? { borderLeftColor: etab.couleur } : undefined}
                onClick={() => onOuvrirCahier({
                  classe: c.classe,
                  matiere: c.matiere,
                  groupeId: c.groupeId,
                  groupeNom: c.groupeNom,
                  etablissementId: c.etablissementId,
                  // Phase 52 — contexte précis du cours cliqué
                  cahierId: cahier?.id,
                  date: cleSel,
                  heureDebut: c.heureDebut,
                  heureFin: c.heureFin,
                  entreeId: seance?.id,
                })}
                title={statut.aide}
              >
                <span>{c.heureDebut} à {c.heureFin}{estAujourdhui && etat === 'maintenant' ? ', en cours' : ''}</span>
                <strong>{c.groupeNom ?? c.classe}{c.matiere ? `, ${c.matiere}` : ''}</strong>
                <span>{etab ? libelleCourtEtablissement(etab) : (c.etablissementNom || '—')} · {c.salle}</span>
                <span className={`edt-aujourdhui-seance edt-aujourdhui-seance--${statut.cls}`}>{statut.txt}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default EdtAujourdhui;
