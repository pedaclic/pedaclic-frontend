// ============================================================
// PedaClic — Phase 66 : « Mes types de séance » (professeur Premium)
// ------------------------------------------------------------
// Ouvert depuis l'éditeur de séance (lien « Gérer mes types… »).
//   • Types communs : cocher / décocher ceux qui apparaissent dans SON menu ;
//   • Types personnels : ajouter, modifier, masquer ou supprimer.
// Écriture : types_seance_prof/{uid} — professeur Premium propriétaire
// seul (règle Firestore). Rien ne modifie les séances existantes : elles
// gardent leur code et la copie de leur libellé.
// ============================================================

import React, { useEffect, useRef, useState } from 'react';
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

  // Copie locale modifiable ; enregistrée d'un bloc avec « Enregistrer »
  const [masques, setMasques] = useState<string[]>(types.masques);
  const [perso, setPerso] = useState<TypeSeanceDef[]>(types.perso.map(({ origine, ...t }) => t));
  const [edition, setEdition] = useState<string | null>(null);
  const [enregistrement, setEnregistrement] = useState(false);

  // Sécurité des données : la copie locale est (ré)initialisée UNE fois les
  // réglages lus, et l'enregistrement reste bloqué avant — on n'écrase jamais
  // des types existants par une liste vide.
  const initialise = useRef(types.profCharge);
  useEffect(() => {
    if (initialise.current || !types.profCharge) return;
    initialise.current = true;
    setMasques(types.masques);
    setPerso(types.perso.map(({ origine, ...t }) => t));
  }, [types.profCharge, types.masques, types.perso]);

  // Formulaire d'ajout
  const [emoji, setEmoji] = useState('🎭');
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#7c3aed');

  const communsVisibles = types.communs.filter(t => t.actif); // les types masqués par l'admin n'apparaissent pas

  const basculerCommun = (cle: string) =>
    setMasques(m => (m.includes(cle) ? m.filter(x => x !== cle) : [...m, cle]));

  const majPerso = (cle: string, champ: Partial<TypeSeanceDef>) =>
    setPerso(l => l.map(t => (t.cle === cle ? { ...t, ...champ } : t)));

  const ajouter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    if (perso.length >= MAX_TYPES_PERSO) { toast.error(`${MAX_TYPES_PERSO} types personnels au maximum.`); return; }
    const cle = nouveauCode('p', label, [...perso.map(t => t.cle), ...types.communs.map(t => t.cle)]);
    setPerso(l => [...l, { cle, label: label.trim().slice(0, 40), emoji: emoji.slice(0, 8), color, actif: true, ordre: l.length }]);
    setLabel('');
  };

  const enregistrer = async () => {
    // Au moins un type doit rester dans le menu
    const restants = communsVisibles.filter(t => !masques.includes(t.cle)).length + perso.filter(t => t.actif).length;
    if (restants === 0) { toast.error('Gardez au moins un type dans votre menu.'); return; }
    setEnregistrement(true);
    try {
      await enregistrerTypesProf(profId, masques, perso);
      toast.success('Vos types de séance sont enregistrés.');
      onClose();
    } catch {
      toast.error('Enregistrement impossible (abonnement Premium requis).');
    } finally { setEnregistrement(false); }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content ts-modal" role="dialog" aria-modal="true" aria-labelledby="ts-titre" onClick={e => e.stopPropagation()}>
        <div className="ts-modal-entete">
          <h2 id="ts-titre" className="modal-title">Mes types de séance</h2>
          <button type="button" className="ts-fermer" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        <p className="ts-aide">Choisissez les types affichés dans votre menu et ajoutez les vôtres. Ces réglages ne concernent que vos cahiers.</p>

        {/* ── Types communs : cases à cocher ── */}
        <h3 className="ts-sous-titre">Types communs (définis par l'administration)</h3>
        <div className="ts-grille">
          {communsVisibles.map(t => (
            <label key={t.cle} className="ts-case">
              <input type="checkbox" checked={!masques.includes(t.cle)} onChange={() => basculerCommun(t.cle)} />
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
                  <input className="form-input ts-emoji" value={t.emoji} maxLength={8} aria-label="Icône" onChange={e => majPerso(t.cle, { emoji: e.target.value })} />
                  <input className="form-input" value={t.label} maxLength={40} aria-label="Libellé" onChange={e => majPerso(t.cle, { label: e.target.value })} />
                  <input type="color" className="ts-couleur" value={t.color} aria-label="Couleur" onChange={e => majPerso(t.cle, { color: e.target.value })} />
                  <button type="button" className="btn-secondary" onClick={() => setEdition(null)}>OK</button>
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
                {edition !== t.cle && <button type="button" className="btn-secondary" onClick={() => setEdition(t.cle)}>Modifier</button>}
                <button type="button" className="btn-secondary" onClick={() => majPerso(t.cle, { actif: !t.actif })}>{t.actif ? 'Masquer' : 'Afficher'}</button>
                {/* Supprimer : les séances déjà saisies gardent la copie de leur libellé */}
                <button type="button" className="btn-secondary ts-danger" onClick={() => setPerso(l => l.filter(x => x.cle !== t.cle))}>Supprimer</button>
              </div>
            </li>
          ))}
        </ul>

        <form className="ts-ajout-champs ts-ajout-perso" onSubmit={ajouter}>
          <label>Icône<input className="form-input ts-emoji" value={emoji} maxLength={8} onChange={e => setEmoji(e.target.value)} /></label>
          <label className="ts-ajout-libelle">Libellé<input className="form-input" value={label} maxLength={40} placeholder="Ex. Lecture expressive" onChange={e => setLabel(e.target.value)} /></label>
          <label>Couleur<input type="color" className="ts-couleur" value={color} onChange={e => setColor(e.target.value)} /></label>
          <button type="submit" className="btn-secondary" disabled={!label.trim()}>+ Ajouter</button>
        </form>
        <p className="ts-aide">Une séance déjà enregistrée garde son type et son libellé, même si vous le masquez ou le supprimez.</p>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>Annuler</button>
          <button type="button" className="btn-primary" onClick={enregistrer} disabled={enregistrement || !types.profCharge}>
            {enregistrement ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TypesSeanceProfModal;
