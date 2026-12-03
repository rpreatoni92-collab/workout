import test from 'node:test';
import assert from 'node:assert/strict';
import { boot } from '../src/main.js';
import { createSyncController } from '../src/services/sync.js';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const snapshot = name => ({ version: 1, demo: false, profile: { name, mainPlanId: null }, plans: [], sessions: [], draft: null });
const currentSnapshot = name => ({ ...snapshot(name), version: 2, exercises: [] });
const user = id => ({ id, user_metadata: { full_name: `Atleta ${id[0]}` } });
const row = (name, revision = 1) => ({ state: snapshot(name), revision, updated_at: '2026-11-30T12:00:00Z' });
const cloud = { supabaseUrl: 'https://example.supabase.co', supabasePublishableKey: 'sb_publishable_test', appUrl: 'https://example.test/' };
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }

function fixture(t, { config = cloud, initialUser = null, initialRows = {}, verify = null, beforeRead = null, offline = false } = {}) {
  const guest = snapshot('Archivio ospite personale');
  const guestBytes = JSON.stringify(guest);
  const values = new Map([['passo-personal-v1', guestBytes]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
  const rows = new Map(Object.entries(initialRows).map(([id, record]) => [id, clone(record)]));
  const calls = [], subscribed = deferred(), watchers = [];
  let state = clone(guest), scope = 'guest', authUser = initialUser, authListener, account = {}, options, factoryCalls = 0;
  const app = {
    init() {},
    setAccount(next) {
      account = clone(next);
      for (const watcher of watchers.splice(0)) {
        if (watcher.predicate(account)) watcher.resolve(clone(account));
        else watchers.push(watcher);
      }
    },
    replaceState(next, nextScope) { state = clone(next); scope = nextScope; },
    newState: () => snapshot(''),
    restoreGuest() { state = JSON.parse(storage.getItem('passo-personal-v1')); scope = 'guest'; },
    getGuestState: () => JSON.parse(storage.getItem('passo-personal-v1')),
    getState: () => clone(state), getScope: () => scope,
    closeModal() {}, authDialog() {}, notify() {}, hasUnsavedEditor: () => false
  };
  const gateway = {
    async getUser() { return verify ? verify.promise : authUser; },
    onAuth(listener) { authListener = listener; subscribed.resolve(); return () => { authListener = null; }; },
    async signIn() { authUser = user(A); return { user: authUser, session: { user: authUser } }; },
    async signOut() { authUser = null; },
    async readState(id) {
      calls.push({ type: 'read', id });
      if (beforeRead) await beforeRead(id);
      if (offline) throw Object.assign(new Error('Offline'), { code: 'network' });
      return clone(rows.get(id) ?? null);
    },
    async writeState(next, expectedRevision) {
      calls.push({ type: 'write', id: authUser?.id, state: clone(next), expectedRevision });
      const current = rows.get(authUser?.id);
      if ((current?.revision ?? 0) !== expectedRevision) throw Object.assign(new Error('Conflict'), { code: 'conflict' });
      const saved = { state: clone(next), revision: expectedRevision + 1, updated_at: '2026-11-30T12:00:00Z' };
      rows.set(authUser.id, saved); return clone(saved);
    }
  };
  const eventTarget = () => ({ addEventListener() {}, removeEventListener() {} });
  const result = boot({ config, storage, document: eventTarget(), window: eventTarget(),
    appFactory: value => { options = value; return app; },
    gatewayFactory: async () => { factoryCalls += 1; return gateway; },
    syncFactory: value => createSyncController({ ...value, debounceMs: 60000 }),
    bind: () => () => {}, download() {}
  });
  t.after(() => result.dispose());
  return { ...result, guest, guestBytes, storage, rows, calls, subscribed,
    options: () => options, factoryCalls: () => factoryCalls,
    emit(event, nextUser) { authUser = nextUser; authListener(event, nextUser ? { user: nextUser } : null); },
    waitAccount(predicate) {
      if (predicate(account)) return Promise.resolve(clone(account));
      return new Promise(resolve => watchers.push({ predicate, resolve }));
    }
  };
}

test('Local boot preserves the guest archive without loading the cloud SDK', async t => {
  const f = fixture(t, { config: { supabaseUrl: '', supabasePublishableKey: '', appUrl: '' } });
  await f.ready;
  assert.equal(f.factoryCalls(), 0);
  assert.equal(f.app.getScope(), 'guest');
  assert.deepEqual(f.app.getState(), f.guest);
  assert.equal(f.getAccount().user, null);
  assert.equal(f.options().cloudEnabled, false);
});

test('Login loads the account archive; guest data is uploaded only after explicit import', async t => {
  const f = fixture(t, { initialRows: { [A]: row('Archivio cloud A', 4) } });
  await f.ready;
  await f.handleAccountAction('sign-in', { email: 'a@example.test', password: 'test-password' });
  assert.equal(f.app.getScope(), A);
  assert.deepEqual(f.app.getState(), currentSnapshot('Archivio cloud A'));
  assert.equal(f.getAccount().loaded, true);
  assert.equal(f.calls.filter(call => call.type === 'write').length, 0);
  assert.equal(f.storage.getItem('passo-personal-v1'), f.guestBytes);
  await f.handleAccountAction('import-local');
  await f.handleAccountAction('sync');
  assert.deepEqual(f.rows.get(A).state, { ...f.guest, version: 2, exercises: [] });
  assert.equal(f.calls.find(call => call.type === 'write').expectedRevision, 4);
  assert.equal(f.storage.getItem('passo-personal-v1'), f.guestBytes);
});

test('Account changes clear the previous view before reading and logout restores the guest archive', async t => {
  const readingB = deferred(), releaseB = deferred();
  const f = fixture(t, { initialUser: user(A), initialRows: { [A]: row('Privato A'), [B]: row('Privato B') },
    beforeRead: async id => { if (id === B) { readingB.resolve(); await releaseB.promise; } }
  });
  await f.ready;
  assert.deepEqual(f.app.getState(), currentSnapshot('Privato A'));
  f.emit('SIGNED_IN', user(B)); await readingB.promise;
  assert.equal(f.app.getScope(), B);
  assert.equal(f.getAccount().loaded, false);
  assert.ok(!JSON.stringify(f.app.getState()).includes('Privato A'));
  releaseB.resolve(); await f.waitAccount(value => value.user?.id === B && value.loaded);
  assert.deepEqual(f.app.getState(), currentSnapshot('Privato B'));
  await f.handleAccountAction('sign-out');
  assert.equal(f.getAccount().user, null);
  assert.equal(f.app.getScope(), 'guest');
  assert.deepEqual(f.app.getState(), f.guest);
  assert.equal(f.storage.getItem('passo-personal-v1'), f.guestBytes);
});

test('A newer authentication event wins over a delayed initial getUser response', async t => {
  const verify = deferred();
  const f = fixture(t, { verify, initialRows: { [A]: row('Vecchio account A'), [B]: row('Account attuale B') } });
  await f.subscribed.promise;
  f.emit('SIGNED_IN', user(B));
  await f.waitAccount(value => value.user?.id === B && value.loaded);
  verify.resolve(user(A)); await f.ready;
  assert.equal(f.getAccount().user.id, B);
  assert.equal(f.app.getScope(), B);
  assert.deepEqual(f.app.getState(), currentSnapshot('Account attuale B'));
  assert.ok(!f.calls.some(call => call.type === 'read' && call.id === A));
});

test('First account access offline remains unloaded and cannot overwrite cloud data with a blank archive', async t => {
  const f = fixture(t, { initialUser: user(A), initialRows: { [A]: row('Remoto da conservare', 6) }, offline: true });
  await f.ready;
  assert.equal(f.getAccount().loaded, false);
  assert.equal(f.getAccount().phase, 'offline');
  assert.equal(f.options().onChange(snapshot('Modifica prematura')), false);
  await assert.rejects(f.handleAccountAction('import-local'), /Attendi il caricamento/);
  await f.handleAccountAction('sync');
  assert.equal(f.calls.filter(call => call.type === 'write').length, 0);
  assert.deepEqual(f.rows.get(A).state, snapshot('Remoto da conservare'));
  assert.equal(f.storage.getItem('passo-personal-v1'), f.guestBytes);
});

test('Successful sign-in to the same account clears an authorization error and synchronizes retained edits', async t => {
  let unauthorized = false;
  const f = fixture(t, { initialUser: user(A), initialRows: { [A]: row('Versione iniziale') },
    beforeRead: async () => { if (unauthorized) throw Object.assign(new Error('Session expired'), { code: 'unauthorized' }); }
  });
  await f.ready;
  const pending = snapshot('Modifiche da conservare');
  f.app.replaceState(pending, A);
  assert.equal(f.options().onChange(pending), true);
  unauthorized = true;
  await f.handleAccountAction('sync');
  assert.equal(f.getAccount().error.code, 'unauthorized');
  assert.deepEqual(f.rows.get(A).state, snapshot('Versione iniziale'));
  unauthorized = false;
  await f.handleAccountAction('sign-in', { email: 'a@example.test', password: 'test-password' });
  assert.equal(f.getAccount().phase, 'synced');
  assert.equal(f.getAccount().error, null);
  assert.equal(f.getAccount().loaded, true);
  assert.equal(f.app.getScope(), A);
  assert.deepEqual(f.app.getState(), { ...pending, version: 2, exercises: [] });
  assert.deepEqual(f.rows.get(A).state, { ...pending, version: 2, exercises: [] });
  assert.equal(f.rows.get(A).revision, 2);
  assert.equal(f.storage.getItem('passo-personal-v1'), f.guestBytes);
});

test('Main migrates legacy exercise archives independently for each account without uploading guest data', async t => {
  function legacy(id, name) {
    const ex={id:`ex-${id}`,key:`manual-${id}`,name,variant:'',sets:3,min:8,max:12,load:20,mode:'weight',unit:'kg-total',step:1,rir:2,rest:90,note:''};
    return {...snapshot(`Utente ${id}`),plans:[{id:`plan-${id}`,name:`Scheda ${id}`,revision:2,days:[{id:`day-${id}`,name:'Giorno 1',exercises:[ex]}]}]};
  }
  const legacyA=legacy('a','Panca privata A'),legacyB=legacy('b','Rematore privato B');
  const f=fixture(t,{initialUser:user(A),initialRows:{
    [A]:{state:legacyA,revision:4,updated_at:'2026-11-30T12:00:00Z'},
    [B]:{state:legacyB,revision:6,updated_at:'2026-11-30T12:00:00Z'}
  }});
  await f.ready;
  assert.equal(f.app.getState().version,2);
  assert.deepEqual(f.app.getState().plans,legacyA.plans);
  assert.deepEqual(f.app.getState().exercises.map(ex=>ex.aliases),[['manual-a']]);
  f.emit('SIGNED_IN',user(B));await f.waitAccount(value=>value.user?.id===B&&value.loaded);
  assert.equal(f.app.getScope(),B);assert.equal(f.app.getState().version,2);
  assert.deepEqual(f.app.getState().plans,legacyB.plans);
  assert.deepEqual(f.app.getState().exercises.map(ex=>ex.aliases),[['manual-b']]);
  assert.ok(!JSON.stringify(f.app.getState()).includes('Panca privata A'));
  const cacheA=JSON.parse(f.storage.getItem(`passo:account:${A}`));
  const cacheB=JSON.parse(f.storage.getItem(`passo:account:${B}`));
  assert.equal(cacheA.state.version,2);assert.equal(cacheB.state.version,2);
  assert.deepEqual(cacheA.state.plans,legacyA.plans);assert.deepEqual(cacheB.state.plans,legacyB.plans);
  assert.deepEqual(f.rows.get(A).state,legacyA);assert.deepEqual(f.rows.get(B).state,legacyB);
  assert.equal(f.calls.filter(call=>call.type==='write').length,0);
  assert.equal(f.storage.getItem('passo-personal-v1'),f.guestBytes);
});
