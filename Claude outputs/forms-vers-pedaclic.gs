/**
 * ============================================================
 * PedaClic : convertir un quiz Google Forms en fichier importable
 * ============================================================
 * 1. Ouvrir le formulaire en modification et copier son adresse
 *    (elle se termine par /edit).
 * 2. La coller ci-dessous, entre les guillemets.
 * 3. Exécuter la fonction « convertir ».
 * 4. Télécharger le fichier .html créé dans votre Drive (son adresse
 *    s'affiche dans le journal), puis PedaClic > Importer un quiz externe.
 *
 * Le script LIT le formulaire et crée UN fichier dans votre Drive.
 * Il ne modifie pas le formulaire et n'envoie rien ailleurs.
 * ============================================================
 */
const ADRESSE_DU_FORMULAIRE = 'COLLER ICI';

function convertir() {
  const form = FormApp.openByUrl(ADRESSE_DU_FORMULAIRE);
  const r = lireFormulaire_(form);
  if (r.banque.length === 0) throw new Error('Aucune question convertible.\n' + r.ignorees.join('\n'));
  const nom = 'PedaClic - ' + r.titre.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 80) + '.html';
  const fichier = DriveApp.createFile(nom, fabriquerHtml_(r.titre, r.banque), MimeType.HTML);
  Logger.log('%s question(s) convertie(s).', r.banque.length);
  r.ignorees.forEach((m) => Logger.log('À REPRENDRE À LA MAIN : %s', m));
  Logger.log('Fichier à télécharger : %s', fichier.getUrl());
}

/** Lit les questions à choix, leurs bonnes réponses et leurs explications. */
function lireFormulaire_(form) {
  const T = FormApp.ItemType;
  const banque = [];
  const ignorees = [];
  let numero = 0;
  form.getItems().forEach((item) => {
    const type = item.getType();
    // Titres, images, vidéos, sauts de page : ce ne sont pas des questions
    if ([T.SECTION_HEADER, T.PAGE_BREAK, T.IMAGE, T.VIDEO].includes(type)) return;
    numero++;
    const titre = item.getTitle().trim();
    const ignorer = (cause) => ignorees.push('question ' + numero + ' (« ' + titre.slice(0, 60) + ' ») : ' + cause);

    let q;
    if (type === T.MULTIPLE_CHOICE) q = item.asMultipleChoiceItem();
    else if (type === T.CHECKBOX) q = item.asCheckboxItem();
    else if (type === T.LIST) q = item.asListItem();
    else return ignorer('type non pris en charge (' + type + ')');

    let choix = q.getChoices().map((c) => ({ brut: c.getValue().trim(), juste: c.isCorrectAnswer() }));
    if (!titre) return ignorer('énoncé vide');
    if (choix.length < 2 || choix.length > 8) return ignorer('2 à 8 propositions attendues');
    if (!choix.some((c) => c.juste)) return ignorer('aucune bonne réponse dans le corrigé Forms');

    const texte = (f) => (f ? f.getText().trim() : '');
    const explication = composerExplication_(texte(q.getFeedbackForCorrect()), texte(q.getFeedbackForIncorrect()), choix);
    // NotebookLM exporte les bonnes réponses EN PREMIER : on mélange toujours
    choix = melanger_(choix);
    const bonnes = choix.map((c, i) => (c.juste ? i : -1)).filter((i) => i >= 0);
    const commun = {
      id: 'q' + numero, category: '', source: '', inFullQuiz: true,
      instruction: propre_(titre), prompt: propre_(item.getHelpText()),
      explanation: explication, options: choix.map((c) => propre_(c.brut)),
    };
    banque.push(type === T.CHECKBOX
      ? { ...commun, type: 'multi-qcm', correctIndices: bonnes }
      : { ...commun, type: 'qcm', correctIndex: bonnes[0] });
  });
  return { titre: (form.getTitle() || 'Quiz importé').trim(), banque, ignorees };
}

/** Retire les astérisques de mise en forme (*titre*) et les espaces en trop. */
function propre_(t) {
  return String(t || '').replace(/\*+([^*\n]+?)\*+/g, '$1').replace(/\s+/g, ' ').trim();
}

/** Mélange les propositions, sauf « Vrai / Faux », « Toutes ces réponses »… */
function melanger_(choix) {
  if (choix.some((c) => /^(vrai|faux)\b|ci-dessus|toutes (ces|les) réponses|aucune (de ces|des) réponses/i.test(c.brut))) return choix;
  const r = choix.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** Réunit les deux commentaires Forms sans répéter celui de la bonne réponse. */
function composerExplication_(siJuste, siFaux, choix) {
  let autres = siJuste ? siFaux.split(siJuste).join('') : siFaux;
  choix.filter((c) => !c.juste).forEach((c) => {
    const cite = c.brut.startsWith('«') ? c.brut : '« ' + c.brut.replace(/\.$/, '') + ' »';
    autres = autres.split(c.brut + ':').join(cite + ' :');
  });
  autres = propre_(autres);
  return [propre_(siJuste), autres && siJuste ? 'Réponses fausses : ' + autres : autres].filter(Boolean).join(' ');
}

/** Fichier au format « QUESTION_BANK » lu par l'import de PedaClic. */
function fabriquerHtml_(titre, banque) {
  const sur = titre.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const donnees = JSON.stringify(banque, null, 2).replace(/</g, '\\u003c');
  return '<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8"><title>' + sur + '</title></head>\n<body>' +
    '<p>Fichier à importer dans PedaClic (Importer un quiz externe).</p>\n<script>\nconst QUESTION_BANK = ' + donnees + ';\n</script></body></html>';
}
