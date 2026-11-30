// ============================================================
// PedaClic — Phase 63 : analyse d'un fichier de quiz externe
// ------------------------------------------------------------
// Le fichier est lu DANS LE NAVIGATEUR du professeur :
//   • il n'est ni envoyé, ni enregistré, ni affiché, ni exécuté ;
//   • DOMParser crée un document INERTE (scripts non exécutés, images
//     non chargées, aucune requête réseau) ;
//   • seuls les <script> inline sont LUS (lecteurLitteraux) ; un
//     <script src> n'est jamais chargé.
// ============================================================

import { lireDeclarations } from './lecteurLitteraux';
import { validerQuestionBank } from './validerQuestionBank';
import { versTexte } from './convertirVersQuizAvance';
import { ErreurImport, type RapportImport } from './types';

export const TAILLE_MAX_OCTETS = 2 * 1024 * 1024; // 2 Mo
const EXTENSIONS = /\.(html?|xhtml)$/i;

/**
 * Analyse le TEXTE d'un fichier HTML (fonction pure côté données, testable
 * hors navigateur si `extraireScripts` est fourni).
 */
export async function analyserHtml(
  html: string,
  nomFichier: string,
  extraireScripts: (html: string) => { titre: string; scripts: string[] } = extraireAvecDomParser
): Promise<RapportImport> {
  const vide = (erreur: string): RapportImport => ({
    nomFichier, titre: '', questions: [], modules: [], nbParcours: 0, erreurs: [erreur],
  });

  const { titre, scripts } = extraireScripts(html);

  // Cherche la banque dans les scripts inline, dans l'ordre du document
  let banque: unknown;
  let categories: unknown;
  try {
    for (const code of scripts) {
      const d = await lireDeclarations(code, ['QUESTION_BANK', 'CATEGORY_META']);
      if ('QUESTION_BANK' in d) {
        banque = d.QUESTION_BANK;
        categories = d.CATEGORY_META;
        break;
      }
    }
  } catch (e) {
    if (e instanceof ErreurImport) return vide(`Fichier refusé : ${e.message}`);
    throw e;
  }
  if (banque === undefined) {
    return vide('Format non reconnu : aucune banque de questions « QUESTION_BANK » trouvée dans ce fichier.');
  }

  const { questions, modules, erreurs } = validerQuestionBank(banque, categories);
  return {
    nomFichier,
    titre: versTexte(titre).slice(0, 200),
    questions,
    modules,
    nbParcours: questions.filter((q) => q.dansParcours).length,
    erreurs,
  };
}

/** Lecture d'un File choisi par le professeur (contrôles de taille et d'extension). */
export async function analyserFichier(fichier: File): Promise<RapportImport> {
  const nomFichier = versTexte(fichier.name).slice(0, 120);
  const refus = (m: string): RapportImport => ({
    nomFichier, titre: '', questions: [], modules: [], nbParcours: 0, erreurs: [m],
  });
  if (!EXTENSIONS.test(fichier.name)) return refus('Seuls les fichiers .html ou .htm sont acceptés.');
  if (fichier.size > TAILLE_MAX_OCTETS) return refus('Fichier trop volumineux (2 Mo maximum).');
  if (fichier.size === 0) return refus('Fichier vide.');
  return analyserHtml(await fichier.text(), nomFichier);
}

/** Extraction navigateur : document inerte, scripts inline uniquement. */
function extraireAvecDomParser(html: string): { titre: string; scripts: string[] } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const titre = (doc.querySelector('title')?.textContent ?? '').trim();
  const scripts = Array.from(doc.querySelectorAll('script:not([src])'))
    .filter((s) => {
      const t = (s.getAttribute('type') || '').trim().toLowerCase();
      return t === '' || t === 'text/javascript' || t === 'module' || t === 'application/javascript';
    })
    .map((s) => s.textContent ?? '');
  return { titre, scripts };
}
