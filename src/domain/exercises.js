/** Canonical personal exercises. Pure functions: no storage, clock, random IDs or I/O. */
const FIELDS = ['id', 'key', 'name', 'variant', 'mode', 'unit', 'sets', 'min', 'max', 'load', 'step', 'rir', 'rest', 'note'];
const TARGET_FIELDS = ['sets', 'min', 'max', 'load', 'step', 'rir', 'rest', 'note'];
const ID = /^[A-Za-z0-9_-]{1,200}$/;
const DAY = 86400000;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
const fail = (message, code = 'invalid-state') => { throw Object.assign(new Error(message), { code }); };
const signature = ex => JSON.stringify([ex?.variant, ex?.mode, ex?.unit]);
const sameSignature = (a, b) => signature(a) === signature(b);
const ownership = (key, ex) => JSON.stringify([key, ex?.variant, ex?.mode, ex?.unit]);
const prescribed = ex => Object.fromEntries(TARGET_FIELDS.map(field => [field, ex?.[field] ?? null]));
const OPTIONAL_FIELDS = ['catalogId', 'primaryMuscles', 'secondaryMuscles', 'pattern', 'equipment', 'difficulty', 'instructions', 'alternatives', 'perSide', 'goal', 'effectiveGoal', 'targetRPE'];
const definition = ex => ({ ...Object.fromEntries(FIELDS.map(field => [field, ex?.[field]])), ...Object.fromEntries(OPTIONAL_FIELDS.filter(field => ex?.[field] !== undefined).map(field => [field, copy(ex[field])])) });
const dateOf = session => session.endedAt || session.startedAt || null;

function occurrences(state) {
  const found = [];
  for (const plan of Array.isArray(state?.plans) ? state.plans : [])
    for (const day of Array.isArray(plan?.days) ? plan.days : [])
      for (const ex of Array.isArray(day?.exercises) ? day.exercises : []) found.push(ex);
  for (const session of Array.isArray(state?.sessions) ? state.sessions : [])
    for (const ex of Array.isArray(session?.exercises) ? session.exercises : []) found.push(ex);
  for (const ex of Array.isArray(state?.draft?.exercises) ? state.draft.exercises : []) found.push(ex);
  return found;
}

function definitionErrors(ex, label) {
  if (!record(ex)) return [`${label}: definizione non valida.`];
  const errors = [];
  for (const key of ['id', 'key']) if (typeof ex[key] !== 'string' || !ID.test(ex[key])) errors.push(`${label}: ${key} non valido.`);
  for (const [field, max, empty] of [['name', 200, false], ['variant', 200, true], ['note', 10000, true]])
    if (typeof ex[field] !== 'string' || ex[field].length > max || (!empty && !ex[field].trim())) errors.push(`${label}: ${field} non valido.`);
  for (const [field, min, max, integer] of [['sets', 1, 12, true], ['min', 1, 1000, true], ['max', 1, 1000, true],
    ['step', Number.MIN_VALUE, 100, false], ['rir', 0, 10, false], ['rest', 0, 1800, false]])
    if (!finite(ex[field]) || ex[field] < min || ex[field] > max || (integer && !Number.isInteger(ex[field]))) errors.push(`${label}: ${field} fuori intervallo.`);
  if (finite(ex.min) && finite(ex.max) && ex.min > ex.max) errors.push(`${label}: minimo superiore al massimo.`);
  if (ex.load !== null && (!finite(ex.load) || ex.load < 0 || ex.load > 2000)) errors.push(`${label}: carico non valido.`);
  if (ex.targetRPE != null && (!finite(ex.targetRPE) || ex.targetRPE < 0 || ex.targetRPE > 10)) errors.push(`${label}: RPE obiettivo non valido.`);
  const units = { weight: ['kg-total', 'kg-each'], assist: ['kg-total', 'kg-each'], body: ['body'], time: ['sec'] };
  if (typeof ex.mode !== 'string' || !Object.hasOwn(units, ex.mode) || !units[ex.mode].includes(ex.unit)) errors.push(`${label}: modalità e unità non compatibili.`);
  if (!Array.isArray(ex.aliases) || ex.aliases.length < 1 || ex.aliases.length > 100) errors.push(`${label}: sono richiesti da 1 a 100 alias.`);
  else {
    if (ex.aliases.some(alias => typeof alias !== 'string' || !ID.test(alias))) errors.push(`${label}: alias non valido.`);
    if (new Set(ex.aliases).size !== ex.aliases.length) errors.push(`${label}: alias duplicati.`);
    if (!ex.aliases.includes(ex.key)) errors.push(`${label}: la chiave principale deve essere inclusa negli alias.`);
  }
  return errors;
}

/** Registry validation supplements the existing plan/session validator. */
export function validateRegistry(state) {
  if (!record(state)) return ['Archivio: struttura non valida.'];
  if (state.version === 1) return [];
  if (![2, 3].includes(state.version)) return ['Archivio: versione non supportata dal registro esercizi.'];
  if (!Array.isArray(state.exercises)) return ['Registro esercizi: elenco mancante.'];
  const errors = [], ids = new Set(), owners = new Map();
  if (state.exercises.length > 1000) errors.push('Registro esercizi: massimo 1000 definizioni.');
  for (let index = 0; index < state.exercises.length; index += 1) {
    const ex = state.exercises[index], label = `Esercizio personale ${index + 1}`;
    errors.push(...definitionErrors(ex, label));
    if (!record(ex)) continue;
    if (ids.has(ex.id)) errors.push(`${label}: identificativo del registro duplicato.`);
    ids.add(ex.id);
    for (const alias of Array.isArray(ex.aliases) ? ex.aliases : []) {
      const token = ownership(alias, ex);
      if (owners.has(token)) errors.push(`${label}: alias già assegnato alla stessa variante, modalità e unità.`);
      else owners.set(token, ex.id);
    }
  }
  for (const ex of occurrences(state))
    if (!record(ex) || !owners.has(ownership(ex.key, ex))) errors.push('Un esercizio di scheda o seduta non è collegato a una definizione del registro.');
  return errors;
}

function assertRegistry(state) {
  const errors = validateRegistry(state);
  if (errors.length) fail(errors[0]);
  return state;
}

function stableId(ex, taken) {
  let hash = 2166136261;
  for (const char of ownership(ex.key, ex)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  const base = `exercise_${hash.toString(36)}`;
  let id = base, suffix = 1;
  while (taken.has(id)) id = `${base}_${suffix++}`;
  return id;
}

/** v1 -> v2 only adds the registry and version; original snapshots are preserved. */
export function migrateState(state) {
  if (!record(state) || ![1, 2, 3].includes(state.version) || !Array.isArray(state.plans) || !Array.isArray(state.sessions))
    fail('Archivio non migrabile: verifica versione, schede e sedute.');
  if ([2, 3].includes(state.version)) return copy(assertRegistry(state));
  if (state.exercises !== undefined && (!Array.isArray(state.exercises) || state.exercises.length))
    fail('L’archivio v1 contiene già un registro non riconosciuto; nessun dato è stato sostituito.');
  const result = copy(state), ids = new Set(), seen = new Set();
  result.version = 2; result.exercises = [];
  // Current plans provide saved defaults. History supplies missing definitions;
  // its latest snapshot wins only when no definition exists in a current plan.
  const plans = [...state.plans].sort((a, b) => Number(b.id === state.profile?.mainPlanId) - Number(a.id === state.profile?.mainPlanId));
  const sessions = [...state.sessions].sort((a, b) => (Date.parse(dateOf(b)) || 0) - (Date.parse(dateOf(a)) || 0));
  const ordered = occurrences({ plans, sessions, draft: state.draft });
  for (const ex of ordered) {
    if (!record(ex)) fail('Un esercizio dell’archivio non è valido; migrazione interrotta.');
    const token = ownership(ex.key, ex);
    if (seen.has(token)) continue;
    if (result.exercises.length === 1000) fail('La migrazione supera 1000 identità: conserva l’archivio originale prima di riorganizzarlo.', 'library-limit');
    const entry = { ...definition(ex), id: stableId(ex, ids), aliases: [ex.key] };
    const errors = definitionErrors(entry, 'Esercizio da migrare');
    if (errors.length) fail(errors[0]);
    result.exercises.push(entry); seen.add(token); ids.add(entry.id);
  }
  return assertRegistry(result);
}

function rawEntry(state, reference) {
  const entries = Array.isArray(state?.exercises) ? state.exercises : [];
  if (typeof reference === 'string') return entries.find(ex => ex.id === reference) || null;
  if (!record(reference)) return null;
  return entries.find(ex => sameSignature(ex, reference) && ex.aliases?.includes(reference.key)) || null;
}

export function findEntry(state, reference) { return copy(rawEntry(state, reference)); }
export function identity(state, reference) { return rawEntry(state, reference)?.id || null; }

/** Upserts defaults/display name. Existing identity signatures cannot be retargeted. */
export function upsertExercise(state, input) {
  const result = migrateState(state);
  if (!record(input)) fail('Definizione esercizio mancante.');
  const byId = result.exercises.find(ex => ex.id === input.id);
  const existing = byId || rawEntry(result, input);
  if (existing && (!sameSignature({ ...existing, ...input }, existing) || (input.key !== undefined && input.key !== existing.key && !existing.aliases.includes(input.key))))
    fail('Variante, modalità o unità diverse richiedono una nuova identità.', 'identity-change');
  const merged = { ...(existing || {}), ...input };
  const entry = { ...definition(merged), id: existing?.id || input.id || stableId(input, new Set(result.exercises.map(ex => ex.id))),
    key: existing?.key || input.key, aliases: copy(input.aliases || existing?.aliases || [input.key]) };
  const errors = definitionErrors(entry, 'Esercizio personale');
  if (errors.length) fail(errors[0]);
  if (existing) result.exercises[result.exercises.indexOf(existing)] = entry;
  else result.exercises.push(entry);
  return assertRegistry(result);
}
export const registerExercise = upsertExercise;

/** Similar text is a candidate only; it never creates or transfers an alias. */
export function candidateMatches(state, occurrence) {
  const normalize = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('it-IT');
  const own = rawEntry(state, occurrence);
  return (state.exercises || []).filter(ex => ex.id !== own?.id && normalize(ex.name) === normalize(occurrence?.name))
    .map(ex => ({ exercise: copy(ex), reason: 'same-name', compatible: sameSignature(ex, occurrence), requiresConfirmation: true }));
}

/** Explicitly transfers one compatible legacy key; no plan/session is rewritten. */
export function linkOccurrence(state, occurrence, targetId, { confirm = false } = {}) {
  const result = migrateState(state), target = rawEntry(result, targetId), owner = rawEntry(result, occurrence);
  if (!target || !record(occurrence) || !ID.test(occurrence.key || '')) fail('Esercizio o destinazione non validi.');
  if (!sameSignature(target, occurrence)) fail('Collega solo la stessa variante, modalità e unità.', 'incompatible-identity');
  if (owner?.id === target.id) return result;
  if (!confirm) fail('Conferma esplicitamente il collegamento degli storici.', 'confirmation-required');
  if (!target.aliases.includes(occurrence.key)) target.aliases.push(occurrence.key);
  if (owner) {
    owner.aliases = owner.aliases.filter(alias => alias !== occurrence.key);
    if (!owner.aliases.length) result.exercises = result.exercises.filter(ex => ex.id !== owner.id);
    else if (!owner.aliases.includes(owner.key)) owner.key = owner.aliases[0];
  }
  return assertRegistry(result);
}

/** A new planned occurrence has no actual results. Pass a UI-generated id in batches. */
export function occurrenceFor(state, id, options = {}) {
  const entry = rawEntry(state, id);
  if (!entry) fail('Esercizio personale non trovato.');
  const used = new Set(occurrences(state).map(ex => ex?.id));
  let occurrenceId = options.id, suffix = 1;
  if (occurrenceId === undefined) {
    const prefix = `occ_${entry.id.slice(0, 175)}`;
    do { occurrenceId = `${prefix}_${suffix++}`; } while (used.has(occurrenceId));
  }
  if (typeof occurrenceId !== 'string' || !ID.test(occurrenceId)) fail('Identificativo dell’occorrenza non valido.');
  return copy({ ...definition(entry), id: occurrenceId });
}

function events(state, reference) {
  const entry = rawEntry(state, reference);
  if (!entry) return [];
  const found = [];
  for (let si = 0; si < (state.sessions || []).length; si += 1) {
    const session = state.sessions[si];
    if (isLegacyDemoSession(session) || !['complete', 'partial'].includes(session?.status)) continue;
    for (let ei = 0; ei < (session.exercises || []).length; ei += 1) {
      const ex = session.exercises[ei];
      if (sameSignature(entry, ex) && entry.aliases.includes(ex.key)) found.push({ entry, session, ex, si, ei, time: Date.parse(dateOf(session)) });
    }
  }
  return found.sort((a, b) => (Number.isFinite(b.time) ? b.time : -Infinity) - (Number.isFinite(a.time) ? a.time : -Infinity) || b.si - a.si || b.ei - a.ei);
}

/** Only the six original bundled examples are excluded from real evidence. */
export function isLegacyDemoSession(session) {
  return session?.planId === 'p-demo' && typeof session.id === 'string' && /^s-demo-[0-5]$/.test(session.id);
}

function eventView(item) {
  const { entry, session, ex } = item;
  const actual = (ex.actual || []).flatMap((set, index) => set?.done === true ? [{ ...copy(set), index }] : []);
  const weighted = ['weight', 'assist'].includes(ex.mode), loads = actual.map(set => set.load);
  const uniform = loads.length > 0 && loads.every(load => finite(load) && Math.abs(load - loads[0]) < 1e-8);
  const knownLoads = loads.filter(finite);
  return { exerciseId: entry.id, name: ex.name, mode: ex.mode, unit: ex.unit, date: dateOf(session), sessionId: session.id,
    planId: session.planId, planName: session.planName, dayId: session.dayId, dayName: session.dayName, status: session.status,
    plannedSets: ex.sets, completedSets: actual.length, actual, load: weighted && uniform ? loads[0] : null,
    mixedLoads: weighted && knownLoads.some(load => Math.abs(load - knownLoads[0]) >= 1e-8), lastPrescribed: prescribed(ex),
    pain: ex.pain === true, technique: ex.technique || 'unknown', exercise: copy(ex),
    session: { id: session.id, startedAt: session.startedAt, endedAt: session.endedAt, planId: session.planId,
      planName: session.planName, dayId: session.dayId, dayName: session.dayName, status: session.status } };
}

export function timeline(state, reference) { return events(state, reference).map(eventView); }

/** Last actual execution, not a record/max. Preparing a target never records a set. */
export function currentReference(state, reference, { asOf = null, maxAgeDays = 28 } = {}) {
  const entry = rawEntry(state, reference), history = events(state, reference);
  const latest = history.find(item => (item.ex.actual || []).some(set => set?.done === true));
  const warnings = [], warn = (code, message) => warnings.push({ code, message });
  const now = typeof asOf === 'string' ? Date.parse(asOf) : NaN;
  const validPolicy = Number.isFinite(now) && finite(maxAgeDays) && maxAgeDays > 0 && maxAgeDays <= 3650;
  const result = { source: entry ? 'saved' : 'none', exerciseId: entry?.id || null, name: entry?.name || '',
    mode: entry?.mode || null, unit: entry?.unit || null, date: null, sessionId: null, planId: null, planName: '', dayId: null, dayName: '', status: null,
    pauseDays: null, stale: false, plannedSets: entry?.sets || 0, completedSets: 0, actual: [],
    load: entry && ['weight', 'assist'].includes(entry.mode) ? entry.load : null, mixedLoads: false, lastPrescribed: entry ? prescribed(entry) : null,
    warnings, needsConfirmation: true, canApply: Boolean(entry), title: 'Valori salvati', message: 'Non ci sono ancora esecuzioni: questi sono i valori che hai salvato.' };
  if (!entry) return { ...result, title: 'Nessun riferimento', message: 'Salva l’esercizio per costruirne uno storico.' };
  if (!latest) { warn('no-history', 'Valori programmati: nessuna serie eseguita è disponibile nello storico.'); return result; }
  Object.assign(result, eventView(latest), { source: 'history', title: 'Ultimo riferimento eseguito', message: 'Riprendi i valori dell’ultima esecuzione e confermali per la seduta di oggi.' });
  if (!validPolicy) warn('invalid-as-of', 'Imposta una data di riferimento e una finestra valide per valutare la pausa.');
  else if (!Number.isFinite(latest.time)) warn('invalid-date', 'La data della registrazione non è valida.');
  else {
    const elapsed = now - latest.time;
    result.pauseDays = elapsed < 0 ? null : Math.floor(elapsed / DAY);
    result.stale = elapsed > maxAgeDays * DAY;
    if (elapsed < 0) warn('future-date', 'La registrazione è nel futuro: correggi la data prima di riprenderne i valori.');
    if (result.stale) warn('stale', `L’ultima esecuzione supera ${maxAgeDays} giorni: il riferimento resta consultabile e va riconfermato, senza incrementi automatici.`);
  }
  if (result.status === 'partial' || result.completedSets !== result.plannedSets || latest.ex.actual.length !== result.plannedSets)
    warn('partial', 'L’ultima seduta o l’esercizio sono parziali: sono mostrate soltanto le serie segnate come eseguite.');
  if (result.mixedLoads) warn('mixed-loads', 'I carichi delle serie sono diversi: conserva il dettaglio per serie, senza sostituirlo con una media o un massimo.');
  if (result.pain) warn('pain', 'In questa esecuzione hai segnalato dolore: lo storico rimane visibile, ma la ripresa automatica dei valori è sospesa.');
  if (result.technique === 'hard') warn('technique-hard', 'La tecnica era indicata come difficile o da rivedere: conferma prima il contesto dell’esercizio.');
  else if (result.technique !== 'ok') warn('technique-unknown', 'La tecnica non era stata confermata: verifica il riferimento prima di usarlo.');
  if (result.actual.some(set => !finite(set.reps) || (['weight', 'assist'].includes(result.mode) && !finite(set.load))))
    warn('incomplete-results', 'Alcuni risultati eseguiti sono incompleti: non sono stati ricostruiti dai valori programmati.');
  if (history.filter(item => item.session.id === latest.session.id).length > 1)
    warn('same-session-occurrences', 'L’esercizio compare più volte nella stessa seduta; verifica quale gruppo di serie vuoi riprendere.');
  if (history.some(item => !Number.isFinite(item.time))) warn('invalid-history-date', 'Una data nello storico non consente un ordinamento affidabile di tutte le registrazioni.');
  if (history[0] !== latest) warn('newer-unperformed', 'Una registrazione successiva non contiene serie eseguite per questo esercizio; il riferimento mostrato è l’ultima esecuzione effettiva.');
  result.needsConfirmation = warnings.length > 0;
  result.canApply = !warnings.some(w => ['invalid-as-of', 'invalid-date', 'future-date', 'pain', 'technique-hard', 'incomplete-results', 'invalid-history-date'].includes(w.code));
  if (result.stale) result.title = 'Riferimento da riconfermare dopo la pausa';
  if (!result.canApply) result.title = 'Storico disponibile, riferimento da verificare';
  return result;
}
export const recommendReturn = currentReference;

/** Canonical keys exist only in this evaluation copy; saved snapshots never change. */
export function progressionContext(state, occurrence) {
  const result = migrateState(state), entry = rawEntry(result, occurrence), exercise = copy(occurrence);
  result.sessions = result.sessions.filter(session => !isLegacyDemoSession(session));
  if (!entry) return { state: result, exercise };
  const lookup = new Map();
  for (const ex of result.exercises) for (const alias of ex.aliases) lookup.set(ownership(alias, ex), ex.id);
  for (const ex of occurrences(result)) ex.key = lookup.get(ownership(ex.key, ex)) || ex.key;
  exercise.key = entry.id;
  for (const ex of result.exercises) { ex.key = ex.id; ex.aliases = [ex.id]; }
  return { state: result, exercise };
}

export const ExerciseLibrary = { migrateState, validateRegistry, registerExercise, upsertExercise, findEntry, identity,
  candidateMatches, linkOccurrence, occurrenceFor, isLegacyDemoSession, timeline, currentReference, recommendReturn, progressionContext };
export default ExerciseLibrary;
