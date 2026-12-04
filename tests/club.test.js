import test from 'node:test';
import assert from 'node:assert/strict';
import { createClubGateway, clubError } from '../src/services/club.js';

const USER = '11111111-1111-4111-8111-111111111111';
const CLUB = '22222222-2222-4222-8222-222222222222';
const profiles = ['iron', 'wolf', 'eagle', 'bull'].map((avatar, i) => ({
  id: `33333333-3333-4333-8333-33333333333${i}`, slot: i + 1, name: `Atleta ${i + 1}`, avatar
}));
const club = { id: CLUB, name: 'Gruppo fidato', profiles };
const config = { url: 'https://test-project.supabase.co', publishableKey: 'sb_publishable_test_fixture' };
const state = { version: 3, demo: false, profile: { name: 'Atleta', mainPlanId: null }, plans: [], exercises: [], sessions: [], body: [], draft: null };
const record = { state, revision: 1, updated_at: '2026-12-03T10:00:00Z' };
const code = 'abcdef1234567890abcdef1234567890abcdef12';

async function fixture() {
  const calls = [];
  const replies = { user: { data: { user: null }, error: { name: 'AuthSessionMissingError' } },
    signin: { data: { user: { id: USER, is_anonymous: true } }, error: null },
    rpc: { data: club, error: null }, legacy: { data: record, error: null } };
  let callback, unsubscribed = false;
  const client = { auth: {
    getUser: async () => { calls.push(['getUser']); return replies.user; },
    signInAnonymously: async () => { calls.push(['signInAnonymously']); return replies.signin; },
    onAuthStateChange: fn => { callback = fn; return { data: { subscription: { unsubscribe: () => { unsubscribed = true; } } } }; }
  }, rpc: async (name, args) => { calls.push(['rpc', name, args]); return replies.rpc; },
  from: table => ({ select: columns => ({ eq: (field, value) => ({ maybeSingle: async () => {
    calls.push(['legacy', table, columns, field, value]); return replies.legacy;
  } }) }) }) };
  const gateway = await createClubGateway({ ...config, createClient: (...args) => { calls.push(['createClient', ...args]); return client; } });
  return { gateway, client, calls, replies, emit: (...args) => callback(...args), unsubscribed: () => unsubscribed };
}

test('Profile gateway reuses the established Auth storage and never exposes password flows', async () => {
  const { gateway, calls } = await fixture();
  const auth = calls[0][3].auth;
  assert.equal(auth.storageKey, 'passo-auth-v1');
  assert.equal(auth.persistSession, true);
  assert.equal(auth.autoRefreshToken, true);
  assert.equal(gateway.signIn, undefined);
  assert.equal(gateway.signOut, undefined);
  assert.equal(gateway.signUp, undefined);
});

test('Invalid configuration fails before constructing a provider', async () => {
  let created = false;
  await assert.rejects(() => createClubGateway({ ...config, publishableKey: 'sb_secret_forbidden', createClient: () => { created = true; } }), { code: 'configuration' });
  assert.equal(created, false);
});

test('A new phone receives an anonymous technical session once across parallel callers', async () => {
  const { gateway, calls } = await fixture();
  const [one, two] = await Promise.all([gateway.ensureDevice(), gateway.ensureDevice()]);
  assert.equal(one.id, USER); assert.equal(two.id, USER);
  assert.equal(calls.filter(c => c[0] === 'signInAnonymously').length, 1);
});

test('An existing permanent account is retained, preserving access to its legacy snapshot', async () => {
  const f = await fixture();
  f.replies.user = { data: { user: { id: USER, is_anonymous: false } }, error: null };
  await f.gateway.ensureDevice();
  assert.equal(f.calls.some(c => c[0] === 'signInAnonymously'), false);
  assert.deepEqual(await f.gateway.readLegacyState(), record);
  assert.deepEqual(f.calls.find(c => c[0] === 'legacy'), ['legacy', 'user_state', 'state,revision,updated_at', 'user_id', USER]);
});

test('An anonymous device cannot request legacy owner rows', async () => {
  const f = await fixture();
  f.replies.user = { data: { user: { id: USER, is_anonymous: true } }, error: null };
  assert.equal(await f.gateway.readLegacyState(), null);
  assert.equal(f.calls.some(c => c[0] === 'legacy'), false);
});

test('A provider outage does not silently replace the existing identity with a new anonymous account', async () => {
  const f = await fixture(); f.replies.user = { data: null, error: { status: 503 } };
  await assert.rejects(() => f.gateway.ensureDevice(), { code: 'network' });
  assert.equal(f.calls.some(c => c[0] === 'signInAnonymously'), false);
});

test('Disabled anonymous sign-ins return actionable setup feedback without raw service errors', async () => {
  const f = await fixture(); f.replies.signin = { data: null, error: { code: 'anonymous_provider_disabled', message: 'raw-internal-detail' } };
  await assert.rejects(() => f.gateway.ensureDevice(), e => e.code === 'anonymous-disabled' && !e.message.includes('raw-internal-detail'));
});

test('Auth listeners forward sessions and support cleanup', async () => {
  const f = await fixture(), seen = []; const remove = f.gateway.onAuth((...args) => seen.push(args));
  f.emit('TOKEN_REFRESHED', { user: { id: USER } });
  assert.equal(seen[0][0], 'TOKEN_REFRESHED'); remove(); assert.equal(f.unsubscribed(), true);
});

test('Group creation uses four server slots and trims supplied names', async () => {
  const f = await fixture();
  assert.deepEqual(await f.gateway.createClub('  Allenamento  ', [{ name: '  Riccardo  ' }]), club);
  assert.deepEqual(f.calls.find(c => c[1] === 'ironvale_create_club'), ['rpc', 'ironvale_create_club', { p_name: 'Allenamento', p_profiles: [{ name: 'Riccardo', avatar: 'iron' }] }]);
});

test('Fifth profiles and invalid names fail before any mutation', async () => {
  const f = await fixture();
  for (const list of [Array.from({ length: 5 }, () => ({ name: 'A' })), [{ name: ' ' }], [{ name: 'A', avatar: 'unknown' }]]) {
    await assert.rejects(() => f.gateway.createClub('Test', list), { code: 'invalid-input' });
  }
  assert.equal(f.calls.some(c => c[0] === 'rpc'), false);
});

test('A phone without group membership receives null; incomplete group responses are rejected', async () => {
  const f = await fixture(); f.replies.rpc.data = null;
  assert.equal(await f.gateway.getClub(), null);
  for (const bad of [{ ...club, profiles: profiles.slice(1) }, { ...club, profiles: [null, ...profiles.slice(1)] }, { ...club, profiles: [profiles[0], ...profiles.slice(0, 3)] }]) {
    f.replies.rpc.data = bad; await assert.rejects(() => f.gateway.getClub(), { code: 'invalid-state' });
  }
});

test('Invitation entry accepts grouped uppercase codes but never sends an owner or group ID', async () => {
  const f = await fixture();
  await f.gateway.joinClub(code.toUpperCase().match(/.{1,4}/g).join(' - '));
  assert.deepEqual(f.calls.find(c => c[1] === 'ironvale_join_club'), ['rpc', 'ironvale_join_club', { p_code: code }]);
});

test('Malformed invitation is rejected locally; expired or reused codes share one non-disclosing error', async () => {
  const f = await fixture();
  await assert.rejects(() => f.gateway.joinClub('1234'), { code: 'invalid-invite' });
  assert.equal(f.calls.some(c => c[0] === 'rpc'), false);
  f.replies.rpc = { data: null, error: { code: 'PT410', message: 'invite_invalid' } };
  await assert.rejects(() => f.gateway.joinClub(code), { code: 'invalid-invite' });
});

test('New invitations are validated and contain the server expiry', async () => {
  const f = await fixture(); f.replies.rpc.data = { code, expiresAt: '2026-12-03T10:20:00Z' };
  assert.deepEqual(await f.gateway.createInvite(), f.replies.rpc.data);
  f.replies.rpc.data = { code: 'short', expiresAt: 'wrong' };
  await assert.rejects(() => f.gateway.createInvite(), { code: 'invalid-state' });
});

test('Profile gateways are permanently scoped, preventing accidental cross-profile writes on selection changes', async () => {
  const f = await fixture(); f.replies.rpc.data = [record];
  const a = f.gateway.forProfile(profiles[0].id), b = f.gateway.forProfile(profiles[1].id);
  await a.writeState(state, 0); await b.readState(); await a.writeState(state, 1);
  const calls = f.calls.filter(c => c[0] === 'rpc');
  assert.equal(calls[0][2].p_profile_id, profiles[0].id);
  assert.equal(calls[1][2].p_profile_id, profiles[1].id);
  assert.equal(calls[2][2].p_profile_id, profiles[0].id);
  assert.equal(calls[2][2].p_expected_revision, 1);
  assert.equal('user_id' in calls[0][2], false);
});

test('Read absence is allowed but empty/malformed save receipts cannot claim success', async () => {
  const f = await fixture(), api = f.gateway.forProfile(profiles[0].id);
  f.replies.rpc.data = []; assert.equal(await api.readState(), null);
  await assert.rejects(() => api.writeState(state, 0), { code: 'invalid-state' });
  f.replies.rpc.data = [{ ...record, revision: 'unsafe' }];
  await assert.rejects(() => api.writeState(state, 0), { code: 'invalid-state' });
  f.replies.rpc.data = [{ ...record, revision: '2' }];
  assert.equal((await api.writeState(state, 1)).revision, 2);
});

test('Revision conflicts and unauthorized profile IDs are never converted to success', async () => {
  const f = await fixture(), api = f.gateway.forProfile(profiles[0].id);
  f.replies.rpc = { data: null, error: { code: 'PT409' } };
  await assert.rejects(() => api.writeState(state, 2), { code: 'conflict' });
  f.replies.rpc.error = { code: '42501' };
  await assert.rejects(() => api.readState(), { code: 'unauthorized' });
  await assert.rejects(() => api.writeState(state, -1), { code: 'invalid-input' });
  assert.throws(() => f.gateway.forProfile('someones-name'), { code: 'invalid-input' });
});

test('Profile rename modifies metadata through the membership-checked RPC', async () => {
  const f = await fixture(); await f.gateway.renameProfile(profiles[0].id, '  Riky  ', 'bull');
  assert.deepEqual(f.calls.find(c => c[0] === 'rpc'), ['rpc', 'ironvale_rename_profile', { p_profile_id: profiles[0].id, p_name: 'Riky', p_avatar: 'bull' }]);
});

test('Error vocabulary distinguishes setup, membership, conflict, rate limit and connectivity', () => {
  assert.equal(clubError({ code: 'PGRST202' }).code, 'configuration');
  assert.equal(clubError({ code: 'PT409', message: 'device_already_has_club' }).code, 'group-exists');
  assert.equal(clubError({ status: 429 }).code, 'rate-limit');
  assert.equal(clubError({ code: '22023' }).code, 'invalid-state');
  assert.equal(clubError({ message: 'secret-detail' }).code, 'network');
  assert.ok(!clubError({ message: 'secret-detail' }).message.includes('secret-detail'));
});
