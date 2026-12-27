// ============================================================
// PedaClic — Phase 72 : comptes à rattacher (onglet « Élèves inscrits »)
// ------------------------------------------------------------
// Un élève importé qui rejoint la classe avec son compte y figure deux fois :
// sa fiche (avec les notes) et son compte. Le professeur confirme ici que
// c'est la même personne. Rien n'est jamais relié automatiquement.
// ============================================================
import React, { useState } from 'react';
import {
  apercuRattachement, detacherCompte, rattacherCompte, refuserRattachement, type ContenuFiche,
} from '../../services/rattachementService';
import { estFiche, proposerRattachements, type InscriptionR, type Priorite } from '../../utils/rattachement';
import { STATUT_ABSENCE_LABELS, type StatutAbsenceDevoir } from '../../types/feuillesNotes.types';
import { useConfirm } from '../../contexts/ConfirmContext';
import '../../styles/ImportSheets.css';

interface Props {
  groupeId: string;
  profId: string;
  inscrits: InscriptionR[];
  /** Opération en cours : la fenêtre ne doit pas se fermer */
  onOccupe: (enCours: boolean) => void;
  /** La classe a changé : relire la liste */
  onModifie: () => Promise<void>;
}

const texteErreur = (e: unknown) => (e instanceof Error ? e.message : 'Une erreur est survenue.');
const valeur = (v: string) => STATUT_ABSENCE_LABELS[v as StatutAbsenceDevoir] ?? v.replace('.', ',');

const RattachementComptes: React.FC<Props> = ({ groupeId, profId, inscrits, onOccupe, onModifie }) => {
  const confirmDlg = useConfirm();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  /** Couple en attente de confirmation */
  const [couple, setCouple] = useState<{ fiche: InscriptionR; compte: InscriptionR; contenu: ContenuFiche } | null>(null);
  const [priorite, setPriorite] = useState<Priorite>('fiche');
  // Rattachement manuel, quand les noms ne se ressemblent pas
  const [ficheId, setFicheId] = useState('');
  const [compteId, setCompteId] = useState('');

  const propositions = proposerRattachements(inscrits);
  const fiches = inscrits.filter((i) => estFiche(i) && i.statut !== 'retire');
  const libres = inscrits.filter((i) => !estFiche(i) && i.statut === 'actif' && !i.rattacheLe);
  const rattaches = inscrits.filter((i) => i.rattacheLe);

  /** Exécute une action : progression, erreur affichée, fenêtre verrouillée */
  const lancer = async (message: string, action: () => Promise<string | null>) => {
    setErreur(null);
    setInfo(null);
    setOccupe(message);
    onOccupe(true);
    try {
      setInfo(await action());
    } catch (e) {
      setErreur(`${texteErreur(e)} Vous pouvez relancer : rien ne sera doublé.`);
    } finally {
      setOccupe(null);
      onOccupe(false);
    }
  };

  const verifier = (fiche: InscriptionR, compte: InscriptionR) => lancer('Lecture de la fiche…', async () => {
    const contenu = await apercuRattachement(groupeId, profId, fiche, compte);
    setPriorite('fiche');
    setCouple({ fiche, compte, contenu });
    return null;
  });

  const confirmer = () => couple && lancer('Rattachement…', async () => {
    await rattacherCompte(groupeId, profId, couple.fiche, couple.compte, priorite);
    setCouple(null);
    setFicheId('');
    setCompteId('');
    await onModifie();
    return `${couple.fiche.eleveNom} est relié(e) au compte ${couple.compte.eleveEmail || couple.compte.eleveNom}.`;
  });

  const refuser = (fiche: InscriptionR, compte: InscriptionR) => lancer('Enregistrement…', async () => {
    await refuserRattachement(compte, fiche);
    await onModifie();
    return null;
  });

  const detacher = async (compte: InscriptionR) => {
    const ok = await confirmDlg({
      title: 'Détacher ce compte ?',
      message: `Les notes, absences et observations de ${compte.eleveNom} dans cette classe repartiront sur une fiche sans compte. ` +
        `Le compte ${compte.eleveEmail || ''} restera dans la classe, sans ces données.`,
      confirmLabel: 'Détacher', variant: 'warning',
    });
    if (!ok) return;
    await lancer('Détachement…', async () => {
      await detacherCompte(groupeId, profId, compte);
      await onModifie();
      return `Compte détaché. ${compte.eleveNom} a de nouveau une fiche sans compte.`;
    });
  };

  if (!propositions.length && !(fiches.length && libres.length) && !rattaches.length && !info && !erreur) return null;

  return (
    <section className="imp rat" aria-label="Rattachement des comptes">
      {erreur && <p className="imp-message imp-message--erreur" role="alert">{erreur}</p>}
      {info && <p className="imp-message imp-message--succes" role="status">{info}</p>}
      {occupe && <p className="imp-message" role="status"><span className="idm-spinner idm-spinner--sm" aria-hidden="true" /> {occupe}</p>}

      {/* ─── Confirmation : ce qui sera relié, et à qui ─── */}
      {couple ? (
        <div className="rat-confirmation" role="group" aria-label="Confirmer le rattachement">
          <h3 className="imp-sous-titre">Relier {couple.fiche.eleveNom} à ce compte ?</h3>
          <p className="rat-email">{couple.compte.eleveNom} — {couple.compte.eleveEmail || 'adresse e-mail inconnue'}</p>
          <p className="imp-message imp-message--attention">
            Le nom d’un compte est choisi par l’élève. Vérifiez de vive voix que cette adresse est bien la sienne :
            la personne qui l’utilise verra les notes de {couple.fiche.eleveNom}.
          </p>
          <p className="imp-detail">
            Seront repris : {couple.contenu.nbNotes} note(s), {couple.contenu.nbAppels} appel(s) avec absence, retard ou exclusion,{' '}
            {couple.contenu.nbSuivis} suivi(s) de séance{couple.contenu.observation ? ', votre observation' : ''}.
          </p>
          {/* Désaccord : le professeur choisit, rien n'est écrasé en silence */}
          {couple.contenu.conflits.length > 0 && (
            <fieldset className="rat-conflits">
              <legend>Notes différentes sur la fiche et sur le compte</legend>
              <ul>{couple.contenu.conflits.map((c, i) => (
                <li key={i}>{c.feuille}, {c.epreuve} : {valeur(c.fiche)} sur la fiche, {valeur(c.compte)} sur le compte</li>
              ))}</ul>
              <label><input type="radio" name="rat-priorite" checked={priorite === 'fiche'} onChange={() => setPriorite('fiche')} /> Garder celles de la fiche</label>
              <label><input type="radio" name="rat-priorite" checked={priorite === 'compte'} onChange={() => setPriorite('compte')} /> Garder celles du compte</label>
            </fieldset>
          )}
          <div className="imp-actions">
            <button type="button" className="idm-btn idm-btn--secondaire" onClick={() => setCouple(null)} disabled={!!occupe}>Annuler</button>
            <button type="button" className="imp-btn" onClick={confirmer} disabled={!!occupe}>Oui, c’est le même élève</button>
          </div>
        </div>
      ) : (
        <>
          {/* ─── Propositions : même nom, ou nom voisin ─── */}
          {propositions.length > 0 && (
            <>
              <h3 className="imp-sous-titre">Comptes à rattacher ({propositions.length})</h3>
              <ul className="imp-eleves">
                {propositions.flatMap((p) => p.comptes.map((c) => (
                  <li key={`${p.fiche.id}-${c.id}`} className="imp-eleve rat-ligne">
                    <div className="imp-eleve__nom">
                      <strong>{p.fiche.eleveNom}</strong>
                      <span className="imp-detail">Compte : {c.eleveNom} — {c.eleveEmail || 'sans e-mail'}</span>
                      {(!p.identique || p.comptes.length > 1) && (
                        <span className="imp-motif">{p.comptes.length > 1 ? 'Plusieurs comptes possibles' : 'Nom voisin, à vérifier'}</span>
                      )}
                    </div>
                    <button type="button" className="idm-btn idm-btn--secondaire" onClick={() => refuser(p.fiche, c)} disabled={!!occupe}>Autre élève</button>
                    <button type="button" className="imp-btn" onClick={() => verifier(p.fiche, c)} disabled={!!occupe}>Rattacher</button>
                  </li>
                )))}
              </ul>
            </>
          )}

          {/* ─── Rattachement manuel ─── */}
          {fiches.length > 0 && libres.length > 0 && (
            <details className="rat-details">
              <summary>Rattacher un compte dont le nom est différent</summary>
              <div className="rat-manuel">
                <label>Fiche sans compte
                  <select value={ficheId} onChange={(e) => setFicheId(e.target.value)} disabled={!!occupe}>
                    <option value="">Choisir…</option>
                    {fiches.map((f) => <option key={f.id} value={f.id}>{f.eleveNom}</option>)}
                  </select>
                </label>
                <label>Compte de l’élève
                  <select value={compteId} onChange={(e) => setCompteId(e.target.value)} disabled={!!occupe}>
                    <option value="">Choisir…</option>
                    {libres.map((c) => <option key={c.id} value={c.id}>{c.eleveNom} — {c.eleveEmail}</option>)}
                  </select>
                </label>
                <button
                  type="button" className="imp-btn" disabled={!!occupe || !ficheId || !compteId}
                  onClick={() => {
                    const f = fiches.find((x) => x.id === ficheId);
                    const c = libres.find((x) => x.id === compteId);
                    if (f && c) verifier(f, c);
                  }}
                >Vérifier</button>
              </div>
            </details>
          )}

          {/* ─── Correction d'une erreur ─── */}
          {rattaches.length > 0 && (
            <details className="rat-details">
              <summary>Comptes rattachés ({rattaches.length})</summary>
              <ul className="imp-eleves">
                {rattaches.map((c) => (
                  <li key={c.id} className="imp-eleve rat-ligne">
                    <div className="imp-eleve__nom"><strong>{c.eleveNom}</strong><span className="imp-detail">{c.eleveEmail}</span></div>
                    <button type="button" className="idm-btn idm-btn--retirer" onClick={() => detacher(c)} disabled={!!occupe}>Détacher</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
};

export default RattachementComptes;
