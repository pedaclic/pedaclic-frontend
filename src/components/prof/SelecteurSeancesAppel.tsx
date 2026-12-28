/**
 * ============================================================
 * COMPOSANT : SelecteurSeancesAppel (Phase 73)
 * ============================================================
 * Classe → Appel : choix de la ou des séances liées à l'appel.
 * Remplace la grille qui affichait toutes les séances à la fois.
 *
 *  • Jour de cours      : les séances du jour, directement.
 *  • Jour sans cours    : une seule ligne ; la liste, rangée par
 *                         mois, ne s'ouvre qu'à la demande.
 *  • Séances retenues   : toujours visibles, retirables d'un clic.
 *
 * Composant d'affichage uniquement : aucun accès à Firestore. La
 * sélection reste dans GroupeDetail (`appelEntreeIds`).
 * Styles : src/styles/SelecteurSeancesAppel.css
 * ============================================================
 */

import React, { useState } from 'react';
import { ChevronDown, NotebookText, X } from 'lucide-react';
import type { CahierTextes, EntreeCahier } from '../../types/cahierTextes.types';
import '../../styles/SelecteurSeancesAppel.css';

interface SelecteurSeancesAppelProps {
  /** Cahiers du professeur liés à la classe */
  cahiers: CahierTextes[];
  cahierId: string;
  onChangerCahier: (cahierId: string) => void;
  /** TOUTES les séances du cahier choisi (le tri par jour se fait ici) */
  entrees: EntreeCahier[];
  /** Date de l'appel, format AAAA-MM-JJ */
  date: string;
  /** Identifiants des séances liées à l'appel */
  idsLies: string[];
  onBasculer: (entreeId: string) => void;
}

/** Onglet de repli : une séance sans date reste ainsi accessible */
const SANS_DATE = 'sans-date';

/** Date AAAA-MM-JJ d'une séance (même calcul que la date de l'appel) */
const cleJour = (e: EntreeCahier): string =>
  e.date?.toDate?.().toISOString().slice(0, 10) ?? SANS_DATE;

/** 2026-12-16 → 2026-12 */
const cleMois = (jour: string): string => (jour === SANS_DATE ? SANS_DATE : jour.slice(0, 7));

/** Mise en forme française ; midi UTC évite tout décalage de jour */
const formater = (jour: string, options: Intl.DateTimeFormatOptions): string =>
  new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' });

const majuscule = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

const SelecteurSeancesAppel: React.FC<SelecteurSeancesAppelProps> = ({
  cahiers,
  cahierId,
  onChangerCahier,
  entrees,
  date,
  idsLies,
  onBasculer,
}) => {
  const [ouvert, setOuvert] = useState(false);
  // Mois choisi à la main ; null = mois proposé automatiquement
  const [moisChoisi, setMoisChoisi] = useState<string | null>(null);

  // ----- Séances à présenter -----
  const seances = cahierId ? entrees : [];
  const duJour = seances.filter((e) => cleJour(e) === date);
  const jourDeCours = duJour.length > 0;

  // ----- Mois disponibles, dans l'ordre de l'année -----
  const mois = [...new Set(seances.map((e) => cleMois(cleJour(e))))].sort();
  // Par défaut : le mois de l'appel, sinon le dernier mois précédent
  const moisPasses = mois.filter((m) => m !== SANS_DATE && m <= date.slice(0, 7));
  const moisActif =
    moisChoisi && mois.includes(moisChoisi)
      ? moisChoisi
      : moisPasses[moisPasses.length - 1] ?? mois[0];

  const visibles = jourDeCours
    ? duJour
    : seances.filter((e) => cleMois(cleJour(e)) === moisActif);
  // Regroupement par jour, du plus récent au plus ancien
  const jours = [...new Set(visibles.map(cleJour))].sort().reverse();

  // ----- Séances liées -----
  const liees = seances.filter((e) => idsLies.includes(e.id));
  // Tant que le cahier n'est pas choisi ou chargé, on se fie aux identifiants
  const nombre = seances.length > 0 ? liees.length : idsLies.length;
  // Un jour de cours, les séances du jour sont déjà cochées dans la liste
  const etiquettes = jourDeCours ? liees.filter((e) => cleJour(e) !== date) : liees;

  // ----- Textes du bandeau -----
  const intitule =
    nombre > 0
      ? `${nombre} séance${nombre > 1 ? 's' : ''} liée${nombre > 1 ? 's' : ''}`
      : jourDeCours
      ? duJour.length > 1 ? 'Séances du jour' : 'Séance du jour'
      : 'Aucune séance liée';
  const jourLong = date ? formater(date, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  let precision = '';
  if (!cahierId) precision = 'Choisissez un cahier pour voir ses séances';
  else if (jourDeCours) precision = majuscule(jourLong);
  else if (nombre === 0 && seances.length > 0 && jourLong) precision = `Pas de cours noté le ${jourLong}`;

  const listeVisible = jourDeCours || (ouvert && seances.length > 0);

  return (
    <section className="ssa" aria-label="Séances liées à cet appel">
      {/* ===== Bandeau toujours visible ===== */}
      <div className="ssa-bandeau">
        <div className="ssa-resume">
          <NotebookText className="ssa-icone" size={20} aria-hidden="true" />
          <strong>{intitule}</strong>
          {precision && <span className="ssa-precision">{precision}</span>}
        </div>

        <div className="ssa-actions">
          {/* Choix du cahier : seulement si la classe en a plusieurs */}
          {cahiers.length > 1 && (
            <select
              className="prof-select prof-select-sm ssa-cahier"
              aria-label="Cahier de textes"
              value={cahierId}
              onChange={(e) => onChangerCahier(e.target.value)}
            >
              <option value="">— Cahier —</option>
              {cahiers.map((c) => (
                <option key={c.id} value={c.id}>{c.titre} ({c.matiere})</option>
              ))}
            </select>
          )}

          {/* Dépliage : inutile un jour de cours, la liste est déjà là */}
          {!jourDeCours && seances.length > 0 && (
            <button
              type="button"
              className="ssa-deplier"
              aria-expanded={ouvert}
              onClick={() => setOuvert((o) => !o)}
            >
              {ouvert ? 'Refermer' : nombre > 0 ? 'Modifier' : 'Choisir une séance'}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* ===== Séances retenues ===== */}
      {etiquettes.length > 0 && (
        <div className="ssa-etiquettes">
          {etiquettes.map((e) => {
            const jour = cleJour(e);
            return (
              <span key={e.id} className="ssa-etiquette">
                <span className="ssa-etiquette-texte">
                  {[
                    jour !== SANS_DATE && formater(jour, { day: 'numeric', month: 'short' }),
                    e.heureDebut,
                    e.chapitre,
                  ].filter(Boolean).join(' · ')}
                </span>
                <button
                  type="button"
                  aria-label={`Retirer la séance ${e.chapitre}`}
                  onClick={() => onBasculer(e.id)}
                >
                  <X size={14} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {/* ===== Mois ===== */}
      {listeVisible && !jourDeCours && (
        <div className="ssa-mois" role="group" aria-label="Mois affiché">
          {mois.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={m === moisActif}
              onClick={() => setMoisChoisi(m)}
            >
              {m === SANS_DATE ? 'Sans date' : majuscule(formater(`${m}-01`, { month: 'long' }))}{' '}
              <span>({seances.filter((e) => cleMois(cleJour(e)) === m).length})</span>
            </button>
          ))}
        </div>
      )}

      {/* ===== Page de cahier : date dans la marge, séances à droite ===== */}
      {listeVisible && (
        <div className="ssa-liste" role="group" aria-label="Séances à lier à cet appel" tabIndex={0}>
          {jours.map((jour) => (
            <div key={jour} className="ssa-jour">
              <div className="ssa-marge">
                {jour === SANS_DATE ? (
                  <span>Sans date</span>
                ) : (
                  <>
                    <strong>{formater(jour, { day: 'numeric' })}</strong>
                    <span>{formater(jour, { weekday: 'short' })}</span>
                  </>
                )}
              </div>
              <div>
                {visibles
                  .filter((e) => cleJour(e) === jour)
                  .sort((a, b) => (a.heureDebut ?? '').localeCompare(b.heureDebut ?? ''))
                  .map((e) => {
                    const liee = idsLies.includes(e.id);
                    return (
                      <label key={e.id} className={`ssa-seance${liee ? ' est-liee' : ''}`}>
                        <input type="checkbox" checked={liee} onChange={() => onBasculer(e.id)} />
                        {e.heureDebut && (
                          <span className="ssa-heures">
                            {e.heureDebut}{e.heureFin ? ` → ${e.heureFin}` : ''}
                          </span>
                        )}
                        <span className="ssa-titre">{e.chapitre}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default SelecteurSeancesAppel;
