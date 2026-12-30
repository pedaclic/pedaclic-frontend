// ==================== LECTEUR EBOOK (PDF VIEWER) - PHASE 20 ====================
// PedaClic : Visionneuse PDF avec limitation aperçu pour non-Premium
// Utilise <iframe> pour la lecture en ligne des PDF
// Les non-Premium voient uniquement l'aperçu (premières pages)
// ========================================================================

import React, { useState, useEffect, useMemo } from 'react';
import { normaliserClassePourComparaison } from '../types/cahierTextes.types';
import { Ebook, CATEGORIE_LABELS, CATEGORIE_ICONS } from '../types/ebook.types';
import { incrementVues, incrementTelechargements, formatFileSize } from '../services/ebookService';
// Visualiseur PDF dédié (rendu canvas, défilement horizontal).
// Remplace l'iframe PDF natif pour empêcher le bouton de téléchargement
// intégré au navigateur de contourner la règle d'admin (canDownload === false).
import { EbookPdfReader } from '../components/eleve/EbookPdfReader';
// Convertisseur Markdown → HTML partagé entre AIGenerator et EbookViewer.
// Garantit que le rendu côté compilation (preview) et côté lecture en
// bibliothèque est strictement identique.
import { markdownToHtml } from '../utils/markdownToHtml';
// Chargement authentifié des fichiers Storage (les URL à jeton ne sont plus
// utilisées : elles contournaient storage.rules — cf. utils/fichierProtege.ts).
import { useFichierProtege, telechargerFichierProtege } from '../utils/fichierProtege';
// ★ 19/12/2026 — HTML des professeurs nettoyé avant affichage (anti-XSS)
import { htmlRiche } from '../utils/htmlSur';
import '../styles/EbookViewer.css';

// --- Interface des props ---
interface EbookViewerProps {
  ebook: Ebook;
  isPremium: boolean;
  onBack: () => void;       // Retour à la bibliothèque
  onGoPremium: () => void;  // Navigation vers page Premium
}

export const EbookViewer: React.FC<EbookViewerProps> = ({
  ebook,
  isPremium,
  onBack,
  onGoPremium
}) => {
  // ==================== STATES ====================
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'read' | 'info'>('info');

  // ==================== EFFETS ====================
  // --- Incrément du compteur de vues, dédoublonné par session ---
  // Pourquoi un guard ?
  //   1. React.StrictMode (dev) déclenche useEffect 2 fois → +2 vues
  //   2. Un refresh accidentel de l'onglet ne doit pas compter 2 fois
  //      la même consultation pour le même ebook dans la même session.
  // Implémentation : sessionStorage (purgé à la fermeture de l'onglet)
  // → un seul incrément par (ebook × session navigateur).
  useEffect(() => {
    const SESSION_KEY = 'pedaclic_ebook_viewed';
    try {
      const viewedRaw = sessionStorage.getItem(SESSION_KEY);
      const viewed: string[] = viewedRaw ? JSON.parse(viewedRaw) : [];

      if (!viewed.includes(ebook.id)) {
        // Marquer AVANT l'appel async pour bloquer le second pass StrictMode
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify([...viewed, ebook.id])
        );
        incrementVues(ebook.id);
      }
    } catch {
      // sessionStorage indisponible (navigation privée stricte) :
      // on retombe sur le comportement précédent (incrément simple).
      incrementVues(ebook.id);
    }
  }, [ebook.id]);

  // ==================== HANDLERS ====================

  /**
   * Détermine la stratégie d'affichage du document selon le format de
   * l'ebook (PDF/HTML), le statut Premium et la présence d'un aperçu :
   *
   *  Format HTML (nouveau)
   *    - Premium     → iframe sandbox sur le HTML complet (allow-scripts +
   *                    allow-same-origin pour les polices Google et tous les
   *                    scripts internes au document)
   *    - Non-Premium → écran de blocage Premium (pas d'aperçu HTML partiel
   *                    fiable : on ne peut pas tronquer du HTML arbitraire)
   *
   *  Format PDF
   *    - Premium                         → lecteur canvas sur le PDF complet
   *    - Non-Premium + aperçuURL fourni  → lecteur canvas sur le PDF d'aperçu
   *    - Non-Premium sans aperçuURL      → écran de blocage Premium
   *
   *  SÉCURITÉ (déc. 2026) : l'ancien « rendu canvas limité » chargeait le PDF
   *  COMPLET chez l'élève gratuit et masquait simplement les pages suivantes
   *  (contournable). storage.rules refuse désormais le PDF complet aux
   *  non-Premium : l'aperçu passe obligatoirement par `aperçuURL`
   *  (généré automatiquement à l'upload, cf. ebookService).
   */
  type ViewStrategy =
    | { kind: 'iframe'; url: string }
    | { kind: 'html-iframe'; url: string }
    | { kind: 'compiled-render' }        // Nouvel ebook compilé (rendu Markdown→HTML)
    | { kind: 'blocked' };

  // Rétrocompat : un ebook sans champ `format` est un PDF historique.
  const ebookFormat = ebook.format || 'pdf';

  // --- Autorisation du téléchargement ---
  // L'admin peut désactiver le téléchargement depuis le panneau AdminEbooks.
  // Pour les ebooks créés AVANT cette fonctionnalité, le champ
  // `telechargementActif` n'existe pas ; on le traite comme `true` (comportement
  // historique). La règle s'applique à TOUS les utilisateurs (Premium inclus) :
  // c'est l'admin qui décide si un document est exportable.
  const canDownload = ebook.telechargementActif !== false;

  const getViewStrategy = (): ViewStrategy => {
    // ----- Format COMPILED : rendu Markdown direct depuis Firestore -----
    // Pour les ebooks compilés par les profs Premium, le contenu se trouve
    // dans `ebook.sections` (pas dans Storage). On exige Premium pour la
    // lecture complète ; sinon → écran de blocage Premium (pas de notion
    // d'aperçu partiel pour les compilations IA, on garde une UX simple).
    if (ebookFormat === 'compiled') {
      if (isPremium && ebook.sections && ebook.sections.length > 0) {
        return { kind: 'compiled-render' };
      }
      return { kind: 'blocked' };
    }

    // ----- Format HTML : stratégie dédiée (sandbox iframe) -----
    if (ebookFormat === 'html') {
      // On exige Premium pour servir un HTML potentiellement long ; sinon
      // on bloque. Dégrader un HTML en "n premières pages" n'a pas de sens.
      if (isPremium && ebook.fichierURL) {
        return { kind: 'html-iframe', url: ebook.fichierURL };
      }
      return { kind: 'blocked' };
    }

    // ----- Format PDF : stratégies historiques inchangées -----
    if (isPremium && ebook.fichierURL) {
      return { kind: 'iframe', url: ebook.fichierURL };
    }
    if (ebook.aperçuURL) {
      return { kind: 'iframe', url: ebook.aperçuURL };
    }
    return { kind: 'blocked' };
  };

  const strategy = getViewStrategy();

  // ==================== CHARGEMENT AUTHENTIFIÉ DU HTML ====================
  // Le document HTML est récupéré via le SDK (getBlob → règles Storage
  // appliquées) puis affiché depuis une URL locale `blob:`. On ne le charge
  // qu'en mode lecture, pour ne pas télécharger inutilement le fichier.
  const html = useFichierProtege(
    strategy.kind === 'html-iframe' && viewMode === 'read' ? strategy.url : null,
    'text/html'
  );

  // ==================== RENDU MARKDOWN (format compiled) ====================
  // Mémoïsé pour éviter de re-parser le Markdown à chaque rendu (les ebooks
  // compilés peuvent contenir des dizaines de sections de plusieurs Ko chacune).
  const compiledHtml = useMemo(() => {
    if (ebookFormat !== 'compiled' || !ebook.sections) return '';
    return ebook.sections
      .map((s, i) => `
<section class="compiled-section">
  <h2 class="compiled-section__title">${i + 1}. ${s.chapitre}</h2>
  <div class="compiled-section__meta">
    <span>${s.type}</span> · <span>${s.discipline}</span> · <span>${s.classe}</span>
  </div>
  <div class="compiled-section__body">${markdownToHtml(s.content || '')}</div>
</section>`)
      .join('\n');
  }, [ebookFormat, ebook.sections]);

  /**
   * Gère le téléchargement (Premium uniquement, et autorisé par l'admin).
   *
   * Garde de sécurité défensive : même si le bouton est masqué via `canDownload`,
   * on revérifie ici pour éviter qu'un appel programmatique direct (devtools,
   * gestionnaire JS conservé en mémoire après bascule serveur) ne déclenche
   * un téléchargement non autorisé.
   */
  const handleDownload = async () => {
    if (!canDownload) {
      // Téléchargement bloqué par l'administrateur — silencieux : le bouton
      // ne devrait normalement pas être présent dans le DOM.
      return;
    }
    if (!isPremium) {
      onGoPremium();
      return;
    }
    // Téléchargement authentifié : storage.rules vérifie le statut Premium.
    // On n'ouvre plus l'URL brute (elle ne fonctionne plus sans jeton).
    try {
      const extension = ebookFormat === 'html' ? 'html' : 'pdf';
      await telechargerFichierProtege(ebook.fichierURL, `${ebook.titre}.${extension}`);
      await incrementTelechargements(ebook.id);
    } catch (err) {
      console.error('[EbookViewer] Téléchargement refusé ou impossible :', err);
      alert("Le téléchargement a échoué. Vérifiez votre abonnement ou votre connexion.");
    }
  };

  /**
   * Gère le chargement du PDF dans l'iframe
   */
  const handleIframeLoad = () => {
    setLoading(false);
  };

  // ==================== RENDER ====================
  return (
    <div className="ebook-viewer">

      {/* <!-- Barre de navigation supérieure --> */}
      <div className="viewer-navbar">
        <button onClick={onBack} className="btn-back">
          ← Retour à la bibliothèque
        </button>
        <div className="viewer-title-bar">
          <span className="viewer-category">
            {CATEGORIE_ICONS[ebook.categorie]} {CATEGORIE_LABELS[ebook.categorie]}
          </span>
          <h2 className="viewer-title">{ebook.titre}</h2>
        </div>
        <div className="viewer-actions-bar">
          {/* <!-- Bouton lecture / info --> */}
          <button
            className={`btn-tab ${viewMode === 'info' ? 'active' : ''}`}
            onClick={() => setViewMode('info')}
          >
            ℹ️ Détails
          </button>
          <button
            className={`btn-tab ${viewMode === 'read' ? 'active' : ''}`}
            onClick={() => setViewMode('read')}
          >
            📖 {isPremium ? 'Lire' : 'Aperçu'}
          </button>
        </div>
      </div>

      {/* ==================== MODE INFO ==================== */}
      {viewMode === 'info' && (
        <div className="viewer-info-panel">
          <div className="info-layout">

            {/* <!-- Colonne couverture --> */}
            <div className="info-cover-column">
              {ebook.couvertureURL ? (
                <img
                  src={ebook.couvertureURL}
                  alt={ebook.titre}
                  className="info-cover-image"
                />
              ) : (
                <div className="info-cover-placeholder">
                  <span>{CATEGORIE_ICONS[ebook.categorie]}</span>
                  <span>{ebook.titre}</span>
                </div>
              )}

              {/* <!-- Boutons principaux --> */}
              {/* Les libellés s'adaptent au format de l'ebook :
                   - PDF      : "Lire le document" / "Aperçu (n pages)" / "Télécharger le PDF"
                   - HTML     : "Consulter la page" (Premium) / "Accès Premium" (sinon)
                                / "Télécharger le HTML"
                   - COMPILED : "Lire l'ebook" (Premium) / "Réservé Premium" (sinon) */}
              <div className="info-actions">
                <button
                  className="btn-action-read"
                  onClick={() => setViewMode('read')}
                  // Format réservé Premium (HTML, COMPILED) → bouton inactif
                  // pour les non-Premium, avec tooltip explicatif.
                  disabled={(ebookFormat === 'html' || ebookFormat === 'compiled') && !isPremium}
                  title={
                    (ebookFormat === 'html' || ebookFormat === 'compiled') && !isPremium
                      ? 'Réservé aux abonnés Premium'
                      : undefined
                  }
                >
                  {ebookFormat === 'compiled'
                    ? (isPremium ? '📖 Lire l\'ebook compilé' : '🔒 Réservé Premium')
                    : ebookFormat === 'html'
                      ? (isPremium ? '📖 Consulter la page' : '🔒 Réservé Premium')
                      : `📖 ${isPremium ? 'Lire le document' : `Aperçu (${ebook.pagesApercu} pages)`}`
                  }
                </button>

                {/* Bouton de téléchargement — affichage conditionnel :
                     1. Si `canDownload === false` : l'admin a interdit le DL,
                        on affiche un petit message "Téléchargement désactivé"
                        à la place du bouton (pour Premium ET non-Premium).
                     2. Sinon, comportement historique :
                        - Premium     → bouton "Télécharger"
                        - Non-Premium → bouton "Passer Premium". */}
                {!canDownload ? (
                  <div className="info-download-disabled" role="note">
                    🚫 Téléchargement désactivé par l'administrateur.
                    <small>Lecture en ligne uniquement.</small>
                  </div>
                ) : ebookFormat === 'compiled' ? (
                  // Les ebooks compilés n'ont pas de fichier Storage à
                  // télécharger : le contenu est en Firestore. On n'affiche
                  // donc pas de bouton de DL — le prof peut toujours
                  // re-télécharger depuis la modale du compilateur (PDF/Word).
                  <div className="info-download-disabled" role="note">
                    💡 Ebook compilé&nbsp;: téléchargez le PDF/Word depuis le
                    générateur IA (« Mes Ebooks compilés »).
                  </div>
                ) : isPremium ? (
                  <button className="btn-action-download" onClick={handleDownload}>
                    ⬇️ {ebookFormat === 'html' ? 'Télécharger le HTML' : 'Télécharger le PDF'}
                  </button>
                ) : (
                  <button className="btn-action-premium" onClick={onGoPremium}>
                    🔒 Accès complet — Passer Premium
                  </button>
                )}
              </div>
            </div>

            {/* <!-- Colonne détails --> */}
            <div className="info-details-column">
              <h1 className="info-title">{ebook.titre}</h1>
              <p className="info-author">par {ebook.auteur}</p>

              <div className="info-description">
                <h3>Description</h3>
                <p>{ebook.description}</p>
              </div>

              {/* <!-- Métadonnées détaillées --> */}
              <div className="info-metadata">
                <div className="metadata-item">
                  <span className="metadata-label">Catégorie</span>
                  <span className="metadata-value">
                    {CATEGORIE_ICONS[ebook.categorie]} {CATEGORIE_LABELS[ebook.categorie]}
                  </span>
                </div>
                <div className="metadata-item">
                  <span className="metadata-label">Niveau</span>
                  <span className="metadata-value">
                    {ebook.niveau === 'college' ? 'Collège' : 'Lycée'}
                  </span>
                </div>
                {ebook.classe !== 'all' && (
                  <div className="metadata-item">
                    <span className="metadata-label">Classe</span>
                    <span className="metadata-value">{normaliserClassePourComparaison(ebook.classe)}</span>
                  </div>
                )}
                {ebook.matiere && (
                  <div className="metadata-item">
                    <span className="metadata-label">Matière</span>
                    <span className="metadata-value">{ebook.matiere}</span>
                  </div>
                )}
                {/* "Pages" n'a de sens que pour un PDF. Pour un HTML on
                     remplace par un libellé "Format" plus pertinent.
                     Pour un ebook compilé, on affiche le nombre de sections. */}
                {ebookFormat === 'pdf' ? (
                  <div className="metadata-item">
                    <span className="metadata-label">Pages</span>
                    <span className="metadata-value">{ebook.nombrePages}</span>
                  </div>
                ) : ebookFormat === 'compiled' ? (
                  <div className="metadata-item">
                    <span className="metadata-label">Sections</span>
                    <span className="metadata-value">
                      🧠 {ebook.sections?.length || ebook.nombrePages || 0}
                    </span>
                  </div>
                ) : (
                  <div className="metadata-item">
                    <span className="metadata-label">Format</span>
                    <span className="metadata-value">🌐 Page web interactive</span>
                  </div>
                )}
                {/* Taille fichier : non-pertinente pour un ebook compilé
                    (contenu en Firestore, pas de fichier Storage). */}
                {ebookFormat !== 'compiled' && (
                  <div className="metadata-item">
                    <span className="metadata-label">Taille</span>
                    <span className="metadata-value">{formatFileSize(ebook.tailleFichier)}</span>
                  </div>
                )}
                {ebook.annee && (
                  <div className="metadata-item">
                    <span className="metadata-label">Année</span>
                    <span className="metadata-value">{ebook.annee}</span>
                  </div>
                )}
                {ebook.editeur && (
                  <div className="metadata-item">
                    <span className="metadata-label">Éditeur</span>
                    <span className="metadata-value">{ebook.editeur}</span>
                  </div>
                )}
              </div>

              {/* <!-- Statistiques --> */}
              <div className="info-stats">
                <span>👁️ {ebook.nombreVues} vue{ebook.nombreVues > 1 ? 's' : ''}</span>
                <span>⬇️ {ebook.nombreTelechargements} téléchargement{ebook.nombreTelechargements > 1 ? 's' : ''}</span>
              </div>

              {/* <!-- Tags --> */}
              {ebook.tags && ebook.tags.length > 0 && (
                <div className="info-tags">
                  {ebook.tags.map((tag, index) => (
                    <span key={index} className="info-tag">{tag}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODE LECTURE ==================== */}
      {viewMode === 'read' && (
        <div className="viewer-read-panel">

          {/* --- Stratégie COMPILED : rendu Markdown→HTML inline ---
                Le contenu vient directement de Firestore (champ
                `ebook.sections`). Pas d'iframe : on est sur du contenu
                produit en interne par le prof Premium via le générateur
                IA, contrôlé par la modération admin. Pas de risque XSS
                tiers, mais on conserve une classe CSS dédiée pour
                permettre une mise en page typographique propre. */}
          {strategy.kind === 'compiled-render' && (
            <div className="compiled-ebook-wrapper">
              <div
                className="compiled-ebook-content"
                dangerouslySetInnerHTML={{ __html: htmlRiche(compiledHtml) }}
              />
            </div>
          )}

          {/* --- Stratégie 0 : iframe HTML sandboxée (format HTML, Premium) ---
                Sécurité : le sandbox isole le document de l'application
                principale. On autorise les scripts et `same-origin` pour
                permettre aux fiches interactives (intersection observer,
                accordions, polices Google) de fonctionner. On EXCLUT
                délibérément `allow-top-navigation` : un script malveillant
                ne peut pas rediriger PedaClic.
                ────────────────────────────────────────────────────────
                NB sur le téléchargement HTML :
                Quand l'admin a interdit l'export (canDownload === false),
                on resserre le sandbox en SUPPRIMANT `allow-popups` afin
                qu'un script du document ne puisse pas ouvrir une fenêtre
                pointant directement vers l'URL du fichier (et donc la
                proposer au téléchargement). On supprime également
                `allow-forms` (jamais utile pour une fiche pédagogique
                consultative — réduit la surface d'attaque).
                Pour un HTML libre au téléchargement, on conserve la
                permissivité historique. */}
          {/* SÉCURITÉ (déc. 2026) : le HTML est désormais servi depuis une URL
                locale `blob:` (chargée via le SDK authentifié). Une URL blob a
                l'ORIGINE de PedaClic : avec `allow-same-origin`, les scripts du
                document pourraient lire la session Firebase de l'élève. On
                retire donc `allow-same-origin` (origine opaque). Les polices
                Google et les scripts internes fonctionnent toujours ; seul
                l'accès à localStorage/cookies depuis la fiche est perdu. */}
          {strategy.kind === 'html-iframe' && (
            <>
              {(html.chargement || (loading && html.urlLocale)) && (
                <div className="viewer-loading">
                  <div className="loading-spinner"></div>
                  <p>Chargement du document HTML...</p>
                </div>
              )}
              {html.erreur && (
                <div className="viewer-loading" role="alert">
                  <p>⚠️ {html.erreur}</p>
                </div>
              )}
              {html.urlLocale && (
                <iframe
                  src={html.urlLocale}
                  className="pdf-iframe html-iframe"
                  title={ebook.titre}
                  onLoad={handleIframeLoad}
                  style={{ display: loading ? 'none' : 'block' }}
                  sandbox={
                    canDownload
                      ? 'allow-scripts allow-popups allow-forms'
                      /* DL bloqué → on retire allow-popups + allow-forms pour
                         empêcher la « fuite » via window.open / form submit */
                      : 'allow-scripts'
                  }
                  referrerPolicy="no-referrer"
                />
              )}
            </>
          )}

          {/* --- Stratégie 1 : Visualiseur PDF dédié (Premium OU aperçu PDF admin) ---
                 ─────────────────────────────────────────────────────────────
                 IMPORTANT : on n'utilise PLUS l'<iframe> PDF natif ici, car la
                 barre d'outils du navigateur (Chrome/Edge/Firefox) exposait un
                 bouton « Télécharger » qui contournait la règle d'admin
                 (canDownload === false). Le nouveau composant <EbookPdfReader>
                 rend le PDF dans un <canvas> via pdf.js — pas de toolbar
                 navigateur, donc plus de fuite de téléchargement.
                 Le défilement entre les pages est maintenant HORIZONTAL.
                 ───────────────────────────────────────────────────────────── */}
          {strategy.kind === 'iframe' && (
            <>
              <EbookPdfReader
                pdfUrl={strategy.url}
                title={ebook.titre}
                // Le bouton de téléchargement maison n'est rendu QUE si
                // l'admin a explicitement autorisé l'export pour cet ebook
                // ET que l'utilisateur est Premium. Toute autre situation
                // ne rendra simplement aucun bouton (cf. composant).
                canDownload={canDownload && isPremium}
                onDownload={handleDownload}
              />
              {/* Overlay « Premium » pour les non-Premium qui consultent
                  un aperçu (cas où l'admin a fourni un aperçuURL dédié).
                  Conservé tel quel — comportement identique à avant. */}
              {!isPremium && (
                <div className="viewer-premium-overlay">
                  <div className="overlay-content">
                    <div className="overlay-lock">🔒</div>
                    <h3>Aperçu limité à {ebook.pagesApercu} pages</h3>
                    <p>
                      Pour lire l'intégralité de ce document ({ebook.nombrePages} pages)
                      et le télécharger, passez à PedaClic Premium.
                    </p>
                    <button onClick={onGoPremium} className="btn-overlay-premium">
                      Voir les formules Premium
                    </button>
                    <button onClick={onBack} className="btn-overlay-back">
                      Retour à la bibliothèque
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* --- Stratégie 3 : aucun fichier disponible → blocage --- */}
          {strategy.kind === 'blocked' && (
            <div className="viewer-no-preview">
              <div className="no-preview-content">
                <div className="overlay-lock">🔒</div>
                <h3>Document réservé aux abonnés Premium</h3>
                <p>
                  Ce document de {ebook.nombrePages} pages est accessible uniquement
                  avec un abonnement PedaClic Premium.
                </p>
                <button onClick={onGoPremium} className="btn-overlay-premium">
                  Voir les formules Premium
                </button>
                <button onClick={onBack} className="btn-overlay-back">
                  Retour à la bibliothèque
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default EbookViewer;
