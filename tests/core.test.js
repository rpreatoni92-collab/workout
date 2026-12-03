import test from 'node:test';
import assert from 'node:assert/strict';
import PassoCore from '../src/domain/progression.js';
import { ExerciseLibrary } from '../src/domain/exercises.js';

// Keep temporal recommendations deterministic across local runs and CI dates.
const AS_OF = '2026-11-30T12:00:00Z';
const C = {...PassoCore, recommend:(state,exercise,options={})=>PassoCore.recommend(state,exercise,{asOf:AS_OF,...options})};

const copy = x => JSON.parse(JSON.stringify(x));
const exercise = (patch = {}) => ({id:'ex-a',key:'movement-a',name:'Esercizio personale',variant:'bilanciere',sets:3,min:8,max:12,load:50,mode:'weight',unit:'kg-total',step:2.5,rir:2,rest:90,note:'',...patch});
const plan = () => ({id:'plan-a',name:'Scheda Pincopallo',revision:1,days:[1,2,3].map(n => ({id:'day-'+n,name:'Giorno '+n,exercises:[exercise({id:'ex-'+n,key:'movement-'+n})]}))});
const state = () => ({version:1,demo:false,profile:{name:'Riccardo',mainPlanId:'plan-a'},plans:[plan()],sessions:[],draft:null});
const session = (n, ex = exercise(), patch = {}) => ({
  id:'s'+n,planId:'plan-a',planName:'Scheda Pincopallo',dayId:'day-1',dayName:'Giorno 1',
  startedAt:`2026-11-${String(n).padStart(2,'0')}T10:00:00Z`,endedAt:`2026-11-${String(n).padStart(2,'0')}T11:00:00Z`,status:'complete',advance:true,
  exercises:[{...copy(ex),actual:Array.from({length:ex.sets},()=>({load:ex.load,reps:ex.max,rir:ex.rir,done:true})),technique:'ok',pain:false}],...patch
});
const progressState = () => {const s=state();s.sessions=[session(10),session(17)];return s;};
const recommendation = s => C.recommend(s,exercise());

test('Default next day is first day without sessions',()=>assert.equal(C.nextDay(state(),plan()).id,'day-1'));
test('Completed main day advances to next day',()=>{const s=state();s.sessions=[session(10)];assert.equal(C.nextDay(s,plan()).id,'day-2');});
test('Extra session does not advance primary plan',()=>{const s=state();s.sessions=[session(10),session(17,exercise(),{dayId:'day-2',advance:false})];assert.equal(C.nextDay(s,plan()).id,'day-2');});
test('Another plan does not affect primary next day',()=>{const s=state();s.sessions=[session(10),session(17,exercise(),{planId:'plan-b',dayId:'day-2'})];assert.equal(C.nextDay(s,plan()).id,'day-2');});
test('Partial session does not advance next day',()=>{const s=state();s.sessions=[session(10),session(17,exercise(),{status:'partial',dayId:'day-2'})];assert.equal(C.nextDay(s,plan()).id,'day-2');});
test('Last day wraps to first',()=>{const s=state();s.sessions=[session(17,exercise(),{dayId:'day-3'})];assert.equal(C.nextDay(s,plan()).id,'day-1');});
test('Empty plan is handled',()=>assert.equal(C.nextDay(state(),{...plan(),days:[]}),null));

test('Exposures return only two latest comparable sessions',()=>{const s=state();s.sessions=[session(1),session(10),session(17)];assert.equal(C.exposures(s,exercise()).length,2);assert.equal(C.exposures(s,exercise())[0].session.id,'s17');});
test('Exercise display rename preserves comparison through key',()=>{const s=progressState();assert.equal(C.exposures(s,exercise({name:'Nuovo nome'})).length,2);});
test('Different variant does not reuse progression',()=>assert.equal(C.exposures(progressState(),exercise({variant:'manubri'})).length,0));
test('Different unit does not reuse progression',()=>assert.equal(C.exposures(progressState(),exercise({unit:'kg-each'})).length,0));
test('Different key does not reuse progression',()=>assert.equal(C.exposures(progressState(),exercise({key:'movement-b'})).length,0));
test('Open draft is not a completed exposure',()=>{const s=state();s.draft=session(17);assert.equal(C.exposures(s,exercise()).length,0);});

test('Two full successful comparable sessions allow explicit load suggestion',()=>{const r=recommendation(progressState());assert.equal(r.canApply,true);assert.equal(r.load,52.5);assert.ok(r.message);assert.equal(r.dates.length,2);});
test('No history never suggests an applicable load increment',()=>assert.equal(recommendation(state()).canApply,false));
test('One successful exposure does not suffice',()=>{const s=progressState();s.sessions.pop();assert.equal(recommendation(s).canApply,false);});
test('Latest partial exposure blocks increment despite older successes',()=>{const s=progressState();s.sessions.push(session(24,exercise(),{status:'partial'}));assert.equal(recommendation(s).canApply,false);});
test('Missing set confirmation blocks increment',()=>{const s=progressState();s.sessions[1].exercises[0].actual[0].done=false;assert.equal(recommendation(s).canApply,false);});
test('Missing RIR blocks increment',()=>{const s=progressState();s.sessions[1].exercises[0].actual[0].rir=null;assert.equal(recommendation(s).canApply,false);});
test('Insufficient RIR blocks increment',()=>{const s=progressState();s.sessions[1].exercises[0].actual[0].rir=0;assert.equal(recommendation(s).canApply,false);});
test('Unknown technique blocks increment',()=>{const s=progressState();s.sessions[1].exercises[0].technique='unknown';assert.equal(recommendation(s).canApply,false);});
test('Hard technique blocks increment',()=>{const s=progressState();s.sessions[1].exercises[0].technique='hard';assert.equal(recommendation(s).canApply,false);});
test('Reported pain blocks increment',()=>{const s=progressState();s.sessions[1].exercises[0].pain=true;assert.equal(recommendation(s).canApply,false);});
test('Mixed set loads block increment',()=>{const s=progressState();s.sessions[1].exercises[0].actual[0].load=45;assert.equal(recommendation(s).canApply,false);});
test('Changed current prescription blocks increment until new comparable history',()=>{assert.equal(C.recommend(progressState(),exercise({load:52.5})).canApply,false);});
test('Changed set count blocks increment',()=>assert.equal(C.recommend(progressState(),exercise({sets:4})).canApply,false));
test('Older completed session with former set count is a new-base confirmation',()=>{const s=state();s.sessions=[session(10,exercise({sets:2})),session(17)];const r=recommendation(s);assert.equal(r.status,'confirm');assert.equal(r.canApply,false);});
test('Changed target range blocks increment',()=>assert.equal(C.recommend(progressState(),exercise({max:15})).canApply,false));
test('Step exceeding ten percent blocks automatic load offer',()=>{const e=exercise({load:10,step:2.5});const s=state();s.sessions=[session(10,e),session(17,e)];assert.equal(C.recommend(s,e).canApply,false);});
test('Bodyweight exercise does not receive weight increment',()=>{const e=exercise({mode:'body',unit:'body',load:null});const s=state();s.sessions=[session(10,e),session(17,e)];assert.equal(C.recommend(s,e).canApply,false);});
test('Assisted exercise is not treated as direct external resistance',()=>{const e=exercise({mode:'assist'});const s=state();s.sessions=[session(10,e),session(17,e)];assert.equal(C.recommend(s,e).canApply,false);});
test('Timed exercise is not treated as weight progression',()=>{const e=exercise({mode:'time',unit:'sec',load:null});const s=state();s.sessions=[session(10,e),session(17,e)];assert.equal(C.recommend(s,e).canApply,false);});
test('Below top of range never increases weight automatically',()=>{const s=progressState();s.sessions[1].exercises[0].actual.forEach(x=>x.reps=10);assert.equal(recommendation(s).canApply,false);});
test('Core recommendations and queries preserve state snapshots',()=>{const s=progressState(),before=JSON.stringify(s);C.nextDay(s,s.plans[0]);C.exposures(s,exercise());C.recommend(s,exercise());assert.equal(JSON.stringify(s),before);});

test('Valid complete plan passes validation',()=>assert.equal(C.validatePlan(plan()).length,0));
test('Plan without name is rejected',()=>{const p=plan();p.name=' ';assert.ok(C.validatePlan(p).length);});
test('Plan with zero sets is rejected',()=>{const p=plan();p.days[0].exercises[0].sets=0;assert.ok(C.validatePlan(p).length);});
test('Plan with reversed rep bounds is rejected',()=>{const p=plan();p.days[0].exercises[0].min=15;assert.ok(C.validatePlan(p).length);});
test('Negative prescribed load is rejected',()=>{const p=plan();p.days[0].exercises[0].load=-1;assert.ok(C.validatePlan(p).length);});
test('Unknown exercise mode is rejected',()=>{const p=plan();p.days[0].exercises[0].mode='mystery';assert.ok(C.validatePlan(p).length);});
test('Valid state passes validation',()=>assert.equal(C.validateState(state()).length,0));
test('Unknown primary plan is rejected',()=>{const s=state();s.profile.mainPlanId='deleted';assert.ok(C.validateState(s).length);});
test('Malformed state returns validation errors',()=>assert.ok(C.validateState({}).length));
test('Unknown schema version is rejected',()=>{const s=state();s.version=999;assert.ok(C.validateState(s).length);});
test('Version two registry validation preserves legacy snapshots and progression results',()=>{
  const legacy=progressState(),before=JSON.stringify(legacy),upgraded=ExerciseLibrary.migrateState(legacy);
  assert.deepEqual(C.validateState(upgraded),[]);
  assert.deepEqual(upgraded.plans,legacy.plans);assert.deepEqual(upgraded.sessions,legacy.sessions);
  assert.deepEqual(recommendation(upgraded),recommendation(legacy));
  assert.equal(JSON.stringify(legacy),before);
});
test('Version two cannot omit its personal exercise registry',()=>{
  const invalid={...state(),version:2};
  assert.ok(C.validateState(invalid).some(message=>message.includes('Registro esercizi')));
});
test('Version two rejects plan or session exercises without a registry owner',()=>{
  const invalid=ExerciseLibrary.migrateState(progressState());invalid.exercises=[];
  assert.ok(C.validateState(invalid).some(message=>message.includes('non è collegato')));
});
test('Imported complete session with unchecked sets is rejected',()=>{const s=progressState();s.sessions[0].exercises[0].actual[0].done=false;assert.ok(C.validateState(s).length);});
test('Imported complete session with missing repetitions is rejected',()=>{const s=progressState();s.sessions[0].exercises[0].actual[0].reps=null;assert.ok(C.validateState(s).length);});
test('Imported complete session with missing set rows is rejected',()=>{const s=progressState();s.sessions[0].exercises[0].actual.pop();assert.ok(C.validateState(s).length);});
test('Partial session may preserve unfinished sets',()=>{const s=progressState();s.sessions[0].status='partial';s.sessions[0].exercises[0].actual[0].done=false;s.sessions[0].exercises[0].actual[0].reps=null;assert.equal(C.validateState(s).length,0);});
test('Unsafe imported identifiers are rejected',()=>{const s=state();s.plans[0].id="x');alert(1)//";s.profile.mainPlanId=s.plans[0].id;assert.ok(C.validateState(s).length);});
test('Unsafe exercise keys are rejected',()=>{const p=plan();p.days[0].exercises[0].key='unsafe/key';assert.ok(C.validatePlan(p).length);});
test('Prescribed load above supported UI limit is rejected',()=>{const p=plan();p.days[0].exercises[0].load=2001;assert.ok(C.validatePlan(p).length);});
test('Planned rest above supported limit is rejected',()=>{const p=plan();p.days[0].exercises[0].rest=1801;assert.ok(C.validatePlan(p).length);});
test('Partial session cannot mark a set done without repetitions',()=>{const s=progressState();s.sessions[0].status='partial';s.sessions[0].exercises[0].actual[0].reps=null;assert.ok(C.validateState(s).length);});
test('Weight session cannot mark a set done without load',()=>{const s=progressState();s.sessions[0].exercises[0].actual[0].load=null;assert.ok(C.validateState(s).length);});
test('Empty free draft is valid while composition is in progress',()=>{const s=state();s.draft=session(17,exercise(),{planId:null,dayId:null,status:'draft',endedAt:null,advance:false,exercises:[]});assert.equal(C.validateState(s).length,0);});
test('Load increment above supported maximum is not offered',()=>{const e=exercise({load:2000,step:2.5}),s=state();s.sessions=[session(10,e),session(17,e)];assert.equal(C.recommend(s,e).canApply,false);});
test('Historical sessions cannot contain an open draft',()=>{const s=state();s.sessions=[session(17,exercise(),{status:'draft',endedAt:null})];assert.ok(C.validateState(s).length);});
test('Partial saved session must contain at least one confirmed set',()=>{const s=state(),v=session(17,exercise(),{status:'partial',advance:false});v.exercises[0].actual.forEach(x=>x.done=false);s.sessions=[v];assert.ok(C.validateState(s).length);});
test('A session with more than thirty exercises is rejected',()=>{const s=state(),v=session(17);v.exercises=Array.from({length:31},(_,i)=>({...copy(v.exercises[0]),id:'e-'+i}));s.sessions=[v];assert.ok(C.validateState(s).length);});

test('Future-dated exposures cannot justify a progression',()=>{const r=C.recommend(progressState(),exercise(),{asOf:'2026-11-16T12:00:00Z'});assert.equal(r.canApply,false);assert.equal(r.status,'caution');assert.equal(r.reps,null);});
test('An exposure older than the configured 28-day window requires a new baseline',()=>{const r=C.recommend(progressState(),exercise(),{asOf:'2026-12-09T12:00:00Z'});assert.equal(r.canApply,false);assert.equal(r.status,'confirm');assert.equal(r.policy.maxHistoryAgeDays,28);});
test('Changing the planned rest interval breaks the comparison baseline',()=>{const r=C.recommend(progressState(),exercise({rest:120}));assert.equal(r.canApply,false);assert.equal(r.status,'confirm');});
test('A decline in total repetitions does not produce a repetition or load increase',()=>{const s=progressState();s.sessions[1].exercises[0].actual.forEach(x=>x.reps=10);const r=recommendation(s);assert.equal(r.canApply,false);assert.equal(r.status,'hold');assert.equal(r.reps,null);});

