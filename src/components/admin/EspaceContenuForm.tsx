// ============================================================
// PedaClic — Phase 80 : formulaire d'un contenu d'espace (fenêtre)
// ============================================================

import React, { useState } from 'react';
import RichTextEditor from '../RichTextEditor';
import '../../styles/CahierEnrichi.css'; // habillage de l'éditeur
import { deleteFileByURL, uploadFile } from '../../services/StorageService';
import { enregistrerContenu } from '../../services/espacesService';
import { estUrlFirebaseStorage } from '../../utils/fichierProtege';
import {
  SUPPORTS, TOUS_SUPPORTS, estAdresseWeb, type ContenuEspace, type Espace, type SupportContenu,
} from '../../types/espaces.types';

/** Fichiers acceptés ; tailles maximales de StorageService */
const FICHIERS: Partial<Record<SupportContenu, { accept: string; mime: RegExp; aide: string }>> = {
  pdf: { accept: 'application/pdf', mime: /^application\/pdf$/, aide: 'PDF, 10 Mo au plus.' },
  audio: { accept: '.mp3,.wav,.ogg', mime: /^audio\//, aide: 'MP3, WAV ou OGG, 20 Mo au plus.' },
  video: { accept: '.mp4,.webm', mime: /^video\//, aide: 'MP4 ou WebM, 100 Mo au plus. Un lien YouTube est préférable : il consomme moins de données pour les élèves.' },
};

interface Props {
  espace: Espace;
  /** null = nouveau contenu */
  contenu: ContenuEspace | null;
  ordreSuivant: number;
  onFermer: () => void;
  /** Reçoit l'état enregistré : publié ou brouillon */
  onEnregistre: (etat: ContenuEspace['etat']) => void;
}

const EspaceContenuForm: React.FC<Props> = ({ espace, contenu, ordreSuivant, onFermer, onEnregistre }) => {
  const [c, setC] = useState<Omit<ContenuEspace, 'id'>>(() => {
    if (contenu) { const { id: _id, ...reste } = contenu; return reste; }
    return {
      titre: '', rubriqueId: espace.rubriques[0]?.id ?? '', support: espace.supports[0] ?? 'texte', reference: '', source: '',
      texteHtml: '', url: '', etat: 'brouillon', acces: 'libre', ordre: ordreSuivant,
    };
  });
  const [fichier, setFichier] = useState<File | null>(null);
  const [progression, setProgression] = useState<number | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const maj = (champs: Partial<typeof c>) => { setC((p) => ({ ...p, ...champs })); setErreur(''); };
  const accepte = FICHIERS[c.support];
  // Supports acceptés par l'espace ; celui d'un contenu déjà enregistré reste toujours proposé
  const supports = TOUS_SUPPORTS.filter((s) => espace.supports.includes(s) || s === contenu?.support);

  const enregistrer = async (etat: ContenuEspace['etat']) => {
    const texteVide = !c.texteHtml.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() && !/<(img|table)/i.test(c.texteHtml);
    if (!c.titre.trim()) return setErreur('Le titre est obligatoire.');
    if (!c.rubriqueId) return setErreur('Choisissez une rubrique.');
    if (c.support !== 'texte' && c.url.trim() && !estAdresseWeb(c.url)) return setErreur("L'adresse doit commencer par https://");
    if (fichier && accepte && !accepte.mime.test(fichier.type)) return setErreur(`Ce fichier ne convient pas. ${accepte.aide}`);
    if (etat === 'publie') {
      if (!c.source.trim()) return setErreur("Indiquez l'auteur ou la source avant de publier.");
      if (c.support === 'texte' ? texteVide : !fichier && !c.url.trim()) return setErreur('Ajoutez le contenu avant de publier.');
    }

    setEnvoi(true);
    try {
      let url = c.support === 'texte' ? '' : c.url.trim();
      if (fichier && accepte) {
        const r = await uploadFile(fichier, 'espaces', espace.id, setProgression);
        if (!r.success || !r.data) throw new Error(r.error || "L'envoi du fichier a échoué.");
        url = r.data.url;
      }
      await enregistrerContenu(espace.id, {
        ...c,
        ...(contenu ? { id: contenu.id } : {}),
        titre: c.titre.trim(), reference: c.reference.trim(), source: c.source.trim(),
        texteHtml: c.support === 'texte' ? c.texteHtml : '',
        url, etat,
      });
      // Ancien fichier remplacé : retiré seulement une fois le nouveau enregistré
      if (contenu?.url && contenu.url !== url && estUrlFirebaseStorage(contenu.url)) await deleteFileByURL(contenu.url);
      onEnregistre(etat);
    } catch (err) {
      console.error('[EspaceContenuForm]', err);
      setErreur(err instanceof Error && !/permission|firebase/i.test(err.message) ? err.message : "Le contenu n'a pas été enregistré. Réessayez.");
      setEnvoi(false); setProgression(null);
    }
  };

  return (
    <div className="admin-modal-overlay">
      <div className="admin-modal admin-modal-lg" role="dialog" aria-modal="true" aria-labelledby="titre-contenu">
        <div className="admin-modal-header">
          <h3 id="titre-contenu">{contenu ? 'Modifier le contenu' : 'Ajouter un contenu'}</h3>
          <button type="button" className="admin-modal-close" aria-label="Fermer" onClick={onFermer} disabled={envoi}>×</button>
        </div>
        <div className="admin-modal-body">
          {erreur && <div className="admin-alert admin-alert--error" role="alert">{erreur}</div>}
          <div className="settings-grid">
            <div className="settings-field settings-field--full">
              <label className="settings-label" htmlFor="ec-titre">Titre *</label>
              <input id="ec-titre" className="admin-input" maxLength={160} value={c.titre} autoFocus onChange={(e) => maj({ titre: e.target.value })} />
            </div>
            <div className="settings-field">
              <label className="settings-label" htmlFor="ec-rubrique">Rubrique *</label>
              <select id="ec-rubrique" className="admin-input" value={c.rubriqueId} onChange={(e) => maj({ rubriqueId: e.target.value })}>
                {espace.rubriques.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}
              </select>
            </div>
            <div className="settings-field">
              <label className="settings-label" htmlFor="ec-support">Support *</label>
              <select id="ec-support" className="admin-input" value={c.support}
                onChange={(e) => { setFichier(null); maj({ support: e.target.value as SupportContenu, url: '' }); }}>
                {supports.map((s) => <option key={s} value={s}>{SUPPORTS[s]}</option>)}
              </select>
            </div>
            <div className="settings-field">
              <label className="settings-label" htmlFor="ec-ref">Numéro et date</label>
              <input id="ec-ref" className="admin-input" maxLength={120} value={c.reference} onChange={(e) => maj({ reference: e.target.value })} />
              <span className="settings-hint">Pour un texte officiel. Ex. : Décret n° … du …</span>
            </div>
            <div className="settings-field">
              <label className="settings-label" htmlFor="ec-source">Auteur ou source</label>
              <input id="ec-source" className="admin-input" maxLength={160} value={c.source} onChange={(e) => maj({ source: e.target.value })} />
              <span className="settings-hint">Obligatoire pour publier. Ex. : Journal officiel</span>
            </div>

            {c.support === 'texte' ? (
              <div className="settings-field settings-field--full">
                <span className="settings-label">Texte</span>
                <RichTextEditor value={c.texteHtml} onChange={(texteHtml) => maj({ texteHtml })} minHeight={220} />
              </div>
            ) : (
              <>
                {accepte && (
                  <div className="settings-field settings-field--full">
                    <label className="settings-label" htmlFor="ec-fichier">Fichier</label>
                    <input id="ec-fichier" key={c.support} type="file" className="admin-input" accept={accepte.accept}
                      onChange={(e) => { setFichier(e.target.files?.[0] ?? null); setErreur(''); }} />
                    <span className="settings-hint">
                      {accepte.aide}{contenu?.url && c.url === contenu.url && !fichier ? ' Un contenu est déjà enregistré : choisissez un fichier pour le remplacer.' : ''}
                    </span>
                  </div>
                )}
                {!fichier && !estUrlFirebaseStorage(c.url) && (
                  <div className="settings-field settings-field--full">
                    <label className="settings-label" htmlFor="ec-url">{accepte ? 'Ou adresse web' : 'Adresse web *'}</label>
                    <input id="ec-url" type="url" className="admin-input" placeholder="https://" value={c.url} onChange={(e) => maj({ url: e.target.value })} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        <div className="admin-modal-footer">
          {progression !== null && envoi && <span role="status">Envoi du fichier : {progression} %</span>}
          <button type="button" className="admin-btn admin-btn-outline" onClick={onFermer} disabled={envoi}>Annuler</button>
          <button type="button" className="admin-btn admin-btn-outline" onClick={() => enregistrer('brouillon')} disabled={envoi}>
            {contenu?.etat === 'publie' ? 'Retirer du site' : 'Garder en brouillon'}
          </button>
          <button type="button" className="admin-btn admin-btn-primary" onClick={() => enregistrer('publie')} disabled={envoi}>
            {contenu?.etat === 'publie' ? 'Enregistrer' : 'Publier'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EspaceContenuForm;
