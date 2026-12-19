/**
 * ============================================================================
 * PedaClic — Phase 67 (étape 4) : MODALE D'AVERTISSEMENT (sortie de fenêtre)
 * ============================================================================
 * Maquette « Élève — Avertissement de sortie ».
 *  • bloquante : rien n'est cliquable derrière ;
 *  • « Avertissement X / Y » (ou « n° X » si avertissements illimités) ;
 *  • bouton actif après 3 s (le message doit être lu) ;
 *  • plein écran demandé et quitté : le bouton le rétablit (geste requis) ;
 *  • le chronomètre continue pendant ce message.
 *
 * Placement : src/components/evaluation/eleve/ModaleAvertissement.tsx
 * ============================================================================
 */
import React, { useEffect, useRef, useState } from 'react';
import type { TypeSortie } from '../../../utils/detecteurSorties';

interface ModaleAvertissementProps {
  numero: number;
  /** 0 = avertissements illimités. */
  seuil: number;
  type: TypeSortie;
  pleinEcranDemande: boolean;
  onFermer: () => void;
}

const DELAI_LECTURE_S = 3;

export const ModaleAvertissement: React.FC<ModaleAvertissementProps> = ({ numero, seuil, type, pleinEcranDemande, onFermer }) => {
  const [attente, setAttente] = useState(DELAI_LECTURE_S);
  const bouton = useRef<HTMLButtonElement>(null);

  // Compte à rebours de lecture, puis focus sur le bouton (clavier, lecteur d'écran)
  useEffect(() => {
    if (attente <= 0) { bouton.current?.focus(); return; }
    const t = window.setTimeout(() => setAttente((a) => a - 1), 1000);
    return () => window.clearTimeout(t);
  }, [attente]);

  const retablirPleinEcran = pleinEcranDemande && document.fullscreenEnabled && !document.fullscreenElement;
  const restants = seuil > 0 ? seuil - numero : null;

  const continuer = () => {
    // Le plein écran ne peut être redemandé que pendant un clic
    if (retablirPleinEcran) document.documentElement.requestFullscreen().catch(() => undefined);
    onFermer();
  };

  return (
    <div className="evse-voile" role="presentation">
      <div className="evse-modale evse-avert" role="alertdialog" aria-modal="true" aria-labelledby="evse-avert-titre" aria-describedby="evse-avert-texte">
        <div className="evse-avert-icone" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4" /><path d="M12 17h.01" /></svg>
        </div>
        <h2 id="evse-avert-titre">
          {type === 'sortie_plein_ecran' ? 'Vous avez quitté le plein écran' : 'Vous avez quitté la fenêtre d\'évaluation'}
        </h2>
        <div className="evse-avert-compteur">
          {seuil > 0 ? `Avertissement ${numero} / ${seuil}` : `Avertissement n° ${numero}`}
        </div>
        <p id="evse-avert-texte">
          Cet incident est signalé à votre professeur.
          {restants !== null && restants === 1 && ' Au prochain avertissement, votre copie sera remise automatiquement.'}
          {restants !== null && restants > 1 && ` Au ${seuil}ᵉ avertissement, votre copie sera remise automatiquement.`}
        </p>
        <p className="evse-aide">Le chronomètre continue pendant ce message.</p>
        <button ref={bouton} type="button" className="evse-btn evse-btn--sombre evse-btn--large" disabled={attente > 0} onClick={continuer}>
          {attente > 0
            ? `Lisez ce message… (${attente})`
            : retablirPleinEcran ? 'Revenir en plein écran et continuer' : 'J\'ai compris, je continue'}
        </button>
      </div>
    </div>
  );
};

export default ModaleAvertissement;
