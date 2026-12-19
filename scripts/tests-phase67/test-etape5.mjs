// ============================================================
// PedaClic — Phase 67, étape 5 : tests des règles de la salle de contrôle
// Usage : node scripts/tests-phase67/test-etape5.mjs
// ============================================================
import ts from 'typescript';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const charger = async (fichier) => {
  const js = ts.transpileModule(fs.readFileSync(fichier, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
};
const { calculerProlongations, verifierModification, PROLONGATION_MAX } = await charger('src/utils/controleEvaluation.ts');
// echeanceParticipant (types) : même formule que les règles et le serveur
const { echeanceParticipant } = await charger('src/types/evaluationSurveillee.types.ts');

let ok = 0;
const test = (nom, fn) => { fn(); ok++; console.log('  ✔', nom); };
const MIN = 60_000;

// ---------- Prolongation ----------
test('seuls les élèves en attente ou en cours sont prolongés', () => {
  const { maj } = calculerProlongations([
    { eleveId: 'a', etat: 'en_cours' }, { eleveId: 'b', etat: 'en_attente', prolongationMinutes: 5 },
    { eleveId: 'c', etat: 'termine' }, { eleveId: 'd', etat: 'interrompu' }, { eleveId: 'e', etat: 'absent' },
  ], 10);
  assert.deepEqual(maj, [{ eleveId: 'a', prolongationMinutes: 10 }, { eleveId: 'b', prolongationMinutes: 15 }]);
});
test(`plafond de ${PROLONGATION_MAX} min (même valeur que les règles Firestore)`, () => {
  const { maj, plafonnes } = calculerProlongations([
    { eleveId: 'a', etat: 'en_cours', prolongationMinutes: 115 }, { eleveId: 'b', etat: 'en_cours', prolongationMinutes: 120 },
  ], 10);
  assert.deepEqual(maj, [{ eleveId: 'a', prolongationMinutes: 120 }]);
  assert.equal(plafonnes, 1);
  const regles = fs.readFileSync('firestore.rules', 'utf8');
  assert.ok(regles.includes(`request.resource.data.prolongationMinutes <= ${PROLONGATION_MAX}`));
});
test('durées invalides refusées', () => {
  for (const m of [0, -5, 2.5, 121, NaN]) assert.throws(() => calculerProlongations([], m), /Durée invalide/);
});
test("le temps ajouté repousse l'échéance, même au-delà de la fermeture du créneau", () => {
  const session = { finLe: { toMillis: () => 30 * MIN }, dureeMinutes: 10 };
  const p = (prolong, debut) => ({ demarreLe: { toMillis: () => debut }, prolongationMinutes: prolong });
  assert.equal(echeanceParticipant(session, p(0, 0)), 10 * MIN);
  assert.equal(echeanceParticipant(session, p(10, 0)), 20 * MIN);
  assert.equal(echeanceParticipant(session, p(15, 25 * MIN)), 45 * MIN); // créneau fermé à 30, +15
});

// ---------- Modification avant l'ouverture ----------
const T = Date.UTC(2026, 11, 20, 8, 0);
const base = { titre: 'Devoir', debut: new Date(T), fin: new Date(T + 60 * MIN), dureeMinutes: 30, seuilSorties: 3, notifier: true };
test('modification correcte acceptée', () => {
  assert.equal(verifierModification(base, T - MIN), null);
  assert.equal(verifierModification({ ...base, dureeMinutes: null, seuilSorties: 0 }, T - MIN), null);
});
test('modifications incohérentes refusées avec un message clair', () => {
  assert.match(verifierModification({ ...base, titre: '  ' }, T - MIN), /titre/);
  assert.match(verifierModification({ ...base, fin: new Date(T) }, T - MIN), /après l'ouverture/);
  assert.match(verifierModification(base, T + 61 * MIN), /déjà passée/);
  assert.match(verifierModification({ ...base, dureeMinutes: 90 }, T - MIN), /dépasse/);
  assert.match(verifierModification({ ...base, dureeMinutes: 0 }, T - MIN), /1 à 600/);
  assert.match(verifierModification({ ...base, seuilSorties: 25 }, T - MIN), /0 \(illimité\) et 20/);
  assert.match(verifierModification({ ...base, debut: new Date('x') }, T - MIN), /invalides/);
});

console.log(`\n✅ ${ok} tests réussis`);
