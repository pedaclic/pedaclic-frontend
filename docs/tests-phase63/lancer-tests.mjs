// PedaClic — Phase 63 : compile les tests avec esbuild (déjà installé) puis les lance.
// Usage : node docs/tests-phase63/lancer-tests.mjs [fichier-quiz.html]
import { build } from 'esbuild';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = join(tmpdir(), `tests-phase63-${process.pid}.mjs`);
await build({
  entryPoints: [join(ici, 'tests-import.ts')],
  bundle: true, platform: 'node', format: 'esm', outfile: sortie, logLevel: 'error',
});
process.argv[2] = process.argv[2] || join(ici, 'Quiz_Formes_de_phrases_6e.html');
await import(pathToFileURL(sortie).href);
