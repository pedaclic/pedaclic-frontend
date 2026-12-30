// ============================================================
// PedaClic — Phase 80 : Niveaux et espaces (liste)
// Route admin : /admin/niveaux
// ------------------------------------------------------------
//   • Niveaux scolaires  → classes, disciplines, cours (settings/niveaux)
//   • Espaces thématiques → rubriques et contenus (collection espaces)
// « Formation libre » reste un niveau dans la base (ses disciplines et
// ses cours ne bougent pas) mais s'affiche avec les espaces.
// ============================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import type { Niveau } from '../../types';
import { getClassesByNiveau } from '../../types';
import { NIVEAUX_ORDONNES, niveauVersSlug, type NiveauxContenuMap } from '../../types/niveauxContenu.types';
import { ETATS_ESPACE, type Espace } from '../../types/espaces.types';
import {
  filtrerCoursNiveau, getDisciplinesDuNiveau, getNiveauxContenu, getTousCoursPublies, saveNiveauxContenu,
} from '../../services/niveauxService';
import { getContenus, getTousEspaces, majEspace } from '../../services/espacesService';
import '../../styles/Espaces.css';

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 && !mot.endsWith('s') ? 's' : ''}`;

/** Ligne du second tableau : un espace, ou le niveau « Formation libre » */
type LigneEspace = { ordre: number; espace: Espace | null };

const NiveauxEspacesAdmin: React.FC = () => {
  const { currentUser } = useAuth();
  const { toast } = useToast();
  const [contenu, setContenu] = useState<NiveauxContenuMap | null>(null);
  const [espaces, setEspaces] = useState<Espace[]>([]);
  /** Décomptes par niveau ou par espace ; absent = en cours ou illisible */
  const [comptes, setComptes] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const charger = useCallback(async () => {
    try {
      const [c, e] = await Promise.all([getNiveauxContenu(), getTousEspaces()]);
      setContenu(c); setEspaces(e); setErreur('');
      // Décomptes : non bloquants, la page s'affiche sans les attendre
      const noter = (cle: string, texte: string) => setComptes((p) => ({ ...p, [cle]: texte }));
      getTousCoursPublies(true).then((cours) => NIVEAUX_ORDONNES.forEach(async (n) => {
        try {
          const nbDisc = (await getDisciplinesDuNiveau(n)).length;
          const nbCours = filtrerCoursNiveau(cours, n).length;
          noter(n, nbDisc + nbCours === 0 ? 'Aucun contenu' : `${pluriel(nbDisc, 'discipline')}, ${pluriel(nbCours, 'cours')}`);
        } catch { noter(n, 'Décompte indisponible'); }
      })).catch(() => NIVEAUX_ORDONNES.forEach((n) => noter(n, 'Décompte indisponible')));
      e.forEach((x) => getContenus(x.id, true)
        .then((l) => {
          const publies = l.filter((k) => k.etat === 'publie').length;
          noter(`e:${x.id}`, l.length === 0 ? 'Aucun contenu' : `${pluriel(l.length, 'contenu')}, dont ${pluriel(publies, 'publié')}`);
        })
        .catch(() => noter(`e:${x.id}`, 'Décompte indisponible')));
    } catch (err) {
      console.error('[NiveauxEspacesAdmin]', err);
      setErreur('Impossible de charger les niveaux et les espaces. Vérifiez votre connexion.');
    }
  }, []);
  useEffect(() => { charger(); }, [charger]);

  /** Exécute une modification, recharge, et signale un échec */
  const agir = async (action: () => Promise<void>, message: string) => {
    setEnCours(true);
    try { await action(); await charger(); toast.success(message); }
    catch (err) { console.error('[NiveauxEspacesAdmin]', err); toast.error("La modification n'a pas été enregistrée. Réessayez."); }
    finally { setEnCours(false); }
  };

  if (erreur) return <div className="admin-alert admin-alert--error" role="alert">{erreur}</div>;
  if (!contenu) return <div className="admin-loading"><div className="admin-spinner" /><p>Chargement…</p></div>;

  const scolaires = NIVEAUX_ORDONNES.filter((n) => n !== 'formation_libre')
    .sort((a, b) => contenu[a].ordre - contenu[b].ordre);
  const lignes: LigneEspace[] = [
    ...espaces.map((espace) => ({ ordre: espace.ordre, espace })),
    { ordre: contenu.formation_libre.ordre, espace: null },
  ].sort((a, b) => a.ordre - b.ordre);

  const enregistrerNiveaux = (map: NiveauxContenuMap) => saveNiveauxContenu(map, currentUser?.uid);

  const basculerNiveau = (n: Niveau) => {
    if (contenu[n].actif && n !== 'formation_libre' && scolaires.filter((x) => contenu[x].actif).length === 1) {
      toast.error("Au moins un niveau scolaire doit rester visible sur l'accueil.");
      return;
    }
    const actif = !contenu[n].actif;
    agir(() => enregistrerNiveaux({ ...contenu, [n]: { ...contenu[n], actif } }),
      `« ${contenu[n].titre} » est ${actif ? 'visible' : 'masqué'}.`);
  };

  const deplacerNiveau = (i: number, sens: -1 | 1) => {
    const ordre = [...scolaires];
    [ordre[i], ordre[i + sens]] = [ordre[i + sens], ordre[i]];
    const map = { ...contenu };
    ordre.forEach((n, k) => { map[n] = { ...map[n], ordre: k + 1 }; });
    agir(() => enregistrerNiveaux(map), 'Ordre enregistré.');
  };

  const deplacerLigne = (i: number, sens: -1 | 1) => {
    const ordre = [...lignes];
    [ordre[i], ordre[i + sens]] = [ordre[i + sens], ordre[i]];
    agir(async () => {
      for (let k = 0; k < ordre.length; k++) {
        const { espace } = ordre[k];
        if (espace) { if (espace.ordre !== k + 1) await majEspace(espace.id, { ordre: k + 1 }); }
        else if (contenu.formation_libre.ordre !== k + 1) {
          await enregistrerNiveaux({ ...contenu, formation_libre: { ...contenu.formation_libre, ordre: k + 1 } });
        }
      }
    }, 'Ordre enregistré.');
  };

  /** Deux flèches : monter, descendre */
  const fleches = (nom: string, i: number, total: number, deplacer: (i: number, s: -1 | 1) => void) => (
    <div className="espaces-actions">
      <button type="button" className="admin-btn admin-btn-outline admin-btn-sm" aria-label={`Monter ${nom}`}
        disabled={enCours || i === 0} onClick={() => deplacer(i, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
      <button type="button" className="admin-btn admin-btn-outline admin-btn-sm" aria-label={`Descendre ${nom}`}
        disabled={enCours || i === total - 1} onClick={() => deplacer(i, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
    </div>
  );

  const ligneNiveau = (n: Niveau, detail: React.ReactNode, ordre: React.ReactNode) => (
    <tr key={n}>
      <th scope="row">{contenu[n].titre}</th>
      <td>{detail}</td>
      <td>{comptes[n] ?? '…'}</td>
      <td><span className={`espace-etat espace-etat--${contenu[n].actif ? 'visible' : 'masque'}`}>{contenu[n].actif ? 'Visible' : 'Masqué'}</span></td>
      <td>{ordre}</td>
      <td><div className="espaces-actions">
        <Link className="admin-btn admin-btn-outline admin-btn-sm" to={`/admin/niveaux/${niveauVersSlug(n)}`}>Modifier</Link>
        <button type="button" className="admin-btn admin-btn-outline admin-btn-sm" disabled={enCours} onClick={() => basculerNiveau(n)}>
          {contenu[n].actif ? 'Masquer' : 'Afficher'}
        </button>
      </div></td>
    </tr>
  );

  /** Action rapide selon l'état : un espace archivé se restaure depuis sa fiche */
  const basculerEspace = (e: Espace) => agir(
    () => majEspace(e.id, { etat: e.etat === 'visible' ? 'masque' : 'visible' }),
    `« ${e.nom} » est ${e.etat === 'visible' ? 'masqué' : 'visible'}.`,
  );

  return (
    <div className="espaces-admin">
      <div className="admin-page-header">
        <div className="admin-page-header__info">
          <h1 className="admin-page-header__title">Niveaux et espaces</h1>
          <p className="admin-page-header__subtitle">Ce que les visiteurs voient à l'accueil, dans l'ordre d'affichage</p>
        </div>
        <div className="admin-page-header__actions">
          <Link className="admin-btn admin-btn-primary" to="/admin/espaces/nouveau">Ajouter</Link>
        </div>
      </div>

      {/* ===== NIVEAUX SCOLAIRES ===== */}
      <section aria-labelledby="titre-niveaux">
        <h2 id="titre-niveaux">Niveaux scolaires</h2>
        <p className="espaces-admin__aide">Organisés en classes, et en séries au lycée.</p>
        <div className="espaces-table"><table>
          <thead><tr><th scope="col">Niveau</th><th scope="col">Classes</th><th scope="col">Contenus liés</th><th scope="col">État</th><th scope="col">Ordre</th><th scope="col">Actions</th></tr></thead>
          <tbody>
            {scolaires.map((n, i) => ligneNiveau(
              n,
              getClassesByNiveau(n).map((c) => c.label).join(', '),
              fleches(contenu[n].titre, i, scolaires.length, deplacerNiveau),
            ))}
          </tbody>
        </table></div>
      </section>

      {/* ===== ESPACES THÉMATIQUES ===== */}
      <section aria-labelledby="titre-espaces">
        <h2 id="titre-espaces">Espaces thématiques</h2>
        <p className="espaces-admin__aide">Organisés en rubriques, sans classe ni programme.</p>
        <div className="espaces-table"><table>
          <thead><tr><th scope="col">Espace</th><th scope="col">Rubriques</th><th scope="col">Contenus liés</th><th scope="col">État</th><th scope="col">Ordre</th><th scope="col">Actions</th></tr></thead>
          <tbody>
            {lignes.map(({ espace: e }, i) => {
              const nom = e ? e.nom : contenu.formation_libre.titre;
              const ordre = fleches(nom, i, lignes.length, deplacerLigne);
              if (!e) {
                return ligneNiveau('formation_libre', getClassesByNiveau('formation_libre').map((c) => c.label).join(', '), ordre);
              }
              return (
                <tr key={e.id}>
                  <th scope="row">{e.nom}</th>
                  <td>{e.rubriques.map((r) => r.nom).join(', ') || 'Aucune rubrique'}</td>
                  <td>{comptes[`e:${e.id}`] ?? '…'}</td>
                  <td><span className={`espace-etat espace-etat--${e.etat}`}>{ETATS_ESPACE[e.etat]}</span></td>
                  <td>{ordre}</td>
                  <td><div className="espaces-actions">
                    <Link className="admin-btn admin-btn-outline admin-btn-sm" to={`/admin/espaces/${e.id}`}>Modifier</Link>
                    {e.etat !== 'archive' && (
                      <button type="button" className="admin-btn admin-btn-outline admin-btn-sm" disabled={enCours} onClick={() => basculerEspace(e)}>
                        {e.etat === 'visible' ? 'Masquer' : 'Publier'}
                      </button>
                    )}
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </section>
    </div>
  );
};

export default NiveauxEspacesAdmin;
