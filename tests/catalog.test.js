import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CATALOG, CATALOG_VERSION, MUSCLES, EQUIPMENT, GOALS, getCatalogExercise, prescription, toOccurrence } from '../src/domain/catalog.js';
import { PassoCore } from '../src/domain/progression.js';

test('Catalog contains at least ten unique useful definitions for each of twelve primary groups', () => {
  assert.equal(MUSCLES.length, 12);
  assert.ok(CATALOG.length >= 120);
  assert.equal(new Set(CATALOG.map(ex => ex.id)).size, CATALOG.length);
  assert.equal(new Set(CATALOG.map(ex => ex.name)).size, CATALOG.length);
  for (const muscle of MUSCLES) assert.ok(CATALOG.filter(ex => ex.primaryMuscle === muscle.id).length >= 10, muscle.label);
});

test('Every exercise has valid equipment, actual cues, anatomy, alternatives and all goal prescriptions', () => {
  const muscleIds = new Set(MUSCLES.map(item => item.id)), equipmentIds = new Set(EQUIPMENT.map(item => item.id));
  for (const ex of CATALOG) {
    assert.match(ex.id, /^[A-Za-z0-9_-]+$/);
    assert.equal(ex.catalogVersion, CATALOG_VERSION);
    assert.ok(ex.equipment.length && ex.equipment.every(id => equipmentIds.has(id)), ex.id);
    assert.ok(ex.primaryMuscles.includes(ex.primaryMuscle) && ex.primaryMuscles.every(id => muscleIds.has(id)));
    assert.ok(ex.secondaryMuscles.every(id => muscleIds.has(id) && !ex.primaryMuscles.includes(id)));
    assert.equal(ex.instructions.length, 3);
    assert.ok(ex.instructions.every(cue => cue.length >= 25), ex.id);
    assert.equal(ex.alternatives.length, 4);
    for (const id of ex.alternatives) {
      const alternative = getCatalogExercise(id);
      assert.ok(alternative && alternative.id !== ex.id);
      assert.equal(alternative.primaryMuscle, ex.primaryMuscle);
    }
    for (const goal of GOALS) assert.deepEqual(ex.prescriptions[goal.id], prescription(ex, goal.id));
  }
});

test('All catalog prescriptions form valid plan occurrences with no invented starting load', () => {
  for (const ex of CATALOG) for (const goal of GOALS) {
    const occurrence = toOccurrence(ex, { id: 'check-exercise', goal: goal.id });
    const plan = { id: 'check-plan', name: 'Validazione', revision: 1, days: [{ id: 'check-day', name: 'Giorno', exercises: [occurrence] }] };
    assert.deepEqual(PassoCore.validatePlan(plan), [], `${ex.id}/${goal.id}`);
    assert.equal(occurrence.load, null);
    assert.equal(occurrence.key, ex.id);
    assert.equal(occurrence.catalogId, ex.id);
    assert.equal(occurrence.targetRPE, 10 - occurrence.rir);
  }
});

test('Catalog is deeply immutable and occurrences do not share mutable anatomy arrays', () => {
  assert.throws(() => { CATALOG[0].name = 'Modificato'; }, TypeError);
  assert.throws(() => { CATALOG[0].instructions.push('Modificato'); }, TypeError);
  const occurrence = toOccurrence(CATALOG[0]);
  occurrence.primaryMuscles.push('core');
  assert.deepEqual(CATALOG[0].primaryMuscles, ['chest']);
});

test('Bodyweight, timed, assisted and per-dumbbell identities keep their measurement meaning', () => {
  assert.equal(toOccurrence('iv-db-bench').unit, 'kg-each');
  assert.equal(toOccurrence('iv-goblet-squat').unit, 'kg-total');
  assert.equal(toOccurrence('iv-db-overhead-extension').unit, 'kg-total');
  const plank = toOccurrence('iv-plank', { goal: 'strength' });
  assert.equal(plank.mode, 'time'); assert.equal(plank.unit, 'sec'); assert.equal(plank.min, 20);
  assert.equal(toOccurrence('iv-assisted-pull-up').mode, 'assist');
  assert.equal(toOccurrence('iv-push-up').unit, 'body');
});

test('Beginner strength does not prescribe advanced low-rep loading or failure', () => {
  const result = prescription('iv-db-bench', 'strength', { experience: 'beginner' });
  assert.equal(result.sets, 2); assert.equal(result.min, 8); assert.equal(result.max, 10); assert.equal(result.targetRPE, 7);
  const advanced = prescription('iv-bench-press', 'strength', { experience: 'advanced' });
  assert.equal(advanced.min, 4); assert.equal(advanced.max, 6); assert.equal(advanced.rest, 180);
});

test('Fat-loss and toning goals disclose their effective muscle-training template', () => {
  assert.equal(prescription('iv-bench-press', 'fat_loss').effectiveGoal, 'maintenance');
  assert.equal(prescription('iv-bench-press', 'toning').effectiveGoal, 'hypertrophy');
});

test('Complex Nordic and hinge movements do not receive endurance sets of twenty repetitions', () => {
  assert.ok(prescription('iv-nordic-assisted', 'endurance').max <= 10);
  assert.ok(prescription('iv-conventional-deadlift', 'endurance').max <= 10);
  assert.ok(prescription('iv-seated-leg-curl', 'endurance').min >= 15);
});

test('Unknown catalog identity or training goal fails explicitly', () => {
  assert.equal(getCatalogExercise('unknown'), null);
  assert.throws(() => toOccurrence('unknown'), /catalogo/);
  assert.throws(() => prescription(CATALOG[0], 'random-goal'), /Obiettivo/);
});

test('Supabase seed is identical to the shipped offline catalog and updates only its version', async () => {
  const sql = await readFile(new URL('../supabase/seed-catalog.sql', import.meta.url), 'utf8');
  const match = sql.match(/\$ironvale_catalog\$([\s\S]+?)\$ironvale_catalog\$/);
  assert.ok(match);
  assert.deepEqual(JSON.parse(match[1]), CATALOG);
  assert.match(sql, /on conflict \(id\) do update/);
  assert.match(sql, /catalog_version <= excluded.catalog_version/);
});

test('Every equipment filter actually serves at least one catalog exercise', () => {
  for (const equipment of EQUIPMENT) assert.ok(CATALOG.some(ex => ex.equipment.includes(equipment.id)), equipment.id);
});
