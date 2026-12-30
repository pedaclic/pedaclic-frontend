// ============================================================
// PedaClic — Phase 80 : créer ou modifier un espace thématique
// Routes admin : /admin/espaces/nouveau   /admin/espaces/:espaceId
// ============================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useToast } from '../../contexts/ToastContext';
import {
  ETATS_ESPACE, SUPPORTS, TOUS_SUPPORTS, nomVersId, type ContenuEspace, type Espace, type EtatEspace,
} from '../../types/espaces.types';
import {
  creerEspace, deplacerContenus, enregistrerContenu, getContenus, getEspace, getTousEspaces, majEspace,
  nouvelIdRubrique, supprimerContenu, supprimerEspaceVide,
} from '../../services/espacesService';
import { deleteFileByURL } from '../../services/StorageService';
import { estUrlFirebaseStorage } from '../../utils/fichierProtege';
import EspaceContenuForm from './EspaceContenuForm';
import '../../styles/Espaces.css';

const VIDE: Espace = {
  id: '', nom: '', sousTitre: '', introduction: '', ctaLabel: 'Découvrir',
  rubriques: [{ id: 'r1', nom: '' }], supports: TOUS_SUPPORTS, etat: 'brouillon', ordre: 99,
};

const EspaceFiche: React.FC = () => {
  const { espaceId } = useParams<{ espaceId: string }>();
  const nouveau = !espaceId;
  const navigate = useNavigate();
  const confirmer = useConfirm();
  const { toast } = useToast();

  const [espace, setEspace] = useState<Espace>(VIDE);
  const [original, setOriginal] = useState<Espace>(VIDE);
  const [contenus, setContenus] = useState<ContenuEspace[]>([]);
  const [etatPage, setEtatPage] = useState<'chargement' | 'pret' | 'absent' | 'erreur'>(nouveau ? 'pret' : 'chargement');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  /** Contenu ouvert dans la fenêtre : null = nouveau, undefined = fermée */
  const [ouvert, setOuvert] = useState<ContenuEspace | null | undefined>(undefined);
  /** Fenêtre de suppression d'un espace non vide */
  const [suppression, setSuppression] = useState(false);
  const [sort, setSort] = useState<'archiver' | 'deplacer'>('archiver');
  const [autres, setAutres] = useState<Espace[]>([]);
  const [destination, setDestination] = useState('');

  const charger = useCallback(async () => {
    if (!espaceId) { setEspace(VIDE); setOriginal(VIDE); setContenus([]); setEtatPage('pret'); return; }
    try {
      const e = await getEspace(espaceId);
      if (!e) { setEtatPage('absent'); return; }
      setContenus(await getContenus(espaceId, true));
      setEspace(e); setOriginal(e); setEtatPage('pret');
    } catch (err) { console.error('[EspaceFiche]', err); setEtatPage('erreur'); }
  }, [espaceId]);
  useEffect(() => { charger(); }, [charger]);

  const modifie = JSON.stringify(espace) !== JSON.stringify(original);
  const maj = (champs: Partial<Espace>) => { setEspace((p) => ({ ...p, ...champs })); setErreur(''); };
  const nbDans = (rubriqueId: string) => contenus.filter((c) => c.rubriqueId === rubriqueId).length;

  /** Exécute une action et signale son échec ; renvoie true si elle a réussi */
  const agir = async (action: () => Promise<void>): Promise<boolean> => {
    setEnCours(true);
    try { await action(); return true; }
    catch (err) {
      console.error('[EspaceFiche]', err);
      const code = (err as { code?: string })?.code;
      toast.error(!code && err instanceof Error ? err.message : "La modification n'a pas été enregistrée. Réessayez.");
      return false;
    } finally { setEnCours(false); }
  };

  const enregistrer = async () => {
    const net = (t: string) => t.trim().replace(/\s+/g, ' '); // sans espaces en double
    const nom = net(espace.nom);
    const rubriques = espace.rubriques.map((r) => ({ ...r, nom: net(r.nom) }));
    if (!nom || !nomVersId(nom)) return setErreur("Le nom de l'espace est obligatoire.");
    // Une rubrique vidée de son nom mais contenant des documents ne disparaît pas en silence
    if (rubriques.some((r) => !r.nom && nbDans(r.id) > 0)) return setErreur('Une rubrique qui contient des documents doit garder un nom.');
    const remplies = rubriques.filter((r) => r.nom);
    if (remplies.length === 0) return setErreur('Ajoutez au moins une rubrique.');
    if (new Set(remplies.map((r) => r.nom.toLowerCase())).size < remplies.length) return setErreur('Deux rubriques portent le même nom.');

    if (espace.supports.length === 0) return setErreur('Choisissez au moins un support.');

    const propre: Espace = {
      ...espace, nom, rubriques: remplies,
      sousTitre: espace.sousTitre.trim(), introduction: espace.introduction.trim(), ctaLabel: espace.ctaLabel.trim() || 'Découvrir',
    };
    const ok = await agir(async () => {
      if (nouveau) await creerEspace({ ...propre, id: nomVersId(nom) });
      else {
        const { id, etat: _etat, ordre: _ordre, ...champs } = propre; // état et ordre : réglés ailleurs
        await majEspace(id, champs);
      }
    });
    if (!ok) return;
    if (nouveau) { toast.success('Brouillon créé. Complétez la carte de l\'accueil et ajoutez vos contenus.'); navigate(`/admin/espaces/${nomVersId(nom)}`, { replace: true }); }
    else { setEspace(propre); setOriginal(propre); toast.success('Espace enregistré.'); }
  };

  const changerEtat = async (etat: EtatEspace, message: string) => {
    if (await agir(() => majEspace(espace.id, { etat }))) {
      setEspace((p) => ({ ...p, etat })); setOriginal((p) => ({ ...p, etat })); setSuppression(false);
      toast.success(message);
    }
  };

  /** Publier l'espace ; prévient s'il s'ouvrirait vide */
  const publierEspace = async () => {
    if (!contenus.some((c) => c.etat === 'publie') && !(await confirmer({
      title: 'Publier un espace vide ?',
      message: "Aucun contenu n'est publié : les visiteurs verront une page vide. Publiez d'abord un contenu dans la liste « Contenus ».",
      confirmLabel: "Publier l'espace quand même",
    }))) return;
    await changerEtat('visible', "Espace publié : il est visible à l'accueil.");
  };

  /** Publie depuis la liste ; un contenu incomplet s'ouvre pour être complété */
  const publierContenu = async (c: ContenuEspace) => {
    if (!c.source.trim() || !(c.support === 'texte' ? c.texteHtml : c.url).trim()) {
      toast.error("Indiquez la source et ajoutez le contenu avant de publier.");
      setOuvert(c);
      return;
    }
    if (await agir(() => enregistrerContenu(espace.id, { ...c, etat: 'publie' }))) { toast.success('Contenu publié.'); await charger(); }
  };

  const effacerContenu = async (c: ContenuEspace) => {
    if (!(await confirmer({ title: 'Supprimer ce contenu ?', message: `« ${c.titre} » sera supprimé définitivement, avec son fichier.`, confirmLabel: 'Supprimer', variant: 'danger' }))) return;
    if (await agir(() => supprimerContenu(espace.id, c.id))) {
      if (estUrlFirebaseStorage(c.url)) await deleteFileByURL(c.url);
      await charger();
    }
  };

  const demanderSuppression = async () => {
    if (contenus.length === 0) {
      if (await confirmer({ title: "Supprimer l'espace ?", message: `« ${original.nom} » est vide. Il sera supprimé définitivement.`, confirmLabel: 'Supprimer', variant: 'danger' })
        && await agir(() => supprimerEspaceVide(espace.id))) { toast.success('Espace supprimé.'); navigate('/admin/niveaux'); }
      return;
    }
    if (await agir(async () => { setAutres((await getTousEspaces()).filter((e) => e.id !== espace.id && e.etat !== 'archive')); })) {
      setSort('archiver'); setDestination(''); setSuppression(true);
    }
  };

  const validerSuppression = async () => {
    if (sort === 'archiver') return changerEtat('archive', 'Espace archivé. Ses contenus sont conservés.');
    const vers = autres.find((e) => e.id === destination);
    if (!vers) return;
    const ok = await agir(async () => { await deplacerContenus(original, vers); await supprimerEspaceVide(espace.id); });
    if (ok) { toast.success(`Contenus déplacés vers « ${vers.nom} », espace supprimé.`); navigate('/admin/niveaux'); }
    else { setSuppression(false); await charger(); }
  };

  const retour = <Link to="/admin/niveaux" className="admin-btn admin-btn-outline admin-btn-sm">← Niveaux et espaces</Link>;
  if (etatPage === 'chargement') return <div className="admin-loading"><div className="admin-spinner" /><p>Chargement…</p></div>;
  if (etatPage !== 'pret') {
    return <div>{retour}<div className="admin-alert admin-alert--error" role="alert" style={{ marginTop: 16 }}>
      {etatPage === 'absent' ? "Cet espace n'existe pas." : "Impossible de charger l'espace. Vérifiez votre connexion."}</div></div>;
  }

  /** Échange une rubrique avec sa voisine : c'est l'ordre affiché sur la page */
  const deplacerRubrique = (i: number, sens: -1 | 1) => {
    const rubriques = [...espace.rubriques];
    [rubriques[i], rubriques[i + sens]] = [rubriques[i + sens], rubriques[i]];
    maj({ rubriques });
  };

  // ----- Champs communs à la création et à la modification -----
  const listeRubriques = (
    <>
      {espace.rubriques.map((r, i) => {
        const nb = nbDans(r.id);
        const nom = r.nom || `n° ${i + 1}`;
        return (
          <div key={r.id} className="espace-rubrique-ligne">
            <input className="admin-input" maxLength={60} aria-label={`Rubrique ${i + 1}`} placeholder="Nom de la rubrique" value={r.nom}
              onChange={(e) => maj({ rubriques: espace.rubriques.map((x) => (x.id === r.id ? { ...x, nom: e.target.value } : x)) })} />
            {!nouveau && (
              <>
                <span>{nb} contenu{nb > 1 ? 's' : ''}</span>
                <button type="button" className="admin-btn admin-btn-outline" aria-label={`Monter la rubrique ${nom}`}
                  disabled={i === 0} onClick={() => deplacerRubrique(i, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
                <button type="button" className="admin-btn admin-btn-outline" aria-label={`Descendre la rubrique ${nom}`}
                  disabled={i === espace.rubriques.length - 1} onClick={() => deplacerRubrique(i, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
              </>
            )}
            <button type="button" className="admin-btn admin-btn-outline" disabled={nb > 0 || espace.rubriques.length === 1}
              aria-label={`Retirer la rubrique ${nom}`}
              onClick={() => maj({ rubriques: espace.rubriques.filter((x) => x.id !== r.id) })}>Retirer</button>
          </div>
        );
      })}
      <button type="button" className="admin-btn admin-btn-outline" onClick={() => maj({ rubriques: [...espace.rubriques, { id: nouvelIdRubrique(), nom: '' }] })}>
        Ajouter une rubrique
      </button>
    </>
  );

  const choixSupports = (
    <div className="espace-supports">
      {TOUS_SUPPORTS.map((s) => (
        <label key={s}>
          <input type="checkbox" checked={espace.supports.includes(s)}
            onChange={(e) => maj({ supports: TOUS_SUPPORTS.filter((x) => (x === s ? e.target.checked : espace.supports.includes(x))) })} />
          {SUPPORTS[s]}
        </label>
      ))}
    </div>
  );

  // ===== CRÉATION : même écran que la maquette =====
  if (nouveau) {
    return (
      <form className="espace-creation" noValidate onSubmit={(e) => { e.preventDefault(); enregistrer(); }}>
        <header>
          <Link to="/admin/niveaux">Retour aux niveaux et espaces</Link>
          <h1>Ajouter un niveau ou un espace</h1>
        </header>

        <fieldset>
          <legend>Que voulez-vous créer ?</legend>
          <div className="espace-genres">
            <label className="espace-choix">
              <input type="radio" name="genre" checked readOnly />
              <span><strong>Un espace thématique</strong><br />Des rubriques et des documents, sans classe. Exemple : Législation scolaire.</span>
            </label>
            {/* Désactivé tant que la liste des classes n'est pas unique dans tout le site */}
            <label className="espace-choix espace-choix--ferme">
              <input type="radio" name="genre" disabled />
              <span><strong>Un niveau scolaire</strong><br />Pas encore disponible.</span>
            </label>
          </div>
        </fieldset>

        <div>
          <label className="espace-creation__titre" htmlFor="es-nom">Nom de l'espace</label>
          <input id="es-nom" className="admin-input" maxLength={60} placeholder="Ex. : Législation scolaire" value={espace.nom} onChange={(e) => maj({ nom: e.target.value })} />
          <p className="espace-creation__aide">
            {nomVersId(espace.nom)
              ? `Adresse de la page : pedaclic.sn/espaces/${nomVersId(espace.nom)}. Elle ne changera plus, même si vous modifiez le nom.`
              : "L'adresse de la page sera créée à partir de ce nom."}
          </p>
        </div>

        <div>
          <label className="espace-creation__titre" htmlFor="es-intro">Introduction</label>
          <textarea id="es-intro" className="admin-input admin-textarea" rows={2} maxLength={400} placeholder="Une ou deux phrases affichées en haut de la page"
            value={espace.introduction} onChange={(e) => maj({ introduction: e.target.value })} />
        </div>

        <fieldset><legend>Rubriques</legend>{listeRubriques}</fieldset>
        <fieldset><legend>Supports acceptés</legend>{choixSupports}</fieldset>

        <div>
          <strong className="espace-creation__titre">Qui peut le consulter ?</strong>
          <p className="espace-creation__aide">Tout le monde, sans compte, une fois l'espace publié.</p>
        </div>

        {erreur && <div className="admin-alert admin-alert--error" role="alert">{erreur}</div>}
        <footer>
          <button type="submit" className="admin-btn admin-btn-primary" disabled={enCours}>Créer le brouillon</button>
          <Link to="/admin/niveaux">Annuler</Link>
          <span>Personne ne le verra avant que vous le publiiez.</span>
        </footer>
      </form>
    );
  }

  return (
    <div className="espaces-admin">
      {retour}
      <div className="admin-page-header" style={{ marginTop: 12 }}>
        <div className="admin-page-header__info">
          <h1 className="admin-page-header__title">{original.nom}</h1>
          <p className="admin-page-header__subtitle">
            <span className={`espace-etat espace-etat--${espace.etat}`}>{ETATS_ESPACE[espace.etat]}</span>
          </p>
        </div>
        <div className="admin-page-header__actions">
          <Link className="admin-btn admin-btn-outline" to={`/espaces/${espace.id}`} target="_blank">Aperçu de la page</Link>
          {espace.etat !== 'visible' && (
            <button type="button" className="admin-btn admin-btn-outline" disabled={enCours || modifie}
              onClick={() => (espace.etat === 'archive' ? changerEtat('masque', 'Espace restauré, encore masqué.') : publierEspace())}>
              {espace.etat === 'archive' ? "Restaurer l'espace" : "Publier l'espace"}
            </button>
          )}
          {espace.etat === 'visible' && <button type="button" className="admin-btn admin-btn-outline" disabled={enCours || modifie} onClick={() => changerEtat('masque', 'Espace masqué.')}>Masquer l'espace</button>}
          <button type="button" className="admin-btn admin-btn-primary" disabled={enCours || !modifie} onClick={enregistrer}>
            Enregistrer
          </button>
        </div>
      </div>
      {erreur && <div className="admin-alert admin-alert--error" role="alert">{erreur}</div>}
      {modifie && <div className="settings-unsaved-banner">Vous avez des modifications non enregistrées.</div>}

      {/* ===== PRÉSENTATION ===== */}
      <section className="settings-section">
        <h2>Présentation</h2>
        <div className="settings-grid">
          <div className="settings-field">
            <label className="settings-label" htmlFor="es-nom">Nom *</label>
            <input id="es-nom" className="admin-input" maxLength={60} value={espace.nom} onChange={(e) => maj({ nom: e.target.value })} />
            <span className="settings-hint">
              Adresse : /espaces/{espace.id}. Elle ne change pas avec le nom.
            </span>
          </div>
          <div className="settings-field">
            <label className="settings-label" htmlFor="es-sous">Ligne sous le nom</label>
            <input id="es-sous" className="admin-input" maxLength={90} value={espace.sousTitre} onChange={(e) => maj({ sousTitre: e.target.value })} />
            <span className="settings-hint">Affichée sur la carte de l'accueil</span>
          </div>
          <div className="settings-field">
            <label className="settings-label" htmlFor="es-cta">Libellé du lien</label>
            <input id="es-cta" className="admin-input" maxLength={30} value={espace.ctaLabel} onChange={(e) => maj({ ctaLabel: e.target.value })} />
            <span className="settings-hint">Ex. : Consulter les textes</span>
          </div>
          <div className="settings-field settings-field--full">
            <label className="settings-label" htmlFor="es-intro">Introduction</label>
            <textarea id="es-intro" className="admin-input admin-textarea" maxLength={400} value={espace.introduction} onChange={(e) => maj({ introduction: e.target.value })} />
          </div>
        </div>
      </section>

      {/* ===== RUBRIQUES ===== */}
      <section className="settings-section">
        <h2>Rubriques</h2>
        <p className="espaces-admin__aide">Une rubrique qui contient des documents peut être renommée, mais pas retirée.</p>
        {listeRubriques}
      </section>

      {/* ===== SUPPORTS ===== */}
      <section className="settings-section">
        <h2>Supports acceptés</h2>
        <p className="espaces-admin__aide">Proposés à l'ajout d'un contenu. Les contenus déjà enregistrés ne changent pas.</p>
        {choixSupports}
      </section>

      <>
          {/* ===== CONTENUS ===== */}
          <section>
            <div className="admin-page-header">
              <h2>Contenus</h2>
              <button type="button" className="admin-btn admin-btn-primary" disabled={modifie || enCours} onClick={() => setOuvert(null)}>Ajouter un contenu</button>
            </div>
            {modifie && <p className="espaces-admin__aide">Enregistrez d'abord vos modifications pour ajouter ou modifier un contenu.</p>}
            {contenus.length === 0 ? <p className="espaces-admin__aide">Aucun contenu pour l'instant.</p> : (
              <div className="espaces-table"><table>
                <thead><tr><th scope="col">Titre</th><th scope="col">Rubrique</th><th scope="col">Support</th><th scope="col">État</th><th scope="col">Actions</th></tr></thead>
                <tbody>{contenus.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">{c.titre}<small>{[c.reference, c.source || 'Source à renseigner'].filter(Boolean).join(' · ')}</small></th>
                    <td>{original.rubriques.find((r) => r.id === c.rubriqueId)?.nom ?? 'Sans rubrique'}</td>
                    <td>{SUPPORTS[c.support]}</td>
                    <td><span className={`espace-etat espace-etat--${c.etat}`}>{c.etat === 'publie' ? 'Publié' : 'Brouillon'}</span></td>
                    <td><div className="espaces-actions">
                      {c.etat === 'brouillon' && (
                        <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" disabled={modifie || enCours}
                          aria-label={`Publier le contenu ${c.titre}`} onClick={() => publierContenu(c)}>Publier</button>
                      )}
                      <button type="button" className="admin-btn admin-btn-outline admin-btn-sm" disabled={modifie || enCours} onClick={() => setOuvert(c)}>Modifier</button>
                      <button type="button" className="admin-btn admin-btn-danger-outline admin-btn-sm" disabled={enCours} onClick={() => effacerContenu(c)}>Supprimer</button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>

          {/* ===== RETIRER L'ESPACE ===== */}
          <section className="espace-retrait">
            <p><strong>Retirer cet espace</strong><br />Archiver conserve tout et reste réversible. Supprimer un espace qui contient des documents demande de décider de leur sort.</p>
            {espace.etat !== 'archive' && <button type="button" className="admin-btn admin-btn-outline" disabled={enCours || modifie} onClick={() => changerEtat('archive', 'Espace archivé. Ses contenus sont conservés.')}>Archiver</button>}
            <button type="button" className="admin-btn admin-btn-danger-outline" disabled={enCours || modifie} onClick={demanderSuppression}>Supprimer</button>
          </section>
      </>

      {ouvert !== undefined && (
        <EspaceContenuForm espace={original} contenu={ouvert}
          ordreSuivant={contenus.reduce((m, c) => Math.max(m, c.ordre), 0) + 1}
          onFermer={() => setOuvert(undefined)}
          onEnregistre={(etat) => {
            setOuvert(undefined); charger();
            toast.success(etat === 'publie' ? 'Contenu publié.' : "Contenu gardé en brouillon : il n'apparaît pas sur la page.");
          }} />
      )}

      {suppression && (
        <div className="admin-modal-overlay">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="titre-suppression">
            <div className="admin-modal-header"><h3 id="titre-suppression">« {original.nom} » n'est pas vide</h3></div>
            <div className="admin-modal-body">
              <p>Cet espace contient {contenus.length} contenu{contenus.length > 1 ? 's' : ''}. Que faut-il en faire ?</p>
              <label className="espace-choix">
                <input type="radio" name="sort" checked={sort === 'archiver'} onChange={() => setSort('archiver')} />
                <span><strong>Archiver l'espace</strong> (conseillé)<br />Il disparaît du site. Rien n'est effacé.</span>
              </label>
              <label className="espace-choix">
                <input type="radio" name="sort" checked={sort === 'deplacer'} disabled={autres.length === 0} onChange={() => setSort('deplacer')} />
                <span><strong>Déplacer les contenus, puis supprimer l'espace</strong><br />
                  {autres.length === 0 ? "Il faut d'abord un autre espace pour les recevoir." : 'Leurs rubriques sont créées si elles manquent. Leur adresse change.'}</span>
              </label>
              {sort === 'deplacer' && (
                <select className="admin-input" aria-label="Déplacer vers" value={destination} onChange={(e) => setDestination(e.target.value)}>
                  <option value="">Choisir un espace</option>
                  {autres.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
                </select>
              )}
            </div>
            <div className="admin-modal-footer">
              <button type="button" className="admin-btn admin-btn-outline" disabled={enCours} onClick={() => setSuppression(false)}>Annuler</button>
              <button type="button" className={`admin-btn ${sort === 'archiver' ? 'admin-btn-primary' : 'admin-btn-danger'}`}
                disabled={enCours || (sort === 'deplacer' && !destination)} onClick={validerSuppression}>
                {sort === 'archiver' ? "Archiver l'espace" : 'Déplacer et supprimer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EspaceFiche;
