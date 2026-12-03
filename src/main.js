import defaultConfig from '../config.js';
import { createApp } from './app.js';
import { PassoCore } from './domain/progression.js';
import { ExerciseLibrary } from './domain/exercises.js';
import { bindActions } from './services/actions.js';
import { createCloudGateway } from './services/cloud.js';
import { createSyncController } from './services/sync.js';

// A denied Storage API must remain visible to the caller, never look like a successful save.
function browserStorage(windowObject) {
  try { if (windowObject?.localStorage) return windowObject.localStorage; } catch { /* Use throwing adapter below. */ }
  const unavailable = () => { throw new Error('Salvataggio locale non disponibile.'); };
  return { getItem: unavailable, setItem: unavailable, removeItem: unavailable };
}

function downloadFile(documentObject, name, value, raw = false) {
  const blob = new Blob([raw ? value : JSON.stringify(value, null, 2)], {
    type: raw ? 'text/plain;charset=utf-8' : 'application/json'
  });
  const url = URL.createObjectURL(blob), anchor = documentObject.createElement('a');
  anchor.href = url; anchor.download = name;
  documentObject.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Browser composition root. Factories are injectable for account-isolation tests. */
export function boot({ config = defaultConfig, appFactory = createApp,
  gatewayFactory = createCloudGateway, syncFactory = createSyncController,
  document: doc = globalThis.document, window: win = globalThis.window,
  storage = browserStorage(win), bind = bindActions,
  download = (name, value, raw) => downloadFile(doc, name, value, raw) } = {}) {
  const enabled = Boolean(config.supabaseUrl || config.supabasePublishableKey);
  let gateway = null, sync = null, user = null, loaded = false, serviceReady = false;
  let disposed = false, authTicket = 0, initPromise = null, unsubscribe = null;
  const eventTimers = new Set();
  let currentStatus = { phase: 'signed-out', revision: 0, persisted: true, error: null };

  const app = appFactory({ storage, cloudEnabled: enabled,
    onChange(state) {
      if (!user || !loaded || !sync || disposed) return false;
      return sync.change(state) && sync.getStatus().persisted;
    },
    onAccountAction: (action, payload) => handleAccountAction(action, payload)
  });
  app.init();
  const unbind = bind(doc, app);

  function publish(extra = {}) {
    if (disposed) return;
    currentStatus = { ...currentStatus, ...extra };
    app.setAccount({ ...currentStatus, enabled, ready: serviceReady, user, loaded });
  }
  function emptyAccount(account) {
    const state = app.newState();
    state.demo = false;
    state.profile.name = String(account.user_metadata?.full_name || 'Atleta').trim().slice(0, 60) || 'Atleta';
    return state;
  }
  async function selectUser(nextUser) {
    if (disposed) return;
    if (!nextUser?.id && !user) { publish({ phase: 'signed-out', error: null }); return; }
    if (nextUser?.id && user?.id === nextUser.id) {
      user = nextUser; publish();
      if (!app.hasUnsavedEditor?.() && sync?.getStatus().error?.code === 'unauthorized') await sync.retry();
      return;
    }
    user = nextUser?.id ? nextUser : null; loaded = false;
    sync?.disconnect();
    app.closeModal();
    if (!user) {
      app.restoreGuest();
      publish({ phase: 'signed-out', revision: 0, lastSyncedAt: null, persisted: true, error: null });
      return;
    }
    // Remove the previous identity's screen immediately, before any network request.
    app.replaceState(emptyAccount(user), user.id);
    publish({ phase: 'loading', revision: 0, lastSyncedAt: null, persisted: true, error: null });
    await sync.connect(user.id);
  }
  function handleAuthEvent(event, session) {
    // Initial identity is checked with getUser. Token refresh does not reset a workout.
    if (disposed || event === 'INITIAL_SESSION') return;
    const ticket = ++authTicket;
    // Supabase auth callbacks run under an internal lock; leave the callback before calling SDK methods.
    const timer = setTimeout(async () => {
      eventTimers.delete(timer);
      if (disposed || ticket !== authTicket) return;
      try {
        if (event === 'SIGNED_OUT') await selectUser(null);
        else if (session?.user) await selectUser(session.user);
        if (!disposed && ticket === authTicket && event === 'PASSWORD_RECOVERY') app.authDialog('update-password');
      } catch {
        publish({ phase: 'error', error: { code: 'auth', message: 'Accesso da verificare. Riprova oppure esci dall’account.' } });
      }
    }, 0);
    eventTimers.add(timer);
  }
  async function initializeCloud() {
    if (!enabled || disposed) { publish(); return; }
    if (initPromise) return initPromise;
    const verificationTicket = authTicket;
    initPromise = (async () => {
      try {
        if (!gateway) {
          gateway = await gatewayFactory({ url: config.supabaseUrl,
            publishableKey: config.supabasePublishableKey, appUrl: config.appUrl });
          if (disposed) return;
          sync = syncFactory({ gateway, storage, validateState: PassoCore.validateState, migrateState: ExerciseLibrary.migrateState,
            onStatus(status) {
              if (status.userId && status.userId !== user?.id) return;
              publish(status);
            },
            onRemote(state) {
              if (!user || disposed) return;
              const next = state || emptyAccount(user);
              const unchanged = loaded && app.getScope() === user.id &&
                JSON.stringify(app.getState()) === JSON.stringify(next);
              loaded = true;
              if (!unchanged) app.replaceState(next, user.id);
              publish(sync.getStatus());
            }
          });
          unsubscribe = gateway.onAuth(handleAuthEvent);
        }
        serviceReady = true;
        publish({ error: null });
        const verifiedUser = await gateway.getUser();
        if (!disposed && verificationTicket === authTicket) await selectUser(verifiedUser);
      } catch (error) {
        if (!disposed) publish({ phase: user ? 'error' : 'signed-out',
          error: { code: error.code || 'network', message: error.message || 'Servizio momentaneamente non disponibile.' } });
      }
    })();
    try { return await initPromise; } finally { initPromise = null; }
  }
  const ready = initializeCloud();

  function requireGateway() {
    if (!gateway || !serviceReady) throw new Error('Il servizio di accesso non è pronto. Riprova dal profilo.');
  }
  function requireAccount() {
    requireGateway();
    if (!user || !sync) throw new Error('Accedi prima al tuo account.');
  }
  function syncMessage(status) {
    if (status.phase === 'synced') return 'Dati sincronizzati.';
    if (status.phase === 'conflict') return 'Versioni diverse: esporta la copia locale prima di scegliere la versione remota.';
    if (status.error) return status.error.message;
    return 'Le modifiche restano in attesa di sincronizzazione.';
  }
  async function handleAccountAction(action, payload = {}) {
    if (disposed) throw new Error('L’app è stata chiusa. Riaprila per continuare.');
    if (action === 'retry-access') {
      await initializeCloud();
      return { message: currentStatus.error?.message || 'Servizio di accesso pronto.' };
    }
    if (['sign-in', 'sign-up', 'reset-password', 'update-password'].includes(action)) {
      requireGateway();
      const ticket = authTicket;
      if (action === 'reset-password') {
        await gateway.resetPassword(payload.email);
        return { message: 'Se l’indirizzo è associato a un account, riceverai le istruzioni via email.' };
      }
      if (action === 'update-password') {
        await gateway.updatePassword(payload.password);
        return { message: 'Password aggiornata.' };
      }
      const result = await (action === 'sign-in'
        ? gateway.signIn(payload.email, payload.password)
        : gateway.signUp(payload.email, payload.password));
      const authenticated = result?.session?.user || (action === 'sign-in' ? result?.user : null);
      if (authenticated && ticket === authTicket) { ++authTicket; await selectUser(authenticated); }
      return { message: action === 'sign-up' && !result?.session
        ? 'Controlla la tua email per confermare l’account e completare l’accesso.'
        : 'Accesso effettuato. Lo stato della sincronizzazione è indicato nel profilo.' };
    }
    requireAccount();
    if (action === 'sign-out') {
      // Every accepted edit already has an account-scoped cache. Do not stall logout on a failed network flush.
      const ticket = ++authTicket;
      await gateway.signOut();
      if (ticket === authTicket) { ++authTicket; await selectUser(null); }
      return { message: 'Sei uscito dall’account. Le eventuali modifiche in attesa restano nella sua copia locale.' };
    }
    if (action === 'export-local') {
      const pending = sync.getPending();
      const date = new Date().toISOString().slice(0, 10);
      if (pending) download(`passo-copia-locale-${date}.json`, { format: 'passo-backup', version: 1, state: pending });
      else {
        let raw = null;
        try { raw = storage.getItem(`passo:account:${user.id}`); } catch { /* No readable cache. */ }
        if (!raw) throw new Error('Non è disponibile una copia locale di questo account da esportare.');
        download(`passo-recupero-locale-${date}.txt`, raw, true);
      }
      return { message: 'Copia locale preparata per il download.' };
    }
    if (app.hasUnsavedEditor?.()) return { message: 'Salva o chiudi le modifiche aperte prima di sincronizzare o importare dati.' };
    if (action === 'import-local') {
      if (!loaded) throw new Error('Attendi il caricamento dell’account prima di importare dati.');
      const local = app.getGuestState();
      if (!local) throw new Error('Non ci sono dati personali locali da importare.');
      if (!sync.change(local)) throw new Error('Importazione sospesa: esporta la copia locale e verifica lo stato della sincronizzazione.');
      app.replaceState(local, user.id);
      return { message: sync.getStatus().persisted
        ? 'Archivio locale importato nell’account. Sincronizzazione in corso.'
        : 'Archivio in memoria: esporta una copia prima di chiudere.' };
    }
    if (action === 'reload-remote') return { message: syncMessage(await sync.reloadRemote()) };
    if (action === 'sync') return { message: syncMessage(await sync.retry()) };
    throw new Error('Operazione non riconosciuta.');
  }
  function resumeSync() {
    if (user && sync && !app.hasUnsavedEditor?.() &&
      ['offline', 'pending'].includes(sync.getStatus().phase)) void sync.retry();
  }
  const visible = () => { if (doc?.visibilityState === 'visible') resumeSync(); };
  const pagehide = () => { if (sync) void sync.flush(); };
  win?.addEventListener('online', resumeSync);
  win?.addEventListener('pagehide', pagehide);
  doc?.addEventListener('visibilitychange', visible);

  return { app, ready, handleAccountAction,
    getAccount: () => ({ ...currentStatus, user, loaded, ready: serviceReady }),
    dispose() {
      disposed = true; ++authTicket;
      for (const timer of eventTimers) clearTimeout(timer);
      eventTimers.clear(); unsubscribe?.(); sync?.dispose(); unbind?.();
      win?.removeEventListener('online', resumeSync);
      win?.removeEventListener('pagehide', pagehide);
      doc?.removeEventListener('visibilitychange', visible);
    }
  };
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  boot();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Normal online operation remains available when offline installation is denied.
      });
    }, { once: true });
  }
}
