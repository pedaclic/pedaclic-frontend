// ============================================================
// PedaClic — Phase 65 : rappel hebdomadaire (liste des cahiers)
// ------------------------------------------------------------
// À la PREMIÈRE ouverture de la semaine (quel que soit le jour), résume
// les cours non saisis de la semaine précédente, cahier par cahier.
//   • « Mettre à jour »  : affiche les cahiers à mettre à jour (le rappel
//     reste visible tant qu'il manque des séances) ;
//   • « Plus tard »      : masque le rappel jusqu'à la semaine suivante.
// Le masquage est mémorisé dans le NAVIGATEUR (localStorage, par
// professeur et par semaine) : aucune écriture en base.
// Les jours fériés, vacances et jours sans cours sont déjà exclus
// (calcul fait par useCompteursASaisir).
// ============================================================

import React, { useState } from 'react';
import type { CahierTextes } from '../../types/cahierTextes.types';
import { lundiDeSemaine } from '../../utils/liensSeances';
import { cleDate } from '../../utils/emploiDuTempsUtils';
import '../../styles/JoursSansCours.css';

interface Props {
  profId: string;
  cahiers: CahierTextes[];
  /** cahierId → nombre de séances non saisies la semaine précédente */
  semainePrecedente: Map<string, number>;
  onMettreAJour: () => void;
}

const cleStockage = (profId: string) => `pedaclic.rappelHebdo.${profId}`;
const fmt = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

const RappelHebdo: React.FC<Props> = ({ profId, cahiers, semainePrecedente, onMettreAJour }) => {
  const semaine = cleDate(lundiDeSemaine(0)); // lundi de la semaine en cours
  const [masque, setMasque] = useState<boolean>(() => {
    try { return localStorage.getItem(cleStockage(profId)) === semaine; }
    catch { return false; } // navigateur sans stockage : le rappel reste affiché
  });

  const details = cahiers
    .map(c => ({ c, n: semainePrecedente.get(c.id) ?? 0 }))
    .filter(x => x.n > 0)
    .sort((a, b) => b.n - a.n);
  const total = details.reduce((s, x) => s + x.n, 0);
  if (masque || total === 0) return null;

  const masquer = () => {
    try { localStorage.setItem(cleStockage(profId), semaine); } catch { /* sans effet */ }
    setMasque(true);
  };

  const lundiPrec = lundiDeSemaine(-1);
  const samediPrec = new Date(lundiPrec); samediPrec.setDate(samediPrec.getDate() + 5);

  return (
    <div className="rappel-hebdo" role="status">
      <div className="rappel-hebdo-texte">
        <strong>
          Semaine du {fmt(lundiPrec)} au {fmt(samediPrec)} : {total} séance{total > 1 ? 's' : ''} non
          saisie{total > 1 ? 's' : ''} dans {details.length} cahier{details.length > 1 ? 's' : ''}
        </strong>
        <span>
          {details.map(x => `${x.c.titre} : ${x.n}`).join(' · ')}
          {' '}— jours fériés, vacances et jours sans cours déjà exclus.
        </span>
      </div>
      <div className="rappel-hebdo-actions">
        <button type="button" className="rappel-hebdo-btn rappel-hebdo-btn--principal"
          onClick={onMettreAJour}>Mettre à jour</button>
        <button type="button" className="rappel-hebdo-btn" onClick={masquer}>Plus tard (jusqu'à la semaine prochaine)</button>
      </div>
    </div>
  );
};

export default RappelHebdo;
