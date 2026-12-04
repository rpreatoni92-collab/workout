import { ExerciseLibrary } from './exercises.js';
import PassoCore from './progression.js';
import { Analytics } from './analytics.js';

/** v3 domain. All operations return copies; dates are injectable for testing. */
const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
const finite = value => typeof value === 'number' && Number.isFinite(value);
const DAY = 86400000;
const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const nowISO = value => { const date = value || new Date().toISOString(); if (!validTime(date)) throw new Error('Data del cronometro non valida.'); return new Date(date).toISOString(); };
const fail = message => { throw Object.assign(new Error(message), { code: 'invalid-state' }); };

export function normalizePreferences(input = {}) {
  const defaults = { theme: 'auto', goal: 'hypertrophy', frequency: 3, progressionMode: 'balanced', qualifyingSessions: 2,
    targetRpe: 8, restTimer: true, experience: 'intermediate', equipment: ['bodyweight','barbell','dumbbells','bench','machine','cable'],
    priorities: [], duration: 60, anatomy: 'male' };
  const result = { ...defaults, ...copy(input) };
  if (result.progressionMode !== 'custom') result.qualifyingSessions = { gradual: 3, balanced: 2, dynamic: 1 }[result.progressionMode] || 2;
  return result;
}

export function blankState(name = '') {
  return { version: 3, demo: false, profile: { name, mainPlanId: null, preferences: normalizePreferences() },
    plans: [], sessions: [], draft: null, exercises: [], body: [] };
}

export function migrateState(state) {
  const errors = PassoCore.validateState(state);
  if (errors.length) fail(errors[0]);
  const result = ExerciseLibrary.migrateState(state);
  result.version = 3;
  result.profile.preferences = normalizePreferences(result.profile.preferences);
  if (result.body === undefined) result.body = [];
  // Keep old actual arrays exactly as saved: legacy RIR is never rewritten as RPE.
  const upgradedErrors = PassoCore.validateState(result);
  if (upgradedErrors.length) fail(upgradedErrors[0]);
  return result;
}

export const validateState = state => PassoCore.validateState(state);

export function elapsedSeconds(session, now = new Date().toISOString()) {
  if (!session) return 0;
  const at = Date.parse(now);
  if (!Number.isFinite(at)) return 0;
  if (session.clock) {
    const stored = finite(session.clock.accumulatedMs) ? Math.max(0, session.clock.accumulatedMs) : 0;
    const since = Date.parse(session.clock.runningSince);
    return Math.floor((stored + (Number.isFinite(since) ? Math.max(0, at - since) : 0)) / 1000);
  }
  const from = Date.parse(session.startedAt), to = Date.parse(session.endedAt || now);
  return Number.isFinite(from) && Number.isFinite(to) ? Math.floor(Math.max(0, to - from) / 1000) : 0;
}

export function startClock(session, now) {
  const result = copy(session), at = nowISO(now);
  if (result.clock) return resumeClock(result, at);
  if (result.status !== 'draft') return result;
  result.startedAt = at;
  result.clock = { accumulatedMs: 0, runningSince: at, stoppedAt: null };
  return result;
}

export function pauseClock(session, now) {
  const result = copy(session), at = nowISO(now);
  if (!result.clock) result.clock = { accumulatedMs: elapsedSeconds(result, at) * 1000, runningSince: null, stoppedAt: null };
  else if (result.clock.runningSince) {
    const delta = Math.max(0, Date.parse(at) - Date.parse(result.clock.runningSince));
    result.clock.accumulatedMs += delta;
    result.clock.runningSince = null;
  }
  return result;
}

export function resumeClock(session, now) {
  const result = copy(session), at = nowISO(now);
  if (result.status !== 'draft') return result;
  if (!result.clock) result.clock = { accumulatedMs: elapsedSeconds(result, at) * 1000, runningSince: null, stoppedAt: null };
  if (!result.clock.runningSince) { result.clock.runningSince = at; result.clock.stoppedAt = null; }
  return result;
}

export function stopClock(session, now) {
  const at = nowISO(now), result = pauseClock(session, at);
  if (!result.clock.stoppedAt) result.clock.stoppedAt = at;
  return result;
}

export function allWorkDone(session) {
  return Array.isArray(session?.exercises) && session.exercises.length > 0 && session.exercises.every(ex => ex.skipped === true ||
    (Array.isArray(ex.actual) && ex.actual.length === ex.sets && ex.actual.every(row => row.done === true)));
}

export function recordSet(session, exerciseId, index, patch, now) {
  let result = copy(session);
  if (result.status !== 'draft') fail('Correggi una seduta in corso, oppure apri la modifica dello storico.');
  const ex = result.exercises.find(item => item.id === exerciseId);
  if (!ex || !Number.isInteger(index) || index < 0 || !ex.actual?.[index]) fail('Serie non trovata.');
  const row = { ...ex.actual[index], ...copy(patch) };
  if (Object.hasOwn(patch, 'rpe')) {
    if (patch.rpe !== null && (!finite(patch.rpe) || patch.rpe < 0 || patch.rpe > 10)) fail('Inserisci un RPE da 0 a 10.');
    row.rir = finite(patch.rpe) ? 10 - patch.rpe : null;
    row.effortSource = 'rpe';
  }
  if (row.done && (!Number.isInteger(row.reps) || row.reps < 1 || row.reps > 1000)) fail('Inserisci le ripetizioni eseguite prima di completare la serie.');
  if (row.done && ['weight','assist'].includes(ex.mode) && (!finite(row.load) || row.load < 0 || row.load > 2000)) fail('Inserisci il carico eseguito prima di completare la serie.');
  if (row.note !== undefined && (typeof row.note !== 'string' || row.note.length > 10000)) fail('Nota della serie non valida.');
  ex.actual[index] = row;
  if (row.done) ex.skipped = false;
  if (allWorkDone(result)) result = stopClock(result, now);
  else if (result.clock?.stoppedAt) result = resumeClock(result, now);
  return result;
}

const equal = (a,b) => finite(a) && finite(b) && Math.abs(a-b) < 1e-8;
const totalReps = event => event.actual.reduce((sum,row) => sum + (finite(row.reps) ? row.reps : 0),0);
const effort = row => finite(row.rpe) ? row.rpe : finite(row.rir) ? 10 - row.rir : null;

/** Conservative opt-in proposals. The user always controls the next load. */
export function progression(state, exercise, options = {}) {
  const asOf = options.asOf || new Date().toISOString(), at = Date.parse(asOf);
  const prefs = normalizePreferences(state.profile?.preferences);
  const count = prefs.qualifyingSessions, maxAge = options.maxHistoryAgeDays ?? 28;
  const exerciseTargetRpe = finite(exercise?.targetRPE) ? exercise.targetRPE : null;
  const effectiveRpe = exerciseTargetRpe === null ? prefs.targetRpe : Math.min(prefs.targetRpe, exerciseTargetRpe);
  const effortRule = exerciseTargetRpe === null ? '' : ` Si applica il limite più basso tra profilo (${prefs.targetRpe}) ed esercizio (${exerciseTargetRpe}).`;
  const history = ExerciseLibrary.timeline(state, exercise);
  const recent = history.slice(0, count);
  const base = (status,title,message,extra={}) => ({ status,title,message,load:finite(exercise?.load)?exercise.load:null,reps:null,canApply:false,
    dates:recent.map(item=>item.date),policy:{version:'2.0.0',asOf,maxHistoryAgeDays:maxAge,qualifyingSessions:count,targetRpe:effectiveRpe,effectiveRpe,profileTargetRpe:prefs.targetRpe,exerciseTargetRpe},...extra });
  if (!Number.isFinite(at) || !Number.isInteger(count) || count < 1 || count > 6 || !Number.isInteger(maxAge) || maxAge < 1 || maxAge > 365) return base('caution','Controlla le impostazioni','Data o regola di progressione non valida.');
  if (!exercise || !Number.isInteger(exercise.sets) || exercise.sets < 1 || exercise.min > exercise.max || !finite(exercise.step) || exercise.step <= 0) return base('caution','Completa l’esercizio','Servono serie, intervallo di ripetizioni e incremento validi.');
  if (exercise.pain || exercise.technique === 'hard') return base('caution','Verifica come ti senti','Dolore o tecnica da rivedere: nessun aumento proposto.');
  if (!history.length) return base('start','Costruisci il primo riferimento','Scegli un carico gestibile e registra le serie. Il peso iniziale non viene inventato.');
  if (recent.some(item => !validTime(item.date) || Date.parse(item.date) > at)) return base('caution','Controlla le date','Una registrazione ha una data non valida o futura.');
  if (recent.some(item => at-Date.parse(item.date) > maxAge*DAY)) return base('confirm','Riprendi dal tuo riferimento',`L’ultima base confrontabile risale a oltre ${maxAge} giorni: riconferma il carico dopo la pausa, senza aumenti automatici.`);
  if (recent.some(item => item.pain || item.technique === 'hard')) return base('caution','Mantieni sotto controllo la tecnica','Una delle ultime esecuzioni segnala dolore o tecnica da rivedere.');
  if (recent.some(item => item.status !== 'complete' || item.completedSets !== item.plannedSets || item.actual.length !== item.exercise.sets || item.exercise.skipped)) return base('hold','Completa una base confrontabile','Una delle ultime esecuzioni è parziale. Le serie registrate restano visibili e non vengono sostituite da risultati più favorevoli.');
  if (recent.some(item => item.exercise.sets !== exercise.sets || item.exercise.min !== exercise.min || item.exercise.max !== exercise.max || item.exercise.rest !== exercise.rest)) return base('confirm','Conferma la nuova impostazione',`Serie, ripetizioni o recupero sono cambiati. Registra ${count} ${count===1?'seduta confrontabile':'sedute confrontabili'} con la nuova impostazione.`);
  if (recent.length < count) return base('confirm','Consolida il riferimento',`Profilo ${prefs.progressionMode==='gradual'?'graduale':prefs.progressionMode==='dynamic'?'dinamico':prefs.progressionMode==='custom'?'personalizzato':'bilanciato'}: ${recent.length} di ${count} sedute disponibili. La soglia è una tua impostazione, non una scadenza fisiologica.`);
  if (new Set(recent.map(item=>item.sessionId)).size !== count) return base('confirm','Serve una seduta distinta','Ripetere l’esercizio nella stessa seduta non conta come una nuova sessione di conferma.');
  if (recent.some(item => item.technique !== 'ok')) return base('hold','Conferma la tecnica','Segna la tecnica come regolare nelle sedute di riferimento per ricevere una proposta.');
  const rows = recent.flatMap(item=>item.actual);
  if (rows.some(row => !finite(effort(row)))) return base('hold','Registra lo sforzo','Manca l’RPE in una serie. Il carico resta una scelta manuale finché il confronto è incompleto.');
  if (rows.some(row => effort(row) > effectiveRpe)) return base('hold','Consolida il carico',`Una serie supera l’RPE obiettivo effettivo ${effectiveRpe}.${effortRule} Riprendi la base e valuta la qualità prima di aumentare.`);
  if (rows.some(row => !finite(row.reps) || row.reps < exercise.min)) return base('hold','Consolida le ripetizioni','Una serie è sotto il minimo previsto: mantieni la base e cerca esecuzioni regolari.');
  if (recent.length > 1 && totalReps(recent[0]) < totalReps(recent[1])) return base('hold','Consolida la prestazione','Le ripetizioni sono diminuite nell’ultima seduta a parità di impostazione. Un singolo calo non dimostra affaticamento.');
  if (exercise.mode !== 'weight') return base('manual','Progressione a tua scelta', exercise.mode==='assist'?'Ridurre l’assistenza aumenta la difficoltà: modifica il valore manualmente dopo aver controllato lo storico.':exercise.mode==='time'?'Aumenta la durata manualmente quando la qualità resta regolare.':'Puoi aumentare ripetizioni o difficoltà; scegli la modifica della variante e conserva lo storico.');
  if (!finite(exercise.load) || exercise.load <= 0 || rows.some(row=>!finite(row.load))) return base('confirm','Conferma il carico','Serve un carico di base positivo e registrato in tutte le serie.');
  if (rows.some(row=>!equal(row.load,rows[0].load))) return base('hold','Mantieni il dettaglio delle serie','I carichi delle ultime serie o sedute sono diversi. Mostriamo ogni valore senza ridurlo a una media o a un massimo.');
  if (!equal(rows[0].load,exercise.load)) return base('confirm','Riprendi il riferimento attuale','Il peso della scheda differisce dall’ultima esecuzione. Scegli quale base usare prima di un incremento.');
  const legacy = rows.some(row=>!finite(row.rpe)) ? ' Il vecchio RIR è letto come equivalente derivato, senza modificare lo storico.' : '';
  if (rows.every(row=>row.reps>=exercise.max)) {
    if (exercise.step > exercise.load*.1+1e-8 || exercise.load+exercise.step > 2000) return base('hold','Scegli un passo più piccolo','Il passo supera il limite applicativo del 10% o il valore massimo gestibile. Puoi regolare il carico manualmente.');
    const load = Number((exercise.load+exercise.step).toFixed(4));
    return base('increase','Puoi provare un piccolo aumento',`${count} ${count===1?'seduta completa':'sedute complete'} al limite superiore, tecnica regolare e RPE entro ${effectiveRpe}.${effortRule} Proposta: ${load.toLocaleString('it-IT')} ${exercise.unit==='kg-each'?'kg per manubrio':'kg'}. Confermi tu.${legacy}`,{load,canApply:true});
  }
  const latest = recent[0].actual;
  let index = -1;
  for (let i=0;i<latest.length;i++) if (latest[i].reps<exercise.max && (index<0 || latest[i].reps<latest[index].reps)) index=i;
  if (index >= 0) return base('reps','Un passo nelle ripetizioni',`Mantieni il peso. Puoi provare ${latest[index].reps+1} ripetizioni nella serie ${index+1}, lasciando le altre come nell’ultima seduta.${legacy}`,{reps:latest[index].reps+1,setIndex:index});
  return base('hold','Conferma il limite superiore','L’ultima seduta raggiunge il massimo; attendi che anche le altre sedute di riferimento lo confermino.');
}

export function finishSummary(state, session, now = new Date().toISOString()) {
  const completedSets = (session.exercises||[]).reduce((sum,ex)=>sum+(ex.actual||[]).filter(row=>row.done).length,0);
  const plannedSets = (session.exercises||[]).reduce((sum,ex)=>sum+ex.sets,0);
  let volumeKg = 0, volumeKgEach = 0, reps = 0, seconds = 0;
  for (const ex of session.exercises||[]) for (const row of ex.actual||[]) if (row.done) {
    if (ex.mode==='time') seconds += row.reps || 0; else reps += row.reps || 0;
    if (ex.mode==='weight' && finite(row.load) && finite(row.reps)) {
      if (ex.unit==='kg-total') volumeKg += row.load*row.reps;
      else if (ex.unit==='kg-each') volumeKgEach += row.load*row.reps;
    }
  }
  const durationSeconds = elapsedSeconds(session, session.endedAt || now);
  const end = Date.parse(session.endedAt||now);
  const weights = (state.body||[]).filter(row=>finite(row.weightKg) && Date.parse(row.date+'T00:00:00Z')<=end && end-Date.parse(row.date+'T00:00:00Z')<=30*DAY).sort((a,b)=>a.date.localeCompare(b.date));
  const weight = weights.at(-1);
  const records = [];
  for (const ex of session.exercises||[]) {
    const entry = ExerciseLibrary.findEntry(state,ex);
    if (!entry || ex.mode!=='weight' || ex.pain || ex.skipped || !ex.actual?.length || ex.actual.some(row=>!row.done)) continue;
    const own = Analytics.exerciseProgress({...state,sessions:[...(state.sessions||[]).filter(item=>item.id!==session.id),{...session,status:session.status==='draft'?'complete':session.status,endedAt:session.endedAt||now}]},entry.id,{asOf:session.endedAt||now});
    const point = own.points.find(item=>item.sessionId===session.id);
    const previous = own.points.filter(item=>item.sessionId!==session.id && item.complete && !item.pain && finite(item.load));
    if (point?.complete && finite(point.load) && previous.length && point.load>Math.max(...previous.map(item=>item.load))) records.push({exerciseId:entry.id,name:entry.name,protocol:point.protocolLabel,load:point.load,unit:ex.unit});
  }
  return {durationSeconds,completedSets,plannedSets,volumeKg,volumeKgEach,reps,seconds,muscles:Analytics.muscleSummary(session),
    calories:weight && durationSeconds > 0 && durationSeconds <= 86400 ? {...Analytics.estimateCalories(weight.weightKg,durationSeconds),weightDate:weight.date} : null,records};
}

export const Training = { migrateState, validateState, blankState, normalizePreferences, elapsedSeconds, startClock, pauseClock, resumeClock, stopClock, allWorkDone, recordSet, progression, finishSummary };
export default Training;
