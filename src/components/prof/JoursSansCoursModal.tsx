// ============================================================
// PedaClic — Phase 65 : fenêtre « Mes jours sans cours »
// ------------------------------------------------------------
// Le professeur déclare ses jours sans cours avec une PORTÉE :
//   • Tous mes cours   (grève, absence autorisée…) ;
//   • Un établissement (calendrier de l'école : congés, jours non ouvrés) ;
//   • Une classe       (compositions, sortie pédagogique…).
// Le calendrier national (géré par l'admin) est affiché en lecture seule.
// Écritures : uniquement via joursSansCoursService (règle propriétaire).
// ============================================================

import React, { useMemo, useState } from 'react';
import type { CahierTextes } from '../../types/cahierTextes.types';
import type { EtablissementProf } from '../../types/etablissement.types';
import type { JourSansCours, PorteeJour } from '../../types/joursSansCours.types';
import { MOTIFS_JOUR_SANS_COURS } from '../../types/joursSansCours.types';
import { ajouterJourSansCours, supprimerJourSansCours } from '../../services/joursSansCoursService';
import { useJoursSansCours } from '../../hooks/useSeancesASaisir';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { cleDate } from '../../utils/emploiDuTempsUtils';
import '../../styles/JoursSansCours.css';

interface Props {
  profId: string;
  annee: string;
  etablissements: EtablissementProf[];
  cahiers: CahierTextes[];
  onClose: () => void;
}

/** « 2026-12-14 » → « lun. 14 déc. 2026 » */
const fmt = (cle: string) => {
  const [a, m, j] = cle.split('-').map(Number);
  return new Date(a, m - 1, j).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
const periode = (du: string, au: string) => (du === au ? fmt(du) : `du ${fmt(du)} au ${fmt(au)}`);

const JoursSansCoursModal: React.FC<Props> = ({ profId, annee, etablissements, cahiers, onClose }) => {
  const { toast } = useToast();
  const confirm = useConfirm();
  const { national, perso } = useJoursSansCours(profId, annee);

  // ── Formulaire ──
  const aujourdhui = cleDate();
  const [du, setDu] = useState(aujourdhui);
  const [au, setAu] = useState(aujourdhui);
  const [motif, setMotif] = useState<string>(MOTIFS_JOUR_SANS_COURS[0]);
  const [libelle, setLibelle] = useState('');
  const [portee, setPortee] = useState<PorteeJour>('etablissement');
  const etabsActifs = etablissements.filter(e => !e.isArchived);
  const [etabId, setEtabId] = useState(etabsActifs[0]?.id ?? '');
  const cahiersAnnee = cahiers.filter(c => c.anneeScolaire === annee && !(c.isArchived ?? false));
  const [cahierId, setCahierId] = useState(cahiersAnnee[0]?.id ?? '');
  const [enregistrement, setEnregistrement] = useState(false);

  const nomEtab = useMemo(() => new Map(etablissements.map(e => [e.id, e.nom])), [etablissements]);
  const nomCahier = useMemo(() => new Map(cahiers.map(c => [c.id, c.titre])), [cahiers]);

  /** Libellé de la portée d'un jour enregistré */
  const libellePortee = (j: JourSansCours) =>
    j.portee === 'tous' ? 'tous mes cours'
      : j.portee === 'etablissement' ? (nomEtab.get(j.etablissementId ?? '') ?? 'établissement supprimé')
        : (nomCahier.get(j.cahierId ?? '') ?? 'cahier supprimé');

  const enregistrer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (au < du) { toast.error('La date de fin doit suivre la date de début.'); return; }
    if (portee === 'etablissement' && !etabId) { toast.error('Choisissez un établissement.'); return; }
    if (portee === 'cahier' && !cahierId) { toast.error('Choisissez une classe.'); return; }
    setEnregistrement(true);
    try {
      await ajouterJourSansCours(profId, {
        du, au, motif, libelle, portee,
        etablissementId: portee === 'etablissement' ? etabId : undefined,
        cahierId: portee === 'cahier' ? cahierId : undefined,
      });
      toast.success('Jour sans cours enregistré.');
      setLibelle('');
    } catch {
      toast.error('Enregistrement impossible.');
    } finally {
      setEnregistrement(false);
    }
  };

  const retirer = async (j: JourSansCours) => {
    const ok = await confirm({
      title: 'Retirer ce jour ?',
      message: `${j.libelle || j.motif} — ${periode(j.du, j.au)}. Les cours de ces dates redeviendront « à saisir » s'ils n'ont pas de séance.`,
      confirmLabel: 'Retirer',
      variant: 'danger',
    });
    if (!ok) return;
    try { await supprimerJourSansCours(j.id); }
    catch { toast.error('Suppression impossible.'); }
  };

  // Jours regroupés : « Tous mes cours », puis un groupe par établissement, puis par classe
  const groupes = useMemo(() => {
    const m = new Map<string, JourSansCours[]>();
    perso.forEach(j => {
      const cle = j.portee === 'tous' ? 'Tous mes cours'
        : j.portee === 'etablissement' ? `Calendrier — ${nomEtab.get(j.etablissementId ?? '') ?? 'établissement supprimé'}`
          : `Classe — ${nomCahier.get(j.cahierId ?? '') ?? 'cahier supprimé'}`;
      m.set(cle, [...(m.get(cle) ?? []), j]);
    });
    return [...m.entries()];
  }, [perso, nomEtab, nomCahier]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content jsc-modal" role="dialog" aria-modal="true" aria-labelledby="jsc-titre"
        onClick={e => e.stopPropagation()}>

        {/* ── En-tête ── */}
        <div className="jsc-entete">
          <h2 id="jsc-titre" className="modal-title">Mes jours sans cours</h2>
          <button type="button" className="jsc-fermer" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        <p className="jsc-aide">
          Congés de l'établissement, grève, compositions, sortie… Ces jours ne sont plus réclamés dans
          « À saisir ». Ils ne sont visibles que par vous.
        </p>

        {/* ── Formulaire d'ajout ── */}
        <form className="jsc-form" onSubmit={enregistrer}>
          <div className="jsc-ligne">
            <label className="form-label">Du
              <input type="date" className="form-input" value={du} required
                onChange={e => { setDu(e.target.value); if (au < e.target.value) setAu(e.target.value); }} />
            </label>
            <label className="form-label">Au
              <input type="date" className="form-input" value={au} min={du} required onChange={e => setAu(e.target.value)} />
            </label>
          </div>
          <label className="form-label">Motif
            <select className="form-select" value={motif} onChange={e => setMotif(e.target.value)}>
              {MOTIFS_JOUR_SANS_COURS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="form-label">Précision (facultatif)
            <input type="text" className="form-input" maxLength={120} value={libelle}
              placeholder="Ex. Fête de l'établissement" onChange={e => setLibelle(e.target.value)} />
          </label>

          {/* Portée : pastilles exclusives */}
          <fieldset className="jsc-portee">
            <legend className="form-label">Concerne</legend>
            {([['etablissement', 'Un établissement'], ['cahier', 'Une classe'], ['tous', 'Tous mes cours']] as const).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={portee === v}
                className={`jsc-pastille ${portee === v ? 'active' : ''}`} onClick={() => setPortee(v)}>{l}</button>
            ))}
          </fieldset>
          {portee === 'etablissement' && (
            <select className="form-select" value={etabId} onChange={e => setEtabId(e.target.value)} aria-label="Établissement">
              {etabsActifs.length === 0 && <option value="">Aucun établissement enregistré</option>}
              {etabsActifs.map(e => <option key={e.id} value={e.id}>{e.nom}</option>)}
            </select>
          )}
          {portee === 'cahier' && (
            <select className="form-select" value={cahierId} onChange={e => setCahierId(e.target.value)} aria-label="Classe">
              {cahiersAnnee.length === 0 && <option value="">Aucun cahier pour {annee}</option>}
              {cahiersAnnee.map(c => <option key={c.id} value={c.id}>{c.titre}</option>)}
            </select>
          )}
          <button type="submit" className="btn-primary" disabled={enregistrement}>
            {enregistrement ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </form>

        {/* ── Jours enregistrés, par calendrier ── */}
        {groupes.length === 0 ? (
          <p className="jsc-vide">Aucun jour sans cours déclaré.</p>
        ) : groupes.map(([titre, liste]) => (
          <section key={titre} className="jsc-groupe">
            <h3>{titre}</h3>
            <ul>
              {liste.map(j => (
                <li key={j.id}>
                  <div>
                    <strong>{j.libelle || j.motif}</strong>
                    <span>{periode(j.du, j.au)}{j.libelle ? ` · ${j.motif}` : ''} · {libellePortee(j)}</span>
                  </div>
                  <button type="button" className="btn-secondary jsc-retirer" onClick={() => retirer(j)}>Retirer</button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {/* ── Calendrier national (lecture seule) ── */}
        <section className="jsc-national">
          <h3>Calendrier national {annee} (géré par l'administration)</h3>
          {national.length === 0 ? (
            <p>Pas encore publié.</p>
          ) : (
            <ul>
              {national.map(j => (
                <li key={j.id}>{j.libelle} · {periode(j.du, j.au)}{j.provisoire ? ' (date à confirmer)' : ''}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default JoursSansCoursModal;
