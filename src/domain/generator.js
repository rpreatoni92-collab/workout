import { CATALOG, MUSCLES, EQUIPMENT, GOALS, getCatalogExercise, toOccurrence } from './catalog.js';

/** Reviewable local generation: no remote model, hidden state or invented kg. */
const DAY = 86400000;
const clone = value => JSON.parse(JSON.stringify(value));
const compound = ex => ex.mechanics === 'compound';
const fail = message => { throw Object.assign(new Error(message), { code: 'generator-options' }); };
const muscleNames = Object.fromEntries(MUSCLES.map(item => [item.id, item.label]));
const aliases = { petto: 'chest', dorso: 'back', schiena: 'back', spalle: 'shoulders', bicipiti: 'biceps', tricipiti: 'triceps', quadricipiti: 'quadriceps', femorali: 'hamstrings', glutei: 'glutes', polpacci: 'calves', addome: 'core', avambracci: 'forearms', lombari: 'posterior' };
const accessory = new Set(['biceps', 'triceps', 'calves', 'forearms']);
const rank = { beginner: 0, intermediate: 1, advanced: 2 };
function hash(value) {
  let result = 2166136261;
  for (const char of String(value)) result = Math.imul(result ^ char.charCodeAt(0), 16777619) >>> 0;
  return result;
}
function randomSource(seed) {
  let current = hash(seed) || 1;
  return () => { current ^= current << 13; current ^= current >>> 17; current ^= current << 5; return (current >>> 0) / 4294967296; };
}
function normalize(options = {}) {
  const goal = options.goal || 'hypertrophy';
  if (!GOALS.some(item => item.id === goal)) fail('Scegli un obiettivo disponibile.');
  const experience = options.experience || 'intermediate';
  if (!Object.hasOwn(rank, experience)) fail('Esperienza non riconosciuta.');
  const duration = Number(options.duration ?? 45);
  if (!Number.isFinite(duration) || duration < 15 || duration > 180) fail('La durata deve essere compresa tra 15 e 180 minuti.');
  const equipment = options.equipment == null || ['gym', 'all'].includes(options.equipment)
    ? EQUIPMENT.map(item => item.id) : options.equipment;
  if (!Array.isArray(equipment) || equipment.some(id => !EQUIPMENT.some(item => item.id === id))) fail('Attrezzatura non riconosciuta.');
  if (options.muscles != null && !Array.isArray(options.muscles)) fail('I gruppi muscolari devono essere una selezione.');
  const muscles = [...new Set((options.muscles || []).map(id => Object.hasOwn(aliases, id) ? aliases[id] : id))];
  if (muscles.some(id => !Object.hasOwn(muscleNames, id))) fail('Gruppo muscolare non riconosciuto.');
  const asOf = options.now == null ? Date.now() : options.now instanceof Date ? options.now.getTime()
    : typeof options.now === 'number' ? options.now : Date.parse(options.now);
  if (!Number.isFinite(asOf)) fail('Data di riferimento non valida.');
  const seed = options.seed ?? `${asOf}-${Math.random()}`;
  const rng = typeof options.rng === 'function' ? options.rng : randomSource(seed);
  const available = new Set(['bodyweight', ...equipment]);
  // Specialized stations require an explicit choice in equipment or manual addition.
  const pool = CATALOG.filter(ex => ex.equipment.every(id => available.has(id)) && rank[ex.difficulty] <= rank[experience]
    && (!ex.requirementsNote || options.includeSpecialEquipment === true));
  return { ...options, goal, experience, duration, equipment: [...available], muscles, asOf, seed, rng, pool };
}

function context(options) {
  const known = new Set(), recent = new Map(), recentMuscles = new Map(), problematic = new Set();
  const sessions = (options.state?.sessions || []).filter(session => ['complete', 'partial'].includes(session.status)
    && !(session.planId === 'p-demo' && /^s-demo-[0-5]$/.test(session.id)));
  for (const session of sessions) {
    const time = Date.parse(session.endedAt || session.startedAt);
    if (!Number.isFinite(time) || time > options.asOf) continue;
    for (const occurrence of session.exercises || []) {
      const def = getCatalogExercise(occurrence.catalogId || occurrence.key);
      if (!def) continue;
      const rows = (occurrence.actual || []).filter(row => row.done && Number.isFinite(row.reps) && row.reps > 0);
      if (!rows.length) continue;
      known.add(def.id);
      if (options.asOf - time <= 2 * DAY) {
        recent.set(def.id, (recent.get(def.id) || 0) + rows.length);
        for (const muscle of def.primaryMuscles) recentMuscles.set(muscle, (recentMuscles.get(muscle) || 0) + rows.length);
      }
      if (options.asOf - time <= 14 * DAY && occurrence.pain) problematic.add(def.id);
    }
  }
  return { known, recent, recentMuscles, problematic };
}
function choose(options, criteria, selected, history, previous = []) {
  const used = new Set(selected.map(ex => ex.id));
  let candidates = options.pool.filter(ex => !used.has(ex.id) && !history.problematic.has(ex.id) && criteria(ex));
  if (!candidates.length) return null;
  const patterns = new Map();
  for (const ex of selected) patterns.set(ex.pattern, (patterns.get(ex.pattern) || 0) + 1);
  const scored = candidates.map(ex => ({ ex, score:
    options.rng() * 5 + (history.known.has(ex.id) ? 1.3 : 0)
    + (options.goal === 'strength' && ex.mode === 'weight' && compound(ex) ? 2 : 0)
    - (history.recent.get(ex.id) || 0) * 0.8 - (patterns.get(ex.pattern) || 0) * 4
    - (previous.includes(ex.id) ? 1 : 0) - (ex.difficulty === 'advanced' ? 1.5 : 0)
  })).sort((a, b) => b.score - a.score || a.ex.id.localeCompare(b.ex.id));
  return scored[0].ex;
}

function warningsFor(options, history) {
  const warnings = [];
  const trained = options.muscles.filter(muscle => (history.recentMuscles.get(muscle) || 0) >= 6);
  if (trained.length) warnings.push(`Carico recente da considerare: ${trained.map(id => muscleNames[id]).join(', ')} hanno almeno 6 serie registrate nelle ultime 48 ore. Valuta recupero e sensazioni prima di confermare.`);
  if (history.problematic.size) warnings.push('Gli esercizi con dolore registrato nelle ultime due settimane sono esclusi dalla proposta automatica.');
  if (options.goal === 'toning') warnings.push('Tono muscolare usa una base per massa muscolare: non esiste una fascia di ripetizioni che definisca da sola il corpo.');
  if (options.goal === 'fat_loss') warnings.push('La scheda sostiene l’allenamento muscolare; non calcola un deficit calorico e non promette dimagrimento localizzato.');
  return warnings;
}
function estimate(exercises) {
  // Planning estimate only: set tempo and station changes vary in real workouts.
  const seconds = 300 + exercises.reduce((sum, ex, i) => sum + ex.sets * (ex.mode === 'time' ? ex.max : Math.min(ex.max, 20) * 3)
    * (ex.perSide ? 2 : 1) + Math.max(0, ex.sets - 1) * ex.rest + (i ? 45 : 0), 0);
  return Math.ceil(seconds / 60);
}
function fitDuration(exercises, options, warnings) {
  const result = exercises.map(ex => ({ ...ex }));
  while (estimate(result) > options.duration && result.some(ex => ex.sets > 2)) {
    for (let index = result.length - 1; index >= 0; index -= 1) {
      if (result[index].sets > 2) { result[index].sets -= 1; break; }
    }
  }
  if (estimate(result) > options.duration) warnings.push(`Il contenuto richiesto richiede circa ${estimate(result)} minuti, inclusi 5 minuti iniziali indicativi. Riduci esercizi o aumenta il tempo; non accorciare automaticamente i recuperi per rispettare il timer.`);
  return result;
}
function dayFrom(selected, options, name, suffix, history, warnings = []) {
  const token = hash(`${options.seed}-${suffix}`).toString(36);
  const id = `generated-day-${token}`;
  const exercises = fitDuration(selected.map((ex, index) => toOccurrence(ex, {
    id: `${id}-ex-${index + 1}`, goal: options.goal, experience: options.experience, compact: options.duration <= 30
  })), options, warnings);
  return { id, name, exercises, generated: true, goal: options.goal, estimatedMinutes: estimate(exercises),
    warnings: [...new Set([...warningsFor(options, history), ...warnings])],
    generation: { version: 2, seed: String(options.seed), equipment: options.equipment, experience: options.experience, duration: options.duration, muscles: options.muscles } };
}

/** options: {goal, days:1..3, duration:15..180, equipment:[ids]|'gym', experience, muscles:priorities, state, seed, now}. */
export function generateProgram(input = {}) {
  const options = normalize(input);
  const count = Number(input.days ?? 3);
  if (!Number.isInteger(count) || count < 1 || count > 3) fail('Il programma completo può avere da uno a tre giorni.');
  const history = context(options), days = [], usedWeek = [];
  const targetCount = options.duration < 40 ? 5 : options.duration < 60 ? 6 : options.duration < 80 ? 7 : 8;
  for (let dayIndex = 0; dayIndex < count; dayIndex += 1) {
    const selected = [], warnings = [];
    const verticalDay = dayIndex === 1;
    const slots = [
      { label: 'gambe con flessione del ginocchio', test: ex => ex.primaryMuscle === 'quadriceps' && compound(ex) },
      { label: 'spinta della parte superiore', test: ex => compound(ex) && (verticalDay ? ex.pattern === 'vertical_push' : ex.primaryMuscle === 'chest' && ['horizontal_push', 'incline_push'].includes(ex.pattern)) },
      { label: 'tirata della parte superiore', test: ex => ex.primaryMuscle === 'back' && compound(ex) && (verticalDay ? ex.pattern === 'vertical_pull' : ex.pattern === 'horizontal_pull') },
      { label: 'catena posteriore', test: ex => ex.primaryMuscle === 'hamstrings' && (dayIndex === 0 ? ex.pattern === 'hip_hinge' : ['hip_hinge', 'knee_flexion'].includes(ex.pattern)) },
      { label: 'stabilità del tronco', test: ex => ex.primaryMuscle === 'core' }
    ];
    for (const slot of slots) {
      let candidate = choose(options, slot.test, selected, history, usedWeek);
      if (!candidate && slot.label === 'spinta della parte superiore') candidate = choose(options, ex => compound(ex) && ['chest', 'shoulders'].includes(ex.primaryMuscle), selected, history, usedWeek);
      if (!candidate && slot.label === 'tirata della parte superiore') candidate = choose(options, ex => ex.primaryMuscle === 'back' && compound(ex), selected, history, usedWeek);
      if (!candidate && slot.label === 'catena posteriore') candidate = choose(options, ex => ex.primaryMuscle === 'hamstrings', selected, history, usedWeek);
      if (!candidate) fail(`Per una full body completa manca un esercizio adatto per ${slot.label}. Modifica l’attrezzatura o il livello; puoi comunque creare una scheda manuale.`);
      selected.push(candidate);
    }
    const priorities = [...options.muscles, ['shoulders', 'biceps', 'calves'][dayIndex], ['triceps', 'calves', 'biceps'][dayIndex], 'shoulders', 'biceps', 'triceps', 'calves'];
    for (const muscle of priorities) {
      if (selected.length >= targetCount) break;
      if (selected.filter(ex => ex.primaryMuscle === muscle).length >= 2) continue;
      const candidate = choose(options, ex => ex.primaryMuscle === muscle, selected, history, usedWeek);
      if (candidate) selected.push(candidate);
    }
    // Main lifts precede accessories, while the alternating day keeps its intended first lift.
    selected.sort((a, b) => Number(compound(b)) - Number(compound(a)));
    if (count === 1) warnings.push('Un giorno è un punto di partenza pratico. Per distribuire il lavoro dei gruppi principali su almeno due giorni, crea un programma da 2 o 3 sedute.');
    const day = dayFrom(selected, options, `Full body ${String.fromCharCode(65 + dayIndex)}`, `program-${dayIndex}`, history, warnings);
    days.push(day); usedWeek.push(...selected.map(ex => ex.id));
  }
  return { id: `generated-plan-${hash(`${options.seed}-program`).toString(36)}`, name: input.name?.trim() || `Full body · ${count} ${count === 1 ? 'giorno' : 'giorni'}`,
    revision: 1, days, generated: true, goal: options.goal, warnings: [...new Set(days.flatMap(day => day.warnings))],
    generation: { version: 2, seed: String(options.seed), days: count, duration: options.duration, equipment: options.equipment, experience: options.experience, muscles: options.muscles } };
}

/** A one-off day; callers start with planId/dayId null and advance false. */
export function generateDay(input = {}) {
  const options = normalize(input);
  if (!options.muscles.length || options.muscles.length > 6) fail('Scegli da uno a sei gruppi muscolari per la seduta di oggi.');
  const history = context(options), selected = [], warnings = [];
  const targetCount = Math.max(options.muscles.length, Math.min(8, Math.floor(options.duration / 10), options.muscles.length * 3));
  for (let round = 0; selected.length < targetCount && round < 3; round += 1) {
    for (const muscle of options.muscles) {
      if (selected.length >= targetCount) break;
      let candidate = choose(options, ex => ex.primaryMuscle === muscle && (round !== 0 || !['chest', 'back', 'shoulders', 'quadriceps', 'glutes', 'posterior'].includes(muscle) || compound(ex)), selected, history);
      if (!candidate) candidate = choose(options, ex => ex.primaryMuscle === muscle, selected, history);
      if (candidate) selected.push(candidate);
      else if (round === 0) fail(`Nessun esercizio adatto per ${muscleNames[muscle]} con l’attrezzatura e il livello selezionati.`);
    }
  }
  if (selected.length < targetCount) warnings.push('La selezione disponibile è più corta per rispettare attrezzatura, livello e assenza di duplicati.');
  selected.sort((a, b) => Number(compound(b)) - Number(compound(a)) || Number(accessory.has(a.primaryMuscle)) - Number(accessory.has(b.primaryMuscle)));
  const names = options.muscles.map(id => muscleNames[id]);
  return dayFrom(selected, options, names.join(' + '), 'today', history, warnings);
}

/** Replace one unstarted occurrence, preserving its slot id; never mutate the original day. */
export function replaceExercise(day, occurrenceId, input = {}) {
  if (!day || !Array.isArray(day.exercises)) fail('Giorno da modificare non valido.');
  const index = day.exercises.findIndex(ex => ex.id === occurrenceId);
  if (index < 0) fail('Esercizio da sostituire non trovato.');
  const old = day.exercises[index];
  if ((old.actual || []).some(row => row.done || row.reps != null || row.rpe != null || row.rir != null)) fail('L’esercizio contiene risultati: conserva lo storico prima di sostituirlo.');
  const original = getCatalogExercise(old.catalogId || old.key);
  if (!original) fail('Questo esercizio personale può essere cambiato manualmente.');
  const options = normalize({ ...day.generation, goal: day.goal, ...input });
  const history = context(options);
  const selected = day.exercises.map(ex => getCatalogExercise(ex.catalogId || ex.key)).filter(Boolean);
  let alternative = choose(options, ex => ex.primaryMuscle === original.primaryMuscle && ex.pattern === original.pattern, selected, history);
  if (!alternative) alternative = choose(options, ex => ex.primaryMuscle === original.primaryMuscle, selected, history);
  if (!alternative) fail('Non ci sono altre varianti adatte con i filtri attuali.');
  const result = clone(day), replacement = toOccurrence(alternative, { ...options, id: old.id });
  replacement.sets = old.sets;
  result.exercises[index] = replacement;
  result.estimatedMinutes = estimate(result.exercises);
  result.warnings = [...new Set([...(result.warnings || []), ...warningsFor(options, history)])];
  return result;
}

export const Generator = Object.freeze({ generateProgram, generateDay, replaceExercise });
export default Generator;
