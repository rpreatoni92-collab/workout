import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudGateway, validateCloudConfig, cloudError } from '../src/services/cloud.js';

const USER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const config={url:'https://test-project.supabase.co',publishableKey:'sb_publishable_test_fixture',appUrl:'https://passo.example/app/'};
const state=()=>({version:1,demo:false,profile:{name:'Test',mainPlanId:null},plans:[],sessions:[],draft:null});
const jwt=role=>[Buffer.from('{"alg":"HS256"}').toString('base64url'),Buffer.from(JSON.stringify({role})).toString('base64url'),'test'].join('.');
async function fixture(overrides={}) {
  const calls=[],replies={user:{data:{user:{id:USER,email:'test@example.invalid'}},error:null},auth:{data:{ok:true},error:null},read:{data:null,error:null},write:{data:[{state:state(),revision:2,updated_at:'2026-11-30T12:00:00Z'}],error:null}};
  let subscriber,unsubscribed=false;
  const client={auth:{
    getUser:async()=>{calls.push(['getUser']);return replies.user;},
    onAuthStateChange:callback=>{subscriber=callback;return{data:{subscription:{unsubscribe:()=>{unsubscribed=true;}}}};},
    signInWithPassword:async value=>{calls.push(['signIn',value]);return replies.auth;},
    signUp:async value=>{calls.push(['signUp',value]);return replies.auth;},
    resetPasswordForEmail:async(...args)=>{calls.push(['reset',...args]);return replies.auth;},
    updateUser:async value=>{calls.push(['updateUser',value]);return replies.auth;},
    signOut:async value=>{calls.push(['signOut',value]);return replies.auth;}
  },from:table=>{
    calls.push(['from',table]);
    return {select:columns=>{calls.push(['select',columns]);return{eq:(column,value)=>{calls.push(['eq',column,value]);return{maybeSingle:async()=>replies.read};}};}};
  },rpc:async(name,args)=>{calls.push(['rpc',name,args]);return replies.write;}};
  Object.assign(client,overrides);
  const gateway=await createCloudGateway({...config,createClient:(...args)=>{calls.push(['createClient',...args]);return client;}});
  return{gateway,client,calls,replies,emit:(...args)=>subscriber(...args),isUnsubscribed:()=>unsubscribed};
}

test('Cloud configuration accepts public client keys and rejects privileged or unsafe configuration',()=>{
  assert.deepEqual(validateCloudConfig(config),[]);
  assert.deepEqual(validateCloudConfig({...config,publishableKey:jwt('anon')}),[]);
  for(const invalid of [{publishableKey:'sb_secret_fixture'},{publishableKey:jwt('service_role')},{url:'http://remote.example'},{url:'https://user:password@example.com'},{appUrl:'javascript:alert(1)'}])assert.ok(validateCloudConfig({...config,...invalid}).length);
});

test('Missing cloud configuration fails before creating a client',async()=>{
  let created=false;
  await assert.rejects(()=>createCloudGateway({url:'',publishableKey:'',createClient:()=>{created=true;}}),error=>error.code==='configuration');
  assert.equal(created,false);
});

test('Injected client uses PKCE and the configured public endpoint without loading the CDN',async()=>{
  const {calls}=await fixture(),[,url,key,options]=calls[0];
  assert.equal(url,config.url);assert.equal(key,config.publishableKey);
  assert.equal(options.auth.flowType,'pkce');assert.equal(options.auth.persistSession,true);
});

test('User lookup returns the authenticated user and handles a missing session',async()=>{
  const {gateway,replies}=await fixture();assert.equal((await gateway.getUser()).id,USER);
  replies.user={data:{user:null},error:{name:'AuthSessionMissingError'}};
  assert.equal(await gateway.getUser(),null);
});

test('Auth subscriptions forward events and can be unsubscribed',async()=>{
  const f=await fixture(),received=[],session={user:{id:USER}};
  const cleanup=f.gateway.onAuth((...args)=>received.push(args));
  f.emit('SIGNED_IN',session);assert.deepEqual(received,[['SIGNED_IN',session]]);
  cleanup();assert.equal(f.isUnsubscribed(),true);
});

test('Registration and password recovery use the configured return URL',async()=>{
  const {gateway,calls}=await fixture();await gateway.signUp('test@example.invalid','test-password');await gateway.resetPassword('test@example.invalid');
  assert.equal(calls.find(x=>x[0]==='signUp')[1].options.emailRedirectTo,config.appUrl);
  assert.equal(calls.find(x=>x[0]==='reset')[2].redirectTo,config.appUrl);
});

test('Sign-in, password update and local sign-out reach the auth provider',async()=>{
  const {gateway,calls}=await fixture();await gateway.signIn('test@example.invalid','test-password');await gateway.updatePassword('new-test-password');await gateway.signOut();
  assert.deepEqual(calls.find(x=>x[0]==='signIn')[1],{email:'test@example.invalid',password:'test-password'});
  assert.deepEqual(calls.find(x=>x[0]==='updateUser')[1],{password:'new-test-password'});
  assert.deepEqual(calls.find(x=>x[0]==='signOut')[1],{scope:'local'});
});

test('Account reads target only user_state and filter by the current user ID',async()=>{
  const {gateway,replies,calls}=await fixture();replies.read.data={state:state(),revision:1,updated_at:'2026-11-30T12:00:00Z'};
  const row=await gateway.readState(USER);assert.equal(row.revision,1);
  assert.deepEqual(calls.find(x=>x[0]==='from'),['from','user_state']);
  assert.deepEqual(calls.find(x=>x[0]==='eq'),['eq','user_id',USER]);
});

test('Saves call only the revision-checked RPC and never accept a client-supplied owner parameter',async()=>{
  const {gateway,calls}=await fixture(),value=state();const result=await gateway.writeState(value,1);
  const rpc=calls.find(x=>x[0]==='rpc');
  assert.equal(rpc[1],'save_user_state');assert.deepEqual(rpc[2],{p_state:value,p_expected_revision:1});
  assert.equal(result.revision,2);assert.equal(calls.some(x=>x[0]==='from'),false);
});

test('Conflict, invalid-state and authorization responses use stable error codes',()=>{
  for(const error of [{code:'PT409'},{code:'40001'},{status:409}])assert.equal(cloudError(error).code,'conflict');
  for(const code of ['PT422','22023','22001'])assert.equal(cloudError({code}).code,'invalid-state');
  assert.equal(cloudError({status:401}).code,'unauthorized');
  assert.equal(cloudError({code:'28000'}).code,'unauthorized');
  assert.equal(cloudError({message:'sensitive-test-detail'}).code,'network');
  assert.ok(!cloudError({message:'sensitive-test-detail'}).message.includes('sensitive-test-detail'));
});

test('RPC conflicts remain errors instead of being interpreted as successful saves',async()=>{
  const {gateway,replies}=await fixture();replies.write={data:null,error:{code:'PT409',message:'internal-test-detail'}};
  await assert.rejects(()=>gateway.writeState(state(),1),error=>error.code==='conflict'&&!error.message.includes('internal-test-detail'));
});

test('Malformed save responses cannot claim a valid revision',async()=>{
  const {gateway,replies}=await fixture();replies.write={data:[{revision:'not-a-number',state:state()}],error:null};
  await assert.rejects(()=>gateway.writeState(state(),1),error=>error.code==='invalid-state');
});

test('Auth provider errors do not expose raw internal details',async()=>{
  const {gateway,replies}=await fixture();replies.auth={data:null,error:{message:'sensitive-test-detail'}};
  await assert.rejects(()=>gateway.signIn('test@example.invalid','test-password'),error=>!error.message.includes('sensitive-test-detail'));
});

test('Rejected provider promises are normalized rather than exposing raw transport details',async()=>{
  const f=await fixture(),reject=async()=>{throw new Error('sensitive-test-detail');};
  f.client.auth.getUser=reject;f.client.auth.signInWithPassword=reject;f.client.rpc=reject;
  f.client.from=()=>({select:()=>({eq:()=>({maybeSingle:reject})})});
  for(const action of [()=>f.gateway.getUser(),()=>f.gateway.signIn('test@example.invalid','test-password'),()=>f.gateway.readState(USER),()=>f.gateway.writeState(state(),1)]) {
    await assert.rejects(action,error=>['network','auth'].includes(error.code)&&!error.message.includes('sensitive-test-detail'));
  }
});
