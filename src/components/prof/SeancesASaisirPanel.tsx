// ============================================================
// PedaClic — Phase 64 : panneau « À saisir » (CahierDetailPage)
// ------------------------------------------------------------
// Affiché à la place de la liste des séances quand le filtre
// « À saisir » est actif. Deux sections :
//   1) Créneaux passés sans séance  → « + Saisir la séance »
//      (ouvre l'éditeur existant, date + horaires pré-remplis) ;
//   2) Séances planifiées échues    → Réalisé / Annulé (mise à jour
//      directe via le handler existant de la page), Reporter… et
//      Compléter (ouvrent l'éditeur existant).
// Composant de PRÉSENTATION : il n'écrit rien lui-même, il appelle
// les fonctions fournies par la page (mêmes chemins que l'existant).
// ============================================================

import React, { useState } from 'react';
import type { EntreeCahier } from '../../types/cahierTextes.types';
import type { CreneauManquant, ResultatASaisir } from '../../utils/seancesASaisir';
import { cleJourEntree } from '../../utils/liensSeances';
import '../../styles/SeancesASaisir.css';

interface Props {
  resultat: ResultatASaisir;
  chargement: boolean;
  onSaisir: (c: CreneauManquant) => void;
  onRealise: (e: EntreeCahier) => Promise<void> | void;
  onAnnuler: (e: EntreeCahier) => Promise<void> | void;
  onOuvrir: (e: EntreeCahier) => void;
}

/** « 2026-12-08 » → « mardi 8 décembre 2026 » */
const fmtDate = (cle: string) => {
  const [a, m, j] = cle.split('-').map(Number);
  return new Date(a, m - 1, j).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
};

const SeancesASaisirPanel: React.FC<Props> = ({
  resultat, chargement, onSaisir, onRealise, onAnnuler, onOuvrir,
}) => {
  // Séance en cours de mise à jour (désactive ses boutons, évite le double clic)
  const [enCours, setEnCours] = useState<string | null>(null);

  const agir = async (e: EntreeCahier, action: (e: EntreeCahier) => Promise<void> | void) => {
    setEnCours(e.id);
    try { await action(e); } finally { setEnCours(null); }
  };

  if (chargement) {
    return <div className="loading-spinner"><div className="spinner-circle" /></div>;
  }

  const { creneauxManquants, planifieesEchues, total } = resultat;

  return (
    <div className="asaisir-panel">

      {/* ── Bandeau d'explication ─────────────────────────── */}
      <p className="asaisir-intro">
        {total === 0
          ? 'Ce cahier est à jour : chaque cours passé a sa séance et aucune séance planifiée n’est en retard.'
          : 'Seules les séances de ce cahier sont listées. Elles disparaissent d’ici dès qu’elles sont saisies ou clôturées.'}
      </p>

      {/* ── Section 1 : créneaux passés sans séance ───────── */}
      <section className="asaisir-section" aria-labelledby="asaisir-titre-creneaux">
        <header className="asaisir-section-entete">
          <h3 id="asaisir-titre-creneaux">Créneaux passés sans séance</h3>
          <span className="asaisir-compteur asaisir-compteur--rouge">{creneauxManquants.length}</span>
        </header>

        {creneauxManquants.length === 0 ? (
          <p className="asaisir-vide">Tous les cours passés ont leur séance.</p>
        ) : (
          <ul className="asaisir-liste">
            {creneauxManquants.map(c => (
              <li key={c.cle} className="asaisir-ligne">
                <div className="asaisir-infos">
                  <span className="asaisir-date">{fmtDate(c.date)}</span>
                  <span className="asaisir-detail">
                    {c.heureDebut} → {c.heureFin}
                    {c.activite ? ` · ${c.activite}` : ''}
                    {c.salle ? ` · salle ${c.salle}` : ''}
                  </span>
                </div>
                <div className="asaisir-actions">
                  <button type="button" className="asaisir-btn asaisir-btn--saisir" onClick={() => onSaisir(c)}>
                    + Saisir la séance
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Section 2 : séances planifiées dont la date est passée ── */}
      <section className="asaisir-section" aria-labelledby="asaisir-titre-planif">
        <header className="asaisir-section-entete">
          <h3 id="asaisir-titre-planif">Séances planifiées dont la date est passée</h3>
          <span className="asaisir-compteur asaisir-compteur--ambre">{planifieesEchues.length}</span>
        </header>

        {planifieesEchues.length === 0 ? (
          <p className="asaisir-vide">Aucune séance planifiée en retard.</p>
        ) : (
          <ul className="asaisir-liste">
            {planifieesEchues.map(e => {
              const occupe = enCours === e.id;
              return (
                <li key={e.id} className="asaisir-ligne">
                  <div className="asaisir-infos">
                    <span className="asaisir-detail">
                      {fmtDate(cleJourEntree(e))}
                      {e.heureDebut ? ` · ${e.heureDebut}${e.heureFin ? ` → ${e.heureFin}` : ''}` : ''}
                    </span>
                    <span className="asaisir-date">{e.chapitre || 'Séance sans titre'}</span>
                    <span className="asaisir-statut">Statut actuel : Planifié</span>
                  </div>
                  <div className="asaisir-actions">
                    <button type="button" className="asaisir-btn asaisir-btn--realise" disabled={occupe}
                      onClick={() => agir(e, onRealise)}>Réalisé</button>
                    {/* Reporter : ouvre l'éditeur pour choisir la nouvelle date */}
                    <button type="button" className="asaisir-btn" disabled={occupe}
                      onClick={() => onOuvrir(e)}>Reporter…</button>
                    <button type="button" className="asaisir-btn" disabled={occupe}
                      onClick={() => agir(e, onAnnuler)}>Annulé</button>
                    <button type="button" className="asaisir-btn asaisir-btn--ouvrir" disabled={occupe}
                      onClick={() => onOuvrir(e)}>Compléter</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

export default SeancesASaisirPanel;
