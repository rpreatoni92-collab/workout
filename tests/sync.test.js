import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncController } from '../src/services/sync.js';
import { PassoCore } from '../src/domain/progression.js';
import { ExerciseLibrary } from '../src/domain/exercises.js';

const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const snapshot = name => ({version:1,demo:false,profile:{name,mainPlanId:null},plans:[],sessions:[],draft:null});
function storageFixture() {
  const values = new Map();
  return { values, getItem:key=>values.get(key)??null, setItem:(key,value)=>values.set(key,String(value)), removeItem:key=>values.delete(key) };
}
function serverFixture(initial = {}) {
  const rows = new Map(Object.entries(initial).map(([id,value])=>[id,clone(value)]));
  const calls = [];
  const server = {rows,calls,offline:false,unauthorized:false,beforeRead:null,beforeWrite:null};
  server.gateway = owner => ({
    async readState(userId) {
      calls.push({kind:'read',userId});
      if (server.beforeRead) await server.beforeRead(userId);
      if (server.offline) throw {code:'network',message:'Network unavailable'};
      if (server.unauthorized) throw {code:'unauthorized',message:'Session expired'};
      return clone(rows.get(userId)??null);
    },
    async writeState(state, expectedRevision) {
      const userId=typeof owner==='function'?owner():owner;
      calls.push({kind:'write',userId,expectedRevision,state:clone(state)});
      if (server.beforeWrite) await server.beforeWrite(userId,state,expectedRevision);
      if (server.offline) throw {code:'network',message:'Network unavailable'};
      if (server.unauthorized) throw {code:'unauthorized',message:'Session expired'};
      const current=rows.get(userId), revision=current?.revision??0;
      if (revision!==expectedRevision) throw {code:'conflict',message:'Revision has changed'};
      const row={state:clone(state),revision:revision+1,updated_at:'2026-11-30T12:00:00Z'};
      rows.set(userId,row);
      return clone(row);
    }
  });
  return server;
}
const record=(name,revision=1)=>({state:snapshot(name),revision,updated_at:'2026-11-30T11:00:00Z'});
function controller(t,server,owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',storage=storageFixture(),options={}) {
  const received=[],statuses=[];
  const value=createSyncController({gateway:server.gateway(owner),storage,validateState:PassoCore.validateState,onRemote:s=>received.push(clone(s)),onStatus:s=>statuses.push(clone(s)),debounceMs:60000,...options});
  t.after(()=>value.dispose());
  return {value,storage,received,statuses};
}
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}

test('Connect loads a valid remote snapshot and its revision',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Cloud A',4)}),{value,received}=controller(t,server);
  await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(value.getStatus().phase,'synced');
  assert.equal(value.getStatus().revision,4);
  assert.deepEqual(value.getPending(),snapshot('Cloud A'));
  assert.deepEqual(received.at(-1),snapshot('Cloud A'));
});

test('First save uses revision zero and stores only the chosen owner snapshot',async t=>{
  const server=serverFixture(),{value}=controller(t,server);
  await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(value.change(snapshot('My first plan')),true);
  await value.flush();
  assert.equal(server.calls.find(x=>x.kind==='write').expectedRevision,0);
  assert.equal(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').revision,1);
  assert.equal(value.getStatus().phase,'synced');
  assert.deepEqual(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').state,snapshot('My first plan'));
});

test('Two writers cannot silently replace a newer revision',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Initial')}),a=controller(t,server).value,b=controller(t,server).value;
  await Promise.all([a.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),b.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')]);
  a.change(snapshot('Accepted from A')); b.change(snapshot('Pending from B'));
  await a.flush(); await b.flush();
  assert.equal(b.getStatus().phase,'conflict');
  assert.equal(b.getStatus().error.code,'conflict');
  assert.deepEqual(b.getPending(),snapshot('Pending from B'));
  assert.deepEqual(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').state,snapshot('Accepted from A'));
});

test('Explicit reload resolves a conflict by adopting the current remote snapshot',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Initial')}),a=controller(t,server).value,b=controller(t,server).value;
  await Promise.all([a.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),b.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')]);
  a.change(snapshot('Remote winner')); b.change(snapshot('Local pending'));
  await a.flush(); await b.flush(); await b.reloadRemote();
  assert.equal(b.getStatus().phase,'synced');
  assert.equal(b.getStatus().revision,2);
  assert.deepEqual(b.getPending(),snapshot('Remote winner'));
});

test('A change during an in-flight write remains pending and uses the returned revision',async t=>{
  const server=serverFixture(),{value}=controller(t,server),started=deferred(),release=deferred();
  let writes=0;
  server.beforeWrite=async()=>{if(++writes===1){started.resolve();await release.promise;}};
  await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); value.change(snapshot('First'));
  const first=value.flush(); await started.promise;
  value.change(snapshot('Second')); release.resolve(); await first;
  assert.deepEqual(value.getPending(),snapshot('Second'));
  await value.flush();
  assert.deepEqual(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').state,snapshot('Second'));
  assert.deepEqual(server.calls.filter(x=>x.kind==='write').map(x=>x.expectedRevision),[0,1]);
});

test('Offline edits survive a controller restart and retry without losing the base revision',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Initial')}),store=storageFixture(),a=controller(t,server,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',store).value;
  await a.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');a.change(snapshot('Offline work'));server.offline=true;await a.flush();
  assert.equal(a.getStatus().error.code,'network');a.dispose();
  const b=controller(t,server,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',store).value;await b.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.deepEqual(b.getPending(),snapshot('Offline work'));
  server.offline=false;await b.retry();
  assert.deepEqual(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').state,snapshot('Offline work'));
  assert.equal(b.getStatus().phase,'synced');
});

test('A dirty cache and a newer remote revision remain an explicit conflict',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Initial')}),store=storageFixture(),a=controller(t,server,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',store).value;
  await a.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');a.change(snapshot('Unsynced work'));a.dispose();
  server.rows.set('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',record('Changed elsewhere',2));
  const b=controller(t,server,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',store).value;await b.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(b.getStatus().phase,'conflict');
  assert.deepEqual(b.getPending(),snapshot('Unsynced work'));
  assert.deepEqual(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').state,snapshot('Changed elsewhere'));
});

test('Late read responses for a previous account cannot replace the active account',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Account A'),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb':record('Account B')}),gate=deferred(),started=deferred();
  server.beforeRead=async id=>{if(id==='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'){started.resolve();await gate.promise;}};
  let owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';const {value,received}=controller(t,server,()=>owner);
  const loadingA=value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');await started.promise;
  owner='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';await value.connect('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');gate.resolve();await loadingA;
  assert.equal(value.getStatus().userId,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  assert.deepEqual(value.getPending(),snapshot('Account B'));
  assert.deepEqual(received.at(-1),snapshot('Account B'));
});

test('Disconnect hides account data and does not expose its cache to another account',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Private A')}),{value}=controller(t,server);
  await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');value.change(snapshot('Private pending A'));value.disconnect();
  assert.equal(value.getPending(),null);assert.equal(value.getStatus().userId,null);
  await value.connect('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  assert.equal(value.getPending(),null);
  assert.ok(!JSON.stringify(value.getStatus()).includes('Private'));
});

test('Invalid local and remote states are rejected before propagation',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':{state:{invalid:true},revision:1,updated_at:'2026-11-30T12:00:00Z'}}),{value,received}=controller(t,server);
  await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(value.getStatus().error.code,'invalid-state');
  assert.equal(value.change({invalid:true}),false);
  await value.flush();
  assert.equal(server.calls.filter(x=>x.kind==='write').length,0);
  assert.equal(received.length,0);
});

test('Expired authentication retains unsynced work without claiming success',async t=>{
  const server=serverFixture({'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':record('Initial')}),{value}=controller(t,server);
  await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');value.change(snapshot('Pending reauthentication'));server.unauthorized=true;await value.flush();
  assert.equal(value.getStatus().error.code,'unauthorized');
  assert.notEqual(value.getStatus().phase,'synced');
  assert.deepEqual(value.getPending(),snapshot('Pending reauthentication'));
  assert.deepEqual(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').state,snapshot('Initial'));
});

test('Storage failure is reported while explicitly requested cloud saves remain possible',async t=>{
  const server=serverFixture(),store=storageFixture();store.setItem=()=>{throw Error('Quota exceeded');};
  const {value}=controller(t,server,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',store);await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');value.change(snapshot('In memory'));await value.flush();
  assert.equal(value.getStatus().persisted,false);
  assert.deepEqual(server.rows.get('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').state,snapshot('In memory'));
});

test('Unreadable account cache is preserved until an explicit remote reload succeeds',async t=>{
  const store=storageFixture(),cacheKey='passo:account:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',raw='recoverable-but-invalid-json';
  store.setItem(cacheKey,raw);
  const server=serverFixture(),{value,received}=controller(t,server,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',store);
  await value.connect('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(value.getStatus().error.code,'invalid-state');
  assert.equal(value.change(snapshot('Must not overwrite cache')),false);
  await value.retry();await value.flush();
  assert.equal(store.getItem(cacheKey),raw);assert.equal(received.length,0);
  assert.equal(server.calls.filter(x=>x.kind==='write').length,0);
  server.offline=true;await value.reloadRemote();assert.equal(store.getItem(cacheKey),raw);
  server.offline=false;server.rows.set('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',record('Explicitly recovered'));
  await value.reloadRemote();
  assert.deepEqual(value.getPending(),snapshot('Explicitly recovered'));
  assert.notEqual(store.getItem(cacheKey),raw);
  assert.equal(value.getStatus().phase,'synced');
});

function legacyArchive() {
  const exercise={id:'legacy-exercise',key:'manual-key',name:'Panca personale',variant:'bilanciere',sets:2,min:8,max:10,load:50,mode:'weight',unit:'kg-total',step:2.5,rir:2,rest:90,note:'Presa media'};
  const plan={id:'legacy-plan',name:'Scheda originale',revision:4,days:[{id:'legacy-day',name:'Giorno A',exercises:[clone(exercise)]}]};
  const session={id:'legacy-session',planId:plan.id,planName:plan.name,dayId:'legacy-day',dayName:'Giorno A',startedAt:'2026-11-29T10:00:00Z',endedAt:'2026-11-29T11:00:00Z',status:'complete',advance:true,
    exercises:[{...clone(exercise),actual:[{load:50,reps:10,rir:2,done:true},{load:50,reps:9,rir:2,done:true}],technique:'ok',pain:false}]};
  return {...snapshot('Archivio legacy'),profile:{name:'Archivio legacy',mainPlanId:plan.id},plans:[plan],sessions:[session]};
}

test('Legacy cloud data migrates before delivery while keeping history and the original CAS revision',async t=>{
  const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',legacy=legacyArchive();
  const server=serverFixture({[owner]:{state:legacy,revision:7,updated_at:'2026-11-30T12:00:00Z'}});
  const {value,storage,received}=controller(t,server,owner,storageFixture(),{migrateState:ExerciseLibrary.migrateState});
  await value.connect(owner);
  const upgraded=value.getPending();
  assert.equal(upgraded.version,2);assert.equal(upgraded.exercises.length,1);
  assert.deepEqual(upgraded.exercises[0].aliases,['manual-key']);
  assert.deepEqual(upgraded.plans,legacy.plans);assert.deepEqual(upgraded.sessions,legacy.sessions);
  assert.deepEqual(received.at(-1),upgraded);
  assert.equal(JSON.parse(storage.getItem(`passo:account:${owner}`)).state.version,2);
  assert.deepEqual(server.rows.get(owner).state,legacy);
  assert.equal(server.calls.filter(call=>call.kind==='write').length,0);
  upgraded.profile.name='Archivio aggiornato';assert.equal(value.change(upgraded),true);await value.flush();
  assert.equal(server.calls.find(call=>call.kind==='write').expectedRevision,7);
  assert.equal(server.rows.get(owner).revision,8);assert.equal(server.rows.get(owner).state.version,2);
  assert.deepEqual(server.rows.get(owner).state.sessions,legacy.sessions);
});

test('Pending legacy cache remains recoverable offline and synchronizes as version two after reconnecting',async t=>{
  const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',legacy=legacyArchive(),store=storageFixture();
  const key=`passo:account:${owner}`,raw=JSON.stringify({state:legacy,revision:3,dirty:true,updatedAt:'2026-11-30T12:00:00Z'});
  store.setItem(key,raw);
  const server=serverFixture({[owner]:{state:snapshot('Base remota'),revision:3,updated_at:'2026-11-29T12:00:00Z'}});server.offline=true;
  const {value,received}=controller(t,server,owner,store,{migrateState:ExerciseLibrary.migrateState});
  await value.connect(owner);
  assert.equal(value.getStatus().phase,'offline');assert.equal(value.getPending().version,2);
  assert.deepEqual(received.at(-1).sessions,legacy.sessions);assert.equal(store.getItem(key),raw);
  server.offline=false;await value.retry();
  assert.equal(value.getStatus().phase,'synced');assert.equal(server.rows.get(owner).revision,4);
  assert.equal(server.rows.get(owner).state.version,2);
  assert.deepEqual(server.rows.get(owner).state.plans,legacy.plans);
  assert.deepEqual(server.rows.get(owner).state.sessions,legacy.sessions);
  assert.equal(JSON.parse(store.getItem(key)).state.version,2);
});

test('Migration cannot repair invalid input or propagate an invalid output',async t=>{
  const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';let migrationCalls=0;
  const malformed=serverFixture({[owner]:{state:{version:1},revision:1,updated_at:'2026-11-30T12:00:00Z'}});
  const first=controller(t,malformed,owner,storageFixture(),{migrateState:()=>{migrationCalls++;return snapshot('Repair forbidden');}});
  await first.value.connect(owner);
  assert.equal(migrationCalls,0);assert.equal(first.value.getStatus().error.code,'invalid-state');assert.equal(first.received.length,0);
  const server=serverFixture({[owner]:{state:legacyArchive(),revision:2,updated_at:'2026-11-30T12:00:00Z'}});
  const second=controller(t,server,owner,storageFixture(),{migrateState:source=>({...source,version:2,exercises:[]})});
  await second.value.connect(owner);
  assert.equal(second.value.getStatus().error.code,'invalid-state');assert.equal(second.received.length,0);
  assert.equal(second.value.getPending(),null);assert.equal(server.rows.get(owner).state.version,1);
  assert.equal(second.storage.getItem(`passo:account:${owner}`),null);
});

test('A legacy cache that cannot be migrated keeps its original bytes and cannot be overwritten',async t=>{
  const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',store=storageFixture(),legacy=legacyArchive();
  legacy.exercises=[{unrecognized:'preserve me'}];
  const key=`passo:account:${owner}`,raw=JSON.stringify({state:legacy,revision:2,dirty:true,updatedAt:'2026-11-30T12:00:00Z'});
  store.setItem(key,raw);
  const server=serverFixture(),{value,received}=controller(t,server,owner,store,{migrateState:ExerciseLibrary.migrateState});
  await value.connect(owner);await value.retry();await value.flush();
  assert.equal(value.getStatus().error.code,'invalid-state');assert.equal(value.change(snapshot('Replacement forbidden')),false);
  assert.equal(store.getItem(key),raw);assert.equal(received.length,0);assert.equal(server.calls.length,0);
});
