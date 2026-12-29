// ============================================================
// PedaClic — Phase 78 : fiche PDF « Bilan famille »
// ------------------------------------------------------------
// Une fiche A4 par élève, à remettre ou à commenter pendant la rencontre.
// Le contenu vient de utils/bilanFamille : la fiche dit la même chose que
// l'écran. jsPDF est chargé à la demande, comme pour le bulletin d'absences.
// ============================================================
import type { jsPDF } from 'jspdf';
import {
  LIBELLES_DISCIPLINE, LIBELLES_EVOLUTION, LIBELLES_TONALITE, dateFr, nombreFr, phraseEvolution,
  type BilanEleve, type PeriodeBilan,
} from './bilanFamille';

export interface FicheFamille {
  nom: string;
  bilan: BilanEleve;
  /** Recommandations gardées par le professeur */
  conseils: string[];
  mot: string;
}
export interface EnteteFiche {
  classe: string;
  matiere: string;
  anneeScolaire: string;
  profNom?: string;
  periode: PeriodeBilan;
  /** Sources non lues : la fiche le dit, pour ne pas passer pour complète */
  manquantes: string[];
}

type Couleur = [number, number, number];
const INDIGO: Couleur = [30, 36, 112];
const MARGE: Couleur = [217, 96, 111];
const TEXTE: Couleur = [23, 26, 69];
const GRIS: Couleur = [76, 80, 120];
const FILET: Couleur = [195, 202, 238];
const VERT: Couleur = [11, 107, 87];
const ROUGE: Couleur = [194, 47, 66];
const AMBRE: Couleur = [150, 92, 4];

/** Les polices intégrées du PDF ignorent émojis et espaces fines */
const propre = (t: string): string =>
  t.normalize('NFC')
    .replace(/[\u202f\u2009\u00a0]/g, ' ')
    .replace(/[^\n\u0020-\u00ff\u0152\u0153\u0178\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g, '')
    .replace(/ {2,}/g, ' ')
    .replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1') // pas de coupure avant ou après
    .trim();

const X_TITRE = 14;       // colonne des titres (la « marge » du cahier)
const X_TEXTE = 60;       // colonne du contenu
const X_FIN = 196;
const Y_FIN = 280;        // au-delà : page suivante
const LARGEUR = X_FIN - X_TEXTE;

/** Crée le PDF ; l'appelant le télécharge ou le partage */
export async function creerBilanFamillePDF(entete: EnteteFiche, fiches: FicheFamille[]): Promise<{ doc: jsPDF; nomFichier: string }> {
  const { default: JsPDF } = await import('jspdf');
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  fiches.forEach((fiche, i) => {
    if (i > 0) doc.addPage();
    dessinerFiche(doc, entete, fiche);
  });
  const cible = fiches.length === 1 ? fiches[0].nom : entete.classe;
  const nomFichier = cible.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  return { doc, nomFichier: `Bilan_famille_${nomFichier}.pdf` };
}

function dessinerFiche(doc: jsPDF, entete: EnteteFiche, { nom, bilan: b, conseils, mot }: FicheFamille): void {
  let y = 0;
  let debutBloc = 0; // haut du trait de marge sur la page en cours

  const style = (taille: number, couleur: Couleur = TEXTE, gras = false) => {
    doc.setFont('helvetica', gras ? 'bold' : 'normal');
    doc.setFontSize(taille);
    doc.setTextColor(...couleur);
  };
  const traitMarge = () => {
    if (y <= debutBloc) return;
    doc.setDrawColor(...MARGE);
    doc.setLineWidth(0.35);
    doc.line(X_TEXTE - 5, debutBloc, X_TEXTE - 5, y - 2);
  };
  /** Garantit `h` mm libres, sinon ouvre une nouvelle page */
  const place = (h: number) => {
    if (y + h <= Y_FIN) return;
    traitMarge();
    doc.addPage();
    style(9, GRIS);
    doc.text(propre(`${nom} (suite)`), X_TITRE, 14);
    y = 24;
    debutBloc = y - 5;
  };
  /** Texte avec retour à la ligne, dans la colonne du contenu */
  const ecrire = (texte: string, o: { taille?: number; couleur?: Couleur; gras?: boolean; retrait?: number; apres?: number } = {}) => {
    const { taille = 10, couleur = TEXTE, gras = false, retrait = 0, apres = 1.5 } = o;
    style(taille, couleur, gras);
    const interligne = taille * 0.46;
    for (const ligne of doc.splitTextToSize(propre(texte), LARGEUR - retrait) as string[]) {
      place(interligne);
      style(taille, couleur, gras);
      doc.text(ligne, X_TEXTE + retrait, y);
      y += interligne;
    }
    y += apres;
  };
  const section = (titre: string, contenu: () => void) => {
    place(24);
    debutBloc = y - 5;
    style(12, INDIGO, true);
    doc.text(titre, X_TITRE, y);
    contenu();
    traitMarge();
    debutBloc = Infinity; // section close : plus de trait à prolonger
    y += 5;
  };

  // ----- En-tête -----
  doc.setFillColor(...INDIGO);
  doc.rect(0, 0, 210, 20, 'F');
  style(15, [255, 255, 255], true);
  doc.text('Bilan famille', X_TITRE, 13);
  style(10, [255, 255, 255]);
  doc.text('PedaClic', X_FIN, 13, { align: 'right' });

  y = 32;
  style(17, INDIGO, true);
  for (const l of doc.splitTextToSize(propre(nom), X_FIN - X_TITRE) as string[]) { doc.text(l, X_TITRE, y); y += 7; }
  style(10, GRIS);
  const infos = [entete.classe, entete.matiere, entete.anneeScolaire, entete.profNom].filter(Boolean).join('  •  ');
  for (const l of doc.splitTextToSize(propre(infos), X_FIN - X_TITRE) as string[]) { doc.text(l, X_TITRE, y); y += 5; }
  doc.text(propre(`Période : ${entete.periode.label.toLowerCase()}. Fiche établie le ${new Date().toLocaleDateString('fr-FR')}.`), X_TITRE, y);
  y += 5;
  if (entete.manquantes.length > 0) {
    style(10, ROUGE);
    doc.text(propre(`Fiche incomplète, données non lues : ${entete.manquantes.join(', ')}.`), X_TITRE, y);
    y += 5;
  }
  y += 7;

  // ----- Travail -----
  section('Le travail', () => {
    ecrire(LIBELLES_EVOLUTION[b.evolution], {
      taille: 13, gras: true, couleur: b.evolution === 'progres' ? VERT : b.evolution === 'baisse' ? ROUGE : TEXTE,
    });
    ecrire(phraseEvolution(b), { couleur: GRIS, apres: 3 });
    for (const r of b.rubriques) {
      ecrire(
        `${r.nom} : ${nombreFr(r.moyenne)}/20${r.moyenneClasse !== null ? ` (classe : ${nombreFr(r.moyenneClasse)}/20)` : ''}`
        + (r.nbZerosAbsence > 0 ? `, dont ${r.nbZerosAbsence} évaluation(s) à 0 pour absence non justifiée` : ''),
      );
    }
    if (b.quiz) ecrire(`Quiz PedaClic : ${nombreFr(b.quiz.moyenne)}/20 sur ${b.quiz.nb} quiz`);
    if (b.rubriques.length === 0 && !b.quiz) ecrire('Aucune note ni aucun quiz sur la période.');
    if (b.lacunes.length > 0) {
      y += 2;
      place(12);
      ecrire('Points à renforcer', { gras: true });
      for (const l of b.lacunes.slice(0, 6)) {
        ecrire(`•  ${l.libelle} (${l.note !== undefined ? `${l.source === 'quiz' ? 'quiz, ' : ''}${nombreFr(l.note)}/20` : 'compétence non acquise'})`, { retrait: 2, apres: 0.8 });
      }
      if (b.lacunes.length > 6) ecrire(`et ${b.lacunes.length - 6} autre(s)`, { retrait: 2, couleur: GRIS });
    }
  });

  // ----- Discipline -----
  section('La discipline', () => {
    ecrire(LIBELLES_DISCIPLINE[b.discipline], {
      taille: 13, gras: true,
      couleur: b.discipline === 'preoccupant' ? ROUGE : b.discipline === 'surveiller' ? AMBRE : b.discipline === 'encourageant' ? VERT : TEXTE,
    });
    if (b.discipline === 'inconnu') {
      ecrire('Les appels ou les observations n’ont pas pu être lus.');
      return;
    }
    ecrire(
      `Absences : ${b.absences.length}   •   Retards : ${b.retards.length}   •   Exclusions : ${b.exclusions.length}`, { apres: 0.8 });
    ecrire(`Matériel non amené : ${b.materiel.length} fois   •   Travail non fait : ${b.travailNonFait.length} fois`, { apres: 3 });
    for (const x of b.exclusions) if (x.motif) ecrire(`Exclusion du ${dateFr(x.date)} : ${x.motif}`);
    for (const o of b.observations.slice(0, 6)) {
      ecrire(`${dateFr(o.date)}, ${LIBELLES_TONALITE[o.tonalite].toLowerCase()} : ${o.texte || 'sans précision'}`, {
        couleur: o.tonalite === 'negative' ? ROUGE : o.tonalite === 'positive' ? VERT : TEXTE,
      });
    }
    if (b.observations.length > 6) ecrire(`et ${b.observations.length - 6} observation(s) plus ancienne(s)`, { couleur: GRIS });
    if (b.observations.length === 0) ecrire('Aucune observation notée sur la période.', { couleur: GRIS });
  });

  // ----- Recommandations -----
  if (conseils.length > 0) section('Recommandations', () => conseils.forEach((c) => ecrire(`•  ${c}`, { apres: 1 })));
  if (propre(mot)) section('Mot du professeur', () => ecrire(mot));

  // ----- Signatures -----
  place(20);
  y += 4;
  style(9, GRIS);
  doc.setDrawColor(...FILET);
  doc.setLineWidth(0.3);
  doc.text('Le professeur', X_TITRE, y);
  doc.text('Le parent ou tuteur', 120, y);
  doc.line(X_TITRE, y + 14, 80, y + 14);
  doc.line(120, y + 14, X_FIN, y + 14);
}
