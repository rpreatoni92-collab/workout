import { SDK_URL, validateCloudConfig } from './cloud.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATARS = ['iron', 'wolf', 'eagle', 'bull'];

/** Public error vocabulary; raw service errors may contain private details. */
export function clubError(error) {
  if (['configuration', 'invalid-input', 'anonymous-disabled', 'invalid-invite', 'group-exists', 'invalid-state'].includes(error?.code)) {
    const messages = {
      configuration: 'Configurazione cloud incompleta. I dati del telefono restano disponibili.',
      'invalid-input': 'Controlla il nome, il profilo o il codice inserito.',
      'anonymous-disabled': 'Attiva Anonymous Sign-Ins in Supabase per collegare questo telefono senza password.',
      'invalid-invite': 'Codice non valido, scaduto o già utilizzato. Generane uno dal telefono già collegato.',
      'group-exists': 'Questo telefono è già collegato a un gruppo.',
      'invalid-state': 'Archivio o risposta del server non valido. La copia locale è conservata.'
    };
    return fail(error.code, messages[error.code]);
  }
  if (error?.code === 'anonymous_provider_disabled' || error?.code === 'anonymous_sign_ins_disabled') return clubError({ code: 'anonymous-disabled' });
  if (error?.message === 'invite_invalid' || error?.code === 'PT410') return clubError({ code: 'invalid-invite' });
  if (error?.message === 'device_already_has_club') return clubError({ code: 'group-exists' });
  if (['PT409', '40001', 'conflict'].includes(error?.code) || error?.status === 409) return fail('conflict', 'Dati aggiornati da un altro dispositivo. La tua copia è conservata: scegli quale usare.');
  if (['PT422', '22023', '22001'].includes(error?.code)) return clubError({ code: 'invalid-state' });
  if (['42501', '28000', 'PT401', 'PGRST301', 'PGRST302', 'unauthorized'].includes(error?.code) || [401, 403].includes(error?.status)) return fail('unauthorized', 'Questo telefono non è collegato al gruppo. I dati locali sono conservati.');
  if (error?.code === 'PGRST202' || error?.code === '42P01') return fail('configuration', 'Aggiorna il database IRONVALE con lo script del rilascio, poi riprova il collegamento.');
  if (error?.status === 429 || error?.code === 'over_request_rate_limit') return fail('rate-limit', 'Troppi tentativi ravvicinati. Attendi qualche minuto prima di collegare il telefono.');
  return fail('network', 'Cloud momentaneamente non disponibile. Puoi continuare con i dati salvati su questo telefono.');
}

function parseClub(value) {
  if (value === null) return null;
  if (!value || !UUID.test(value.id) || typeof value.name !== 'string' || !Array.isArray(value.profiles)
    || value.profiles.length !== 4
    || value.profiles.some(p => !p || !UUID.test(p.id) || typeof p.name !== 'string' || !AVATARS.includes(p.avatar)
      || !Number.isInteger(p.slot) || p.slot < 1 || p.slot > 4)
    || new Set(value.profiles.map(p => p.id)).size !== 4
    || new Set(value.profiles.map(p => p.slot)).size !== 4) throw fail('invalid-state', 'Risposta del gruppo non valida.');
  return { id: value.id, name: value.name, profiles: value.profiles.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, slot: p.slot })).sort((a, b) => a.slot - b.slot) };
}

function parseRecord(value, nullable = false) {
  const row = Array.isArray(value) ? value[0] : value;
  if (row == null && nullable) return null;
  if (!row || !row.state || typeof row.state !== 'object' || Array.isArray(row.state)
    || !Number.isSafeInteger(Number(row.revision)) || Number(row.revision) < 1
    || typeof row.updated_at !== 'string' || !Number.isFinite(Date.parse(row.updated_at))) throw fail('invalid-state', 'Risposta del server non valida.');
  return { state: row.state, revision: Number(row.revision), updated_at: row.updated_at };
}

/**
 * One technical Auth session per browser, four selected profiles per trusted group.
 * A profile switch never signs out: ownership is checked by every server RPC.
 */
export async function createClubGateway({ url, publishableKey, appUrl = '', createClient: suppliedFactory }) {
  if (validateCloudConfig({ url, publishableKey, appUrl }).length || !url || !publishableKey) throw clubError({ code: 'configuration' });
  let factory = suppliedFactory;
  if (!factory) {
    try { factory = (await import(SDK_URL)).createClient; }
    catch { throw clubError({ code: 'network' }); }
  }
  const client = factory(url, publishableKey, { auth: { persistSession: true, autoRefreshToken: true,
    detectSessionInUrl: true, flowType: 'pkce', storageKey: 'passo-auth-v1' } });
  let pendingDevice = null;

  async function rpc(name, args) {
    try {
      const { data, error } = await client.rpc(name, args);
      if (error) throw error;
      return data;
    } catch (error) { throw clubError(error); }
  }
  async function getUser() {
    try {
      const { data, error } = await client.auth.getUser();
      if (error?.name === 'AuthSessionMissingError') return null;
      if (error) throw error;
      return data?.user || null;
    } catch (error) {
      if (error?.name === 'AuthSessionMissingError') return null;
      throw clubError(error);
    }
  }
  async function ensureDevice() {
    if (pendingDevice) return pendingDevice;
    pendingDevice = (async () => {
      const existing = await getUser();
      if (existing) return existing; // Reuse permanent/anonymous sessions, including legacy accounts.
      try {
        const { data, error } = await client.auth.signInAnonymously();
        if (error) throw error;
        if (!data?.user?.id) throw fail('invalid-state', 'Sessione non valida.');
        return data.user;
      } catch (error) { throw clubError(error); }
    })();
    try { return await pendingDevice; } finally { pendingDevice = null; }
  }
  async function getClub() { return parseClub(await rpc('ironvale_get_club')); }
  function checkProfileId(id) { if (!UUID.test(id)) throw clubError({ code: 'invalid-input' }); }

  return {
    getUser, ensureDevice, getClub,
    onAuth(callback) {
      const { data } = client.auth.onAuthStateChange((event, session) => callback(event, session));
      return () => data.subscription.unsubscribe();
    },
    async createClub(name = 'Il mio gruppo', profiles = []) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 || !Array.isArray(profiles) || profiles.length > 4
        || profiles.some((p) => !p || typeof p.name !== 'string' || !p.name.trim() || p.name.trim().length > 80 || (p.avatar != null && !AVATARS.includes(p.avatar)))) throw clubError({ code: 'invalid-input' });
      await ensureDevice();
      return parseClub(await rpc('ironvale_create_club', { p_name: name.trim(), p_profiles: profiles.map((p, i) => ({ name: p.name.trim(), avatar: p.avatar || AVATARS[i] })) }));
    },
    async joinClub(code) {
      const normalized = typeof code === 'string' ? code.replace(/[\s-]/g, '').toLowerCase() : '';
      if (!/^[0-9a-f]{40}$/.test(normalized)) throw clubError({ code: 'invalid-invite' });
      await ensureDevice();
      return parseClub(await rpc('ironvale_join_club', { p_code: normalized }));
    },
    async createInvite() {
      const result = await rpc('ironvale_create_invite');
      if (!result || !/^[0-9a-f]{40}$/.test(result.code) || !Number.isFinite(Date.parse(result.expiresAt))) throw clubError({ code: 'invalid-state' });
      return { code: result.code, expiresAt: result.expiresAt };
    },
    async renameProfile(profileId, name, avatar) {
      checkProfileId(profileId);
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 80 || !AVATARS.includes(avatar)) throw clubError({ code: 'invalid-input' });
      return parseClub(await rpc('ironvale_rename_profile', { p_profile_id: profileId, p_name: name.trim(), p_avatar: avatar }));
    },
    forProfile(profileId) {
      checkProfileId(profileId);
      return Object.freeze({
        async readState() { return parseRecord(await rpc('ironvale_read_profile', { p_profile_id: profileId }), true); },
        async writeState(state, expectedRevision) {
          if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= Number.MAX_SAFE_INTEGER) throw clubError({ code: 'invalid-input' });
          return parseRecord(await rpc('ironvale_save_profile', { p_profile_id: profileId, p_state: state, p_expected_revision: expectedRevision }));
        }
      });
    },
    async readLegacyState() {
      const user = await getUser();
      if (!user || user.is_anonymous === true) return null;
      try {
        const { data, error } = await client.from('user_state').select('state,revision,updated_at').eq('user_id', user.id).maybeSingle();
        if (error) throw error;
        return parseRecord(data, true);
      } catch (error) { throw clubError(error); }
    }
  };
}
