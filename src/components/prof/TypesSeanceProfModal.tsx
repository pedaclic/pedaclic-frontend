// ============================================================
// PedaClic — Phase 66 : « Mes types de séance » (professeur Premium)
// ------------------------------------------------------------
// Ouvert depuis l'éditeur de séance (lien « Gérer mes types… »).
//   • Types communs : cocher / décocher ceux qui apparaissent dans SON menu ;
//   • Types personnels : ajouter, modifier, masquer ou supprimer.
//
// Phase 66.1 — corrections :
//   • la fenêtre est rendue HORS du formulaire de la séance (portail vers
//     <body>) et n'utilise plus de <form> : « + Ajouter » ou la touche
//     Entrée ne peuvent plus déclencher l'enregistrement de la séance ;
//   • chaque action est ENREGISTRÉE AUSSITÔT (plus de bouton global) :
//     rien n'est perdu si l'on ferme la fenêtre.
//
// Écriture : types_seance_prof/{uid} — professeur Premium propriétaire
// seul (règle Firestore). Les séances existantes ne sont jamais modifiées :
// elles gardent leur code et la copie de leur libellé.
// ============================================================

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TypeSeanceDef } from '../../types/typesSeance.types';
import { MAX_TYPES_PERSO } from '../../types/typesSeance.types';
import { enregistrerTypesProf } from '../../services/typesSeanceService';
import { useTypesSeance } from '../../utils/typesSeanceStore';
import { nouveauCode } from '../../utils/typesSeance';
import { useToast } from '../../contexts/ToastContext';
import '../../styles/TypesSeance.css';

interface Props {
  profId: string;
  onClose: () => void;
}

const TypesSeanceProfModal: React.FC<Props> = ({ profId, onClose }) => {
  const { toast } = useToast();
  const types = useTypesSeance();

  // Copie locale, enregistrée à chaque action
  const [masques, setMasques] = useState<string[]>(types.masques);
  const [perso, setPerso] = useState<TypeSeanceDef[]>(types.perso.map(({ origine, ...t }) => t));
  const [edition, setEdition] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  // Formulaire d'ajout
  const [emoji, setEmoji] = useState('🎭');
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#7c3aed');

  // Sécurité des données : la copie locale est initialisée UNE fois les
  // réglages lus ; avant, toute action est bloquée (pas d'écrasement par du vide).
  const initialise = useRef(types.profCharge);
  useEffect(() => {
    if (initialise.current || !types.profCharge) return;
    initialise.current = true;
    setMasques(types.masques);
    setPerso(types.perso.map(({ origine, ...t }) => t));
  }, [types.profCharge, types.masques, types.perso]);
  const pret = types.profCharge && !enCours;

  // Fermeture avec la touche Échap
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [onClose]);

  const communsVisibles = types.communs.filter(t => t.actif); // masqués par l'admin : absents

  /** Enregistre l'état complet ; en cas d'échec, revient à l'état précédent */
  const persister = async (nouveauxMasques: string[], nouveauPerso: TypeSeanceDef[], succes?: string) => {
    const restants = communsVisibles.filter(t => !nouveauxMasques.includes(t.cle)).length
      + nouveauPerso.filter(t => t.actif).length;
    if (restants === 0) { toast.error('Gardez au moins un type dans votre menu.'); return false; }
    const avant = { masques, perso };
    setMasques(nouveauxMasques); setPerso(nouveauPerso); setEnCours(true);
    try {
      await enregistrerTypesProf(profId, nouveauxMasques, nouveauPerso);
      if (succes) toast.success(succes);
      return true;
    } catch {
      setMasques(avant.masques); setPerso(avant.perso);
      toast.error('Enregistrement impossible (abonnement Premium requis).');
      return false;
    } finally { setEnCours(false); }
  };

  const basculerCommun = (cle: string) =>
    persister(masques.includes(cle) ? masques.filter(x => x !== cle) : [...masques, cle], perso);

  const ajouter = async () => {
    const libelle = label.trim();
    if (!libelle || !pret) return;
    if (perso.length >= MAX_TYPES_PERSO) { toast.error(`${MAX_TYPES_PERSO} types personnels au maximum.`); return; }
    const cle = nouveauCode('p', libelle, [...perso.map(t => t.cle), ...types.communs.map(t => t.cle)]);
    const ok = await persister(masques, [
      ...perso, { cle, label: libelle.slice(0, 40), emoji: emoji.slice(0, 8), color, actif: true, ordre: perso.length },
    ], `« ${libelle} » ajouté à votre menu.`);
    if (ok) setLabel('');
  };

  const majLocale = (cle: string, champ: Partial<TypeSeanceDef>) =>
    setPerso(l => l.map(t => (t.cle === cle ? { ...t, ...champ } : t)));

  const contenu = (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content ts-modal" role="dialog" aria-modal="true" aria-labelledby="ts-titre"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => e.stopPropagation() /* aucun raccourci de l'éditeur ne se déclenche ici */}
      >
        <div className="ts-modal-entete">
          <h2 id="ts-titre" className="modal-title">Mes types de séance</h2>
          <button type="button" className="ts-fermer" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        <p className="ts-aide">
          Choisissez les types affichés dans votre menu et ajoutez les vôtres. Chaque modification est
          enregistrée aussitôt et ne concerne que vos cahiers.
        </p>
        {!types.profCharge && <p className="ts-aide">Chargement de vos réglages…</p>}

        {/* ── Types communs : cases à cocher ── */}
        <h3 className="ts-sous-titre">Types communs (définis par l'administration)</h3>
        <div className="ts-grille">
          {communsVisibles.map(t => (
            <label key={t.cle} className="ts-case">
              <input type="checkbox" checked={!masques.includes(t.cle)} disabled={!pret} onChange={() => basculerCommun(t.cle)} />
              <span aria-hidden="true">{t.emoji}</span> {t.label}
            </label>
          ))}
        </div>

        {/* ── Types personnels ── */}
        <h3 className="ts-sous-titre">Mes types personnels</h3>
        {perso.length === 0 && <p className="ts-aide">Aucun type personnel pour l'instant.</p>}
        <ul className="ts-perso">
          {perso.map(t => (
            <li key={t.cle} className={t.actif ? '' : 'ts-ligne--masque'}>
              {edition === t.cle ? (
                <div className="ts-edition">
                  <input className="form-input ts-emoji" value={t.emoji} maxLength={8} aria-label="Icône" onChange={e => majLocale(t.cle, { emoji: e.target.value })} />
                  <input className="form-input" value={t.label} maxLength={40} aria-label="Libellé" onChange={e => majLocale(t.cle, { label: e.target.value })} />
                  <input type="color" className="ts-couleur" value={t.color} aria-label="Couleur" onChange={e => majLocale(t.cle, { color: e.target.value })} />
                  <button type="button" className="btn-primary" disabled={!pret || !t.label.trim()}
                    onClick={async () => { if (await persister(masques, perso, 'Type modifié.')) setEdition(null); }}>
                    Enregistrer
                  </button>
                </div>
              ) : (
                <div className="ts-infos">
                  <span className="ts-icone" aria-hidden="true">{t.emoji}</span>
                  <span className="ts-pastille" style={{ background: t.color }} aria-hidden="true" />
                  <strong>{t.label}</strong>
                  {!t.actif && <span className="ts-origine ts-origine--masque">Masqué</span>}
                </div>
              )}
              <div className="ts-actions">
                {edition !== t.cle && <button type="button" className="btn-secondary" disabled={!pret} onClick={() => setEdition(t.cle)}>Modifier</button>}
                <button type="button" className="btn-secondary" disabled={!pret}
                  onClick={() => persister(masques, perso.map(x => (x.cle === t.cle ? { ...x, actif: !x.actif } : x)))}>
                  {t.actif ? 'Masquer' : 'Afficher'}
                </button>
                {/* Supprimer : les séances déjà saisies gardent la copie de leur libellé */}
                <button type="button" className="btn-secondary ts-danger" disabled={!pret}
                  onClick={() => persister(masques, perso.filter(x => x.cle !== t.cle), 'Type supprimé.')}>
                  Supprimer
                </button>
              </div>
            </li>
          ))}
        </ul>

        {/* Ajout : PAS de <form> — Entrée dans le libellé ajoute le type */}
        <div className="ts-ajout-champs ts-ajout-perso">
          <label>Icône<input className="form-input ts-emoji" value={emoji} maxLength={8} onChange={e => setEmoji(e.target.value)} /></label>
          <label className="ts-ajout-libelle">Libellé
            <input className="form-input" value={label} maxLength={40} placeholder="Ex. Lecture expressive"
              onChange={e => setLabel(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void ajouter(); } }} />
          </label>
          <label>Couleur<input type="color" className="ts-couleur" value={color} onChange={e => setColor(e.target.value)} /></label>
          <button type="button" className="btn-primary" disabled={!label.trim() || !pret} onClick={() => void ajouter()}>
            {enCours ? 'Enregistrement…' : '+ Ajouter'}
          </button>
        </div>
        <p className="ts-aide">Une séance déjà enregistrée garde son type et son libellé, même si vous le masquez ou le supprimez.</p>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  );

  // Portail : la fenêtre est attachée à <body>, hors du formulaire de la séance
  return createPortal(contenu, document.body);
};

export default TypesSeanceProfModal;
