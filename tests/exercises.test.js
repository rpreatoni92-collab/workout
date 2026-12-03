import test from 'node:test';
import assert from 'node:assert/strict';
import { ExerciseLibrary as E } from '../src/domain/exercises.js';
import { PassoCore } from '../src/domain/progression.js';

const AS_OF = '2026-12-02T12:00:00Z';
const clone = value => JSON.parse(JSON.stringify(value));
const exercise = (patch = {}) => ({ id: 'occ-a', key: 'movement-a', name: 'Esercizio personale', variant: 'Bilanciere',
  mode: 'weight', unit: 'kg-total', sets: 3, min: 8, max: 12, load: 50, step: 2.5, rir: 2, rest: 90, note: '', ...patch });
const plan = (id = 'plan-a', ex = exercise()) => ({ id, name: id, revision: 1,
  days: [{ id: `${id}-day`, name: 'Giorno A', exercises: [ex] }] });
const session = (id, date, ex = exercise(), patch = {}) => ({ id, planId: 'plan-a', planName: 'Scheda originale', dayId: 'plan-a-day', dayName: 'Giorno originale',
  status: 'complete', advance: true, startedAt: `${date}T10:00:00Z`, endedAt: `${date}T11:00:00Z`,
  exercises: [{ ...clone(ex), actual: Array.from({ length: ex.sets }, () => ({ load: ex.load, reps: ex.max, rir: 2, done: true })), technique: 'ok', pain: false }], ...patch });
const state = (patch = {}) => ({ version: 1, demo: false, profile: { name: 'Test', mainPlanId: 'plan-a' }, plans: [plan()], sessions: [], draft: null, ...patch });
const migrated = (patch = {}) => E.migrateState(state(patch));
const ref = (s, ex = exercise(), options = {}) => E.currentReference(s, ex, { asOf: AS_OF, ...options });

test('Migration preserves every original plan, historical result and open draft', () => {
  const source = state({ sessions: [session('s1', '2026-11-25')], draft: session('open', '2026-12-02', exercise(), { status: 'draft', endedAt: null }) });
  const before = clone(source), result = E.migrateState(source);
  assert.equal(result.version, 2);
  assert.equal(result.exercises.length, 1);
  assert.deepEqual(result.plans, before.plans);
  assert.deepEqual(result.sessions, before.sessions);
  assert.deepEqual(result.draft, before.draft);
  assert.deepEqual(source, before);
  assert.deepEqual(E.validateRegistry(result), []);
});

test('Migration is deterministic and v2 migration is idempotent', () => {
  const source = state(), one = E.migrateState(source), two = E.migrateState(source);
  assert.deepEqual(one, two);
  assert.deepEqual(E.migrateState(one), one);
  assert.notEqual(E.migrateState(one), one);
});

test('Same old key and exact variant share an identity through days and plans', () => {
  const source = state({ plans: [plan(), plan('plan-b', exercise({ id: 'occ-b', name: 'Nome aggiornato' }))] });
  source.plans[0].days.push({ id: 'day-2', name: 'Secondo giorno', exercises: [exercise({ id: 'occ-c' })] });
  const s = E.migrateState(source);
  assert.equal(s.exercises.length, 1);
  assert.equal(s.exercises[0].key, 'movement-a');
  assert.deepEqual(s.exercises[0].aliases, ['movement-a']);
  assert.equal(E.findEntry(s, s.plans[1].days[0].exercises[0]).id, s.exercises[0].id);
});

test('Identical names with different old keys remain separate and only become candidates', () => {
  const second = exercise({ id: 'occ-b', key: 'movement-b', name: '  ESERCIZIO  personale ' });
  const s = migrated({ plans: [plan(), plan('plan-b', second)] });
  assert.equal(s.exercises.length, 2);
  const candidates = E.candidateMatches(s, exercise());
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].requiresConfirmation, true);
  assert.equal(candidates[0].compatible, true);
  assert.notEqual(E.findEntry(s, exercise()).id, E.findEntry(s, second).id);
});

test('Variant or unit changes under the same legacy key form separate identities', () => {
  const machine = exercise({ id: 'occ-b', variant: 'Macchina B' }), each = exercise({ id: 'occ-c', unit: 'kg-each' });
  const s = migrated({ plans: [plan(), plan('plan-b', machine), plan('plan-c', each)] });
  assert.equal(s.exercises.length, 3);
  assert.deepEqual(E.validateRegistry(s), []);
  assert.equal(new Set([exercise(), machine, each].map(ex => E.identity(s, ex))).size, 3);
  assert.equal(E.candidateMatches(s, exercise()).every(candidate => !candidate.compatible), true);
});

test('An independent exercise can be saved without any plan or completed session', () => {
  const blank = migrated({ profile: { name: 'Test', mainPlanId: null }, plans: [] });
  const s = E.registerExercise(blank, exercise({ id: 'saved-a' }));
  assert.equal(s.exercises.length, 1);
  assert.equal(s.plans.length, 0);
  assert.deepEqual(E.validateRegistry(s), []);
  const r = E.currentReference(s, 'saved-a', { asOf: AS_OF });
  assert.equal(r.source, 'saved');
  assert.equal(r.load, 50);
  assert.equal(r.plannedSets, 3);
  assert.equal(r.completedSets, 0);
  assert.deepEqual(r.actual, []);
  assert.equal(r.date, null);
  assert.equal(r.warnings[0].code, 'no-history');
});

test('Updating saved defaults or display name never rewrites historical prescriptions', () => {
  const s = migrated({ sessions: [session('s1', '2026-11-25')] }), entry = s.exercises[0];
  const result = E.upsertExercise(s, { ...entry, name: 'Nome nuovo', load: 60, sets: 4 });
  assert.equal(result.exercises[0].name, 'Nome nuovo');
  assert.equal(result.exercises[0].key, entry.key);
  assert.deepEqual(result.sessions, s.sessions);
  assert.deepEqual(result.plans, s.plans);
  assert.equal(s.exercises[0].load, 50);
  assert.throws(() => E.upsertExercise(s, { ...entry, variant: 'Altra macchina' }), { code: 'identity-change' });
  assert.throws(() => E.upsertExercise(s, { ...entry, load: NaN }), { code: 'invalid-state' });
});

test('Alias transfer requires confirmation and leaves original keys and results unchanged', () => {
  const other = exercise({ id: 'occ-b', key: 'movement-b' });
  const s = migrated({ plans: [plan(), plan('plan-b', other)], sessions: [session('s1', '2026-11-20'), session('s2', '2026-11-28', other)] });
  const target = E.findEntry(s, exercise());
  assert.throws(() => E.linkOccurrence(s, other, target.id), { code: 'confirmation-required' });
  const linked = E.linkOccurrence(s, other, target.id, { confirm: true });
  assert.equal(linked.exercises.length, 1);
  assert.deepEqual(linked.exercises[0].aliases, ['movement-a', 'movement-b']);
  assert.deepEqual(linked.sessions, s.sessions);
  assert.deepEqual(linked.plans, s.plans);
  assert.deepEqual(E.validateRegistry(linked), []);
  assert.equal(E.timeline(linked, target.id).length, 2);
});

test('An alias cannot be transferred across variant or measurement, even when confirmed', () => {
  const other = exercise({ id: 'occ-b', key: 'movement-b', unit: 'kg-each' });
  const s = migrated({ plans: [plan(), plan('plan-b', other)] });
  assert.throws(() => E.linkOccurrence(s, other, s.exercises[0].id, { confirm: true }), { code: 'incompatible-identity' });
});

test('Transferring a primary alias preserves the source identity when other aliases remain', () => {
  const b = exercise({ id: 'occ-b', key: 'movement-b' }), c = exercise({ id: 'occ-c', key: 'movement-c' });
  let s = migrated({ plans: [plan(), plan('plan-b', b), plan('plan-c', c)] });
  const firstId = E.findEntry(s, exercise()).id, targetId = E.findEntry(s, c).id;
  s = E.linkOccurrence(s, b, firstId, { confirm: true });
  const result = E.linkOccurrence(s, exercise(), targetId, { confirm: true });
  assert.equal(E.findEntry(result, firstId).key, 'movement-b');
  assert.equal(E.findEntry(result, b).id, firstId);
  assert.equal(E.findEntry(result, exercise()).id, targetId);
  assert.deepEqual(result.plans, s.plans);
  assert.deepEqual(E.validateRegistry(result), []);
});

test('New occurrences reuse canonical identity but never contain performed results', () => {
  const s = migrated(), entry = s.exercises[0];
  const occurrence = E.occurrenceFor(s, entry.id, { id: 'new-occurrence' });
  assert.equal(occurrence.id, 'new-occurrence');
  assert.equal(occurrence.key, entry.key);
  assert.equal(occurrence.load, 50);
  assert.equal('actual' in occurrence, false);
  assert.equal('aliases' in occurrence, false);
  assert.equal('pain' in occurrence, false);
  assert.deepEqual(E.occurrenceFor(s, entry.id), E.occurrenceFor(s, entry.id));
});

test('Timeline follows actual dates across plans and preserves historical provenance', () => {
  const old = session('s-old', '2026-11-10'), recent = session('s-new', '2026-11-28', exercise(), { planId: 'deleted-plan', planName: 'Scheda esterna', dayId: 'day-z', dayName: 'Secondo giorno' });
  const s = migrated({ sessions: [recent, old] }), rows = E.timeline(s, s.exercises[0].id);
  assert.deepEqual(rows.map(row => row.sessionId), ['s-new', 's-old']);
  assert.equal(rows[0].planName, 'Scheda esterna');
  assert.equal(rows[0].dayName, 'Secondo giorno');
  assert.equal(rows[0].date, '2026-11-28T11:00:00Z');
  assert.equal(rows[0].exercise.name, 'Esercizio personale');
});

test('Current reference is the most recent executed load, never the historical maximum or planned load', () => {
  const high = session('high', '2026-11-10', exercise({ load: 80 })), last = session('last', '2026-11-30', exercise({ load: 60 }));
  last.exercises[0].actual.forEach(row => row.load = 70);
  const s = migrated({ sessions: [last, high] }), before = clone(s), r = ref(s);
  assert.equal(r.load, 70);
  assert.equal(r.lastPrescribed.load, 60);
  assert.equal(r.pauseDays, 2);
  assert.equal(r.source, 'history');
  assert.equal(r.canApply, true);
  assert.deepEqual(s, before);
});

test('Mixed loads retain per-set detail and never collapse to mean or maximum', () => {
  const last = session('last', '2026-11-30');
  last.exercises[0].actual.forEach((row, index) => { row.load = [50, 47.5, 45][index]; row.reps = [12, 10, 8][index]; });
  const r = ref(migrated({ sessions: [last] }));
  assert.equal(r.load, null);
  assert.equal(r.mixedLoads, true);
  assert.deepEqual(r.actual.map(row => [row.index, row.load, row.reps]), [[0, 50, 12], [1, 47.5, 10], [2, 45, 8]]);
  assert.equal(r.needsConfirmation, true);
  assert.equal(r.canApply, true);
});

test('A later partial performance remains the reference instead of an older better session', () => {
  const old = session('old', '2026-11-20'), partial = session('partial', '2026-11-30', exercise(), { status: 'partial' });
  partial.exercises[0].actual = [{ load: 40, reps: 8, rir: 2, done: true }, { load: 50, reps: null, rir: null, done: false }, { load: 50, reps: null, rir: null, done: false }];
  const r = ref(migrated({ sessions: [old, partial] }));
  assert.equal(r.sessionId, 'partial');
  assert.equal(r.load, 40);
  assert.equal(r.completedSets, 1);
  assert.equal(r.plannedSets, 3);
  assert.equal(r.actual.length, 1);
  assert.ok(r.warnings.some(w => w.code === 'partial'));
  assert.equal(r.canApply, true);
  assert.equal(r.needsConfirmation, true);
});

test('A pause marks history for confirmation without hiding or changing the last load', () => {
  const s = migrated({ sessions: [session('last', '2026-06-01', exercise({ load: 35 }))] }), before = clone(s);
  const r = ref(s);
  assert.equal(r.load, 35);
  assert.equal(r.stale, true);
  assert.ok(r.pauseDays > 100);
  assert.equal(r.canApply, true);
  assert.equal(r.needsConfirmation, true);
  assert.deepEqual(r.actual.map(set => set.load), [35, 35, 35]);
  assert.deepEqual(s, before);
});

test('Pain, difficult technique and future dates block reuse while leaving data visible', () => {
  for (const [kind, expected] of [['pain', 'pain'], ['technique', 'technique-hard'], ['future', 'future-date']]) {
    const last = session('last', kind === 'future' ? '2027-01-01' : '2026-11-30');
    if (kind === 'pain') last.exercises[0].pain = true;
    if (kind === 'technique') last.exercises[0].technique = 'hard';
    const r = ref(migrated({ sessions: [last] }));
    assert.equal(r.load, 50);
    assert.equal(r.actual.length, 3);
    assert.equal(r.canApply, false);
    assert.ok(r.warnings.some(w => w.code === expected));
  }
});

test('An open workout is not passed off as historical evidence', () => {
  const s = migrated({ sessions: [session('last', '2026-11-30', exercise({ load: 40 }))],
    draft: session('open', '2026-12-02', exercise({ load: 60 }), { status: 'draft', endedAt: null }) });
  assert.equal(ref(s).load, 40);
  assert.deepEqual(E.timeline(s, s.exercises[0].id).map(row => row.sessionId), ['last']);
});

test('A skipped exercise does not turn its unperformed target into the current reference', () => {
  const last = session('unperformed', '2026-12-01', exercise({ load: 100 }), { status: 'partial' });
  last.exercises[0].actual.forEach(row => { row.done = false; row.reps = null; row.rir = null; });
  const s = migrated({ sessions: [session('actual', '2026-11-30', exercise({ load: 40 })), last] });
  const r = ref(s);
  assert.equal(r.sessionId, 'actual');
  assert.equal(r.load, 40);
  assert.ok(r.warnings.some(w => w.code === 'newer-unperformed'));
});

test('Return lookup with missing reference date stays visible but cannot silently apply', () => {
  const s = migrated({ sessions: [session('last', '2026-11-30')] });
  const r = E.recommendReturn(s, s.exercises[0].id);
  assert.equal(r.load, 50);
  assert.equal(r.pauseDays, null);
  assert.equal(r.canApply, false);
  assert.ok(r.warnings.some(w => w.code === 'invalid-as-of'));
});

test('Progression context combines confirmed aliases only in a copy used by the existing engine', () => {
  const other = exercise({ id: 'occ-b', key: 'movement-b' });
  let s = migrated({ plans: [plan(), plan('plan-b', other)], sessions: [session('one', '2026-11-20'), session('two', '2026-11-28', other)] });
  s = E.linkOccurrence(s, other, E.findEntry(s, exercise()).id, { confirm: true });
  const before = clone(s), input = clone(other), context = E.progressionContext(s, other);
  assert.deepEqual(s, before);
  assert.deepEqual(other, input);
  assert.deepEqual(E.validateRegistry(context.state), []);
  assert.equal(context.state.sessions[0].exercises[0].key, context.exercise.key);
  assert.equal(context.state.sessions[1].exercises[0].key, context.exercise.key);
  const recommendation = PassoCore.recommend(context.state, context.exercise, { asOf: AS_OF });
  assert.equal(recommendation.status, 'increase');
  assert.equal(recommendation.load, 52.5);
  assert.equal(s.sessions[1].exercises[0].key, 'movement-b');
});

test('Legacy demo detection only matches the six exact original session and plan pairs', () => {
  for (let index = 0; index < 6; index += 1)
    assert.equal(E.isLegacyDemoSession({ id: `s-demo-${index}`, planId: 'p-demo' }), true);
  for (const candidate of [null, {}, { id: 's-demo-0', planId: 'real-plan' }, { id: 's-demo-6', planId: 'p-demo' },
    { id: 's-demo-01', planId: 'p-demo' }, { id: 's-demo-0-copy', planId: 'p-demo' }, { id: 'real-session', planId: 'p-demo' }])
    assert.equal(E.isLegacyDemoSession(candidate), false);
});

test('Legacy examples stay archived but cannot become real references or progression evidence', () => {
  const examples = [session('s-demo-0', '2026-11-29', exercise({ load: 90 }), { planId: 'p-demo' }),
    session('s-demo-1', '2026-11-30', exercise({ load: 90 }), { planId: 'p-demo' })];
  const s = migrated({ sessions: [session('real-one', '2026-11-20', exercise({ load: 40 })), ...examples] }), before = clone(s);
  assert.deepEqual(E.timeline(s, s.exercises[0].id).map(row => row.sessionId), ['real-one']);
  assert.equal(ref(s).load, 40);
  const context = E.progressionContext(s, exercise());
  assert.deepEqual(context.state.sessions.map(item => item.id), ['real-one']);
  assert.notEqual(PassoCore.recommend(context.state, context.exercise, { asOf: AS_OF }).status, 'increase');
  assert.deepEqual(s, before);
  const onlyExamples = migrated({ sessions: examples });
  assert.equal(ref(onlyExamples).source, 'saved');
  assert.deepEqual(E.timeline(onlyExamples, onlyExamples.exercises[0].id), []);
  assert.deepEqual(onlyExamples.sessions, examples);
});

test('Validation rejects duplicate ownership, orphan references, malformed definitions and alias limits', () => {
  const base = migrated();
  const collision = clone(base); collision.exercises.push({ ...clone(collision.exercises[0]), id: 'duplicate-owner' });
  assert.ok(E.validateRegistry(collision).some(error => error.includes('alias già assegnato')));
  const orphan = clone(base); orphan.exercises = [];
  assert.ok(E.validateRegistry(orphan).some(error => error.includes('non è collegato')));
  assert.throws(() => E.migrateState(orphan), { code: 'invalid-state' });
  const bad = clone(base); bad.exercises[0].mode = 'toString';
  assert.ok(E.validateRegistry(bad).some(error => error.includes('modalità')));
  const aliases = clone(base); aliases.exercises[0].aliases = Array.from({ length: 101 }, (_, i) => `alias${i}`);
  assert.ok(E.validateRegistry(aliases).some(error => error.includes('100 alias')));
});

test('Migration refuses more than 1000 distinct identities without truncating the original archive', () => {
  const source = state({ plans: [], profile: { name: 'Test', mainPlanId: null }, sessions: Array.from({ length: 1001 }, (_, index) =>
    session(`session-${index}`, '2026-11-30', exercise({ key: `movement-${index}` }))) });
  const before = JSON.stringify(source);
  assert.throws(() => E.migrateState(source), { code: 'library-limit' });
  assert.equal(JSON.stringify(source), before);
});

test('Returned definitions and history are independent copies, including actual set values', () => {
  const s = migrated({ sessions: [session('last', '2026-11-30')] });
  E.findEntry(s, exercise()).aliases.push('mutated');
  E.timeline(s, s.exercises[0].id)[0].actual[0].load = 999;
  assert.deepEqual(s.exercises[0].aliases, ['movement-a']);
  assert.equal(s.sessions[0].exercises[0].actual[0].load, 50);
});
