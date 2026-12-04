/** Runtime product flows against the real UI/domain. Minimal DOM, not browser rendering. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { create, fillAll, plain } from './helpers/ui-harness.js';
import { Training } from '../src/domain/training.js';
import { ExerciseLibrary } from '../src/domain/exercises.js';
import { EQUIPMENT, MUSCLES, GOALS } from '../src/domain/catalog.js';

function generate(e, type = 'program', goal = 'hypertrophy') {
  e.app.generatorSetup(type);
  for (const [id, value] of Object.entries({ 'gen-goal': goal, 'gen-days': '3', 'gen-duration': '60', 'gen-experience': 'intermediate' })) e.el(id).value = value;
  EQUIPMENT.forEach(item => { e.el('gen-equipment-' + item.id).checked = true; });
  MUSCLES.forEach(item => { e.el('gen-muscle-' + item.id).checked = type === 'day' && ['chest', 'biceps'].includes(item.id); });
  e.app.generateWorkout();
  assert.equal(e.app.testing.getView(), 'generated', e.el('generation-error').textContent);
}
function startGeneratedProgram(e) {
  generate(e); e.app.setGeneratedName('Programma personale'); e.app.saveGenerated(true);
  const state = e.app.getState(), plan = state.plans[0];
  assert.ok(plan, e.el('toast').textContent);
  e.app.start(plan.id, plan.days[0].id);
  if (!e.app.getState().draft) e.app.beginPrepared();
  assert.ok(e.app.getState().draft);
  return plan;
}

for (const goal of GOALS) test(`Generated ${goal.id} program passes the actual editor, registry and persisted state flow`, () => {
  const e = create(); generate(e, 'program', goal.id); e.app.setGeneratedName('Tre giorni · ' + goal.label);
  e.app.editGenerated();
  const editor = e.app.testing.getEditor();
  const di = editor.days.findIndex(day => day.exercises.some(ex => ['weight','assist'].includes(ex.mode)));
  const ei = di < 0 ? 0 : editor.days[di].exercises.findIndex(ex => ['weight','assist'].includes(ex.mode));
  if (di >= 0) e.app.setExercise(di, ei, 'load', '42.5');
  e.app.setExercise(0, 0, 'targetRPE', '7.5'); e.app.saveEditor();
  const state = e.app.getState();
  assert.equal(state.plans.length, 1);
  assert.equal(state.plans[0].days.length, 3);
  assert.equal(state.profile.mainPlanId, state.plans[0].id);
  if (di >= 0) assert.equal(state.plans[0].days[di].exercises[ei].load, 42.5);
  assert.equal(state.plans[0].days[0].exercises[0].rir, 2.5);
  assert.equal(state.plans[0].days[0].exercises[0].targetRPE, 7.5);
  assert.equal(state.sessions.length, 0);
  assert.deepEqual(Training.validateState(state), []);
  for (const exercise of state.plans[0].days.flatMap(day => day.exercises)) assert.ok(ExerciseLibrary.findEntry(state, exercise));
  const reloaded = create(e.storage).app.getState();
  assert.deepEqual(reloaded, state);
});

test('Generated workout saves complete RPE results, stops its clock and preserves the plan', () => {
  const e = create(), plan = plain(startGeneratedProgram(e));
  e.advanceTime(31 * 60 * 1000); fillAll(e); e.app.finish(false);
  const state = e.app.getState(), session = state.sessions.at(-1);
  assert.equal(state.draft, null, e.el('toast').textContent);
  assert.equal(session.status, 'complete'); assert.equal(session.advance, true);
  assert.equal(session.clock.runningSince, null);
  assert.equal(Training.elapsedSeconds(session), 31 * 60);
  assert.deepEqual(state.plans[0], plan);
  assert.deepEqual(Training.validateState(state), []);
  assert.ok(session.exercises.every(ex => ex.actual.every(row => row.done && row.rpe === 8 && row.rir === 2)));
});

test('Allenami oggi updates canonical exercise history without changing main-plan rotation', () => {
  const e = create(); generate(e); e.app.saveGenerated(true);
  const original = e.app.getState(), plan = original.plans[0], dayBefore = e.core.nextDay(original, plan).id;
  generate(e, 'day'); e.app.prepareGeneratedDay(); e.app.startGeneratedDay();
  e.advanceTime(25 * 60 * 1000); fillAll(e); e.app.finish(false);
  const state = e.app.getState(), session = state.sessions.at(-1);
  assert.equal(state.draft, null, e.el('toast').textContent);
  assert.equal(session.planId, null); assert.equal(session.advance, false);
  assert.equal(state.profile.mainPlanId, original.profile.mainPlanId);
  assert.equal(e.core.nextDay(state, state.plans[0]).id, dayBefore);
  assert.deepEqual(state.plans, original.plans);
  assert.deepEqual(Training.validateState(state), []);
  for (const exercise of session.exercises) assert.equal(ExerciseLibrary.timeline(state, exercise)[0].sessionId, session.id);
});

test('Concluding after skipped exercises preserves entered sets as a valid partial session', () => {
  const e = create(); startGeneratedProgram(e);
  const before = e.app.getState();
  const first = before.draft.exercises[0];
  e.app.setActual(0, 0, 'reps', String(first.max));
  if (['weight', 'assist'].includes(first.mode)) e.app.setActual(0, 0, 'load', '20');
  e.app.setActual(0, 0, 'rpe', '8'); e.app.toggleSet(0, 0);
  for (let i = 0; i < before.draft.exercises.length; i++) e.app.skipExercise(i);
  e.app.finish(false);
  const state = e.app.getState();
  assert.equal(state.draft, null, e.el('toast').textContent);
  assert.equal(state.sessions.at(-1).status, 'partial');
  assert.equal(state.sessions.at(-1).advance, false);
  assert.equal(state.sessions.at(-1).exercises[0].actual[0].done, true);
  assert.deepEqual(Training.validateState(state), []);
});

test('A resumed stored workout retains its entered RPE and elapsed time after backgrounding', () => {
  const e = create(); startGeneratedProgram(e);
  e.advanceTime(5 * 60 * 1000);
  const first = e.app.getState().draft.exercises[0];
  e.app.setActual(0, 0, 'reps', String(first.max));
  if (['weight', 'assist'].includes(first.mode)) e.app.setActual(0, 0, 'load', '20');
  e.app.setActual(0, 0, 'rpe', '7.5'); e.app.toggleSet(0, 0);
  const before = e.app.getState().draft;
  const reloaded = create(e.storage); reloaded.advanceTime(35 * 60 * 1000); reloaded.app.resume();
  const after = reloaded.app.getState().draft;
  assert.deepEqual(after.exercises[0].actual[0], before.exercises[0].actual[0]);
  assert.equal(Training.elapsedSeconds(after, reloaded.now()), 35 * 60);
  assert.deepEqual(Training.validateState(reloaded.app.getState()), []);
});
