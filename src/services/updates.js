/** Explicit coherent service-worker activation. User data is never cleared. */
export function createUpdateController({ navigator: nav = globalThis.navigator, window: win = globalThis.window, onStatus = () => {}, beforeReload = async () => true } = {}) {
  let registration = null, registrationPromise = null, applicationPromise = null;
  let reloadRequested = false, disposed = false;
  let status = { available: false, message: 'Controllo aggiornamenti disponibile.' };
  const listeners = new Set();
  const notify = next => {
    if (disposed) return;
    status = { ...next };
    try { onStatus({ ...status }); } catch { /* Rendering failures cannot trigger an update. */ }
  };
  const listen = (target, type, callback) => {
    if (!target?.addEventListener) return;
    target.addEventListener(type, callback);
    listeners.add(() => target.removeEventListener?.(type, callback));
  };
  function inspect() {
    const pending = Boolean(registration?.waiting);
    notify({ available: pending, message: pending ? 'È pronta una nuova versione.' : 'Versione aggiornata.' });
  }
  function watchInstalling() {
    const worker = registration?.installing;
    if (!worker || disposed) return;
    const changed = () => {
      if (worker.state === 'installed' || worker.state === 'redundant') {
        inspect();
        // Waiting can become visible just after the statechange callback.
        Promise.resolve().then(() => { if (!disposed) inspect(); });
      }
    };
    listen(worker, 'statechange', changed);
  }
  async function register() {
    if (disposed) return null;
    if (!nav?.serviceWorker || win?.location?.protocol === 'file:') {
      notify({ available: false, message: 'Versione locale: gli aggiornamenti si applicano dal sito pubblicato.' });
      return null;
    }
    if (registration) { inspect(); return registration; }
    if (registrationPromise) return registrationPromise;
    registrationPromise = (async () => {
      try {
        const candidate = await Promise.resolve().then(() => nav.serviceWorker.register('./sw.js', { updateViaCache: 'none' }));
        if (disposed) return null;
        registration = candidate;
        listen(registration, 'updatefound', watchInstalling);
        watchInstalling(); inspect();
        return registration;
      } catch {
        notify({ available: false, message: 'Controllo aggiornamenti non disponibile offline.' });
        return null;
      } finally { registrationPromise = null; }
    })();
    return registrationPromise;
  }
  const controllerChanged = () => {
    if (!reloadRequested || disposed) return;
    reloadRequested = false;
    try { win?.location?.reload?.(); }
    catch { notify({ available: false, message: 'Aggiornamento attivato. Riapri l’app quando hai salvato i dati.' }); }
  };
  listen(nav?.serviceWorker, 'controllerchange', controllerChanged);
  async function check() {
    if (disposed) return;
    if (!registration) await register();
    if (!registration || disposed) return;
    try { await registration.update(); if (!disposed) inspect(); }
    catch { notify({ available: Boolean(registration?.waiting), message: 'Sei offline. Riprova il controllo quando torni online.' }); }
  }
  async function apply() {
    if (disposed) return false;
    if (applicationPromise) return applicationPromise;
    applicationPromise = (async () => {
      if (!registration?.waiting) { await check(); return false; }
      const worker = registration.waiting;
      try {
        if (!await beforeReload() || disposed) return false;
        // Do not signal a different worker than the one the user selected.
        if (registration.waiting !== worker) { inspect(); return false; }
        reloadRequested = true;
        worker.postMessage({ type: 'IRONVALE_ACTIVATE' });
        return true;
      } catch {
        reloadRequested = false;
        notify({ available: Boolean(registration?.waiting), message: 'Aggiornamento non applicato. Conserva i dati e riprova dopo il salvataggio.' });
        return false;
      }
    })();
    try { return await applicationPromise; }
    finally { applicationPromise = null; }
  }
  return {
    register, check, apply, getStatus: () => ({ ...status }),
    dispose() {
      disposed = true; reloadRequested = false;
      for (const remove of listeners) remove();
      listeners.clear();
    }
  };
}
