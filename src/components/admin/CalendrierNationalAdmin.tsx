// ============================================================
// PedaClic — Phase 65 : calendrier national (administration)
// ------------------------------------------------------------
// Affiché sous la gestion des années scolaires (/admin/annees-scolaires).
// Jours fériés et vacances communs à TOUS les professeurs, enregistrés
// dans settings/calendrier_<annee> : la règle `settings` existante
// réserve déjà l'écriture aux administrateurs.
// Les calendriers propres à chaque établissement sont tenus par les
// professeurs eux-mêmes (fenêtre « Mes jours sans cours »).
// ============================================================

import React, { useEffect, useState } from 'react';
import type { JourNational } from '../../types/joursSansCours.types';
import { subscribeCalendrierNational, enregistrerCalendrierNational } from '../../services/joursSansCoursService';
import '../../styles/JoursSansCours.css';

interface Props {
  /** Année affichée à l'ouverture (année en cours) */
  anneeParDefaut: string;
  /** Années proposées dans la liste */
  annees: string[];
}

const fmt = (cle: string) => {
  const [a, m, j] = cle.split('-').map(Number);
  return new Date(a, m - 1, j).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const CalendrierNationalAdmin: React.FC<Props> = ({ anneeParDefaut, annees }) => {
  const [annee, setAnnee] = useState(anneeParDefaut);
  const [jours, setJours] = useState<JourNational[]>([]);
  const [modifie, setModifie] = useState(false);
  const [message, setMessage] = useState('');
  const [enregistrement, setEnregistrement] = useState(false);

  // Formulaire d'ajout
  const [type, setType] = useState<'ferie' | 'vacances'>('ferie');
  const [libelle, setLibelle] = useState('');
  const [du, setDu] = useState('');
  const [au, setAu] = useState('');
  const [provisoire, setProvisoire] = useState(false);

  useEffect(() => { setAnnee(anneeParDefaut); }, [anneeParDefaut]);

  // Lecture en temps réel (on n'écrase pas une saisie en cours)
  useEffect(() => {
    setModifie(false);
    return subscribeCalendrierNational(annee, j => { setJours(j); });
  }, [annee]);

  const ajouter = (e: React.FormEvent) => {
    e.preventDefault();
    const fin = au || du;
    if (!libelle.trim() || !du || fin < du) { setMessage('Libellé et dates valides requis.'); return; }
    const id = `${du}-${Math.random().toString(36).slice(2, 8)}`;
    setJours(j => [...j, { id, type, libelle: libelle.trim(), du, au: fin, provisoire }].sort((a, b) => a.du.localeCompare(b.du)));
    setLibelle(''); setDu(''); setAu(''); setProvisoire(false);
    setModifie(true); setMessage('');
  };

  const retirer = (id: string) => { setJours(j => j.filter(x => x.id !== id)); setModifie(true); };

  const sauvegarder = async () => {
    setEnregistrement(true);
    try {
      await enregistrerCalendrierNational(annee, jours);
      setModifie(false);
      setMessage('Calendrier enregistré : il s’applique immédiatement à tous les professeurs.');
    } catch {
      setMessage('Enregistrement refusé (droits administrateur requis).');
    } finally {
      setEnregistrement(false);
    }
  };

  const liste = (t: 'ferie' | 'vacances') => jours.filter(j => j.type === t);

  return (
    <div className="settings-section cal-national">
      {/* ── En-tête ── */}
      <div className="cal-national-entete">
        <div>
          <h2>Calendrier national</h2>
          <p className="settings-hint">
            Jours fériés et vacances communs à tous les professeurs : ils ne sont jamais comptés
            comme « cours passés sans séance ». Chaque professeur complète le calendrier de ses
            établissements dans « Mes jours sans cours ».
          </p>
        </div>
        <select className="admin-input" value={annee} onChange={e => setAnnee(e.target.value)} aria-label="Année scolaire">
          {Array.from(new Set([anneeParDefaut, ...annees])).map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      {/* ── Listes ── */}
      {(['ferie', 'vacances'] as const).map(t => (
        <section key={t} className="cal-national-section">
          <h3>{t === 'ferie' ? 'Jours fériés' : 'Vacances et congés'}</h3>
          {liste(t).length === 0 ? <p className="settings-hint">Aucune date.</p> : (
            <ul>
              {liste(t).map(j => (
                <li key={j.id}>
                  <div>
                    <strong>{j.libelle}</strong>
                    <span>{j.du === j.au ? fmt(j.du) : `du ${fmt(j.du)} au ${fmt(j.au)}`}</span>
                  </div>
                  {j.provisoire && <span className="cal-provisoire">Date mobile — à confirmer</span>}
                  <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => retirer(j.id)}>Retirer</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {/* ── Ajout ── */}
      <form className="cal-national-form" onSubmit={ajouter}>
        <select className="admin-input" value={type} onChange={e => setType(e.target.value as 'ferie' | 'vacances')} aria-label="Type">
          <option value="ferie">Jour férié</option>
          <option value="vacances">Vacances / congé (période)</option>
        </select>
        <input className="admin-input" placeholder="Libellé (ex. Tamkharit)" maxLength={120}
          value={libelle} onChange={e => setLibelle(e.target.value)} aria-label="Libellé" />
        <input className="admin-input" type="date" value={du} onChange={e => setDu(e.target.value)} aria-label="Du" />
        <input className="admin-input" type="date" value={au} min={du} onChange={e => setAu(e.target.value)} aria-label="Au (facultatif)" />
        <label className="cal-check">
          <input type="checkbox" checked={provisoire} onChange={e => setProvisoire(e.target.checked)} /> Date mobile, à confirmer
        </label>
        <button type="submit" className="admin-btn admin-btn-ghost">+ Ajouter</button>
      </form>

      <div className="cal-national-pied">
        {message && <span className="settings-hint">{message}</span>}
        <button type="button" className="admin-btn admin-btn-primary" disabled={!modifie || enregistrement} onClick={sauvegarder}>
          {enregistrement ? 'Enregistrement…' : 'Sauvegarder le calendrier'}
        </button>
      </div>
    </div>
  );
};

export default CalendrierNationalAdmin;
