// ============================================================
// PedaClic — Phase 70 : import d'une feuille Google Sheets
// ------------------------------------------------------------
// Panneau de l'onglet « Inscription en lot ». Trois étapes :
//   1. coller la feuille de notes (ou choisir un fichier CSV) ;
//   2. vérifier : élèves, épreuves, période — RIEN n'est encore enregistré ;
//   3. bilan, avec l'annulation (possible aussi plus tard : ImportsRecents).
// Lecture : utils/importTableur · écriture : services/importSheetsService
// ============================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getGroupeById } from '../../services/profGroupeService';
import { getFeuillesByGroupe } from '../../services/feuillesNotesService';
import { getAllInscriptionsGroupe } from '../../services/inscriptionDirecteService';
import { importerDepuisTableur, type BilanImport } from '../../services/importSheetsService';
import {
  analyserTableau, MAX_CARACTERES, normaliser, rapprocher,
  type AnalyseTableau, type ChoixEleve, type Rapprochement,
} from '../../utils/importTableur';
import { getPeriodeDates, NB_PERIODES } from '../../utils/periodesNotes';
import { PERIODE_LABELS, STATUT_ABSENCE_BADGES, type FeuilleDeNotes, type PeriodeType } from '../../types/feuillesNotes.types';
import type { GroupeProf } from '../../types/prof';
import ImportsRecents from './ImportsRecents';
import '../../styles/ImportSheets.css';

/** 'libre' : fermeture normale · 'apercu' : clic à côté sans effet · 'encours' : fermeture bloquée */
export type VerrouImport = 'libre' | 'apercu' | 'encours';

interface Props {
  groupeId: string;
  profId: string;
  /** Panneau affiché : la liste des imports n'est lue qu'à ce moment */
  actif: boolean;
  onVerrou: (v: VerrouImport) => void;
  /** Un import (ou son annulation) a modifié la classe */
  onModifie: () => void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Une erreur est survenue.');

const ImportSheetsPanel: React.FC<Props> = ({ groupeId, profId, actif, onVerrou, onModifie }) => {
  // ── Étape 1 : source
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  // ── Étape 2 : aperçu
  const [groupe, setGroupe] = useState<GroupeProf | null>(null);
  const [feuilles, setFeuilles] = useState<FeuilleDeNotes[]>([]);
  const [analyse, setAnalyse] = useState<AnalyseTableau | null>(null);
  const [rapproch, setRapproch] = useState<Rapprochement[]>([]);
  const [choix, setChoix] = useState<ChoixEleve[]>([]);
  const [sexes, setSexes] = useState<('M' | 'F' | undefined)[]>([]);
  const [titres, setTitres] = useState<Record<string, string>>({});
  const [actives, setActives] = useState<Record<string, boolean>>({});
  const [periodeType, setPeriodeType] = useState<PeriodeType>('semestrielle');
  const [periodeIndex, setPeriodeIndex] = useState(0);
  // ── Étape 3 : bilan
  const [bilan, setBilan] = useState<BilanImport | null>(null);
  const [resume, setResume] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  // Le message s'affiche en haut : on y remonte, sinon il reste invisible sur téléphone
  const refInfo = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (info) refInfo.current?.scrollIntoView({ block: 'center' }); }, [info]);

  useEffect(() => {
    onVerrou(occupe ? 'encours' : analyse || bilan ? 'apercu' : 'libre');
  }, [occupe, analyse, bilan, onVerrou]);

  const annee = parseInt((groupe?.anneeScolaire || '').split('-')[0], 10) || new Date().getFullYear();
  const periode = useMemo(
    () => ({ type: periodeType, ...getPeriodeDates(periodeType, annee, periodeIndex) }),
    [periodeType, periodeIndex, annee],
  );

  /** Feuille de même titre et de même période : on la complète, sans doublon */
  const existanteDe = (titre: string) =>
    feuilles.find((f) =>
      normaliser(f.titre || '') === normaliser(titre) && f.periodeType === periodeType &&
      new Date(f.dateDebut as Date).toDateString() === periode.debut.toDateString());

  // ── Étape 1 → 2 ────────────────────────────────────────────
  const verifier = async (contenu: string) => {
    setErreur(null);
    setInfo(null);
    let a: AnalyseTableau;
    try { a = analyserTableau(contenu); } catch (e) { setErreur(message(e)); return; }
    setOccupe('Comparaison avec les élèves de la classe…');
    try {
      const [g, inscrits, fs] = await Promise.all([
        getGroupeById(groupeId), getAllInscriptionsGroupe(groupeId), getFeuillesByGroupe(groupeId),
      ]);
      if (!g) throw new Error('Classe introuvable.');
      const r = rapprocher(a.eleves, inscrits);
      setGroupe(g);
      setFeuilles(fs);
      setRapproch(r);
      setChoix(r.map((x) => x.choix));
      setSexes(a.eleves.map((e) => e.sexe));
      setTitres(Object.fromEntries(a.sections.map((s) => [s.cle, s.titre])));
      setActives(Object.fromEntries(a.sections.map((s) => [s.cle, true])));
      setAnalyse(a);
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(null);
    }
  };

  const lireFichier = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';           // permet de rechoisir le même fichier
    if (!f) return;
    // Les classeurs Excel ne sont volontairement pas lus (failles connues de la bibliothèque)
    if (!/\.(csv|tsv|txt)$/i.test(f.name)) {
      setErreur('Format non pris en charge. Dans Google Sheets : Fichier → Télécharger → Valeurs séparées par des virgules (.csv).');
      return;
    }
    if (f.size > MAX_CARACTERES * 2) { setErreur('Fichier trop volumineux.'); return; }
    await verifier(await f.text());
  };

  const recommencer = () => {
    setAnalyse(null); setBilan(null); setErreur(null); setTexte('');
  };

  // ── Contrôles avant enregistrement ─────────────────────────
  const aDecider = choix.filter((c) => c === null).length;
  const nbNouveaux = choix.filter((c) => c === 'nouveau').length;
  const relies = choix.filter((c): c is string => !!c && c !== 'nouveau' && c !== 'ignorer');
  const doubleLien = new Set(relies).size !== relies.length;
  const sections = analyse?.sections.filter((s) => actives[s.cle]) ?? [];
  const titresNorm = sections.map((s) => normaliser(titres[s.cle]));
  const titreInvalide = titresNorm.some((t, i) => !t || titresNorm.indexOf(t) !== i);
  const blocage =
    aDecider ? `${aDecider} élève(s) à décider ci-dessous.`
      : doubleLien ? 'Deux lignes du tableau sont reliées au même élève.'
        : titreInvalide ? 'Chaque feuille de notes doit avoir un titre différent.'
          : !nbNouveaux && !(relies.length && sections.length) ? 'Rien à importer.' : null;

  // ── Étape 2 → 3 ────────────────────────────────────────────
  const importer = async () => {
    if (!analyse || !groupe || blocage || occupe) return;
    setErreur(null);
    setOccupe('Enregistrement…');
    try {
      const b = await importerDepuisTableur({
        groupe, profId, profNom: groupe.profNom || 'Professeur', periode,
        eleves: analyse.eleves.flatMap((e, i) => {
          const c = choix[i];
          if (!c || c === 'ignorer') return [];
          return [{ ...e, sexe: sexes[i], ...(c === 'nouveau' ? {} : { eleveId: c }) }];
        }),
        feuilles: sections.map((s) => ({
          section: s, titre: titres[s.cle].trim(), existante: existanteDe(titres[s.cle]),
        })),
      }, setOccupe);
      setResume(
        `${b.inscriptions.length} élève(s) inscrit(s), ${b.nbRelies} déjà dans la classe, ${b.nbNotes} note(s) enregistrée(s) ` +
        `(${b.feuillesCreees.length} feuille(s) créée(s), ${b.feuillesCompletees.length} complétée(s)).`);
      setBilan(b);
      setAnalyse(null);
      onModifie();
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(null);
    }
  };

  /** Import annulé, depuis le bilan ou depuis la liste des imports récents */
  const surAnnule = (texteInfo: string) => {
    if (bilan) recommencer();
    setInfo(texteInfo);
    onModifie();
  };

  /** « Orthographe D1 : 8 · TSQ D1 : 15 » */
  const notesDe = (i: number) => {
    const e = analyse!.eleves[i];
    return sections.flatMap((s) => s.epreuves.map((ep) => {
      const v = e.notes[ep.cle] ?? STATUT_ABSENCE_BADGES[e.absences[ep.cle]];
      return v === undefined ? null
        : `${analyse!.sections.length > 1 ? `${titres[s.cle]}, ` : ''}${ep.libelle} : ${String(v).replace('.', ',')}`;
    })).filter(Boolean).join(' · ');
  };

  const nbZeros = analyse
    ? analyse.eleves.reduce((n, e) => n + sections.flatMap((s) => s.epreuves).filter((ep) => e.notes[ep.cle] === 0).length, 0) : 0;

  // ═══════════════ RENDU ═══════════════
  return (
    <div className="imp">
      {/* Erreur et progression, communes aux trois étapes */}
      {erreur && <p className="imp-message imp-message--erreur" role="alert">{erreur}</p>}
      {occupe && (
        <p className="imp-message" role="status">
          <span className="idm-spinner idm-spinner--sm" aria-hidden="true" /> {occupe}
        </p>
      )}

      {info && <p ref={refInfo} className="imp-message imp-message--succes" role="status">{info}</p>}

      {/* ─── Étape 1 : coller ou choisir un fichier ─── */}
      {!analyse && !bilan && (
        <>
          <ol className="imp-etapes">
            <li>Dans Google Sheets, ouvrez l’onglet qui contient <strong>les notes</strong>.</li>
            <li>Sélectionnez tout (<kbd>Ctrl</kbd> ou <kbd>⌘</kbd> + <kbd>A</kbd>), puis copiez.</li>
            <li>Collez ci-dessous. Rien n’est enregistré avant votre validation.</li>
          </ol>
          <label className="imp-label" htmlFor="imp-texte">Feuille de notes copiée</label>
          <textarea
            id="imp-texte" className="idm-bulk-textarea imp-zone" rows={7} wrap="off"
            placeholder={'Prénom\tNom\tD1\tD2\tComp\nAwa\tDIOP\t12,5\t14\t'}
            value={texte} onChange={(e) => setTexte(e.target.value)} disabled={!!occupe}
          />
          <div className="imp-actions">
            <label className="idm-btn idm-btn--secondaire imp-fichier">
              Choisir un fichier CSV
              <input type="file" accept=".csv,.tsv,.txt" onChange={lireFichier} disabled={!!occupe} />
            </label>
            <button type="button" className="imp-btn" onClick={() => verifier(texte)} disabled={!!occupe || !texte.trim()}>
              Vérifier la liste
            </button>
          </div>
          {actif && <ImportsRecents groupeId={groupeId} profId={profId} occupe={!!occupe} setOccupe={setOccupe} onAnnule={surAnnule} />}
        </>
      )}

      {/* ─── Étape 2 : aperçu à valider ─── */}
      {analyse && (
        <fieldset className="imp-apercu" disabled={!!occupe}>
          <legend className="imp-titre">
            {analyse.eleves.length} élèves lus : {nbNouveaux} à inscrire, {relies.length} déjà dans la classe
          </legend>

          {/* Points à connaître avant de valider */}
          {(analyse.alertes.length > 0 || nbZeros > 0) && (
            <ul className="imp-message imp-message--attention">
              {analyse.alertes.map((a) => <li key={a}>{a}</li>)}
              {nbZeros > 0 && (
                <li>{nbZeros} note(s) à 0 : elles comptent dans la moyenne. Pour une absence justifiée, videz la cellule ou écrivez AJ dans le tableur.</li>
              )}
            </ul>
          )}

          {/* Épreuves : une feuille de notes par bloc du tableur */}
          {analyse.sections.length > 0 ? (
            <section className="imp-bloc" aria-label="Notes">
              <h3 className="imp-sous-titre">Notes</h3>
              <div className="imp-periode">
                <label>Période
                  <select value={periodeType} onChange={(e) => { setPeriodeType(e.target.value as PeriodeType); setPeriodeIndex(0); }}>
                    {(Object.keys(PERIODE_LABELS) as PeriodeType[]).map((p) => <option key={p} value={p}>{PERIODE_LABELS[p]}</option>)}
                  </select>
                </label>
                <label>Laquelle
                  <select value={periodeIndex} onChange={(e) => setPeriodeIndex(Number(e.target.value))}>
                    {Array.from({ length: NB_PERIODES[periodeType] }, (_, i) => (
                      <option key={i} value={i}>{getPeriodeDates(periodeType, annee, i).label}</option>
                    ))}
                  </select>
                </label>
              </div>
              {analyse.sections.map((s) => (
                <div key={s.cle} className="imp-feuille">
                  <input
                    type="checkbox" checked={actives[s.cle]} aria-label={`Importer les notes de ${titres[s.cle]}`}
                    onChange={(e) => setActives((p) => ({ ...p, [s.cle]: e.target.checked }))}
                  />
                  <div>
                    <input
                      type="text" value={titres[s.cle]} maxLength={120} aria-label="Titre de la feuille de notes"
                      disabled={!actives[s.cle]} onChange={(e) => setTitres((p) => ({ ...p, [s.cle]: e.target.value }))}
                    />
                    <p className="imp-detail">
                      {s.epreuves.map((ep) => `${ep.libelle} (${ep.nbValeurs} notes)`).join(', ')}
                      {' — '}
                      {existanteDe(titres[s.cle])
                        ? 'feuille existante, seules les notes manquantes seront ajoutées'
                        : 'nouvelle feuille de notes'}
                    </p>
                  </div>
                </div>
              ))}
            </section>
          ) : <p className="imp-detail">Aucune note dans ce tableau : seuls les élèves seront inscrits.</p>}

          {analyse.colonnesIgnorees.length > 0 && (
            <p className="imp-detail">
              Colonnes non importées : {analyse.colonnesIgnorees.join(', ')}. PedaClic calcule lui-même moyennes et rangs.
            </p>
          )}

          {/* Élèves : les cas à décider sont affichés en premier */}
          <section className="imp-bloc" aria-label="Élèves">
            <h3 className="imp-sous-titre">Élèves</h3>
            {sexes.some((s) => !s) && (
              <p className="imp-detail">Le sexe est facultatif ; il sert aux statistiques filles / garçons et peut être complété plus tard.</p>
            )}
            <ul className="imp-eleves">
              {analyse.eleves.map((_, i) => i)
                .sort((a, b) => Number(rapproch[a].choix !== null) - Number(rapproch[b].choix !== null) || a - b)
                .map((i) => (
                  <li key={i} className={`imp-eleve${choix[i] === null ? ' imp-eleve--adecider' : ''}${choix[i] === 'ignorer' ? ' imp-eleve--ignore' : ''}`}>
                    <div className="imp-eleve__nom">
                      <strong>{analyse.eleves[i].nomComplet}</strong>
                      <span className="imp-detail">{notesDe(i) || 'Aucune note'}</span>
                      {rapproch[i].motif && <span className="imp-motif">{rapproch[i].motif}</span>}
                    </div>
                    {/* Sexe : seulement pour un élève à inscrire */}
                    {choix[i] === 'nouveau' && (
                      <select
                        aria-label={`Sexe de ${analyse.eleves[i].nomComplet}`} value={sexes[i] ?? ''}
                        onChange={(e) => setSexes((p) => p.map((x, k) => (k === i ? (e.target.value || undefined) as 'M' | 'F' | undefined : x)))}
                      >
                        <option value="">Sexe</option><option value="F">F</option><option value="M">M</option>
                      </select>
                    )}
                    <select
                      className="imp-eleve__choix" aria-label={`Que faire de ${analyse.eleves[i].nomComplet} ?`} value={choix[i] ?? ''}
                      onChange={(e) => setChoix((p) => p.map((x, k) => (k === i ? e.target.value : x)))}
                    >
                      {choix[i] === null && <option value="" disabled>À décider…</option>}
                      <option value="nouveau">Inscrire</option>
                      {rapproch[i].candidats.map((c) => (
                        <option key={c.eleveId} value={c.eleveId}>
                          Déjà inscrit : {c.eleveNom}{c.eleveId.startsWith('offline:') ? ' (sans compte)' : ' (compte)'}
                        </option>
                      ))}
                      <option value="ignorer">Ne pas importer</option>
                    </select>
                  </li>
                ))}
            </ul>
          </section>

          {/* Validation : le blocage éventuel est toujours expliqué */}
          <div className="imp-actions imp-actions--collees">
            <button type="button" className="idm-btn idm-btn--secondaire" onClick={recommencer}>Retour</button>
            {blocage && <span className="imp-blocage">{blocage}</span>}
            <button type="button" className="imp-btn" onClick={importer} disabled={!!blocage}>Importer dans la classe</button>
          </div>
        </fieldset>
      )}

      {/* ─── Étape 3 : bilan ─── */}
      {bilan && (
        <>
          <p className="imp-message imp-message--succes" role="status">Import terminé : {resume}</p>
          {bilan.conflits.length > 0 && (
            <div className="imp-message imp-message--attention">
              Notes différentes, laissées telles quelles dans PedaClic :
              <ul>{bilan.conflits.map((c, i) => <li key={i}>{c.nom}, {c.epreuve} : {c.pedaclic} dans PedaClic, {c.tableur} dans le tableur</li>)}</ul>
            </div>
          )}
          <p className="imp-detail">
            Les notes sont dans l’onglet des feuilles de notes de la classe. Vous pourrez encore annuler cet import plus tard, ici même, dans « Imports récents ».
          </p>
          <div className="imp-actions">
            <button type="button" className="imp-btn" onClick={recommencer} disabled={!!occupe}>Importer une autre feuille</button>
          </div>
          <ImportsRecents groupeId={groupeId} profId={profId} seulement={bilan.importId} occupe={!!occupe} setOccupe={setOccupe} onAnnule={surAnnule} />
        </>
      )}
    </div>
  );
};

export default ImportSheetsPanel;
