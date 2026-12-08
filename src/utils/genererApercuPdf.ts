/**
 * ============================================================================
 * GÉNÉRATION AUTOMATIQUE D'UN PDF D'APERÇU — PedaClic (déc. 2026)
 * ============================================================================
 * Contexte : storage.rules réserve désormais le PDF complet (ebooks/pdf)
 * aux abonnés Premium. Les élèves gratuits ne lisent plus que l'aperçu
 * stocké dans ebooks/previews (lecture publique).
 *
 * Ce module fabrique cet aperçu côté navigateur (chez l'admin) :
 *   1. pdf.js rend les N premières pages du PDF dans des <canvas> ;
 *   2. chaque page est convertie en image JPEG ;
 *   3. jsPDF assemble ces images dans un nouveau PDF.
 * Le PDF obtenu ne contient QUE ces N pages (sous forme d'images) : il est
 * impossible d'en extraire la suite du document.
 * ============================================================================
 */

/** Résolution de rendu : 1,5 × la taille PDF native (lisible, poids raisonnable). */
const ECHELLE_RENDU = 1.5;
/** Qualité JPEG (0–1) : compromis netteté du texte / taille du fichier. */
const QUALITE_JPEG = 0.82;

/**
 * Construit un PDF d'aperçu limité aux `nbPages` premières pages.
 *
 * @param source  Fichier PDF complet (File/Blob) ou ses octets
 * @param nbPages Nombre de pages à conserver (≥ 1)
 * @returns       Blob `application/pdf` prêt à être téléversé
 */
export async function genererApercuPdf(
  source: Blob | Uint8Array,
  nbPages: number
): Promise<Blob> {
  // Chargement dynamique : pdf.js et jsPDF ne pèsent sur le bundle
  // que dans l'espace admin, au moment de l'upload.
  const pdfjs = await import('pdfjs-dist');
  const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  const { default: jsPDF } = await import('jspdf');

  const data = source instanceof Uint8Array
    ? source
    : new Uint8Array(await source.arrayBuffer());

  const pdfDoc = await pdfjs.getDocument({ data }).promise;
  try {
    const total = Math.min(Math.max(1, nbPages), pdfDoc.numPages);
    let sortie: InstanceType<typeof jsPDF> | null = null;

    for (let n = 1; n <= total; n++) {
      const page = await pdfDoc.getPage(n);
      // Dimensions natives en points PDF (1 pt = 1/72 pouce) → reprises telles
      // quelles pour la page de sortie : l'aperçu garde le format d'origine.
      const vueNative = page.getViewport({ scale: 1 });
      const vue = page.getViewport({ scale: ECHELLE_RENDU });

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vue.width);
      canvas.height = Math.floor(vue.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D indisponible');
      // Fond blanc : sinon les zones transparentes deviennent noires en JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vue }).promise;

      const image = canvas.toDataURL('image/jpeg', QUALITE_JPEG);
      const largeur = vueNative.width;
      const hauteur = vueNative.height;
      const orientation = largeur > hauteur ? 'landscape' : 'portrait';

      if (!sortie) {
        sortie = new jsPDF({ unit: 'pt', format: [largeur, hauteur], orientation });
      } else {
        sortie.addPage([largeur, hauteur], orientation);
      }
      sortie.addImage(image, 'JPEG', 0, 0, largeur, hauteur);

      // Libération mémoire du canvas (important pour les PDF volumineux).
      canvas.width = 0;
      canvas.height = 0;
    }

    if (!sortie) throw new Error('Aucune page à inclure dans l\'aperçu');
    return sortie.output('blob');
  } finally {
    await pdfDoc.destroy();
  }
}
