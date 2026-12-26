/**
 * ============================================================================
 * PedaClic — Phase 67, étape 6 : génération du module de correction du BACKEND
 * ============================================================================
 * Transforme le code TypeScript du site (corrigerQuiz, traduireReponses…) en un
 * fichier JavaScript CommonJS pour le serveur Railway. Ainsi le serveur corrige
 * EXACTEMENT comme le site : aucune recopie à la main, aucune divergence.
 *
 * Utilisation (après toute modification de src/utils/correctionQuizAvance.ts
 * ou de src/utils/sujetSansCorrige.ts) :
 *     node scripts/phase67/generer-correction-backend.mjs
 * puis copier scripts/phase67/sortie/correction-partagee.cjs dans le backend :
 *     pedaclic-backend/lib/evaluations/correction-partagee.js
 * ============================================================================
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const sortie = path.join(ici, 'sortie', 'correction-partagee.cjs');

await build({
  entryPoints: [path.join(ici, 'correction-partagee.entree.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: sortie,
  legalComments: 'none',
  banner: {
    js:
      '/* ⚠ FICHIER GÉNÉRÉ — NE PAS MODIFIER À LA MAIN.\n' +
      ' * Source : dépôt pedaclic-frontend, src/utils/correctionQuizAvance.ts et sujetSansCorrige.ts, justificationQcm.ts\n' +
      ' * Générateur : scripts/phase67/generer-correction-backend.mjs\n' +
      ` * Généré le ${new Date().toISOString()} */`,
  },
});

// Vérification : le module se charge et expose les fonctions attendues
const { createRequire } = await import('node:module');
const m = createRequire(import.meta.url)(sortie);
for (const nom of ['corrigerQuiz', 'traduireReponses', 'sansUndefined', 'repartirPoints', 'nettoyerJustifications', 'VERSION_CORRECTION', 'TYPES_EXCLUS']) {
  if (m[nom] === undefined) throw new Error(`Export manquant : ${nom}`);
}
console.log(`✅ Module généré (${fs.statSync(sortie).size} octets), version de correction ${m.VERSION_CORRECTION} :\n   ${sortie}`);
