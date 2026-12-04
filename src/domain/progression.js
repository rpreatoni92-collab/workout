import { validateRegistry } from './exercises.js';

/* IRONVALE: pure, deterministic domain functions. No I/O and no state mutation. */
export const PassoCore = (() => {
  'use strict';

  const MODES = ['weight', 'body', 'assist', 'time'];
  const UNITS = ['kg-total', 'kg-each', 'sec', 'body'];
  const STATUSES = ['draft', 'complete', 'partial'];
  const TECHNIQUES = ['unknown', 'ok', 'hard'];
  const ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const sameNumber = (a, b) => finite(a) && finite(b) && Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
  const text = value => typeof value === 'string' ? value : '';
  const dateOf = session => session.endedAt || session.startedAt || '';
  const timeOf = session => {
    const value = Date.parse(dateOf(session));
    return Number.isFinite(value) ? value : 0;
  };
  const fmt = value => Number(value.toFixed(4)).toLocaleString('it-IT', { maximumFractionDigits: 4 });
  const unitLabel = unit => unit === 'kg-each' ? 'kg per lato/manubrio' : unit === 'kg-total' ? 'kg totali' : unit === 'sec' ? 'secondi' : '';

  function history(state) {
    return (Array.isArray(state && state.sessions) ? state.sessions : [])
      .filter(record)
      .map((session, index) => ({ session, index }))
      .sort((a, b) => timeOf(b.session) - timeOf(a.session) || b.index - a.index)
      .map(item => item.session);
  }

  function sameSignature(a, b) {
    return a.key === b.key && text(a.variant) === text(b.variant) && a.mode === b.mode && a.unit === b.unit;
  }

  function sameTarget(a, b) {
    return sameSignature(a, b) && a.sets === b.sets && a.min === b.min && a.max === b.max && a.rest === b.rest;
  }

  function allForKey(state, exercise) {
    if (!record(exercise) || !text(exercise.key).trim()) return [];
    const found = [];
    for (const session of history(state)) {
      for (const item of Array.isArray(session.exercises) ? session.exercises : []) {
        if (record(item) && item.key === exercise.key) found.push({ session, exercise: item });
      }
    }
    return found;
  }

  function nextDay(state, plan) {
    if (!record(plan) || !Array.isArray(plan.days) || !plan.days.length) return null;
    const last = history(state).find(session => session.status === 'complete' && session.advance === true && session.planId === plan.id);
    if (!last) return plan.days[0];
    const index = plan.days.findIndex(day => record(day) && day.id === last.dayId);
    return index < 0 ? plan.days[0] : plan.days[(index + 1) % plan.days.length];
  }

  function exposures(state, exercise) {
    // An open state.draft is deliberately not historical evidence. Saved partial
    // sessions are evidence and must not be skipped to find better performances.
    return allForKey(state, exercise)
      .filter(item => sameSignature(item.exercise, exercise))
      .slice(0, 2);
  }

  function recommend(state, exercise, options = {}) {
    const asOf = options.asOf ?? new Date().toISOString();
    const now = Date.parse(asOf);
    const maxHistoryAgeDays = options.maxHistoryAgeDays ?? 28;
    const ex = record(exercise) ? exercise : {};
    const recent = exposures(state, ex);
    const dates = recent.map(item => dateOf(item.session));
    const result = (status, title, message, options = {}) => ({
      status, title, message,
      policy: { version: '1.1.0', asOf, maxHistoryAgeDays },
      load: finite(ex.load) ? ex.load : null,
      reps: null,
      canApply: false,
      dates: dates.slice(),
      ...options
    });
    if (!Number.isFinite(now) || !Number.isInteger(maxHistoryAgeDays) || maxHistoryAgeDays < 1 || maxHistoryAgeDays > 365) return result('caution', 'Controlla la data di riferimento', 'Data o finestra di confronto non valide. Nessuna progressione viene calcolata.');
    const validTarget = text(ex.key).trim() && MODES.includes(ex.mode) && UNITS.includes(ex.unit)
      && Number.isInteger(ex.sets) && ex.sets >= 1 && ex.sets <= 12
      && Number.isInteger(ex.min) && Number.isInteger(ex.max) && ex.min >= 1 && ex.max >= ex.min && ex.max <= 1000
      && finite(ex.rir) && ex.rir >= 0 && ex.rir <= 10
      && finite(ex.step) && ex.step > 0 && ex.step <= 100
      && (ex.load === null || (finite(ex.load) && ex.load >= 0 && ex.load <= 2000));
    if (!validTarget) return result('caution', 'Controlla i dati', 'Completa o correggi i parametri della scheda prima di usare i suggerimenti.');

    if (ex.pain === true) return result('caution', 'Nessun aumento suggerito', 'Hai indicato dolore nella sessione corrente: l’app sospende i suggerimenti di progressione.');
    if (ex.technique === 'hard') return result('caution', 'Conferma la tecnica', 'Hai indicato una tecnica faticosa o da rivedere nella sessione corrente: nessun aumento automatico.');

    const sameKey = allForKey(state, ex);
    if (!sameKey.length) {
      return result('start', 'Prima registrazione', 'Non ci sono risultati precedenti per questo esercizio. Registra una sessione per costruire la tua base; i valori in scheda restano quelli impostati da te.');
    }

    // A change of equipment/mode/variant cannot make an older matching result
    // appear to be the latest baseline. The two latest exposures must be recent
    // consecutive uses of the same configuration, in two distinct sessions.
    const latest = sameKey[0];
    if (sameKey.slice(0, 2).some(item => timeOf(item.session) > now)) return result('caution', 'Controlla le date delle sedute', 'Una delle ultime registrazioni è nel futuro rispetto alla data di riferimento. Correggi le date prima di usare questi risultati per una progressione.');
    if (recent.some(item => now - timeOf(item.session) > maxHistoryAgeDays * 86400000)) return result('confirm', 'Riconferma la base attuale', `Almeno una delle ultime esecuzioni risale a oltre ${maxHistoryAgeDays} giorni fa. Registra nuovamente la prestazione prima di considerare un incremento. Questa finestra è una scelta del software, non una soglia fisiologica universale.`);
    if (!sameTarget(latest.exercise, ex)) {
      return result('confirm', 'Conferma la nuova base', 'Serie, intervallo di ripetizioni, recupero, variante, modalità o unità sono cambiati rispetto all’ultima registrazione. Servono due nuove esposizioni confrontabili prima di suggerire un aumento.', { dates: [dateOf(latest.session)] });
    }

    const blocked = recent.find(item => item.exercise.pain === true || item.exercise.technique === 'hard');
    if (blocked) {
      return result('caution', 'Nessun aumento suggerito', blocked.exercise.pain === true
        ? 'In una delle ultime due esposizioni è segnalato dolore. Quella registrazione resta nel confronto e impedisce un aumento automatico.'
        : 'In una delle ultime due esposizioni la tecnica è indicata come faticosa o da rivedere. Quella registrazione resta nel confronto e impedisce un aumento automatico.');
    }

    const incomplete = recent.find(item => item.session.status !== 'complete'
      || !Array.isArray(item.exercise.actual)
      || item.exercise.actual.length !== item.exercise.sets
      || item.exercise.actual.some(set => !record(set) || set.done !== true || !finite(set.reps)));
    if (incomplete) return result('hold', 'Completa una base confrontabile', 'Una delle ultime esposizioni è parziale o contiene serie non completate o ripetizioni mancanti. Non viene saltata per recuperare risultati più favorevoli.');

    if (recent.length < 2) return result('confirm', 'Conferma con un’altra sessione', 'È disponibile una sola esposizione confrontabile. Registra un’altra sessione con gli stessi obiettivi: due esposizioni sono una regola applicativa, non una soglia universale.');

    if (sameKey.length < 2 || !sameTarget(sameKey[1].exercise, ex) || recent.some(item => !sameTarget(item.exercise, ex))) {
      return result('confirm', 'Conferma la nuova base', 'Le due ultime esposizioni non condividono serie, intervallo, recupero, variante, modalità e unità attuali. Registra due esposizioni consecutive con la nuova impostazione.');
    }
    if (recent[0].session.id === recent[1].session.id) {
      return result('confirm', 'Serve un’altra sessione', 'Due registrazioni dello stesso esercizio nella medesima sessione non valgono come due sedute distinte. Serve una seconda sessione confrontabile.');
    }

    if (ex.mode !== 'weight') {
      return result('manual', 'Progressione manuale', ex.mode === 'assist'
        ? 'Lo storico è disponibile. Per gli esercizi assistiti l’app lascia la variazione dell’assistenza alla modifica manuale dell’obiettivo.'
        : ex.mode === 'time'
          ? 'Lo storico dei tempi è disponibile. La progressione della durata richiede una modifica manuale della scheda.'
          : 'Lo storico è disponibile. Per gli esercizi a corpo libero la progressione richiede una modifica manuale della scheda.');
    }

    if (recent.some(item => item.exercise.technique !== 'ok')) {
      return result('hold', 'Conferma la tecnica', 'La tecnica non è confermata come regolare in entrambe le ultime esposizioni. Mantieni la base impostata finché il confronto non è completo.');
    }
    const rows = recent.flatMap(item => item.exercise.actual);
    if (rows.some(set => !finite(set.rir))) {
      return result('hold', 'Manca il margine registrato', 'Manca il valore RIR in almeno una serie delle ultime due esposizioni. Senza questo dato l’app sospende i suggerimenti di aumento.');
    }
    if (rows.some(set => set.rir < ex.rir)) {
      return result('hold', 'Mantieni la base', `In almeno una serie il margine registrato è sotto il RIR obiettivo (${fmt(ex.rir)}). L’app mantiene il carico: questa è una regola configurata, non una soglia universale.`);
    }
    if (!finite(ex.load) || rows.some(set => !finite(set.load))) {
      return result('hold', 'Conferma il carico di base', 'Manca un carico numerico nella scheda o in almeno una serie delle ultime due esposizioni. Non è possibile calcolare un incremento confrontabile.');
    }
    const base = rows[0].load;
    if (rows.some(set => !sameNumber(set.load, base))) {
      return result('hold', 'Carichi non uniformi', 'Le ultime due esposizioni contengono carichi diversi tra serie o sedute. La regola applicativa richiede un carico uniforme per questo suggerimento automatico.');
    }
    if (!sameNumber(base, ex.load)) {
      return result('confirm', 'Conferma il nuovo carico', 'Il carico programmato è diverso da quello delle ultime due esposizioni. Registra due esposizioni alla nuova base prima di applicare un ulteriore aumento.');
    }
    if (rows.some(set => set.reps < ex.min)) {
      return result('hold', 'Consolida le ripetizioni', 'Almeno una serie delle ultime due esposizioni è sotto il minimo previsto. L’app mantiene il carico programmato.');
    }

    const latestTotal = recent[0].exercise.actual.reduce((sum, row) => sum + row.reps, 0);
    const previousTotal = recent[1].exercise.actual.reduce((sum, row) => sum + row.reps, 0);
    if (latestTotal < previousTotal) return result('hold', 'Consolida la prestazione', `A parità di carico e obiettivo le ripetizioni totali registrate sono passate da ${previousTotal} a ${latestTotal}. Il software sospende la proposta di aumento: un singolo calo non dimostra da solo affaticamento o necessità di scarico.`);
    const allAtTop = rows.every(set => set.reps >= ex.max);
    if (allAtTop) {
      if (ex.load <= 0) return result('hold', 'Imposta una base positiva', 'Un incremento percentuale richiede un carico di base positivo. Imposta manualmente il carico successivo.');
      if (ex.step > ex.load * 0.1 + 1e-8) {
        return result('hold', 'Incremento da rivedere', `Il passo configurato (${fmt(ex.step)} ${unitLabel(ex.unit)}) supera il 10% del carico attuale. L’app sospende il suggerimento: il 10% è un limite applicativo configurato, non una soglia universale.`);
      }
      const proposed = Number((ex.load + ex.step).toFixed(4));
      if (!finite(proposed) || proposed <= ex.load) return result('hold', 'Incremento non gestibile', 'Il passo configurato non produce un nuovo carico valido. Modifica il carico manualmente.');
      if (proposed > 2000) return result('hold', 'Limite del campo superato', 'Il nuovo valore supererebbe il limite di 2000 previsto dal campo carico. Imposta un valore entro il limite supportato.');
      return result('increase', 'Incremento disponibile', `Nelle ultime due sessioni tutte le serie raggiungono almeno ${ex.max} ripetizioni a ${fmt(ex.load)} ${unitLabel(ex.unit)}, con tecnica regolare e RIR almeno ${fmt(ex.rir)}. Il passo configurato porta a ${fmt(proposed)} ${unitLabel(ex.unit)}. È una regola dimostrativa: puoi accettare, modificare o ignorare il suggerimento.`, { load: proposed, canApply: true });
    }

    const latestRows = recent[0].exercise.actual;
    let lowestIndex = -1;
    for (let index = 0; index < latestRows.length; index += 1) {
      if (latestRows[index].reps < ex.max && (lowestIndex < 0 || latestRows[index].reps < latestRows[lowestIndex].reps)) lowestIndex = index;
    }
    if (lowestIndex >= 0) {
      const before = latestRows[lowestIndex].reps;
      const after = Math.min(ex.max, before + 1);
      return result('reps', 'Un passo nelle ripetizioni', `Mantieni ${fmt(ex.load)} ${unitLabel(ex.unit)}. Come obiettivo per la prossima sessione puoi portare la sola serie ${lowestIndex + 1}, la più bassa dell’ultima seduta, da ${before} a ${after} ripetizioni; le altre serie restano come nell’ultima seduta. Il suggerimento rimane entro l’intervallo ${ex.min}–${ex.max} ed è solo testuale.`, { reps: after });
    }
    return result('hold', 'Conferma il limite superiore', 'L’ultima sessione raggiunge il massimo previsto, ma la precedente non lo conferma in tutte le serie. Mantieni la base per completare il confronto.');
  }

  function isISO(value) {
    if (typeof value !== 'string') return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.exec(value);
    if (!match || !Number.isFinite(Date.parse(value))) return false;
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (month < 1 || month > 12 || day < 1 || day > days[month - 1] || Number(match[4]) > 23 || Number(match[5]) > 59 || Number(match[6]) > 59) return false;
    if (match[7] !== 'Z' && (Number(match[7].slice(1, 3)) > 23 || Number(match[7].slice(4, 6)) > 59)) return false;
    return true;
  }

  function stringCheck(value, label, errors, { empty = false, max = 500 } = {}) {
    if (typeof value !== 'string' || (!empty && !value.trim()) || value.length > max) errors.push(`${label}: inserisci un testo ${empty ? '' : 'non vuoto '}di massimo ${max} caratteri.`);
  }

  function numberCheck(value, label, errors, { min = 0, max = Number.MAX_SAFE_INTEGER, integer = false, nullable = false, exclusiveMin = false } = {}) {
    if (nullable && value === null) return;
    if (!finite(value) || (integer && !Number.isInteger(value)) || (exclusiveMin ? value <= min : value < min) || value > max) {
      errors.push(`${label}: valore numerico ${integer ? 'intero ' : ''}non valido${nullable ? ' (oppure null)' : ''}.`);
    }
  }

  function registerId(id, label, ids, errors) {
    idCheck(id, `${label}, identificativo`, errors);
    if (typeof id === 'string') {
      if (ids.has(id)) errors.push(`${label}: identificativo duplicato «${id.slice(0, 80)}».`);
      ids.add(id);
    }
  }

  function idCheck(id, label, errors) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) errors.push(`${label}: usa da 1 a 200 lettere ASCII, numeri, trattini o trattini bassi.`);
  }

  function validateExercise(ex, label, errors, sessionExercise = false) {
    if (!record(ex)) { errors.push(`${label}: struttura esercizio non valida.`); return; }
    idCheck(ex.id, `${label}, identificativo`, errors);
    idCheck(ex.key, `${label}, identità esercizio`, errors);
    stringCheck(ex.name, `${label}, nome`, errors, { max: 200 });
    stringCheck(ex.variant, `${label}, variante`, errors, { empty: true, max: 200 });
    stringCheck(ex.note, `${label}, note`, errors, { empty: true, max: 10000 });
    numberCheck(ex.sets, `${label}, serie`, errors, { min: 1, max: 12, integer: true });
    numberCheck(ex.min, `${label}, minimo`, errors, { min: 1, max: 1000, integer: true });
    numberCheck(ex.max, `${label}, massimo`, errors, { min: 1, max: 1000, integer: true });
    if (finite(ex.min) && finite(ex.max) && ex.min > ex.max) errors.push(`${label}: il minimo non può superare il massimo.`);
    numberCheck(ex.load, `${label}, carico`, errors, { max: 2000, nullable: true });
    numberCheck(ex.step, `${label}, incremento`, errors, { min: 0, max: 100, exclusiveMin: true });
    numberCheck(ex.rir, `${label}, RIR`, errors, { min: 0, max: 10 });
    if (ex.targetRPE !== undefined) numberCheck(ex.targetRPE, `${label}, RPE obiettivo`, errors, {min:0,max:10,nullable:true});
    numberCheck(ex.rest, `${label}, recupero`, errors, { min: 0, max: 1800 });
    if (!MODES.includes(ex.mode)) errors.push(`${label}: modalità sconosciuta.`);
    if (!UNITS.includes(ex.unit)) errors.push(`${label}: unità sconosciuta.`);
    if ((ex.mode === 'weight' || ex.mode === 'assist') && !['kg-total', 'kg-each'].includes(ex.unit)) errors.push(`${label}: la modalità richiede un’unità di carico in kg.`);
    if (ex.mode === 'body' && ex.unit !== 'body') errors.push(`${label}: usa l’unità corpo libero per questa modalità.`);
    if (ex.mode === 'time' && ex.unit !== 'sec') errors.push(`${label}: usa i secondi per la modalità a tempo.`);

    if (!sessionExercise) return;
    if (!TECHNIQUES.includes(ex.technique)) errors.push(`${label}: indicazione della tecnica non valida.`);
    if (typeof ex.pain !== 'boolean') errors.push(`${label}: la segnalazione di dolore deve essere vera o falsa.`);
    if (!Array.isArray(ex.actual)) { errors.push(`${label}: manca l’elenco dei risultati.`); return; }
    if (ex.actual.length > 12) errors.push(`${label}: sono consentite al massimo 12 serie registrate.`);
    for (let index = 0; index < Math.min(ex.actual.length, 12); index += 1) {
      const row = ex.actual[index], rowLabel = `${label}, risultato ${index + 1}`;
      if (!record(row)) { errors.push(`${rowLabel}: struttura non valida.`); continue; }
      numberCheck(row.load, `${rowLabel}, carico`, errors, { max: 2000, nullable: true });
      numberCheck(row.reps, `${rowLabel}, ripetizioni/secondi`, errors, { min: 0, max: 1000, integer: true, nullable: true });
      numberCheck(row.rir, `${rowLabel}, RIR`, errors, { min: 0, max: 10, nullable: true });
      if (row.rpe !== undefined) numberCheck(row.rpe, `${rowLabel}, RPE`, errors, { min: 0, max: 10, nullable: true });
      if (row.note !== undefined) stringCheck(row.note, `${rowLabel}, note`, errors, { empty: true, max: 10000 });
      if (row.effortSource !== undefined && !['rpe', 'legacy-rir'].includes(row.effortSource)) errors.push(`${rowLabel}: origine dello sforzo non valida.`);
      if (row.effortSource === 'rpe' && finite(row.rpe) && (!finite(row.rir) || Math.abs(row.rir - (10 - row.rpe)) > 1e-8)) errors.push(`${rowLabel}: RPE e valore derivato non coerenti.`);
      if (typeof row.done !== 'boolean') errors.push(`${rowLabel}: il completamento deve essere vero o falso.`);
      if (row.done === true && !finite(row.reps)) errors.push(`${rowLabel}: una serie eseguita richiede ripetizioni o secondi numerici.`);
      if (row.done === true && ['weight', 'assist'].includes(ex.mode) && !finite(row.load)) errors.push(`${rowLabel}: una serie eseguita con carico o assistenza richiede un carico numerico.`);
    }
  }

  function validatePlan(plan) {
    const errors = [];
    if (!record(plan)) return ['Scheda: struttura non valida.'];
    const ids = new Set();
    registerId(plan.id, 'Scheda', ids, errors);
    stringCheck(plan.name, 'Scheda, nome', errors, { max: 200 });
    numberCheck(plan.revision, 'Scheda, revisione', errors, { min: 1, integer: true });
    if (!Array.isArray(plan.days) || !plan.days.length) { errors.push('Scheda: inserisci almeno un giorno.'); return errors; }
    if (plan.days.length > 14) errors.push('Scheda: sono consentiti al massimo 14 giorni.');
    for (let index = 0; index < Math.min(plan.days.length, 14); index += 1) {
      const day = plan.days[index], label = `Giorno ${index + 1}`;
      if (!record(day)) { errors.push(`${label}: struttura non valida.`); continue; }
      registerId(day.id, label, ids, errors);
      stringCheck(day.name, `${label}, nome`, errors, { max: 200 });
      if (!Array.isArray(day.exercises) || !day.exercises.length) { errors.push(`${label}: inserisci almeno un esercizio.`); continue; }
      if (day.exercises.length > 30) errors.push(`${label}: sono consentiti al massimo 30 esercizi.`);
      for (let item = 0; item < Math.min(day.exercises.length, 30); item += 1) {
        const ex = day.exercises[item], exLabel = `${label}, esercizio ${item + 1}`;
        if (record(ex)) registerId(ex.id, exLabel, ids, errors);
        validateExercise(ex, exLabel, errors);
      }
    }
    return errors;
  }

  function validateSession(session, label, errors, ids) {
    if (!record(session)) { errors.push(`${label}: struttura non valida.`); return; }
    registerId(session.id, label, ids, errors);
    if (session.planId !== null) idCheck(session.planId, `${label}, scheda`, errors);
    if (session.dayId !== null) idCheck(session.dayId, `${label}, giorno`, errors);
    stringCheck(session.planName, `${label}, nome scheda`, errors, { empty: true, max: 200 });
    stringCheck(session.dayName, `${label}, nome giorno`, errors, { empty: true, max: 200 });
    if (!isISO(session.startedAt)) errors.push(`${label}: la data di inizio deve essere un timestamp ISO valido con fuso orario.`);
    if (session.endedAt !== null && !isISO(session.endedAt)) errors.push(`${label}: la data di fine deve essere null oppure un timestamp ISO valido con fuso orario.`);
    if (isISO(session.startedAt) && isISO(session.endedAt) && Date.parse(session.endedAt) < Date.parse(session.startedAt)) errors.push(`${label}: la data di fine precede l’inizio.`);
    if (!STATUSES.includes(session.status)) errors.push(`${label}: stato sconosciuto.`);
    if (session.status === 'draft' && session.endedAt !== null) errors.push(`${label}: una sessione in corso non può avere una data di fine.`);
    if (['complete', 'partial'].includes(session.status) && !isISO(session.endedAt)) errors.push(`${label}: una sessione terminata deve avere una data di fine valida.`);
    if (typeof session.advance !== 'boolean') errors.push(`${label}: l’avanzamento deve essere vero o falso.`);
    if (session.advance === true && (session.planId === null || session.dayId === null)) errors.push(`${label}: un allenamento libero non può avanzare la scheda.`);
    if (!Array.isArray(session.exercises)) { errors.push(`${label}: elenco esercizi non valido.`); return; }
    if (session.exercises.length > 30) errors.push(`${label}: sono consentiti al massimo 30 esercizi.`);
    if (session.status === 'complete' && !session.exercises.length) errors.push(`${label}: una sessione completata deve contenere almeno un esercizio.`);
    if (session.status === 'partial' && !session.exercises.some(ex => record(ex)
      && Array.isArray(ex.actual) && ex.actual.some(row => record(row) && row.done === true))) {
      errors.push(`${label}: una sessione parziale salvata deve contenere almeno una serie eseguita.`);
    }
    const exerciseIds = new Set();
    for (let index = 0; index < Math.min(session.exercises.length, 30); index += 1) {
      const ex = session.exercises[index], exLabel = `${label}, esercizio ${index + 1}`;
      if (record(ex)) registerId(ex.id, exLabel, exerciseIds, errors);
      validateExercise(ex, exLabel, errors, true);
      if (session.status === 'complete' && record(ex) && (!Array.isArray(ex.actual)
        || ex.actual.length !== ex.sets
        || ex.actual.some(row => !record(row) || row.done !== true || !finite(row.reps)))) {
        errors.push(`${exLabel}: una sessione completata richiede tutte le serie previste registrate come eseguite, con ripetizioni/secondi numerici. Usa lo stato partial per una sessione incompleta.`);
      }
    }
  }


  function validateV3(state, errors) {
    const prefs = state.profile?.preferences;
    if (prefs !== undefined && !record(prefs)) errors.push('Profilo: preferenze non valide.');
    if (record(prefs)) {
      const enums = { theme: ['auto','dark','light'], goal: ['strength','hypertrophy','endurance','maintenance','toning','fat_loss'], progressionMode: ['gradual','balanced','dynamic','custom'], experience: ['beginner','intermediate','advanced'], anatomy: ['male','female'] };
      for (const [field, values] of Object.entries(enums)) if (prefs[field] !== undefined && !values.includes(prefs[field])) errors.push(`Preferenze: ${field} non valido.`);
      for (const [field,min,max,integer] of [['frequency',1,7,true],['qualifyingSessions',1,6,true],['targetRpe',1,10,false],['duration',15,180,true]]) if (prefs[field] !== undefined) numberCheck(prefs[field], `Preferenze, ${field}`, errors, {min,max,integer});
      if (prefs.restTimer !== undefined && typeof prefs.restTimer !== 'boolean') errors.push('Preferenze: timer recupero non valido.');
      for (const field of ['equipment','priorities']) if (prefs[field] !== undefined && (!Array.isArray(prefs[field]) || prefs[field].length > 30 || prefs[field].some(value => typeof value !== 'string' || value.length > 100))) errors.push(`Preferenze: ${field} non valido.`);
    }
    if (!Array.isArray(state.body)) errors.push('Corpo: elenco misurazioni mancante.');
    else {
      if (state.body.length > 10000) errors.push('Corpo: massimo 10000 misurazioni.');
      const ids = new Set();
      for (const item of state.body) {
        if (!record(item)) { errors.push('Corpo: misurazione non valida.'); continue; }
        registerId(item.id, 'Misurazione', ids, errors);
        if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !isISO(item.date + 'T12:00:00Z')) errors.push('Misurazione: data non valida.');
        let values = 0;
        for (const field of ['weightKg','waistCm','chestCm','armCm','thighCm','hipCm']) if (item[field] !== undefined && item[field] !== null) {
          numberCheck(item[field], `Misurazione, ${field}`, errors, {min:field==='weightKg'?20:1,max:field==='weightKg'?500:300});
          if (finite(item[field])) values += 1;
        }
        if (!values) errors.push('Misurazione: inserisci almeno un valore.');
        if (item.note !== undefined) stringCheck(item.note, 'Misurazione, note', errors, {empty:true,max:10000});
      }
    }
    const metadataExercises = [...(Array.isArray(state.exercises) ? state.exercises : [])];
    for (const plan of Array.isArray(state.plans) ? state.plans : []) for (const day of Array.isArray(plan?.days) ? plan.days : []) for (const ex of Array.isArray(day?.exercises) ? day.exercises : []) metadataExercises.push(ex);
    for (const session of [...(Array.isArray(state.sessions) ? state.sessions : []), ...(state.draft ? [state.draft] : [])]) for (const ex of Array.isArray(session?.exercises) ? session.exercises : []) metadataExercises.push(ex);
    for (const ex of metadataExercises) {
      if (!record(ex)) continue;
      if (ex.catalogId !== undefined) idCheck(ex.catalogId, 'Esercizio, catalogo', errors);
      if (ex.perSide !== undefined && typeof ex.perSide !== 'boolean') errors.push('Esercizio: indicazione per lato non valida.');
      for (const field of ['primaryMuscles','secondaryMuscles','equipment','alternatives','instructions']) if (ex[field] !== undefined && (!Array.isArray(ex[field]) || ex[field].length > 100 || ex[field].some(value => typeof value !== 'string' || value.length > (field === 'instructions' ? 2000 : 200)))) errors.push(`Esercizio: ${field} non valido.`);
      for (const field of ['pattern','difficulty','goal','effectiveGoal']) if (ex[field] !== undefined) stringCheck(ex[field], `Esercizio, ${field}`, errors, {empty:true,max:200});
    }
    for (const session of [...(Array.isArray(state.sessions) ? state.sessions : []), ...(state.draft ? [state.draft] : [])]) {
      if (!record(session)) continue;
      if (session.note !== undefined) stringCheck(session.note, 'Allenamento, note', errors, {empty:true,max:10000});
      if (session.restUntil !== undefined && session.restUntil !== null && !isISO(session.restUntil)) errors.push('Allenamento: fine recupero non valida.');
      if (session.clock !== undefined) {
        const clock = session.clock;
        if (!record(clock)) errors.push('Allenamento: cronometro non valido.');
        else {
          numberCheck(clock.accumulatedMs, 'Cronometro, durata', errors, {min:0,max:Number.MAX_SAFE_INTEGER});
          for (const field of ['runningSince','stoppedAt']) if (clock[field] !== null && !isISO(clock[field])) errors.push(`Cronometro: ${field} non valido.`);
          if (clock.runningSince !== null && clock.stoppedAt !== null) errors.push('Cronometro: non può essere in corso e terminato insieme.');
          if (session.status !== 'draft' && clock.runningSince !== null) errors.push('Cronometro: una seduta archiviata deve essere ferma.');
          if (isISO(clock.runningSince) && isISO(session.startedAt) && Date.parse(clock.runningSince) < Date.parse(session.startedAt)) errors.push('Cronometro: ripresa precedente all’inizio della seduta.');
          if (isISO(clock.stoppedAt) && isISO(session.startedAt) && Date.parse(clock.stoppedAt) < Date.parse(session.startedAt)) errors.push('Cronometro: arresto precedente all’inizio della seduta.');
        }
      }
      for (const ex of Array.isArray(session.exercises) ? session.exercises : []) if (record(ex) && ex.skipped !== undefined && typeof ex.skipped !== 'boolean') errors.push('Esercizio: indicazione saltato non valida.');
    }
  }

  function validateState(state) {
    const errors = [];
    if (!record(state)) return ['Archivio: struttura non valida.'];
    if (![1, 2, 3].includes(state.version)) errors.push('Archivio: versione non supportata (sono ammesse le versioni 1, 2 e 3).');
    if (typeof state.demo !== 'boolean') errors.push('Archivio: il flag demo deve essere vero o falso.');
    if (!record(state.profile)) errors.push('Archivio: profilo non valido.');
    else {
      stringCheck(state.profile.name, 'Profilo, nome', errors, { empty: true, max: 200 });
      if (state.profile.mainPlanId !== null) idCheck(state.profile.mainPlanId, 'Profilo, scheda principale', errors);
    }
    if (!Array.isArray(state.plans)) errors.push('Archivio: elenco schede non valido.');
    else {
      if (state.plans.length > 100) errors.push('Archivio: sono consentite al massimo 100 schede.');
      const planIds = new Set();
      for (let index = 0; index < Math.min(state.plans.length, 100); index += 1) {
        const plan = state.plans[index];
        if (record(plan)) registerId(plan.id, `Scheda ${index + 1}`, planIds, errors);
        errors.push(...validatePlan(plan).map(error => `Scheda ${index + 1}: ${error}`));
      }
      if (record(state.profile) && state.profile.mainPlanId !== null && !planIds.has(state.profile.mainPlanId)) errors.push('Profilo: la scheda principale non è presente nell’archivio.');
    }
    const sessionIds = new Set();
    if (!Array.isArray(state.sessions)) errors.push('Archivio: elenco sessioni non valido.');
    else {
      if (state.sessions.length > 2000) errors.push('Archivio: sono consentite al massimo 2000 sessioni.');
      for (let index = 0; index < Math.min(state.sessions.length, 2000); index += 1) {
        const session = state.sessions[index];
        validateSession(session, `Sessione ${index + 1}`, errors, sessionIds);
        if (record(session) && session.status === 'draft') errors.push(`Sessione ${index + 1}: una bozza deve essere salvata soltanto nella sessione in corso (draft), non nello storico.`);
      }
    }
    if (state.draft !== null) {
      validateSession(state.draft, 'Sessione in corso', errors, sessionIds);
      if (record(state.draft) && state.draft.status !== 'draft') errors.push('Sessione in corso: lo stato deve essere draft.');
    }
    if ([2, 3].includes(state.version)) errors.push(...validateRegistry(state));
    if (state.version === 3) validateV3(state, errors);
    return errors;
  }

  return { nextDay, exposures, recommend, validatePlan, validateState };
})();

export default PassoCore;
