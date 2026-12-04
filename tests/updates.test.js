import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import { createUpdateController } from '../src/services/updates.js';

function emitter(extra = {}) {
  const listeners = new Map();
  return { ...extra,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type) { for (const fn of [...(listeners.get(type) || [])]) fn(); },
    count(type) { return listeners.get(type)?.size || 0; }
  };
}
function fixture({ waiting = true, beforeReload = async () => true, protocol = 'https:' } = {}) {
  const calls = { register: 0, update: 0, reload: 0, messages: [], status: [] };
  const worker = emitter({ state: 'installed', postMessage: message => calls.messages.push(message) });
  const registration = emitter({ waiting: waiting ? worker : null, installing: null, async update() { calls.update++; } });
  const serviceWorker = emitter({ async register(url, options) { calls.register++; calls.registrationArgs = { url, options }; return registration; } });
  const window = { location: { protocol, reload() { calls.reload++; } } };
  const navigator = { serviceWorker };
  const controller = createUpdateController({ navigator, window, beforeReload, onStatus: value => calls.status.push(value) });
  return { calls, worker, registration, serviceWorker, window, navigator, controller };
}
const deferred = () => { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no; }); return { promise, resolve, reject }; };

test('Registration detects an update but never activates or reloads automatically', async () => {
  const f = fixture(); await f.controller.register();
  assert.deepEqual(f.calls.registrationArgs, { url: './sw.js', options: { updateViaCache: 'none' } });
  assert.equal(f.controller.getStatus().available, true);
  f.serviceWorker.emit('controllerchange');
  assert.equal(f.calls.reload, 0); assert.deepEqual(f.calls.messages, []);
  f.controller.dispose();
});

test('Concurrent registration and checks share one registration', async () => {
  const f = fixture(), gate = deferred();
  f.serviceWorker.register = async () => { f.calls.register++; await gate.promise; return f.registration; };
  const first = f.controller.register(), second = f.controller.register(), check = f.controller.check();
  gate.resolve(); await Promise.all([first, second, check]);
  assert.equal(f.calls.register, 1); assert.equal(f.calls.update, 1);
  assert.equal(f.registration.count('updatefound'), 1);
  f.controller.dispose();
});

test('A draft or unsaved editor veto prevents worker activation and page reload', async () => {
  const f = fixture({ beforeReload: async () => false }); await f.controller.register();
  assert.equal(await f.controller.apply(), false);
  f.serviceWorker.emit('controllerchange');
  assert.deepEqual(f.calls.messages, []); assert.equal(f.calls.reload, 0);
  assert.equal(f.controller.getStatus().available, true);
  f.controller.dispose();
});

test('Explicit activation awaits persistence permission then reloads once after controllerchange', async () => {
  const gate = deferred(), f = fixture({ beforeReload: () => gate.promise }); await f.controller.register();
  const action = f.controller.apply();
  assert.deepEqual(f.calls.messages, []);
  gate.resolve(true); assert.equal(await action, true);
  assert.deepEqual(f.calls.messages, [{ type: 'IRONVALE_ACTIVATE' }]);
  assert.equal(f.calls.reload, 0);
  f.serviceWorker.emit('controllerchange'); f.serviceWorker.emit('controllerchange');
  assert.equal(f.calls.reload, 1); f.controller.dispose();
});

test('Two rapid apply clicks produce one permission check and one activation', async () => {
  const gate = deferred(); let checks = 0;
  const f = fixture({ beforeReload: async () => { checks++; return gate.promise; } }); await f.controller.register();
  const first = f.controller.apply(), second = f.controller.apply(); gate.resolve(true);
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(checks, 1); assert.equal(f.calls.messages.length, 1); f.controller.dispose();
});

test('Changing the waiting worker while the save check runs cancels that activation', async () => {
  const gate = deferred(), f = fixture({ beforeReload: () => gate.promise }); await f.controller.register();
  const action = f.controller.apply(); f.registration.waiting = { postMessage() { throw new Error('Wrong worker'); } };
  gate.resolve(true);
  assert.equal(await action, false); assert.deepEqual(f.calls.messages, []);
  f.serviceWorker.emit('controllerchange'); assert.equal(f.calls.reload, 0); f.controller.dispose();
});

test('Apply without a waiting worker only checks and does not auto-activate a newly found update', async () => {
  const f = fixture({ waiting: false });
  f.registration.update = async () => { f.calls.update++; f.registration.waiting = f.worker; };
  assert.equal(await f.controller.apply(), false);
  assert.equal(f.controller.getStatus().available, true); assert.deepEqual(f.calls.messages, []);
  f.controller.dispose();
});

test('Installation events discover a waiting update, with no background reload', async () => {
  const f = fixture({ waiting: false }); await f.controller.register();
  f.registration.installing = f.worker; f.worker.state = 'installing'; f.registration.emit('updatefound');
  f.worker.state = 'installed'; f.registration.waiting = f.worker; f.worker.emit('statechange'); await Promise.resolve();
  assert.equal(f.controller.getStatus().available, true);
  assert.equal(f.calls.reload, 0); assert.deepEqual(f.calls.messages, []); f.controller.dispose();
});

test('A worker already installing at registration is observed too', async () => {
  const f = fixture({ waiting: false }); f.registration.installing = f.worker; f.worker.state = 'installing';
  await f.controller.register(); assert.equal(f.worker.count('statechange'), 1);
  f.registration.waiting = f.worker; f.worker.state = 'installed'; f.worker.emit('statechange');
  assert.equal(f.controller.getStatus().available, true); f.controller.dispose();
});

test('Registration and update network errors are visible, retain pending update and allow retry', async () => {
  const f = fixture(); const original = f.serviceWorker.register;
  f.serviceWorker.register = () => { throw new Error('offline'); };
  await f.controller.register(); assert.match(f.controller.getStatus().message, /offline/);
  f.serviceWorker.register = original; await f.controller.register();
  assert.equal(f.controller.getStatus().available, true);
  f.registration.update = async () => { throw new Error('offline'); };
  await f.controller.check(); assert.equal(f.controller.getStatus().available, true); assert.match(f.controller.getStatus().message, /offline/);
  f.controller.dispose();
});

test('Save-check and postMessage failures do not leave a latent reload authorization', async () => {
  for (const failure of ['before', 'message']) {
    const f = fixture({ beforeReload: async () => { if (failure === 'before') throw new Error('Storage failed'); return true; } });
    await f.controller.register();
    if (failure === 'message') f.worker.postMessage = () => { throw new Error('Worker vanished'); };
    assert.equal(await f.controller.apply(), false);
    f.serviceWorker.emit('controllerchange'); assert.equal(f.calls.reload, 0);
    assert.match(f.controller.getStatus().message, /non applicato/); f.controller.dispose();
  }
});

test('Local files and unsupported environments make no worker registration requests', async () => {
  const f = fixture({ protocol: 'file:' }); await f.controller.register(); await f.controller.check();
  assert.equal(f.calls.register, 0); assert.equal(await f.controller.apply(), false); f.controller.dispose();
  const unsupported = createUpdateController({ navigator: null, window: { location: { protocol: 'https:' } } });
  await unsupported.register(); assert.equal(unsupported.getStatus().available, false); unsupported.dispose();
});

test('Dispose cancels pending activation, removes listeners and ignores late registration', async () => {
  const gate = deferred(), f = fixture({ beforeReload: () => gate.promise }); await f.controller.register();
  const pending = f.controller.apply(); f.controller.dispose(); gate.resolve(true);
  assert.equal(await pending, false); assert.equal(f.serviceWorker.count('controllerchange'), 0); assert.equal(f.registration.count('updatefound'), 0);
  f.serviceWorker.emit('controllerchange'); assert.equal(f.calls.reload, 0); assert.deepEqual(f.calls.messages, []);
  const slow = fixture(), registrationGate = deferred();
  slow.serviceWorker.register = () => registrationGate.promise;
  const request = slow.controller.register(); await Promise.resolve(); slow.controller.dispose(); registrationGate.resolve(slow.registration); await request;
  assert.equal(slow.registration.count('updatefound'), 0); assert.equal(slow.calls.status.length, 0);
});

/** Execute the actual shipped worker source, with deterministic browser API boundaries. */
async function workerFixture() {
  const scope = 'https://example.test/workout/', prefix = `passo-shell-v1:${scope}:`, name = prefix + 'test-release';
  const other = 'passo-shell-v1:https://example.test/other-app/:old';
  const handlers = new Map(), stores = new Map([[prefix + 'old-release', new Map()], [other, new Map()], ['personal-unrelated-cache', new Map()]]);
  const calls = { skipped: 0, claimed: 0, deleted: [], network: [], sequence: [] };
  const cacheFor = key => {
    if (!stores.has(key)) stores.set(key, new Map());
    const data = stores.get(key);
    return { async addAll(urls) { for (const url of urls) data.set(url, new Response('installed-shell:' + url)); },
      async match(request) { return data.get(typeof request === 'string' ? request : request.url)?.clone() || null; },
      async put(request, response) { data.set(typeof request === 'string' ? request : request.url, response); } };
  };
  const caches = { async open(key) { return cacheFor(key); }, async keys() { return [...stores.keys()]; },
    async delete(key) { calls.deleted.push(key); calls.sequence.push('delete:' + key); return stores.delete(key); } };
  const self = { registration: { scope }, location: { origin: 'https://example.test' }, addEventListener(type, handler) { handlers.set(type, handler); },
    async skipWaiting() { calls.skipped++; calls.sequence.push('skip'); }, clients: { async claim() { calls.claimed++; calls.sequence.push('claim'); } } };
  let source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  source = source.replace('__PASSO_BUILD_HASH__', 'test-release').replace("['__PASSO_SHELL_ASSETS__']", JSON.stringify(['./', './index.html', './src/main.js', './config.js']));
  const context = createContext({ self, caches, URL, Response, Promise, Set,
    fetch: async request => { calls.network.push(request.url); throw new Error('offline'); } });
  new Script(source, { filename: 'public/sw.js' }).runInContext(context);
  async function dispatch(type, data = {}) {
    const waits = []; let response = null, intercepted = false;
    handlers.get(type)?.({ ...data, waitUntil(promise) { waits.push(promise); }, respondWith(promise) { intercepted = true; response = promise; } });
    await Promise.all(waits);
    return { intercepted, response: response ? await response : null };
  }
  return { scope, prefix, name, other, stores, calls, dispatch };
}

test('Actual worker installs a coherent shell and activates only for the exact explicit message', async () => {
  const w = await workerFixture(); await w.dispatch('install');
  assert.equal(w.stores.get(w.name).size, 4);
  assert.equal(w.calls.skipped, 0); assert.equal(w.calls.claimed, 0); assert.deepEqual(w.calls.deleted, []);
  await w.dispatch('message', { data: { type: 'SOMETHING_ELSE' } }); assert.equal(w.calls.skipped, 0);
  await w.dispatch('message', { data: { type: 'IRONVALE_ACTIVATE' } }); assert.equal(w.calls.skipped, 1);
});

test('Actual activation deletes only previous shell releases in its scope and claims after cleanup', async () => {
  const w = await workerFixture(); await w.dispatch('install'); await w.dispatch('activate');
  assert.deepEqual(w.calls.deleted, [w.prefix + 'old-release']);
  assert.ok(w.stores.has(w.name)); assert.ok(w.stores.has(w.other)); assert.ok(w.stores.has('personal-unrelated-cache'));
  assert.deepEqual(w.calls.sequence, ['delete:' + w.prefix + 'old-release', 'claim']);
});

test('Actual worker serves its cached HTML and JS together, without intercepting accounts or SDK traffic', async () => {
  const w = await workerFixture(); await w.dispatch('install');
  for (const path of ['index.html', 'src/main.js']) {
    const result = await w.dispatch('fetch', { request: { url: w.scope + path, method: 'GET', mode: path === 'index.html' ? 'navigate' : 'cors' } });
    assert.equal(result.intercepted, true); assert.equal(await result.response.text(), 'installed-shell:' + w.scope + path);
  }
  for (const request of [
    { url: w.scope + 'index.html?code=auth-callback', method: 'GET' },
    { url: 'https://project.supabase.co/rest/v1/profile_state', method: 'GET' },
    { url: 'https://cdn.jsdelivr.net/npm/sdk/+esm', method: 'GET' },
    { url: w.scope + 'private-backup.json', method: 'GET' },
    { url: w.scope + 'index.html', method: 'POST' }
  ]) assert.equal((await w.dispatch('fetch', { request })).intercepted, false);
  assert.deepEqual(w.calls.network, []);
});

test('Controller activation message is accepted by the actual worker handshake', async () => {
  const w = await workerFixture(), f = fixture(); await w.dispatch('install');
  let delivery;
  f.worker.postMessage = data => { delivery = w.dispatch('message', { data }); };
  await f.controller.register(); assert.equal(await f.controller.apply(), true); await delivery;
  assert.equal(w.calls.skipped, 1); assert.equal(f.calls.reload, 0);
  await w.dispatch('activate'); f.serviceWorker.emit('controllerchange');
  assert.equal(w.calls.claimed, 1); assert.equal(f.calls.reload, 1); f.controller.dispose();
});
