/**
 * PedaClic — Phase 67 (étape 3) : HTML sûr pour l'affichage des sujets
 * Les énoncés sont du HTML riche saisi par les professeurs. Avant affichage
 * à l'élève, il est NETTOYÉ (DOMPurify) : aucun script, aucun formulaire,
 * aucun cadre, aucun lien qui ferait quitter la page d'évaluation
 * (le texte du lien est conservé).
 * Placement : src/utils/htmlSur.ts
 */
import DOMPurify from 'dompurify';

export function htmlSur(html: string | undefined | null): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['a', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'style', 'link', 'meta'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick'],
  });
}

/* ──────────────────────────────────────────────────────────────
   ★ 19/12/2026 — htmlRiche() : nettoyage du contenu rédigé par les
   professeurs (quiz, cahier de textes, travaux, ressources, e-books…)
   avant affichage aux élèves, parents et à l'administrateur.
   Garde la mise en forme (gras, couleurs, listes, tableaux, images,
   liens) ; retire scripts, attributs d'événements (onerror…), URL
   « javascript: », formulaires, cadres et objets intégrés.
   Les liens s'ouvrent dans un nouvel onglet, sans accès à la page
   d'origine (rel="noopener noreferrer").
   ────────────────────────────────────────────────────────────── */
DOMPurify.addHook('afterSanitizeAttributes', (noeud) => {
  if (noeud.tagName === 'A' && noeud.getAttribute('href')) {
    noeud.setAttribute('target', '_blank');
    noeud.setAttribute('rel', 'noopener noreferrer');
  }
});

export function htmlRiche(html: string | undefined | null): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'link', 'meta', 'base'],
  });
}
