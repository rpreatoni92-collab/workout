import test from 'node:test';
import assert from 'node:assert/strict';
import { Generator } from '../src/domain/generator.js';
import { GOALS, getCatalogExercise, toOccurrence } from '../src/domain/catalog.js';
import { PassoCore } from '../src/domain/progression.js';

const NOW = '2026-12-03T12:00:00Z';
const options = patch => ({ seed: 'ironvale-test', now: NOW, ...patch });
const finished = (id, when, occurrences, patch = {}) => ({ id, planId: null, status: 'complete', startedAt: when, endedAt: when,
  exercises: occurrences.map(ex => ({ ...ex, technique: 'ok', pain: false, actual: [{ load: 20, reps: 10, rpe: 7, rir: 3, done: true }] })), ...patch });

test('A complete editable 1–3 day program is valid for every goal and experience level', () => {
  for (const goal of GOALS) for (const experience of ['beginner', 'intermediate', 'advanced']) for (const days of [1, 2, 3]) {
    const plan = Generator.generateProgram(options({ goal: goal.id, experience, days }));
    assert.deepEqual(PassoCore.validatePlan(plan), [], `${goal.id}/${experience}/${days}`);
    assert.equal(plan.days.length, days);
    for (const day of plan.days) {
      assert.equal(new Set(day.exercises.map(ex => ex.key)).size, day.exercises.length);
      assert.ok(day.exercises.some(ex => ex.primaryMuscles.includes('quadriceps')));
      assert.ok(day.exercises.some(ex => ex.primaryMuscles.includes('back')));
      assert.ok(day.exercises.some(ex => ex.primaryMuscles.includes('core')));
      assert.ok(day.exercises.some(ex => ex.primaryMuscles.some(group => ['hamstrings', 'glutes'].includes(group))));
      assert.ok(day.exercises.every(ex => ex.load === null));
      if (experience === 'beginner') assert.ok(day.exercises.every(ex => getCatalogExercise(ex.catalogId).difficulty === 'beginner'));
    }
  }
});

test('Same inputs are reproducible; another seed changes the proposed selection', () => {
  assert.deepEqual(Generator.generateProgram(options()), Generator.generateProgram(options()));
  const one = Generator.generateDay(options({ muscles: ['chest', 'biceps'] }));
  const two = Generator.generateDay(options({ muscles: ['chest', 'biceps'], seed: 'another-choice' }));
  assert.notDeepEqual(one.exercises.map(ex => ex.key), two.exercises.map(ex => ex.key));
});

test('Today targets selected muscles, includes each and cannot carry plan advancement', () => {
  const day = Generator.generateDay(options({ muscles: ['chest', 'biceps'] }));
  assert.ok(day.exercises.some(ex => ex.primaryMuscles.includes('chest')));
  assert.ok(day.exercises.some(ex => ex.primaryMuscles.includes('biceps')));
  assert.ok(day.exercises.every(ex => ex.primaryMuscles.some(muscle => ['chest', 'biceps'].includes(muscle))));
  assert.equal(Object.hasOwn(day, 'planId'), false);
  assert.equal(Object.hasOwn(day, 'advance'), false);
  assert.equal(new Set(day.exercises.map(ex => ex.key)).size, day.exercises.length);
});

test('Available equipment is strictly honored, including support benches', () => {
  const allowed = ['dumbbells', 'bench'];
  const plan = Generator.generateProgram(options({ equipment: allowed, days: 3, experience: 'beginner' }));
  for (const ex of plan.days.flatMap(day => day.exercises)) assert.ok(getCatalogExercise(ex.catalogId).equipment.every(id => [...allowed, 'bodyweight'].includes(id)));
  const day = Generator.generateDay(options({ equipment: ['dumbbells'], muscles: ['biceps', 'quadriceps'] }));
  assert.ok(day.exercises.every(ex => !getCatalogExercise(ex.catalogId).equipment.includes('bench')));
  const machines = Generator.generateProgram(options({ equipment: ['machine'], experience: 'beginner' }));
  assert.ok(machines.days.every(d => d.exercises.some(ex => ex.primaryMuscles.includes('hamstrings'))));
});

test('A bodyweight-only full body does not fabricate a pulling station or replace rows with unrelated movements', () => {
  assert.throws(() => Generator.generateProgram(options({ equipment: ['bodyweight'] })), /tirata/);
  assert.throws(() => Generator.generateDay(options({ equipment: ['bodyweight'], muscles: ['biceps'] })), /Nessun esercizio/);
  const day = Generator.generateDay(options({ equipment: ['bodyweight'], muscles: ['chest', 'core'] }));
  assert.ok(day.exercises.every(ex => ['body', 'time'].includes(ex.mode)));
});

test('Random replacement preserves the day, occurrence slot and other exercises without duplicates', () => {
  const original = Generator.generateDay(options({ muscles: ['chest', 'biceps'], duration: 60 }));
  const before = JSON.parse(JSON.stringify(original)), id = original.exercises[0].id;
  const changed = Generator.replaceExercise(original, id, options({ seed: 'replacement' }));
  assert.deepEqual(original, before);
  assert.equal(changed.exercises[0].id, id);
  assert.notEqual(changed.exercises[0].key, original.exercises[0].key);
  assert.equal(changed.exercises[0].primaryMuscles[0], original.exercises[0].primaryMuscles[0]);
  assert.deepEqual(changed.exercises.slice(1), original.exercises.slice(1));
  assert.equal(new Set(changed.exercises.map(ex => ex.key)).size, changed.exercises.length);
});

test('Replacement rejects an exercise with actual entered results', () => {
  const day = Generator.generateDay(options({ muscles: ['chest'] }));
  day.exercises[0].actual = [{ load: 40, reps: 8, rir: 2, done: false }];
  assert.throws(() => Generator.replaceExercise(day, day.exercises[0].id, options()), /risultati/);
});

test('Recent painful exercises are excluded, historical or future flags do not silently block forever', () => {
  const painful = toOccurrence('iv-db-bench');
  const recent = finished('recent', '2026-12-02T12:00:00Z', [painful]); recent.exercises[0].pain = true;
  const day = Generator.generateDay(options({ muscles: ['chest'], state: { sessions: [recent] }, duration: 90 }));
  assert.ok(day.exercises.every(ex => ex.key !== painful.key));
  assert.ok(day.warnings.some(warning => warning.includes('dolore')));
  const future = { ...recent, id: 'future', endedAt: '2027-01-01T10:00:00Z' };
  const result = Generator.generateDay(options({ muscles: ['chest'], state: { sessions: [future] } }));
  assert.equal(result.warnings.some(warning => warning.includes('dolore')), false);
});

test('Recent workload warning counts actual sets and ignores demos, future entries and empty prescriptions', () => {
  const ex = toOccurrence('iv-db-bench');
  const recent = finished('recent', '2026-12-02T12:00:00Z', [ex]);
  recent.exercises[0].actual = Array.from({ length: 6 }, () => ({ done: true, reps: 10, load: 20 }));
  const day = Generator.generateDay(options({ muscles: ['chest'], state: { sessions: [recent] } }));
  assert.ok(day.warnings.some(warning => warning.includes('48 ore')));
  const demo = { ...recent, planId: 'p-demo', id: 's-demo-0' };
  assert.equal(Generator.generateDay(options({ muscles: ['chest'], state: { sessions: [demo] } })).warnings.some(w => w.includes('48 ore')), false);
});

test('Time budget reduces accessory volume before shortening prescribed rest and discloses overrun', () => {
  const short = Generator.generateProgram(options({ duration: 15, goal: 'strength' }));
  assert.ok(short.days.every(day => day.exercises.every(ex => ex.sets <= 2)));
  assert.ok(short.days.some(day => day.warnings.some(warning => warning.includes('minuti'))));
  assert.ok(short.days.flatMap(day => day.exercises).some(ex => ex.rest >= 180));
});

test('One-day and fat-loss templates contain transparent limitations', () => {
  const plan = Generator.generateProgram(options({ days: 1, goal: 'fat_loss' }));
  assert.ok(plan.warnings.some(warning => warning.includes('due giorni')));
  assert.ok(plan.warnings.some(warning => warning.includes('dimagrimento localizzato')));
});

test('Invalid options are rejected, not silently mapped to a different workout', () => {
  for (const value of [{ days: 0 }, { days: 4 }, { days: 1.5 }, { duration: 0 }, { duration: Infinity }, { experience: 'unknown' }, { equipment: ['unknown'] }, { goal: 'unknown' }, { now: 'invalid' }])
    assert.throws(() => Generator.generateProgram(options(value)), { code: 'generator-options' });
  assert.throws(() => Generator.generateDay(options()), /Scegli/);
  assert.throws(() => Generator.generateDay(options({ muscles: ['unknown'] })), /Gruppo/);
  assert.throws(() => Generator.generateDay(options({ muscles: ['toString'] })), /Gruppo/);
  assert.throws(() => Generator.generateDay(options({ muscles: 'chest' })), /selezione/);
  assert.throws(() => Generator.generateProgram(options({ experience: 'constructor' })), /Esperienza/);
  assert.deepEqual(PassoCore.validatePlan(Generator.generateProgram(options({ duration: 180 }))), []);
});
