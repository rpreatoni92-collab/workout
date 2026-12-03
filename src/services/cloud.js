export const SDK_VERSION = '2.119.2';
export const SDK_URL = `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${SDK_VERSION}/+esm`;

export function cloudError(error) {
  if (error?.code === 'conflict' || ['PT409', '40001'].includes(error?.code) || error?.status === 409) {
    return Object.assign(new Error('I dati sono cambiati su un altro dispositivo. Conserva la copia locale e scegli come proseguire.'), { code: 'conflict' });
  }
  if (['invalid-state', 'PT422', '22023', '22001'].includes(error?.code) || error?.status === 422) {
    return Object.assign(new Error('Il server non accetta questo archivio. Esporta una copia e verifica che il database sia aggiornato alla versione dell’app.'), { code: 'invalid-state' });
  }
  if (['PGRST301', 'PGRST302', '42501', 'PT401', '28000', 'unauthorized'].includes(error?.code) || error?.status === 401 || error?.status === 403) {
    return Object.assign(new Error('Accedi nuovamente per sincronizzare il tuo account.'), { code: 'unauthorized' });
  }
  return Object.assign(new Error('Connessione al servizio non disponibile. I dati locali restano recuperabili.'), { code: 'network' });
}

export function validateCloudConfig({ url, publishableKey, appUrl = '' }) {
  const errors = [];
  if (!url && !publishableKey) return errors;
  let parsed;
  try { parsed = new URL(url); } catch { errors.push('URL Supabase non valido.'); }
  if (parsed && (parsed.username || parsed.password || parsed.search || parsed.hash || !['https:', 'http:'].includes(parsed.protocol))) errors.push('URL Supabase non valido.');
  if (parsed?.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) errors.push('Usa HTTPS per Supabase.');
  if (!publishableKey || /^sb_secret_/i.test(publishableKey)) errors.push('Usa esclusivamente una chiave publishable nel client.');
  if (publishableKey?.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(globalThis.atob(publishableKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role !== 'anon') errors.push('Una chiave privilegiata non può essere inserita nel browser.');
    } catch { errors.push('Chiave legacy non valida.'); }
  } else if (publishableKey && !publishableKey.startsWith('sb_publishable_')) errors.push('Formato della chiave publishable non riconosciuto.');
  if (appUrl) {
    try { const redirect = new URL(appUrl); if (redirect.username || redirect.password || !['https:', 'http:'].includes(redirect.protocol) || (redirect.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(redirect.hostname))) errors.push('URL dell’app non valido.'); } catch { errors.push('URL dell’app non valido.'); }
  }
  return errors;
}

export async function createCloudGateway({ url, publishableKey, appUrl = '', createClient: suppliedFactory }) {
  const errors = validateCloudConfig({ url, publishableKey, appUrl });
  if (errors.length) throw Object.assign(new Error(errors[0]), { code: 'configuration' });
  if (!url || !publishableKey) throw Object.assign(new Error('Sincronizzazione non configurata.'), { code: 'configuration' });
  let factory = suppliedFactory;
  if (!factory) {
    try { factory = (await import(SDK_URL)).createClient; }
    catch { throw Object.assign(new Error('Il componente di accesso non è disponibile. Puoi continuare con i dati locali.'), { code: 'network' }); }
  }
  const client = factory(url, publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'passo-auth-v1' } });
  const redirectTo = appUrl || (typeof location !== 'undefined' ? location.origin + location.pathname : '');
  async function authResult(promise, message) {
    try { const result = await promise; if (result.error) throw result.error; return result.data; }
    catch { throw Object.assign(new Error(message), { code: 'auth' }); }
  }
  return {
    async getUser() { try { const { data, error } = await client.auth.getUser(); if (error) { if (error.name === 'AuthSessionMissingError') return null; throw error; } return data?.user || null; } catch(error) { if (error.name === 'AuthSessionMissingError') return null; throw cloudError(error); } },
    onAuth(callback) { const { data } = client.auth.onAuthStateChange((event, session) => callback(event, session)); return () => data.subscription.unsubscribe(); },
    signIn(email, password) { return authResult(client.auth.signInWithPassword({ email, password }), 'Accesso non riuscito. Controlla email, password e conferma dell’account.'); },
    signUp(email, password) { return authResult(client.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } }), 'Registrazione non riuscita. Controlla i dati e riprova.'); },
    resetPassword(email) { return authResult(client.auth.resetPasswordForEmail(email, { redirectTo }), 'Richiesta non riuscita. Riprova tra poco.'); },
    updatePassword(password) { return authResult(client.auth.updateUser({ password }), 'Aggiornamento della password non riuscito.'); },
    signOut() { return authResult(client.auth.signOut({ scope: 'local' }), 'Uscita non riuscita. Riprova.'); },
    async readState(userId) {
      try { const { data, error } = await client.from('user_state').select('state,revision,updated_at').eq('user_id', userId).maybeSingle();
      if (error) throw error;
      return data ? { ...data, revision: Number(data.revision) } : null;
      } catch(error) { throw cloudError(error); }
    },
    async writeState(state, expectedRevision) {
      try {
      const { data, error } = await client.rpc('save_user_state', { p_state: state, p_expected_revision: expectedRevision });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || !Number.isSafeInteger(Number(row.revision))) throw Object.assign(new Error('Risposta del server non valida.'), { code: 'invalid-state' });
      return { ...row, revision: Number(row.revision) };
      } catch(error) { throw cloudError(error); }
    }
  };
}
