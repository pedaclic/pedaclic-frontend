// ============================================================
// PedaClic — ApercuSeanceEleve : « Aperçu pour les élèves »
// ------------------------------------------------------------
// Fenêtre ouverte depuis l'éditeur de séance. Elle montre la
// leçon en cours de saisie dans un cadre de la taille d'un
// téléphone, avec le MÊME composant que la page de l'élève.
// N'enregistre rien et ne prévient personne.
// ============================================================

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { CahierTextes, EntreeCahier } from '../../types/cahierTextes.types';
import { STATUT_CONFIG } from '../../types/cahierTextes.types';
import SeanceEleve from '../eleve/SeanceEleve';

interface ApercuSeanceEleveProps {
  /** Séance reconstituée à partir du formulaire (jamais écrite en base) */
  entree: EntreeCahier;
  cahier: CahierTextes;
  onFermer: () => void;
}

const ApercuSeanceEleve: React.FC<ApercuSeanceEleveProps> = ({ entree, cahier, onFermer }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [ouverte, setOuverte] = useState(true);

  // <dialog> natif : Échap ferme, et le clavier reste dans la fenêtre
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const rubrique = cahier.rubriques?.find((r) => r.id === entree.rubriqueId);

  // Ce que l'élève verra réellement après l'enregistrement
  const note = entree.statut !== 'realise'
    ? `Séance au statut « ${STATUT_CONFIG[entree.statut].label} » : vos élèves la verront une fois « ${STATUT_CONFIG.realise.label} ».`
    : !cahier.isPartage
      ? "Ce cahier n'est pas partagé : vos élèves ne voient pas encore ses séances."
      : 'Vos élèves verront ceci après votre enregistrement.';

  // Rendue à la racine de la page : les styles de l'éditeur ne s'y appliquent pas
  return createPortal(
    <dialog
      ref={ref}
      className="apercu-eleve"
      aria-label="Aperçu pour les élèves"
      onClose={onFermer}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
    >
      <div className="apercu-eleve__cadre">
        <header className="apercu-eleve__tete">
          <h2>Aperçu pour les élèves</h2>
          <button type="button" aria-label="Fermer l'aperçu" onClick={() => ref.current?.close()}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <p className="apercu-eleve__note">{note}</p>
        <div className="apercu-eleve__ecran eleve-cahier">
          <SeanceEleve
            entree={entree}
            rubrique={rubrique}
            cahierId={cahier.id}
            profId={cahier.profId}
            estOuverte={ouverte}
            onBasculer={() => setOuverte((v) => !v)}
            apercu
          />
        </div>
      </div>
    </dialog>,
    document.body
  );
};

export default ApercuSeanceEleve;
