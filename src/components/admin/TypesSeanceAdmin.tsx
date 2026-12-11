// ============================================================
// PedaClic — Phase 66 : types de séance (administration)
// Route : /admin/types-seance
// ------------------------------------------------------------
// Catalogue COMMUN proposé à tous les professeurs :
//   • 11 types d'ORIGINE : libellé, icône, couleur, ordre, masquage
//     pour tous — JAMAIS supprimés (codes figés : séances, stats, PDF) ;
//   • types AJOUTÉS (codes « a_… ») : supprimables, sauf s'ils ont déjà
//     été enregistrés (on les masque alors : les séances gardent leur libellé).
// Écriture : settings/types_seance (règle `settings` : admin seul).
// ============================================================

import React, { useEffect, useMemo, useState } from 'react';
import type { TypeSeanceDef, TypeSeanceEffectif } from '../../types/typesSeance.types';
import { MAX_TYPES_CATALOGUE } from '../../types/typesSeance.types';
import { subscribeCatalogueTypes, enregistrerCatalogueTypes } from '../../services/typesSeanceService';
import { catalogueCommun, nouveauCode } from '../../utils/typesSeance';
import { TYPE_CONTENU_CONFIG } from '../../types/cahierTextes.types';
import { useConfirm } from '../../contexts/ConfirmContext';
import '../../styles/TypesSeance.css';

const TypesSeanceAdmin: React.FC = () => {
  const confirm = useConfirm();
  const [original, setOriginal] = useState<TypeSeanceEffectif[] | null>(null);
  const [liste, setListe] = useState<TypeSeanceEffectif[]>([]);
  const [message, setMessage] = useState('');
  const [enregistrement, setEnregistrement] = useState(false);
  const [edition, setEdition] = useState<string | null>(null); // code du type en cours de modification

  // Formulaire d'ajout
  const [emoji, setEmoji] = useState('📌');
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#0d9488');

  useEffect(() => subscribeCatalogueTypes(c => {
    const l = catalogueCommun(c);
    setOriginal(l);
    setListe(l);
  }), []);

  const modifie = useMemo(() => JSON.stringify(original) !== JSON.stringify(liste), [original, liste]);

  // Phase 66.1 — avertit si l'on quitte la page sans avoir sauvegardé
  useEffect(() => {
    if (!modifie) return;
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avertir);
    return () => window.removeEventListener('beforeunload', avertir);
  }, [modifie]);

  const maj = (cle: string, champ: Partial<TypeSeanceDef>) =>
    setListe(l => l.map(t => (t.cle === cle ? { ...t, ...champ } : t)));

  const deplacer = (i: number, sens: -1 | 1) => setListe(l => {
    const j = i + sens;
    if (j < 0 || j >= l.length) return l;
    const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });

  const ajouter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    if (liste.length >= MAX_TYPES_CATALOGUE) { setMessage(`${MAX_TYPES_CATALOGUE} types au maximum.`); return; }
    const cle = nouveauCode('a', label, liste.map(t => t.cle));
    setListe(l => [...l, { cle, label: label.trim().slice(0, 40), emoji: emoji.slice(0, 8), color, actif: true, ordre: l.length, origine: 'admin' }]);
    setLabel(''); setMessage('');
  };

  const supprimer = async (t: TypeSeanceEffectif) => {
    const ok = await confirm({
      title: 'Supprimer ce type ?',
      message: `« ${t.label} » disparaîtra du menu. Les séances déjà enregistrées avec ce type gardent leur libellé. `
        + 'Pour le retirer seulement du menu, préférez « Masquer ».',
      confirmLabel: 'Supprimer', variant: 'danger',
    });
    if (ok) setListe(l => l.filter(x => x.cle !== t.cle));
  };

  const sauvegarder = async () => {
    setEnregistrement(true);
    try {
      await enregistrerCatalogueTypes(liste);
      setOriginal(liste); // la barre « non sauvegardé » disparaît aussitôt
      setMessage('Types enregistrés : le menu de tous les professeurs est à jour.');
    } catch {
      setMessage('Enregistrement refusé (droits administrateur requis).');
    } finally { setEnregistrement(false); }
  };

  if (!original) return <div className="admin-loading"><div className="admin-spinner" /></div>;

  return (
    <div className="settings-admin">
      {/* ── En-tête ── */}
      <div className="admin-page-header">
        <div className="admin-page-header__info">
          <h1 className="admin-page-header__title">Types de séance</h1>
          <p className="admin-page-header__subtitle">
            Liste proposée à tous les professeurs. Les 11 types d'origine peuvent être renommés, recolorés,
            réordonnés ou masqués, jamais supprimés : les séances, statistiques et exports qui les utilisent restent intacts.
          </p>
        </div>
        <div className="admin-page-header__actions">
          {modifie && <button className="admin-btn admin-btn-ghost" onClick={() => { setListe(original); setMessage(''); }}>Annuler</button>}
          <button className="admin-btn admin-btn-primary" onClick={sauvegarder} disabled={!modifie || enregistrement}>
            {enregistrement ? 'Enregistrement…' : 'Sauvegarder'}
          </button>
        </div>
      </div>
      {message && <p className="settings-hint ts-message">{message}</p>}
      {modifie && <div className="settings-unsaved-banner">Vous avez des modifications non sauvegardées.</div>}

      {/* ── Liste ── */}
      <div className="settings-section ts-tableau">
        {liste.map((t, i) => (
          <div key={t.cle} className={`ts-ligne ${t.actif ? '' : 'ts-ligne--masque'}`}>
            {/* Ordre : boutons (accessibles au clavier, sans glisser-déposer) */}
            <div className="ts-ordre">
              <button type="button" aria-label={`Monter ${t.label}`} disabled={i === 0} onClick={() => deplacer(i, -1)}>↑</button>
              <button type="button" aria-label={`Descendre ${t.label}`} disabled={i === liste.length - 1} onClick={() => deplacer(i, 1)}>↓</button>
            </div>

            {edition === t.cle ? (
              /* Mode modification */
              <div className="ts-edition">
                <input className="admin-input ts-emoji" value={t.emoji} maxLength={8} aria-label="Icône"
                  onChange={e => maj(t.cle, { emoji: e.target.value })} />
                <input className="admin-input" value={t.label} maxLength={40} aria-label="Libellé"
                  placeholder={t.origine === 'base' ? TYPE_CONTENU_CONFIG[t.cle as keyof typeof TYPE_CONTENU_CONFIG]?.label : ''}
                  onChange={e => maj(t.cle, { label: e.target.value })} />
                <input type="color" className="ts-couleur" value={t.color} aria-label="Couleur"
                  onChange={e => maj(t.cle, { color: e.target.value })} />
                <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => setEdition(null)}>OK</button>
              </div>
            ) : (
              /* Mode lecture */
              <div className="ts-infos">
                <span className="ts-icone" aria-hidden="true">{t.emoji}</span>
                <span className="ts-pastille" style={{ background: t.color }} aria-hidden="true" />
                <div>
                  <strong>{t.label}</strong>
                  <span className="ts-code">code : {t.cle}</span>
                </div>
                <span className={`ts-origine ts-origine--${t.origine}`}>{t.origine === 'base' ? 'Origine' : 'Ajouté'}</span>
                {!t.actif && <span className="ts-origine ts-origine--masque">Masqué pour tous</span>}
              </div>
            )}

            <div className="ts-actions">
              {edition !== t.cle && (
                <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => setEdition(t.cle)}>Modifier</button>
              )}
              <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => maj(t.cle, { actif: !t.actif })}>
                {t.actif ? 'Masquer' : 'Afficher'}
              </button>
              {t.origine !== 'base' && (
                <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm ts-danger" onClick={() => supprimer(t)}>Supprimer</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ── Ajout ── */}
      <form className="settings-section ts-ajout" onSubmit={ajouter}>
        <h2>Ajouter un type</h2>
        <div className="ts-ajout-champs">
          <label>Icône<input className="admin-input ts-emoji" value={emoji} maxLength={8} onChange={e => setEmoji(e.target.value)} /></label>
          <label className="ts-ajout-libelle">Libellé<input className="admin-input" value={label} maxLength={40} placeholder="Ex. Étude de texte" onChange={e => setLabel(e.target.value)} /></label>
          <label>Couleur<input type="color" className="ts-couleur" value={color} onChange={e => setColor(e.target.value)} /></label>
          <button type="submit" className="admin-btn admin-btn-primary" disabled={!label.trim()}>+ Ajouter</button>
        </div>
        <p className="settings-hint">Le type est ajouté à la liste ; il n'est proposé aux professeurs qu'après « Sauvegarder ».</p>
      </form>

      {/* Phase 66.1 — barre collée en bas de l'écran tant qu'il reste des modifications :
          le bouton « Sauvegarder » reste visible même après avoir fait défiler la page */}
      {modifie && (
        <div className="ts-barre-sauvegarde" role="status">
          <span>Modifications non sauvegardées : elles ne sont pas encore visibles par les professeurs.</span>
          <div>
            <button type="button" className="admin-btn admin-btn-ghost" onClick={() => { setListe(original); setMessage(''); }}>Annuler</button>
            <button type="button" className="admin-btn admin-btn-primary" onClick={sauvegarder} disabled={enregistrement}>
              {enregistrement ? 'Enregistrement…' : 'Sauvegarder'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TypesSeanceAdmin;
