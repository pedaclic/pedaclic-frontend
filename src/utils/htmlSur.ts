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
