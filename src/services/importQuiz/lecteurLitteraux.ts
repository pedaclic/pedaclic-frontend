// ============================================================
// PedaClic — Phase 63 : lecteur de littéraux (AUCUNE exécution)
// ------------------------------------------------------------
// Le code JavaScript d'un fichier importé est LU, jamais exécuté :
//   1. acorn transforme le texte en arbre syntaxique (simple lecture) ;
//   2. on ne regarde que les déclarations de PREMIER NIVEAU
//      (`const QUESTION_BANK = …`), jamais l'intérieur des fonctions ;
//   3. on convertit le nœud en valeur en n'acceptant QUE : chaînes,
//      nombres, booléens, null, tableaux, objets simples et gabarits
//      `…` SANS ${}. Tout le reste (appel, variable, opérateur, getter,
//      spread, regex…) fait REFUSER le fichier.
// Ni eval, ni new Function, ni innerHTML, ni iframe.
// ============================================================

import { ErreurImport } from './types';

const PROFONDEUR_MAX = 8;          // banque → question → paires → objet : 4 suffisent
const LONGUEUR_CHAINE_MAX = 2000;  // une consigne ne dépasse pas 2 000 caractères
const ELEMENTS_TABLEAU_MAX = 500;  // aucun tableau légitime n'approche cette taille
const CLES_INTERDITES = new Set(['__proto__', 'constructor', 'prototype']);

/** Nœud ESTree minimal (on ne lit que ces champs). */
type Noeud = Record<string, any>;

/**
 * Convertit un nœud littéral en valeur JavaScript (liste blanche stricte).
 * @throws ErreurImport dès qu'un élément non autorisé est rencontré
 */
export function lireLitteral(noeud: Noeud, profondeur = 0): unknown {
  if (profondeur > PROFONDEUR_MAX) {
    throw new ErreurImport('Structure trop imbriquée.');
  }

  switch (noeud.type) {
    // ── Valeurs simples ────────────────────────────────────
    case 'Literal': {
      const v = noeud.value;
      // Refuse les regex (/x/) et les BigInt (10n) : jamais attendus
      if (noeud.regex || typeof v === 'bigint' || typeof noeud.bigint === 'string') {
        throw new ErreurImport('Valeur non autorisée dans les données du quiz.');
      }
      if (typeof v === 'string') return verifierChaine(v);
      if (typeof v === 'number' || typeof v === 'boolean' || v === null) return v;
      throw new ErreurImport('Valeur non autorisée dans les données du quiz.');
    }

    // ── `texte` : accepté seulement SANS expression ${…} ──
    case 'TemplateLiteral': {
      if (noeud.expressions.length > 0) {
        throw new ErreurImport('Texte dynamique (${…}) refusé dans les données du quiz.');
      }
      const cuit = noeud.quasis[0]?.value?.cooked;
      if (typeof cuit !== 'string') {
        throw new ErreurImport('Séquence d’échappement invalide dans un texte.');
      }
      return verifierChaine(cuit);
    }

    // ── Nombre négatif (-1) uniquement ─────────────────────
    case 'UnaryExpression': {
      if (
        noeud.operator === '-' &&
        noeud.argument?.type === 'Literal' &&
        typeof noeud.argument.value === 'number'
      ) {
        return -noeud.argument.value;
      }
      throw new ErreurImport('Expression non autorisée dans les données du quiz.');
    }

    // ── Tableau : ni trou ([1,,2]) ni « ...spread » ────────
    case 'ArrayExpression': {
      if (noeud.elements.length > ELEMENTS_TABLEAU_MAX) {
        throw new ErreurImport('Liste trop longue dans les données du quiz.');
      }
      return noeud.elements.map((el: Noeud | null) => {
        if (!el || el.type === 'SpreadElement') {
          throw new ErreurImport('Liste non autorisée dans les données du quiz.');
        }
        return lireLitteral(el, profondeur + 1);
      });
    }

    // ── Objet : uniquement des propriétés « cle: valeur » ──
    case 'ObjectExpression': {
      // Object.create(null) : aucun prototype → aucune pollution possible
      const objet: Record<string, unknown> = Object.create(null);
      for (const p of noeud.properties) {
        const simple =
          p.type === 'Property' && p.kind === 'init' && !p.computed && !p.method && !p.shorthand;
        if (!simple) {
          throw new ErreurImport('Propriété non autorisée dans les données du quiz.');
        }
        const cle =
          p.key.type === 'Identifier'
            ? p.key.name
            : p.key.type === 'Literal' && typeof p.key.value === 'string'
              ? p.key.value
              : null;
        if (cle === null || CLES_INTERDITES.has(cle)) {
          throw new ErreurImport('Clé non autorisée dans les données du quiz.');
        }
        objet[cle] = lireLitteral(p.value, profondeur + 1);
      }
      return objet;
    }

    // ── Tout le reste est refusé (appel de fonction, variable…) ──
    default:
      throw new ErreurImport(
        `Élément non autorisé dans les données du quiz (${String(noeud.type)}).`
      );
  }
}

/** Limite la longueur et retire les caractères de contrôle (sauf \t \n \r). */
function verifierChaine(s: string): string {
  if (s.length > LONGUEUR_CHAINE_MAX) {
    throw new ErreurImport('Un texte du quiz dépasse 2 000 caractères.');
  }
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Lit un code source JavaScript et retourne la valeur LITTÉRALE des
 * déclarations de premier niveau demandées (ex. QUESTION_BANK).
 * Une déclaration absente est simplement omise du résultat.
 * Une déclaration demandée mais non littérale → ErreurImport.
 */
export async function lireDeclarations(
  code: string,
  noms: string[]
): Promise<Record<string, unknown>> {
  // Chargement différé : acorn n'alourdit pas le bundle principal
  const { parse } = await import('acorn');

  let arbre: Noeud;
  try {
    arbre = parse(code, { ecmaVersion: 2022, sourceType: 'script' }) as unknown as Noeud;
  } catch {
    // Script illisible : on l'ignore (il ne contient pas de banque exploitable)
    return {};
  }

  const voulus = new Set(noms);
  const trouves: Record<string, unknown> = {};
  for (const instr of arbre.body as Noeud[]) {
    if (instr.type !== 'VariableDeclaration') continue;
    for (const decl of instr.declarations as Noeud[]) {
      const nom = decl.id?.type === 'Identifier' ? decl.id.name : null;
      if (nom && voulus.has(nom) && decl.init && !(nom in trouves)) {
        trouves[nom] = lireLitteral(decl.init);
      }
    }
  }
  return trouves;
}
