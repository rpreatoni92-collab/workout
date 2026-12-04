import defaultConfig from '../config.js';
import { createApp } from './app.js';
import { Training } from './domain/training.js';
import { bindActions } from './services/actions.js';
import { createClubGateway } from './services/club.js';
import { createSyncController } from './services/sync.js';
import { createProfileStore, copyPlanToProfile } from './services/profiles.js';
import { createUpdateController } from './services/updates.js';

function browserStorage(win) {
  try { if (win?.localStorage) return win.localStorage; } catch { /* Denied writes remain visible. */ }
  const unavailable = () => { throw new Error('Salvataggio sul telefono non disponibile.'); };
  return { getItem: unavailable, setItem: unavailable, removeItem: unavailable };
}
function downloadFile(doc, name, value, raw = false) {
  const blob = new Blob([raw ? value : JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), anchor = doc.createElement('a');
  anchor.href = url; anchor.download = name; doc.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
const sameDocument = (a,b) => a===b || Boolean(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>Object.hasOwn(b,key)&&sameDocument(a[key],b[key])));
const networkError = () => Object.assign(new Error('Connessione non disponibile. La copia sul telefono è conservata.'), { code: 'network' });

/** Device authorization and selected athlete are separate identities. */
export function boot({ config = defaultConfig, appFactory = createApp, gatewayFactory = createClubGateway,
  syncFactory = createSyncController, document: doc = globalThis.document, window: win = globalThis.window,
  navigator: nav = globalThis.navigator, storage = browserStorage(win), bind = bindActions,
  download = (name, value, raw) => downloadFile(doc, name, value, raw), updatesFactory = createUpdateController } = {}) {
  const enabled = Boolean(config.supabaseUrl || config.supabasePublishableKey);
  const profiles = createProfileStore(storage), metadata = profiles.initialize();
  let club = profiles.currentClub(), selected = null, gateway = null, deviceUser = null, sync = null;
  let disposed = false, loaded = false, generation = 0, initialization = null, unsubscribe = null;
  let status = { phase: 'signed-out', persisted: true, error: null };
  let connectionError = profiles.getIssue() ? { code: 'storage', message: profiles.getIssue() } : null;
  let legacy = null, legacyChecked = false, accessGeneration = 0, authEvent = 0;
  const app = appFactory({ storage, cloudEnabled: enabled,
    onChange(state) {
      if (!selected || !loaded || disposed) return false;
      if (club.id !== 'local') return Boolean(sync?.change(state) && sync.getStatus().persisted);
      const saved = profiles.write(selected.id, state) && profiles.isPersisted(selected.id);
      status = { ...status, persisted: saved }; publish(); return saved;
    }, onAccountAction: handleAccountAction
  });
  app.init();
  const unbind = bind(doc, app);
  function publish(extra = {}) {
    if (disposed) return;
    status = { ...status, ...extra };
    app.setAccount({ ...status, enabled, ready: Boolean(gateway), loaded,
      user: club.id !== 'local' && selected ? { id: selected.id } : null,
      club, selectedProfileId: selected?.id || null, profile: selected,
      connectionError, deviceUserId: deviceUser?.id || null, connected: Boolean(deviceUser && gateway && club.id !== 'local'),
      legacyAvailable: Boolean(legacy?.state), legacyChecked });
  }
  function syncProxy(profileId) {
    return {
      readState: () => { if (!gateway || !deviceUser) return Promise.reject(networkError()); return gateway.forProfile(profileId).readState(); },
      writeState: (state, revision) => { if (!gateway || !deviceUser) return Promise.reject(networkError()); return gateway.forProfile(profileId).writeState(state, revision); }
    };
  }
  async function selectProfile(profileId, { initial = false, seed = null } = {}) {
    if (disposed) return;
    if (!initial && app.hasUnsavedEditor?.()) throw new Error('Salva o chiudi la scheda in modifica prima di cambiare profilo.');
    const profile = club.profiles.find(p => p.id === profileId);
    if (!profile) throw new Error('Scegli un profilo del tuo gruppo.');
    const ticket = ++generation, previous = sync, previousLoaded = loaded;
    sync = null; selected = profile; loaded = false; profiles.select(profileId);
    app.replaceState(Training.blankState(profile.name), profileId);
    publish({ phase: 'loading', error: null });
    if (previous) {
      try { if (previousLoaded) await previous.flush(); } finally { previous.dispose(); }
      if (disposed || generation !== ticket) return;
    }
    if (club.id === 'local') {
      try {
        const state = profiles.read(profileId) || Training.blankState(profile.name);
        state.profile.name = profile.name; app.replaceState(state, profileId); loaded = true;
        publish({ phase: 'signed-out', persisted: profiles.isPersisted(profileId), error: null });
      } catch (error) { publish({ phase: 'error', persisted: false, error: { code: 'invalid-state', message: error.message } }); }
      return;
    }
    publish({ phase: 'loading', persisted: true, error: null });
    const controller = syncFactory({ gateway: syncProxy(profileId), storage, validateState: Training.validateState, migrateState: Training.migrateState,
      onStatus(nextStatus) { if (!disposed && generation === ticket) publish(nextStatus); },
      onRemote(value) {
        if (disposed || generation !== ticket) return;
        const next = value || seed || Training.blankState(profile.name);
        const equal = loaded && sameDocument(app.getState(),next);
        loaded = true; if (!equal) app.replaceState(next, profileId); publish();
      }
    });
    sync = controller; await controller.connect(profileId);
    if (disposed || generation !== ticket) return;
    if (seed && controller.getStatus().phase === 'synced' && controller.getStatus().revision === 0) {
      controller.change(seed); await controller.flush();
    }
    publish(controller.getStatus());
  }
  async function initializeCloud({ force = false, authUser = undefined } = {}) {
    if (!enabled || disposed) { publish(); return; }
    if (initialization && !force) return initialization;
    const ticket = ++accessGeneration;
    const current = () => !disposed && ticket === accessGeneration;
    const task = (async () => {
      try {
        if (!gateway) {
          const candidate = await gatewayFactory({ url: config.supabaseUrl, publishableKey: config.supabasePublishableKey, appUrl: config.appUrl });
          if (!current()) return;
          gateway = candidate;
          unsubscribe = gateway.onAuth?.((event, session) => {
            if (event === 'INITIAL_SESSION' || disposed) return;
            const eventTicket = ++authEvent;
            accessGeneration += 1; // Cancel older getUser/getClub responses immediately.
            setTimeout(() => {
              if (disposed || eventTicket !== authEvent) return;
              if (event === 'SIGNED_OUT') {
                deviceUser = null; legacy = null; legacyChecked = false;
                connectionError = { code: 'unauthorized', message: 'Collega di nuovo questo telefono con un codice del gruppo.' };
                publish({ phase: 'offline' });
              } else if (session?.user) {
                const changed = deviceUser && deviceUser.id !== session.user.id;
                deviceUser = session.user;
                if (changed) {
                  generation += 1; sync?.dispose(); sync = null; selected = null; loaded = false;
                  legacy = null; legacyChecked = false;
                  app.replaceState(Training.blankState(), 'guest');
                }
                void initializeCloud({ force: true, authUser: session.user });
              }
            }, 0);
          });
        }
        const user = authUser === undefined ? await gateway.getUser() : authUser;
        if (!current()) return;
        deviceUser = user; connectionError = null;
        if (!deviceUser) {
          if (club.id !== 'local') connectionError = { code: 'unauthorized', message: 'Collega questo telefono con un codice generato da un dispositivo del gruppo.' };
          publish(); return;
        }
        const remoteClub = await gateway.getClub();
        if (!current()) return;
        if (!remoteClub) {
          if (club.id !== 'local') connectionError = { code: 'unauthorized', message: 'Questo telefono non è associato al gruppo. Inserisci un nuovo codice di collegamento.' };
          publish(); return;
        }
        const previousClubId = club.id, previousId = selected?.id || profiles.getMetadata().selectedProfileId;
        profiles.setClub(remoteClub); club = remoteClub;
        if (previousClubId === club.id && previousId && selected?.id === previousId) {
          selected = club.profiles.find(p => p.id === previousId) || null; publish();
          if (sync && !app.hasUnsavedEditor?.() && !app.getState()?.draft) await sync.retry();
        } else if (remoteClub.profiles.some(p => p.id === previousId)) await selectProfile(previousId, { initial: true });
        else {
          generation += 1; sync?.dispose(); sync = null; selected = null; loaded = false;
          app.replaceState(Training.blankState(), 'guest'); publish(); app.openProfiles?.();
        }
      } catch (error) {
        if (!current()) return;
        connectionError = { code: error.code || 'network', message: error.message || 'Cloud non disponibile.' }; publish();
      }
    })();
    initialization = task;
    try { await task; } finally { if (initialization === task) initialization = null; }
  }
  function requireCloud() {
    if (!gateway || !deviceUser || club.id === 'local') throw new Error('Collega prima questo telefono al gruppo.');
  }
  function exportLocal() {
    if (!selected) {
      const original = profiles.rawLegacy() || profiles.rawMetadata();
      if (!original) throw new Error('Scegli prima un profilo.');
      download('ironvale-copia-originale.json', original, true); return { message: 'Copia originale pronta per il download.' };
    }
    const raw = (club.id === 'local' ? profiles.raw(selected.id) : storage.getItem('passo:account:' + selected.id)) || (profiles.getIssue() ? profiles.rawLegacy() || profiles.rawMetadata() : null);
    if (!raw) throw new Error('Non è presente una copia locale da esportare.');
    try {
      const value = JSON.parse(raw), state = value.state || value;
      if (Training.validateState(state).length) throw new Error('original');
      download('ironvale-recupero-' + selected.id + '.json', { format: 'ironvale-backup', version: 1, state });
    } catch { download('ironvale-copia-originale-' + selected.id + '.json', raw, true); }
    return { message: 'Copia locale pronta per il download.' };
  }
  async function handleAccountAction(action, payload = {}) {
    if (disposed) throw new Error('Riapri l’app per continuare.');
    if (action === 'profiles') { publish(); app.openProfiles?.(); return; }
    if (action === 'select-profile') { await selectProfile(payload.id); return { message: 'Profilo selezionato. Questo telefono lo ricorderà.' }; }
    if (action === 'retry-access') { await initializeCloud(); return { message: connectionError?.message || 'Collegamento verificato.' }; }
    if (action === 'export-local') return exportLocal();
    if (action === 'check-update') { await updates.check(); return; }
    if (action === 'apply-update') { await updates.apply(); return; }
    if (action === 'create-group' || action === 'join-group') {
      if (app.hasUnsavedEditor?.()) throw new Error('Salva prima la scheda in modifica.');
      if (!gateway) await initializeCloud();
      if (!gateway) throw new Error(connectionError?.message || 'Il cloud non è ancora configurato.');
      const localBefore = club.id === 'local' && selected && loaded ? app.getState() : null;
      const localSlot = selected?.slot || 1;
      deviceUser = await gateway.ensureDevice();
      const remoteClub = action === 'create-group'
        ? await gateway.createClub(payload.name || 'IRONVALE Crew', profiles.getMetadata().localClub.profiles.map(p => ({ name: p.name, avatar: p.avatar })))
        : await gateway.joinClub(payload.code);
      accessGeneration += 1; generation += 1; sync?.dispose(); sync = null;
      profiles.setClub(remoteClub); club = remoteClub; connectionError = null; selected = null; loaded = false;
      if (action === 'create-group') {
        const target = club.profiles.find(p => p.slot === localSlot) || club.profiles[0];
        await selectProfile(target.id, { initial: true, seed: localBefore });
      } else { app.replaceState(Training.blankState(), 'guest'); publish(); app.openProfiles?.(); }
      return { message: 'Telefono collegato. Scegli il tuo profilo: alle prossime aperture sarà già pronto.' };
    }
    if (action === 'rename-profile') {
      if (!selected || !loaded) throw new Error('Scegli prima il tuo profilo.');
      const name = String(payload.name || '').trim().slice(0, 60), avatar = payload.avatar || selected.avatar;
      if (!name) throw new Error('Inserisci il nome del profilo.');
      if (club.id !== 'local') { requireCloud(); club = await gateway.renameProfile(selected.id, name, avatar); profiles.setClub(club); }
      else { profiles.rename(selected.id, name, avatar); club = profiles.currentClub(); }
      selected = club.profiles.find(p => p.id === selected.id); app.renameCurrentProfile?.(name); publish();
      return { message: 'Profilo aggiornato.' };
    }
    if (action === 'invite') { requireCloud(); return gateway.createInvite(); }
    if (action === 'legacy-preview') {
      requireCloud(); legacy = await gateway.readLegacyState(); legacyChecked = true; publish();
      return legacy ? { state: Training.migrateState(legacy.state) } : { message: 'Nessun vecchio archivio accessibile da questa sessione. Il recupero amministrativo è descritto nella guida del rilascio.' };
    }
    if (action === 'legacy-import' || action === 'import-local') {
      if (!selected || !loaded) throw new Error('Attendi il caricamento del profilo.');
      if (app.hasUnsavedEditor?.()) throw new Error('Salva o chiudi le modifiche prima di importare.');
      let candidate = action === 'legacy-import' ? legacy?.state : app.getGuestState();
      if (!candidate) throw new Error('Nessun archivio da importare.');
      candidate = Training.migrateState(candidate); candidate.profile.name = selected.name;
      if (club.id === 'local') {
        if (!profiles.write(selected.id, candidate)) throw new Error('Il salvataggio locale non è riuscito. La copia corrente è conservata.');
      } else if (!sync?.change(candidate)) throw new Error('Importazione sospesa: verifica la sincronizzazione.');
      app.replaceState(candidate, selected.id); publish(); return { message: 'Archivio importato. La copia di origine è conservata.' };
    }
    if (action === 'share-plan') {
      if (!selected || !loaded) throw new Error('Scegli prima il tuo profilo.');
      const plan = app.getState().plans.find(p => p.id === payload.planId), targetProfile = club.profiles.find(p => p.id === payload.profileId);
      if (!plan || !targetProfile || targetProfile.id === selected.id) throw new Error('Scegli la scheda e un altro profilo del gruppo.');
      if (club.id === 'local') {
        const result = copyPlanToProfile(profiles.read(targetProfile.id) || Training.blankState(targetProfile.name), plan);
        if (!profiles.write(targetProfile.id, result.state)) throw new Error('Copia non salvata. Esporta la scheda dal profilo.');
      } else {
        requireCloud();
        const cached = storage.getItem('passo:account:' + targetProfile.id);
        if (cached) {
          let value; try { value = JSON.parse(cached); } catch { throw new Error('La copia locale del destinatario richiede un recupero prima della condivisione.'); }
          if (value.dirty) throw new Error('Il profilo destinatario ha modifiche locali in attesa. Aprilo e sincronizzalo prima di condividere la scheda.');
        }
        const targetGateway = gateway.forProfile(targetProfile.id), remote = await targetGateway.readState();
        const result = copyPlanToProfile(remote?.state || Training.blankState(targetProfile.name), plan);
        await targetGateway.writeState(result.state, remote?.revision || 0);
      }
      return { message: 'Scheda copiata in ' + targetProfile.name + '. Lo storico personale resta separato.' };
    }
    if (action === 'sync' || action === 'reload-remote') {
      if (!sync) { await initializeCloud(); if (!sync) return { message: connectionError?.message || 'Dati salvati su questo telefono.' }; }
      if (app.hasUnsavedEditor?.()) throw new Error('Salva o chiudi la modifica aperta prima di sincronizzare.');
      const result = await (action === 'reload-remote' ? sync.reloadRemote() : app.getState()?.draft ? sync.flush() : sync.retry());
      return { message: result.phase === 'synced' ? 'Dati sincronizzati.' : result.error?.message || 'Copia locale conservata. Sincronizzazione in attesa.' };
    }
    throw new Error('Operazione non disponibile.');
  }
  const updates = updatesFactory({ navigator: nav, window: win, onStatus: value => app.setUpdateStatus?.(value),
    beforeReload: async () => {
      if (app.hasUnsavedEditor?.()) { app.notify('Salva o chiudi la modifica della scheda prima di aggiornare.'); return false; }
      if (app.getState()?.draft) { app.notify('Concludi o salva la seduta prima di aggiornare l’app.'); return false; }
      if (status.persisted === false) { app.notify('Esporta i dati prima di aggiornare: il salvataggio sul telefono non è disponibile.'); return false; }
      if (sync) await sync.flush();
      if (status.persisted === false) { app.notify('Esporta i dati prima di aggiornare: la copia locale non è stata salvata.'); return false; }
      return true;
    }
  });
  const firstProfile = metadata.selectedProfileId;
  const localReady = firstProfile && club.profiles.some(p => p.id === firstProfile)
    ? selectProfile(firstProfile, { initial: true }) : Promise.resolve().then(() => { publish(); app.openProfiles?.(); });
  const ready = localReady.then(() => initializeCloud());
  void updates.register();
  const online = () => { void initializeCloud().then(() => { if (sync && !app.hasUnsavedEditor?.()) { if(app.getState()?.draft)void sync.flush();else void sync.retry(); } }); };
  const pagehide = () => { if (sync) void sync.flush(); };
  const visible = () => { if (doc?.visibilityState === 'visible' && sync && !app.hasUnsavedEditor?.() && ['pending', 'offline'].includes(sync.getStatus().phase)) {if(app.getState()?.draft)void sync.flush();else void sync.retry();} };
  win?.addEventListener('online', online); win?.addEventListener('pagehide', pagehide); doc?.addEventListener('visibilitychange', visible);
  return { app, ready, handleAccountAction, getAccount: () => ({ ...status, club, selected, loaded, deviceUser, deviceUserId: deviceUser?.id || null, connectionError }),
    dispose() { disposed = true; generation += 1; accessGeneration += 1; unsubscribe?.(); sync?.dispose(); updates.dispose(); unbind?.(); app.dispose?.();
      win?.removeEventListener('online', online); win?.removeEventListener('pagehide', pagehide); doc?.removeEventListener('visibilitychange', visible); }
  };
}
if (typeof document !== 'undefined' && typeof window !== 'undefined') boot();
