/** Account-scoped, revision-checked document synchronization. No global listeners. */
export function createSyncController({ gateway, storage, validateState, migrateState = state => state, onRemote = () => {},
  onStatus = () => {}, debounceMs = 900, now = () => new Date().toISOString() }) {
  let current = null, generation = 0, timer = null, disposed = false;
  const memory = new Map();
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const active = context => !disposed && current === context && context.generation === generation;
  const key = userId => `passo:account:${userId}`;
  const issue = (code, message) => Object.assign(new Error(message), { code });
  const safeCall = (callback, value) => { try { callback(value); } catch { /* Consumer owns rendering errors. */ } };
  const clearTimer = () => { if (timer !== null) clearTimeout(timer); timer = null; };

  function validatedCopy(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw issue('invalid-state', 'Archivio non valido.');
    const errors = validateState(state);
    if (errors === false || (Array.isArray(errors) && errors.length)) throw issue('invalid-state', 'L’archivio non supera la validazione.');
    try { return clone(state); } catch { throw issue('invalid-state', 'L’archivio non è serializzabile.'); }
  }
  function checked(state) {
    // Validate before migration so malformed legacy data cannot be silently repaired.
    // Work on a copy: a failed migration must leave the provider/cache input intact.
    const source = validatedCopy(state);
    let migrated;
    try { migrated = migrateState(source); }
    catch { throw issue('invalid-state', 'Migrazione dell’archivio non riuscita. La copia originale è conservata.'); }
    return validatedCopy(migrated);
  }
  function remoteRecord(record) {
    if (record === null) return null;
    if (!record || !Number.isSafeInteger(record.revision) || record.revision < 1)
      throw issue('invalid-state', 'La risposta remota ha una revisione non valida.');
    return { state: checked(record.state), revision: record.revision, updated_at: record.updated_at || null };
  }
  function getStatus() {
    if (!current) return { phase: 'signed-out', userId: null, revision: 0, lastSyncedAt: null, error: null, persisted: true };
    const c = current;
    return { phase: c.phase, userId: c.userId, revision: c.revision, lastSyncedAt: c.lastSyncedAt,
      error: c.error ? { ...c.error } : c.persisted ? null : { code: 'storage', message: 'Copia locale non salvata: i dati restano in memoria.' },
      persisted: c.persisted };
  }
  function publish(c, phase, error = null) {
    if (!active(c)) return;
    c.phase = phase;
    c.error = error ? { code: error.code || 'network', message: error.code === 'conflict'
      ? 'Esiste una versione remota diversa. La copia locale è conservata.'
      : error.code === 'unauthorized' ? 'Accedi nuovamente per sincronizzare.'
      : error.code === 'invalid-state' ? 'I dati ricevuti o inseriti non sono validi.' : 'Sincronizzazione non riuscita. La copia locale è conservata.' } : null;
    safeCall(onStatus, getStatus());
  }
  function persist(c) {
    // An unreadable account cache may still contain recoverable user data.
    // Only an explicit, successful reloadRemote may replace those bytes.
    if (c.cacheError) return;
    const entry = c.state === null ? null : { state: clone(c.state), revision: c.revision, dirty: c.dirty, updatedAt: c.updatedAt };
    memory.set(c.userId, { entry, persisted: false });
    try {
      if (entry === null) storage.removeItem(key(c.userId));
      else storage.setItem(key(c.userId), JSON.stringify(entry));
      c.persisted = true;
    } catch { c.persisted = false; }
    memory.get(c.userId).persisted = c.persisted;
  }
  function loadCache(c) {
    let entry;
    if (memory.has(c.userId)) {
      const saved = memory.get(c.userId);
      c.persisted = saved.persisted;
      entry = clone(saved.entry);
    } else {
      try { const raw = storage.getItem(key(c.userId)); entry = raw === null ? null : JSON.parse(raw); }
      catch (error) { c.persisted = false; c.cacheError = issue('invalid-state', 'Copia locale non leggibile.'); return; }
    }
    if (entry == null) return;
    try {
      if (!Number.isSafeInteger(entry.revision) || entry.revision < 0 || typeof entry.dirty !== 'boolean')
        throw issue('invalid-state', 'Metadati locali non validi.');
      c.state = checked(entry.state); c.revision = entry.revision; c.dirty = entry.dirty;
      c.updatedAt = entry.updatedAt || null; c.lastSyncedAt = entry.dirty ? null : c.updatedAt;
    } catch (error) { c.cacheError = error; }
  }
  function schedule(c) {
    clearTimer();
    if (active(c) && !c.cacheError && c.phase !== 'conflict' && !c.paused)
      timer = setTimeout(() => { timer = null; void flush(); }, Math.max(0, debounceMs));
  }
  function change(state) {
    const c = current;
    if (!c || disposed) return false;
    if (c.cacheError) { publish(c, 'error', c.cacheError); return false; }
    let snapshot;
    try { snapshot = checked(state); } catch (error) { publish(c, c.phase === 'conflict' ? 'conflict' : 'error', error); return false; }
    c.state = snapshot; c.dirty = true; c.sequence += 1; c.updatedAt = now(); persist(c);
    if (c.phase === 'conflict') publish(c, 'conflict', issue('conflict', 'Conflitto'));
    else { publish(c, c.paused ? 'loading' : 'pending'); schedule(c); }
    return true;
  }
  async function flush() {
    clearTimer();
    const c = current;
    if (!c || disposed) return getStatus();
    if (c.reading) await c.reading;
    if (!active(c)) return getStatus();
    if (c.writing) return c.writing;
    if (c.cacheError) { publish(c, 'error', c.cacheError); return getStatus(); }
    if (c.paused || c.phase === 'conflict' || !c.dirty) return getStatus();
    c.writing = (async () => {
      while (active(c) && c.dirty && !c.paused && c.phase !== 'conflict') {
        const sequence = c.sequence, expectedRevision = c.revision, snapshot = clone(c.state);
        publish(c, 'pending');
        try {
          const saved = remoteRecord(await gateway.writeState(snapshot, expectedRevision));
          if (!active(c)) return getStatus();
          if (!saved || saved.revision <= expectedRevision) throw issue('invalid-state', 'Revisione remota non avanzata.');
          c.revision = saved.revision; c.lastSyncedAt = saved.updated_at;
          if (c.sequence === sequence) {
            c.state = saved.state; c.dirty = false; c.updatedAt = saved.updated_at;
          }
          persist(c); publish(c, c.dirty ? 'pending' : 'synced');
        } catch (error) {
          if (active(c)) publish(c, error.code === 'conflict' ? 'conflict' : (!error.code || error.code === 'network') ? 'offline' : 'error', error);
          return getStatus();
        }
      }
      return getStatus();
    })();
    try { return await c.writing; } finally { c.writing = null; }
  }
  async function reconcile(c, discard = false) {
    clearTimer();
    if (c.reading) { await c.reading; if (!active(c) || !discard) return getStatus(); }
    if (!active(c)) return getStatus();
    if (c.cacheError && !discard) { publish(c, 'error', c.cacheError); return getStatus(); }
    c.paused = true;
    const sequence = c.sequence;
    publish(c, 'loading');
    c.reading = (async () => {
      try {
        if (c.writing) await c.writing;
        if (!active(c)) return;
        const remote = remoteRecord(await gateway.readState(c.userId));
        if (!active(c)) return;
        const remoteRevision = remote ? remote.revision : 0;
        if (c.dirty && !(discard && c.sequence === sequence)) {
          c.lastSyncedAt = remote ? remote.updated_at : null;
          publish(c, remoteRevision === c.revision ? 'pending' : 'conflict', remoteRevision === c.revision ? null : issue('conflict', 'Conflitto'));
          safeCall(onRemote, clone(c.state));
        } else {
          c.cacheError = null;
          c.state = remote ? remote.state : null; c.revision = remoteRevision; c.dirty = false;
          c.lastSyncedAt = remote ? remote.updated_at : null; c.updatedAt = c.lastSyncedAt;
          persist(c); publish(c, 'synced'); safeCall(onRemote, clone(c.state));
        }
      } catch (error) {
        if (!active(c)) return;
        if (c.cacheError) { publish(c, 'error', c.cacheError); return; }
        publish(c, (!error.code || error.code === 'network') ? 'offline' : error.code === 'conflict' ? 'conflict' : 'error', error);
        if (c.state !== null) safeCall(onRemote, clone(c.state));
      }
    })();
    try { await c.reading; } finally { c.reading = null; c.paused = false; }
    if (active(c) && c.phase === 'pending' && c.dirty) return flush();
    return getStatus();
  }
  async function connect(userId) {
    if (disposed) return getStatus();
    if (typeof userId !== 'string' || !userId.trim()) throw issue('invalid-state', 'Identificativo account richiesto.');
    clearTimer(); generation += 1;
    const c = { userId, generation, state: null, revision: 0, dirty: false, sequence: 0,
      phase: 'loading', error: null, persisted: true, lastSyncedAt: null, updatedAt: null,
      reading: null, writing: null, paused: false, cacheError: null };
    current = c; loadCache(c); publish(c, 'loading', c.cacheError);
    return reconcile(c);
  }
  async function retry() {
    const c = current;
    if (!c || disposed || c.phase === 'conflict') return getStatus();
    return reconcile(c);
  }
  function disconnect() {
    clearTimer(); generation += 1; current = null;
    safeCall(onStatus, getStatus());
  }
  function dispose() { disconnect(); disposed = true; }
  return { connect, change, flush, reloadRemote: () => current ? reconcile(current, true) : Promise.resolve(getStatus()),
    retry, disconnect, getStatus, getPending: () => current ? clone(current.state) : null, dispose };
}
