// ============================================================
// PedaClic — Phase 67, étape 4 : tests du détecteur de sorties
// Usage : node scripts/tests-phase67/test-etape4.mjs
// Simule les signaux du navigateur (sans navigateur).
// ============================================================
import ts from 'typescript';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const js = ts.transpileModule(fs.readFileSync('src/utils/detecteurSorties.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { DetecteurSorties } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

let ok = 0;
const test = (nom, fn) => { fn(); ok++; console.log('  ✔', nom); };
const nouveau = () => { const inc = []; return { d: new DetecteurSorties(2000, (i) => inc.push(i)), inc }; };

test('changement d\'application (blur + page cachée) = UN seul incident « onglet_cache »', () => {
  const { d, inc } = nouveau();
  d.perteFocus(1000, false); d.pageCachee(1010);
  d.retourPossible(9000, true, true); d.retourPossible(9010, true, true);
  assert.equal(inc.length, 1); assert.equal(inc[0].type, 'onglet_cache'); assert.equal(inc[0].dureeMs, 8000);
});
test('absence courte (< 2 s : notification, clavier) ignorée', () => {
  const { d, inc } = nouveau();
  d.perteFocus(1000, false); d.retourPossible(2500, true, true);
  assert.equal(inc.length, 0);
});
test('clic dans une vidéo intégrée (focus vers iframe) ignoré', () => {
  const { d, inc } = nouveau();
  d.perteFocus(1000, true); d.retourPossible(60000, true, true);
  assert.equal(inc.length, 0);
});
test('perte de focus longue (autre fenêtre) = « perte_focus »', () => {
  const { d, inc } = nouveau();
  d.perteFocus(0, false); d.retourPossible(5000, true, true);
  assert.equal(inc[0].type, 'perte_focus');
});
test('pas de retour tant que la page est cachée ou sans focus', () => {
  const { d, inc } = nouveau();
  d.pageCachee(0); d.retourPossible(5000, false, true); d.retourPossible(6000, true, false);
  assert.equal(inc.length, 0); assert.equal(d.absent, true);
  d.retourPossible(7000, true, true); assert.equal(inc.length, 1);
});
test('sortie du plein écran seule = incident immédiat', () => {
  const { d, inc } = nouveau();
  d.sortiePleinEcran(100, true);
  assert.equal(inc.length, 1); assert.equal(inc[0].type, 'sortie_plein_ecran'); assert.equal(inc[0].dureeMs, null);
});
test('sortie du plein écran PENDANT un départ = pas de double comptage', () => {
  const { d, inc } = nouveau();
  d.pageCachee(0); d.sortiePleinEcran(10, false); d.retourPossible(9000, true, true);
  assert.equal(inc.length, 1); assert.equal(inc[0].type, 'onglet_cache');
});
test('trois départs successifs = trois incidents', () => {
  const { d, inc } = nouveau();
  for (const t of [0, 20000, 40000]) { d.pageCachee(t); d.retourPossible(t + 5000, true, true); }
  assert.equal(inc.length, 3);
});
test('après arrêt (copie remise), plus aucun incident', () => {
  const { d, inc } = nouveau();
  d.arreter(); d.pageCachee(0); d.retourPossible(9000, true, true); d.sortiePleinEcran(10000, true);
  assert.equal(inc.length, 0);
});
console.log(`\n✅ ${ok} tests réussis`);
