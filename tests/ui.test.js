/** Real app functions in an isolated minimal DOM; this is not a browser rendering test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { PassoCore } from '../src/domain/progression.js';
import { ExerciseLibrary } from '../src/domain/exercises.js';

const KEY='passo-personal-v1';
const NOW='2026-12-02T12:00:00.000Z';
const plain=x=>JSON.parse(JSON.stringify(x));
class TestDate extends Date {
 constructor(...args){super(...(args.length?args:[NOW]));}
 static now(){return Date.parse(NOW);}
}
// Resolve the production core through ESM. Only remove the app module's import/export wrapper
// so each test gets a fresh VM and independent browser globals without a browser dependency.
const script=fs.readFileSync(new URL('../src/app.js',import.meta.url),'utf8')
  .replace(/^import[^\n]*;\s*$/gm,'')
  .replace(/^export function createApp/m,'function createApp');
function create(storage=new Map(),blocked=false,appOptions={}){
 const elements=new Map(),downloads=[],blobs=[];
 const classes=()=>({add(){},remove(){},toggle(){}});
 function element(id){return{id,_html:'',_queries:new Map(),_listeners:new Map(),textContent:'',value:'',open:false,hidden:false,style:{setProperty(){}},dataset:{},attributes:{},
  get innerHTML(){return this._html;},set innerHTML(value){this._html=value;this._queries.clear();},
  setAttribute(k,v){this.attributes[k]=v;},getAttribute(k){return this.attributes[k];},classList:classes(),
  addEventListener(type,callback){if(!this._listeners.has(type))this._listeners.set(type,[]);this._listeners.get(type).push(callback);},
  dispatchEvent(event){for(const callback of this._listeners.get(event.type)||[])callback(event);},
  querySelectorAll(selector){
   if(this._queries.has(selector))return this._queries.get(selector);
   const selected=/^\[([a-z][a-z0-9-]*)\]$/.exec(selector),nodes=[];
   if(selected)for(const match of this._html.matchAll(/<[a-zA-Z][^>]*>/g)){
    const attributes=Object.fromEntries([...match[0].matchAll(/\b(data-[a-z0-9-]+)="([^"]*)"/g)].map(attr=>[attr[1],attr[2]]));
    if(!Object.hasOwn(attributes,selected[1]))continue;
    const child=element(this.id+':'+match.index);child.attributes=attributes;
    child.dataset=Object.fromEntries(Object.entries(attributes).map(([key,value])=>[key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()),value]));nodes.push(child);
   }
   this._queries.set(selector,nodes);return nodes;
  },showModal(){this.open=true;},close(){if(this.open){this.open=false;this.dispatchEvent({type:'close',target:this});}},scrollIntoView(){},focus(){},click(){this.onclick?.();},remove(){},getBoundingClientRect(){return{left:0,right:100,top:0,bottom:100};}};}
 function el(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id);}
 const document={getElementById:el,querySelectorAll:()=>[],createElement:tag=>el('new-'+tag+'-'+Math.random()),documentElement:{dataset:{},style:{setProperty(){}}},body:{classList:classes(),appendChild:a=>downloads.push(a)}};
 const localStorage={getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>{if(blocked)throw Error('QuotaExceededError');storage.set(k,v);},removeItem:k=>storage.delete(k)};
 const context=vm.createContext({console,Date:TestDate,Math,JSON,Number,String,Boolean,Array,Object,Set,Map,RegExp,Error,Intl,document,localStorage,appOptions,Blob,URL:{createObjectURL:blob=>{blobs.push(blob);return'blob:test-'+blobs.length;},revokeObjectURL(){}},crypto:webcrypto,PassoCore,ExerciseLibrary,setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},window:{scrollY:0,scrollTo(){},addEventListener(){}}});
 vm.runInContext(script+'\nthis.api=createApp({...appOptions,storage:localStorage});this.api.init();this.core=PassoCore;',context,{filename:'index.html'});
 return{app:context.api,core:context.core,el,storage,downloads,blobs,context};
}
function sampleApp(){const e=create(),fixture=e.app.testing.sample();fixture.demo=false;fixture.sessions.forEach((session,index)=>session.id='real-demo-'+index);e.app.testing.setState(fixture);return e;}
function startSession(e,pid='p-demo',did='d-c',choices={}){e.app.start(pid,did);if(!e.app.getState().draft){for(const[index,choice]of Object.entries(choices))e.app.setPreparedChoice(Number(index),choice);e.app.beginPrepared();}assert.ok(e.app.getState().draft,'A session starts only after any required preparation is accepted');}
function saveLibraryExercise(e,fields={}){e.app.newLibraryExercise();for(const[key,value]of Object.entries({name:'Movimento personale',variant:'Attrezzo A',sets:2,min:8,max:10,load:20,...fields}))e.app.setLibraryField(key,String(value));e.app.commitLibraryExercise();return e.app.getState().exercises.at(-1);}
function pickLibraryExercise(e,dayIndex,id){const entries=[...e.app.getState().exercises].sort((a,b)=>a.name.localeCompare(b.name,'it')),index=entries.findIndex(entry=>entry.id===id);assert.ok(index>=0);e.app.pickPersonal(dayIndex);const button=e.el('modal').querySelectorAll('[data-pick]').find(item=>Number(item.dataset.pick)===index);assert.ok(button,'Saved exercise is selectable');button.click();}
function changedReference(e,{stale=false,mixed=false}={}){
 const s=e.app.getState(),previous=s.sessions.find(item=>item.id==='real-demo-0'),latest=s.sessions.find(item=>item.id==='real-demo-3');
 previous.startedAt='2026-05-01T10:00:00.000Z';previous.endedAt='2026-05-01T11:00:00.000Z';previous.exercises[0].actual.forEach(row=>row.load=90);
 const date=stale?'2026-07-01':'2026-11-30';latest.startedAt=date+'T10:00:00.000Z';latest.endedAt=date+'T11:00:00.000Z';
 latest.exercises[0].sets=2;latest.exercises[0].actual=[{load:37.5,reps:7,rir:2,done:true},{load:mixed?35:37.5,reps:6,rir:3,done:true}];
 e.app.testing.setState(s);return e.app.getState();
}
function fillAll(e){const s=e.app.testing.getState().draft;s.exercises.forEach((x,ei)=>{e.app.setFeeling(ei,'technique','ok');x.actual.forEach((_,si)=>{e.app.setActual(ei,si,'reps',String(x.max));e.app.setActual(ei,si,'rir','2');if(['weight','assist'].includes(x.mode)&&x.load===null)e.app.setActual(ei,si,'load','20');e.app.toggleSet(ei,si);});});}
function customPlan(e,name='La mia scheda'){e.app.testing.setState(e.app.testing.blank());e.app.edit();e.app.setEditorName(name);e.app.setExercise(0,0,'name','Movimento libero 1');e.app.setExercise(0,0,'load','37.5');for(let i=1;i<3;i++){e.app.addDay();e.app.setExercise(i,0,'name','Movimento libero '+(i+1));e.app.setExercise(i,0,'load',String(20+i));}e.app.saveEditor();return e.app.testing.getState().plans[0];}


await test('A new user starts with a valid empty personal archive and no fabricated results',()=>{const e=create(),s=e.app.getState();assert.equal(e.core.validateState(s).length,0);assert.equal(s.version,2);assert.equal(s.demo,false);assert.deepEqual(s.plans,[]);assert.deepEqual(s.sessions,[]);assert.deepEqual(s.exercises,[]);assert.equal(s.draft,null);assert.ok(e.el('screen').innerHTML.includes('Crea la mia scheda'));assert.equal(e.el('demo-alert').innerHTML,'');assert.ok(!e.el('screen').innerHTML.includes('Scheda Pincopallo'));});
await test('Home shows exactly two most recent sessions, not just two exercises',()=>{const e=sampleApp(),h=e.el('screen').innerHTML;assert.equal((h.match(/class="session-card"/g)||[]).length,2);assert.ok(h.includes("App.showSession('real-demo-5')"));assert.ok(h.includes("App.showSession('real-demo-4')"));assert.ok(!h.includes("App.showSession('real-demo-3')"));});
await test('User can create a named three-day plan with entirely free exercise names and decimal load',()=>{const e=sampleApp(),p=customPlan(e);assert.equal(p.days.length,3);assert.equal(p.days[0].exercises[0].load,37.5);assert.equal(p.days[2].exercises[0].name,'Movimento libero 3');assert.equal(e.app.testing.getState().profile.mainPlanId,p.id);assert.equal(e.core.validateState(e.app.testing.getState()).length,0);});
await test('Invalid editor data is rejected before saving',()=>{const e=sampleApp();e.app.testing.setState(e.app.testing.blank());e.app.edit();e.app.saveEditor();assert.equal(e.app.testing.getState().plans.length,0);assert.ok(e.el('editor-errors').innerHTML.includes('Controlla'));});
await test('Free text is escaped in rendered plan names and exercises',()=>{const e=sampleApp(),p=customPlan(e,'<img src=x onerror=alert(1)>');e.app.edit(p.id);e.app.setExercise(0,0,'name','<script>alert(2)</script>');e.app.saveEditor();e.app.go('home');const h=e.el('screen').innerHTML;assert.ok(h.includes('&lt;img'));assert.ok(h.includes('&lt;script&gt;'));assert.ok(!h.includes('<img src=x'));assert.ok(!h.includes('<script>alert'));});
await test('Duplicate plan preserves original and history identity while getting distinct structural IDs',()=>{const e=sampleApp(),before=e.app.testing.getState(),p=before.plans[0];e.app.edit(p.id,true);e.app.setEditorName('Copia personale');e.app.saveEditor();const after=e.app.testing.getState(),q=after.plans[1];assert.equal(after.plans.length,2);assert.deepEqual(after.plans[0],before.plans[0]);assert.deepEqual(after.sessions,before.sessions);assert.notEqual(q.id,p.id);assert.notEqual(q.days[0].id,p.days[0].id);assert.notEqual(q.days[0].exercises[0].id,p.days[0].exercises[0].id);assert.equal(q.days[0].exercises[0].key,p.days[0].exercises[0].key);assert.equal(after.profile.mainPlanId,p.id);});
await test('Primary plan is chosen explicitly and restored after reloading',()=>{const e=sampleApp();e.app.edit('p-demo',true);e.app.setEditorName('Principale nuova');e.app.saveEditor();const id=e.app.testing.getState().plans[1].id;e.app.setMain(id);const r=create(e.storage);assert.equal(r.app.testing.getState().profile.mainPlanId,id);assert.ok(r.el('screen').innerHTML.includes('Principale nuova'));});
await test('Starting a session creates an independent snapshot with unconfirmed result fields',()=>{const e=sampleApp();startSession(e);const s=e.app.testing.getState();assert.equal(s.draft.status,'draft');assert.equal(s.draft.exercises[0].actual[0].reps,null);assert.equal(s.draft.exercises[0].actual[0].done,false);e.app.setActual(0,0,'load','55');assert.equal(e.app.testing.getState().plans[0].days[2].exercises[0].load,50);});
await test('Applicable suggestion is voluntary and does not overwrite the plan or completed history',()=>{const e=sampleApp(),before=e.app.testing.getState();startSession(e);e.app.applySuggestion(0);const after=e.app.testing.getState();assert.equal(after.draft.exercises[0].actual[0].load,52.5);assert.deepEqual(after.plans,before.plans);assert.deepEqual(after.sessions,before.sessions);});
await test('Reporting pain immediately removes the applicable suggestion from displayed session',()=>{const e=sampleApp();startSession(e);assert.ok(e.el('screen').innerHTML.includes('App.applySuggestion(0)'));e.app.setFeeling(0,'pain',true);assert.ok(!e.el('screen').innerHTML.includes('App.applySuggestion(0)'));assert.ok(e.el('screen').innerHTML.includes('Nessun aumento suggerito'));});
await test('New reference loads require explicit review and preserve history after acceptance',()=>{const e=sampleApp();startSession(e);e.app.applySuggestion(0);fillAll(e);e.app.finish(false);const before=e.app.testing.getState(),s=before.sessions.at(-1);assert.equal(before.plans[0].days[2].exercises[0].load,50);assert.ok(e.el('modal').innerHTML.includes('Rivedi i carichi'));e.app.reviewLoads(s.id);assert.equal(e.app.testing.getState().plans[0].days[2].exercises[0].load,50);e.el('load-update-0').checked=true;e.el('apply-load-updates').onclick();const after=e.app.testing.getState();assert.equal(after.plans[0].days[2].exercises[0].load,52.5);assert.equal(after.plans[0].revision,before.plans[0].revision+1);assert.deepEqual(after.sessions,before.sessions);startSession(e);assert.equal(e.app.testing.getState().draft.exercises[0].actual[0].load,52.5);});
await test('Rejecting all reference-load updates retains the saved plan',()=>{const e=sampleApp();startSession(e);e.app.applySuggestion(0);fillAll(e);e.app.finish(false);const before=e.app.testing.getState();e.app.reviewLoads(before.sessions.at(-1).id);e.el('load-update-0').checked=false;e.el('apply-load-updates').onclick();assert.deepEqual(e.app.testing.getState().plans,before.plans);});
await test('Exercise cannot be marked complete without required actual values',()=>{const e=sampleApp();startSession(e);e.app.toggleSet(0,0);assert.equal(e.app.testing.getState().draft.exercises[0].actual[0].done,false);assert.ok(e.el('toast').textContent.includes('Inserisci'));});
await test('Invalid numerical entries are rejected without corrupting state',()=>{const e=sampleApp();startSession(e);e.app.setActual(0,0,'load','-1');e.app.setActual(0,0,'rir','99');e.app.setActual(0,0,'reps','1.5');const row=e.app.testing.getState().draft.exercises[0].actual[0];assert.equal(row.load,50);assert.equal(row.rir,null);assert.equal(row.reps,null);});
await test('Clearing confirmed repetitions removes completion and permits consistent persistence',()=>{const e=sampleApp();startSession(e);e.app.setActual(0,0,'reps','8');e.app.toggleSet(0,0);e.app.setActual(0,0,'reps','');const s=e.app.testing.getState();assert.equal(s.draft.exercises[0].actual[0].done,false);assert.equal(s.draft.exercises[0].actual[0].reps,null);assert.equal(e.core.validateState(s).length,0);});
await test('Open draft and entered results survive a reload and can be resumed',()=>{const e=sampleApp();startSession(e);e.app.setActual(0,0,'reps','8');e.app.toggleSet(0,0);const r=create(e.storage);assert.equal(r.app.testing.getState().draft.exercises[0].actual[0].done,true);assert.ok(r.el('screen').innerHTML.includes('Hai una seduta da riprendere'));r.app.resume();assert.equal(r.app.testing.getView(),'session');});
await test('A second session cannot overwrite an existing draft',()=>{const e=sampleApp();startSession(e);const id=e.app.testing.getState().draft.id;e.app.start('p-demo','d-a');assert.equal(e.app.testing.getState().draft.id,id);assert.ok(e.el('modal').innerHTML.includes('già una seduta'));});
await test('Incomplete session requires partial save and leaves next main day unchanged',()=>{const e=sampleApp(),p=e.app.testing.getState().plans[0],next=e.core.nextDay(e.app.testing.getState(),p).id;startSession(e,p.id,next);e.app.setActual(0,0,'reps','8');e.app.toggleSet(0,0);e.app.finish(false);assert.ok(e.app.testing.getState().draft);e.app.finish(true);const s=e.app.testing.getState();assert.equal(s.draft,null);assert.equal(s.sessions.at(-1).status,'partial');assert.equal(s.sessions.at(-1).advance,false);assert.equal(e.core.nextDay(s,s.plans[0]).id,next);assert.equal(e.core.validateState(s).length,0);});
await test('Fully completed session is stored, advances rotation, and preserves historical snapshots when plan changes',()=>{const e=sampleApp();startSession(e);fillAll(e);e.app.finish(false);let s=e.app.testing.getState();assert.equal(s.draft,null);assert.equal(s.sessions.at(-1).status,'complete');assert.equal(e.core.nextDay(s,s.plans[0]).id,'d-a');const historical=plain(s.sessions);e.app.edit('p-demo');e.app.setExercise(2,0,'load','60');e.app.saveEditor();s=e.app.testing.getState();assert.deepEqual(s.sessions,historical);assert.equal(s.plans[0].days[2].exercises[0].load,60);assert.equal(e.core.validateState(s).length,0);});
await test('Free workout accepts a new exercise and does not change primary plan or its rotation',()=>{const e=sampleApp(),before=e.app.testing.getState(),next=e.core.nextDay(before,before.plans[0]).id;e.app.freeSetup();e.el('free-name').value='Oggi scelgo io';e.app.beginFree();for(const[k,v]of Object.entries({'new-ex-name':'Movimento inventato da utente','new-ex-sets':'2','new-ex-min':'8','new-ex-max':'10','new-ex-load':'15','new-ex-mode':'weight','new-ex-variant':'Manubri'}))e.el(k).value=v;e.app.commitFreeExercise();fillAll(e);e.app.finish(false);const s=e.app.testing.getState(),last=s.sessions.at(-1);assert.equal(last.planId,null);assert.equal(last.advance,false);assert.equal(last.exercises[0].name,'Movimento inventato da utente');assert.equal(s.profile.mainPlanId,before.profile.mainPlanId);assert.equal(e.core.nextDay(s,s.plans[0]).id,next);assert.equal(e.core.validateState(s).length,0);});
await test('Saving a workout as a new plan opens review without changing stored records',()=>{const e=sampleApp(),before=e.app.testing.getState();e.app.saveSessionAsPlan('real-demo-5');assert.equal(e.app.testing.getView(),'editor');assert.ok(e.app.testing.getEditor().days[0].exercises.length);assert.deepEqual(e.app.testing.getState(),before);});
await test('Paste import supports custom text, three days and decimal comma',()=>{const e=sampleApp();e.app.pastePlan();e.el('paste-name').value='Importata';e.el('paste-content').value='A; Mio esercizio; 3; 8; 12; 22,5\nB; Altro; 2; 6; 8; 10\nC; Terzo; 3; 10; 12; ';e.app.commitPaste();const p=e.app.testing.getEditor();assert.equal(p.days.length,3);assert.equal(p.days[0].exercises[0].load,22.5);assert.equal(p.days[2].exercises[0].load,null);});
await test('Malformed JSON import is rejected without state mutation',async()=>{const e=sampleApp(),before=e.app.testing.getState();await e.app.testing.onImport({size:10,text:async()=>'{broken'});assert.deepEqual(e.app.testing.getState(),before);assert.ok(e.el('toast').textContent.includes('JSON validi'));});
await test('Backup with unsafe structural identifiers is rejected before render',async()=>{const e=sampleApp(),before=e.app.testing.getState(),bad=plain(before);bad.sessions[0].id="x');alert(1);//";await e.app.testing.onImport({size:100,text:async()=>JSON.stringify({format:'passo-backup',version:1,state:bad})});assert.deepEqual(e.app.testing.getState(),before);assert.ok(e.el('toast').textContent.includes('non valido'));});
await test('Plan import is reviewed before save and uses fresh identities',async()=>{const e=sampleApp(),before=e.app.testing.getState(),p=before.plans[0];await e.app.testing.onImport({size:100,text:async()=>JSON.stringify({format:'passo-plan',version:1,plan:p})});assert.deepEqual(e.app.testing.getState(),before);const q=e.app.testing.getEditor();assert.notEqual(q.id,p.id);assert.notEqual(q.days[0].exercises[0].key,p.days[0].exercises[0].key);e.app.saveEditor();for(const ignored of q.days.flatMap(day=>day.exercises)){if(e.app.testing.getView()==='editor'&&e.el('modal').innerHTML.includes('È lo stesso esercizio?'))e.el('keep-separate').click();}assert.equal(e.app.testing.getState().plans.length,2);});
await test('Backup restore requests confirmation and then restores exact valid data',async()=>{const e=sampleApp(),before=e.app.testing.getState(),data=e.app.testing.blank();await e.app.testing.onImport({size:100,text:async()=>JSON.stringify({format:'passo-backup',version:1,state:data})});assert.deepEqual(e.app.testing.getState(),before);e.el('modal-confirm').onclick();assert.deepEqual(e.app.testing.getState(),plain(data));assert.deepEqual(create(e.storage).app.testing.getState(),plain(data));});
await test('Blocked storage is disclosed and preserves the working in-memory state',()=>{const e=create(new Map(),true);e.app.testing.setState(e.app.testing.blank());assert.equal(e.app.testing.persist(),false);assert.ok(e.el('storage-alert').innerHTML.includes('non è disponibile'));assert.equal(e.app.testing.getState().demo,false);});
await test('Corrupted saved data is not silently overwritten with a demo',()=>{const storage=new Map([[KEY,'broken data']]),e=create(storage);assert.equal(e.app.testing.persist(),false);assert.equal(storage.get(KEY),'broken data');assert.ok(e.el('storage-alert').innerHTML.includes('non sovrascriverli'));});

await test('Account edits use the account callback and never overwrite the guest archive',()=>{
 const received=[],e=create(new Map(),false,{onChange:value=>{received.push(plain(value));return true;}});
 customPlan(e,'Archivio locale');const guestBytes=e.storage.get(KEY),remote=e.app.newState();remote.profile.name='Account A';
 e.app.replaceState(remote,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');e.app.setName('Account A modificato');
 assert.equal(e.storage.get(KEY),guestBytes);assert.equal(received.at(-1).profile.name,'Account A modificato');
 e.app.restoreGuest();assert.equal(e.app.getScope(),'guest');assert.equal(e.app.getState().plans[0].name,'Archivio locale');
 assert.ok(!e.el('screen').innerHTML.includes('Account A modificato'));
});

await test('Switching account snapshots clears the former account editor and results from the visible app',()=>{
 const e=sampleApp(),a=e.app.newState(),b=e.app.newState();a.profile.name='Privato A';b.profile.name='Privato B';
 e.app.replaceState(a,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');e.app.edit();e.app.setEditorName('Bozza privata A');
 e.app.replaceState(b,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 assert.equal(e.app.getScope(),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');assert.equal(e.app.testing.getEditor(),null);
 assert.equal(e.app.getState().profile.name,'Privato B');assert.ok(!e.el('screen').innerHTML.includes('Privato A'));
});

await test('A personal exercise has an explicit destination and survives independently of any plan',()=>{
 const e=create();e.app.newLibraryExercise();
 assert.ok(e.el('modal').innerHTML.includes('Destinazione: <b>Schede → I miei esercizi</b>'));
 assert.ok(e.el('modal').innerHTML.includes('Salva in I miei esercizi'));
 for(const[key,value]of Object.entries({name:'Pressione personale',variant:'Macchina personale',load:'22.5',sets:'4'}))e.app.setLibraryField(key,value);
 e.app.commitLibraryExercise();const s=e.app.getState();
 assert.equal(s.exercises.length,1);assert.equal(s.exercises[0].load,22.5);assert.equal(s.exercises[0].sets,4);
 assert.deepEqual(s.plans,[]);assert.deepEqual(s.sessions,[]);assert.equal(s.profile.mainPlanId,null);
 assert.ok(e.el('toast').textContent.includes('Schede → I miei esercizi'));
 const reloaded=create(e.storage);reloaded.app.setPlansTab('exercises');
 assert.deepEqual(reloaded.app.getState(),s);assert.ok(reloaded.el('exercise-results').innerHTML.includes('Pressione personale'));
 assert.equal(PassoCore.validateState(s).length,0);
});

await test('An exercise saved from an unfinished plan stays saved when the plan editor is discarded',()=>{
 const e=create();e.app.edit();e.app.setExercise(0,0,'name','Rematore indipendente');e.app.setExercise(0,0,'load','18.5');
 assert.ok(e.el('screen').innerHTML.includes('Salva in I miei esercizi'));
 e.app.saveEditorExercise(0,0);assert.equal(e.app.getState().plans.length,0);assert.equal(e.app.getState().exercises.length,1);
 assert.equal(e.app.testing.getView(),'editor');assert.ok(e.el('toast').textContent.includes('La scheda è ancora in modifica'));
 e.app.go('home');e.el('modal-confirm').click();
 assert.equal(e.app.getState().plans.length,0);assert.equal(e.app.testing.getEditor(),null);
 assert.equal(create(e.storage).app.getState().exercises[0].name,'Rematore indipendente');
});

await test('Changing a new library exercise type preserves entered fields and stores compatible units',()=>{
 const e=create();e.app.newLibraryExercise();
 for(const[key,value]of Object.entries({name:'Tenuta personale',variant:'Anelli',sets:'4',min:'30',max:'40',load:'24',rest:'120',rir:'3',note:'Indicazione personale'}))e.app.setLibraryField(key,value);
 e.app.setLibraryField('mode','time');
 assert.ok(e.el('modal').innerHTML.includes('value="Tenuta personale"'));assert.ok(e.el('modal').innerHTML.includes('value="Indicazione personale"'));
 e.app.commitLibraryExercise();const entry=e.app.getState().exercises[0];
 assert.equal(entry.name,'Tenuta personale');assert.equal(entry.variant,'Anelli');assert.equal(entry.sets,4);
 assert.equal(entry.min,30);assert.equal(entry.max,40);assert.equal(entry.rest,120);assert.equal(entry.rir,3);
 assert.equal(entry.note,'Indicazione personale');assert.equal(entry.mode,'time');assert.equal(entry.unit,'sec');assert.equal(entry.load,null);
 assert.equal(PassoCore.validateState(e.app.getState()).length,0);
});

await test('Saving or starting an older plan never overwrites explicitly edited library defaults',()=>{
 const e=sampleApp(),original=e.app.getState(),occurrence=original.plans[0].days[2].exercises[0],entry=ExerciseLibrary.findEntry(original,occurrence);
 e.app.newLibraryExercise(entry.id);e.app.setLibraryField('name','Squat, base personale');e.app.setLibraryField('load','70');e.app.setLibraryField('sets','4');e.app.setLibraryField('rest','120');e.app.commitLibraryExercise();
 const saved=ExerciseLibrary.findEntry(e.app.getState(),entry.id);assert.equal(saved.load,70);assert.equal(saved.sets,4);
 assert.deepEqual(e.app.getState().plans,original.plans);assert.deepEqual(e.app.getState().sessions,original.sessions);
 e.app.edit('p-demo');e.app.setEditorName('Scheda rinominata');e.app.saveEditor();
 assert.deepEqual(ExerciseLibrary.findEntry(e.app.getState(),entry.id),saved);
 startSession(e,'p-demo','d-c',{0:'plan'});
 assert.equal(e.app.getState().draft.exercises[0].load,50);assert.equal(e.app.getState().draft.exercises[0].name,'Squat');
 assert.deepEqual(ExerciseLibrary.findEntry(e.app.getState(),entry.id),saved);
 assert.deepEqual(e.app.getState().sessions,original.sessions);
});

await test('Starting with history requires a visible preparation and explicit acceptance before creating a draft',()=>{
 const e=sampleApp(),before=e.app.getState(),bytes=e.storage.get(KEY);
 e.app.start('p-demo','d-c');
 assert.equal(e.app.getState().draft,null);assert.deepEqual(e.app.getState(),before);assert.equal(e.storage.get(KEY),bytes);
 assert.equal(e.el('modal').open,true);assert.ok(e.el('modal').innerHTML.includes('Il tuo punto di partenza oggi'));
 assert.ok(e.el('modal').innerHTML.includes('App.beginPrepared()'));assert.ok(e.el('modal').innerHTML.includes('Nessuna serie è già completata'));
 e.app.closeModal();assert.equal(e.app.getState().draft,null);
 e.app.start('p-demo','d-c');e.app.beginPrepared();assert.equal(e.app.getState().draft.status,'draft');
 assert.ok(e.app.getState().draft.exercises.every(ex=>ex.actual.every(row=>row.reps===null&&row.rir===null&&row.done===false)));
});

await test('The chosen latest execution supplies actual load and set count without inventing performed results',()=>{
 const e=sampleApp(),before=changedReference(e);e.app.start('p-demo','d-c');
 assert.equal(e.app.getState().draft,null);assert.ok(e.el('modal').innerHTML.includes('Ultima esecuzione · 2 serie'));assert.ok(e.el('modal').innerHTML.includes('37,5'));
 e.app.setPreparedChoice(0,'latest');assert.equal(e.app.getState().draft,null);e.app.beginPrepared();
 const s=e.app.getState(),ex=s.draft.exercises[0];assert.equal(ex.load,37.5);assert.equal(ex.sets,2);assert.equal(ex.actual.length,2);
 assert.deepEqual(ex.actual,[{load:37.5,reps:null,rir:null,done:false},{load:37.5,reps:null,rir:null,done:false}]);
 assert.equal(ex.min,before.plans[0].days[2].exercises[0].min);assert.equal(ex.max,before.plans[0].days[2].exercises[0].max);
 assert.deepEqual(s.plans,before.plans);assert.deepEqual(s.sessions,before.sessions);assert.equal(PassoCore.validateState(s).length,0);
});

await test('Mixed historical loads are prepared per series after selection, never replaced by a mean or a maximum',()=>{
 const e=sampleApp(),before=changedReference(e,{mixed:true});e.app.start('p-demo','d-c');
 assert.ok(e.el('modal').innerHTML.includes('carichi delle serie sono diversi'));
 e.app.setPreparedChoice(0,'latest');e.app.beginPrepared();const s=e.app.getState();
 assert.deepEqual(s.draft.exercises[0].actual.map(row=>row.load),[37.5,35]);
 assert.ok(s.draft.exercises[0].actual.every(row=>row.reps===null&&row.rir===null&&!row.done));
 assert.deepEqual(s.sessions,before.sessions);assert.equal(PassoCore.validateState(s).length,0);
});

await test('After a pause the saved plan stays the default until the last reference is explicitly chosen',()=>{
 const e=sampleApp(),before=changedReference(e,{stale:true});e.app.start('p-demo','d-c');
 assert.ok(e.el('modal').innerHTML.includes('supera 28 giorni'));assert.ok(e.el('modal').innerHTML.includes('<option value="plan" selected>'));
 const withoutChoice=create(new Map([[KEY,JSON.stringify(before)]]));startSession(withoutChoice);
 assert.equal(withoutChoice.app.getState().draft.exercises[0].load,50);assert.equal(withoutChoice.app.getState().draft.exercises[0].sets,3);
 e.app.setPreparedChoice(0,'latest');assert.equal(e.app.getState().draft,null);e.app.beginPrepared();
 assert.equal(e.app.getState().draft.exercises[0].load,37.5);assert.equal(e.app.getState().draft.exercises[0].sets,2);
 assert.ok(!e.el('screen').innerHTML.includes('App.applySuggestion(0)'));assert.deepEqual(e.app.getState().sessions,before.sessions);
});

await test('Using a paused reference during a workout requires confirmation and preserves already entered results',()=>{
 const e=sampleApp();changedReference(e,{stale:true});startSession(e);const before=e.app.getState().draft;
 e.app.applyReference(0);assert.deepEqual(e.app.getState().draft,before);
 assert.ok(e.el('modal').innerHTML.includes('Confermo il riferimento dopo la pausa'));e.el('modal-confirm').click();
 assert.equal(e.app.getState().draft.exercises[0].actual.length,2);assert.equal(e.app.getState().draft.exercises[0].actual[0].load,37.5);
 e.app.setActual(0,0,'reps','5');const entered=e.app.getState().draft;e.app.applyReference(0);
 assert.deepEqual(e.app.getState().draft,entered);assert.ok(e.el('toast').textContent.includes('Hai già registrato valori'));
 assert.equal(PassoCore.validateState(e.app.getState()).length,0);
});

await test('Reusing one saved exercise in two days and two plans keeps one chronological history',()=>{
 const e=create(),entry=saveLibraryExercise(e);e.app.edit();e.app.setEditorName('Programma A');e.app.removeExercise(0,0);pickLibraryExercise(e,0,entry.id);
 e.app.addDay();e.app.removeExercise(1,0);pickLibraryExercise(e,1,entry.id);e.app.saveEditor();
 const p=e.app.getState().plans[0];e.app.edit(p.id,true);e.app.setEditorName('Programma B');e.app.saveEditor();const q=e.app.getState().plans[1];
 assert.equal(e.app.getState().exercises.length,1);assert.equal(p.days[0].exercises[0].key,q.days[1].exercises[0].key);
 startSession(e,p.id,p.days[0].id);for(let i=0;i<2;i++)e.app.setActual(0,i,'load','30');fillAll(e);e.app.finish(false);
 e.app.start(q.id,q.days[1].id);assert.equal(e.app.getState().draft,null);e.app.setPreparedChoice(0,'latest');e.app.beginPrepared();
 assert.deepEqual(e.app.getState().draft.exercises[0].actual.map(row=>row.load),[30,30]);
 for(let i=0;i<2;i++)e.app.setActual(0,i,'load','32.5');fillAll(e);e.app.finish(false);
 const s=e.app.getState(),history=ExerciseLibrary.timeline(s,entry.id);assert.equal(s.exercises.length,1);assert.equal(history.length,2);
 assert.deepEqual(history.map(row=>row.planId),[q.id,p.id]);assert.deepEqual(history.map(row=>row.dayId),[q.days[1].id,p.days[0].id]);
 e.app.showExercise(entry.id);assert.ok(e.el('modal').innerHTML.includes('Programma A'));assert.ok(e.el('modal').innerHTML.includes('Programma B'));
 assert.ok(e.el('modal').innerHTML.includes('32,5'));assert.equal(PassoCore.validateState(s).length,0);
});

await test('Linking separate exercise histories requires confirmation and keeps all original snapshots unchanged',()=>{
 const e=sampleApp();let s=e.app.getState();const target=ExerciseLibrary.findEntry(s,s.plans[0].days[2].exercises[0]);
 s=ExerciseLibrary.upsertExercise(s,{...target,id:'alias-exercise',key:'alias-squat',name:'Squat di altra scheda',aliases:['alias-squat']});
 const occurrence=ExerciseLibrary.occurrenceFor(s,'alias-exercise',{id:'alias-occurrence'}),aliasSession=plain(s.sessions.find(item=>item.id==='real-demo-3'));
 aliasSession.id='real-alias-session';aliasSession.planId=null;aliasSession.dayId=null;aliasSession.planName='Allenamento libero';aliasSession.dayName='Seduta libera';aliasSession.advance=false;
 aliasSession.exercises=[{...occurrence,actual:plain(aliasSession.exercises[0].actual),technique:'ok',pain:false}];s.sessions.push(aliasSession);e.app.testing.setState(s);
 const before=e.app.getState(),candidates=[...before.exercises].sort((a,b)=>a.name.localeCompare(b.name,'it')).filter(x=>x.id!=='alias-exercise'&&x.variant===target.variant&&x.mode===target.mode&&x.unit===target.unit);
 e.app.linkLibrary('alias-exercise');e.el('link-'+candidates.findIndex(x=>x.id===target.id)).click();assert.deepEqual(e.app.getState(),before);
 assert.ok(e.el('modal').innerHTML.includes('Collega gli storici'));e.el('modal-confirm').click();const after=e.app.getState();
 assert.deepEqual(after.sessions,before.sessions);assert.deepEqual(after.plans,before.plans);
 assert.equal(ExerciseLibrary.findEntry(after,occurrence).id,target.id);assert.equal(ExerciseLibrary.timeline(after,target.id).length,3);
 assert.equal(PassoCore.validateState(after).length,0);
});

await test('Importing a v1 backup migrates identities after confirmation and preserves recorded sessions exactly',async()=>{
 const e=create(),legacy=e.app.testing.sample();legacy.version=1;legacy.demo=false;delete legacy.exercises;
 legacy.sessions.forEach((session,index)=>session.id='real-import-'+index);const source=JSON.stringify(legacy),before=e.app.getState();
 await e.app.testing.onImport({size:source.length,text:async()=>JSON.stringify({format:'passo-backup',version:1,state:legacy})});
 assert.deepEqual(e.app.getState(),before);e.el('modal-confirm').click();const migrated=e.app.getState();
 assert.equal(migrated.version,2);assert.equal(migrated.exercises.length,9);assert.deepEqual(migrated.plans,legacy.plans);assert.deepEqual(migrated.sessions,legacy.sessions);
 assert.equal(JSON.stringify(legacy),source);assert.equal(PassoCore.validateState(migrated).length,0);assert.deepEqual(create(e.storage).app.getState(),migrated);
});

await test('Legacy demo sessions stay exportable but do not populate personal history, references or progression',()=>{
 const e=create(),legacy=e.app.testing.sample();e.app.testing.setState(legacy);const archived=e.app.getState().sessions;
 assert.equal((e.el('screen').innerHTML.match(/class="session-card"/g)||[]).length,0);assert.equal(e.el('demo-alert').innerHTML,'');
 assert.ok(e.el('screen').innerHTML.includes('Prima seduta'));e.app.start('p-demo','d-c');
 assert.equal(e.app.getState().draft.status,'draft');assert.equal(e.app.getState().draft.exercises[0].actual[0].load,50);
 assert.ok(!e.el('screen').innerHTML.includes('App.applySuggestion(0)'));assert.ok(!e.el('screen').innerHTML.includes('App.applyReference(0)'));
 assert.deepEqual(e.app.getState().sessions,archived);e.app.showInitialArchive();
 assert.ok(e.el('modal').innerHTML.includes('escluse dai riferimenti personali'));assert.ok(e.el('modal').innerHTML.includes('App.exportData()'));
 assert.equal((e.el('modal').innerHTML.match(/Esempio iniziale/g)||[]).length,6);
});

await test('Library numeric errors never persist and changing prepared set count keeps a valid actual shape',()=>{
 const e=create();e.app.newLibraryExercise();e.app.setLibraryField('name','Numeri controllati');e.app.setLibraryField('sets','2.5');e.app.commitLibraryExercise();
 assert.equal(e.app.getState().exercises.length,0);assert.ok(e.el('library-error').innerHTML.includes('form-errors'));
 e.app.setLibraryField('sets','2');e.app.setLibraryField('load','-1');e.app.commitLibraryExercise();assert.equal(e.app.getState().exercises.length,0);
 e.app.setLibraryField('load','12.5');e.app.commitLibraryExercise();const entry=e.app.getState().exercises[0];assert.equal(entry.load,12.5);
 e.app.edit();e.app.setEditorName('Controllo serie');e.app.removeExercise(0,0);pickLibraryExercise(e,0,entry.id);e.app.saveEditor();const p=e.app.getState().plans[0];startSession(e,p.id,p.days[0].id);
 e.app.addSet(0);let ex=e.app.getState().draft.exercises[0];assert.equal(ex.sets,3);assert.equal(ex.actual.length,3);assert.deepEqual(ex.actual[2],{load:12.5,reps:null,rir:null,done:false});
 e.app.setActual(0,2,'reps','8');e.app.removeSet(0);assert.equal(e.app.getState().draft.exercises[0].actual.length,3);
 e.app.setActual(0,2,'reps','');e.app.removeSet(0);ex=e.app.getState().draft.exercises[0];assert.equal(ex.sets,2);assert.equal(ex.actual.length,2);
 assert.equal(PassoCore.validateState(e.app.getState()).length,0);
});

await test('Editing library defaults preserves an imported variant identity including its original whitespace',()=>{
 const legacy=sampleApp().app.getState();legacy.version=1;delete legacy.exercises;
 for(const ex of [...legacy.plans.flatMap(p=>p.days.flatMap(d=>d.exercises)),...legacy.sessions.flatMap(s=>s.exercises)])
  if(ex.key==='m-squat')ex.variant='  Bilanciere  ';
 const e=create(new Map([[KEY,JSON.stringify(legacy)]])),before=e.app.getState(),entry=ExerciseLibrary.findEntry(before,before.plans[0].days[2].exercises[0]);
 e.app.newLibraryExercise(entry.id);e.app.setLibraryField('name','Squat, base aggiornata');e.app.setLibraryField('load','57.5');e.app.commitLibraryExercise();
 const after=e.app.getState(),updated=ExerciseLibrary.findEntry(after,entry.id);
 assert.equal(updated.variant,'  Bilanciere  ');assert.equal(updated.id,entry.id);assert.equal(updated.load,57.5);assert.equal(updated.name,'Squat, base aggiornata');
 assert.equal(after.exercises.length,before.exercises.length);assert.deepEqual(after.plans,before.plans);assert.deepEqual(after.sessions,before.sessions);
 assert.equal(PassoCore.validateState(after).length,0);
});

await test('Library edits and prepared workouts block replacement until an explicit or native modal close',()=>{
 const e=sampleApp(),before=e.app.getState();assert.equal(e.app.hasUnsavedEditor(),false);
 e.app.newLibraryExercise();e.app.setLibraryField('name','Bozza non salvata');assert.equal(e.app.hasUnsavedEditor(),true);
 e.app.closeModal();assert.equal(e.app.hasUnsavedEditor(),false);e.app.commitLibraryExercise();assert.deepEqual(e.app.getState(),before);
 e.app.newLibraryExercise();assert.equal(e.app.hasUnsavedEditor(),true);e.el('modal').close();assert.equal(e.app.hasUnsavedEditor(),false);
 e.app.start('p-demo','d-c');assert.equal(e.app.hasUnsavedEditor(),true);assert.equal(e.app.getState().draft,null);
 e.el('modal').close();assert.equal(e.app.hasUnsavedEditor(),false);e.app.beginPrepared();assert.equal(e.app.getState().draft,null);
 e.app.start('p-demo','d-c');e.app.beginPrepared();assert.equal(e.app.hasUnsavedEditor(),false);assert.equal(e.app.getState().draft.status,'draft');
});

await test('Exporting an unreadable local archive recovers its exact original bytes instead of the empty fallback',async()=>{
 const raw=' \n{"version":1,"plans":[\n  {"id":"p-recuperabile","name":"Scheda di prova"}\n\n';
 const storage=new Map([[KEY,raw]]),e=create(storage);assert.equal(e.app.testing.persist(),false);assert.deepEqual(e.app.getState().plans,[]);
 e.app.exportData();assert.equal(e.blobs.length,1);assert.equal(await e.blobs[0].text(),raw);
 assert.ok(e.downloads[0].download.includes('archivio-originale'));assert.equal(storage.get(KEY),raw);
});

await test('Free exercises preserve per-dumbbell units and timed exercises clear and disable load entry',()=>{
 const e=create();e.app.freeSetup();e.el('free-name').value='Seduta personale';e.app.beginFree();
 for(const[key,value]of Object.entries({'new-ex-name':'Distensioni personali','new-ex-sets':'2','new-ex-min':'8','new-ex-max':'10','new-ex-load':'16','new-ex-mode':'weight','new-ex-unit':'kg-each','new-ex-variant':'Due manubri'}))e.el(key).value=value;
 e.app.commitFreeExercise();let s=e.app.getState();
 assert.equal(s.draft.exercises[0].unit,'kg-each');assert.equal(s.exercises[0].unit,'kg-each');
 assert.deepEqual(s.draft.exercises[0].actual,[{load:16,reps:null,rir:null,done:false},{load:16,reps:null,rir:null,done:false}]);
 e.app.addFreeExercise();
 for(const[key,value]of Object.entries({'new-ex-name':'Tenuta personale a tempo','new-ex-sets':'2','new-ex-min':'30','new-ex-max':'45','new-ex-load':'70','new-ex-mode':'time','new-ex-unit':'kg-each','new-ex-variant':'Anelli'}))e.el(key).value=value;
 e.app.setFreeMode('time');assert.equal(e.el('new-ex-load').value,'');assert.equal(e.el('new-ex-load').disabled,true);
 assert.equal(e.el('new-ex-unit').value,'sec');assert.equal(e.el('new-ex-unit').disabled,true);
 e.app.commitFreeExercise();s=e.app.getState();const timed=s.draft.exercises[1],entry=ExerciseLibrary.findEntry(s,timed);
 assert.equal(timed.mode,'time');assert.equal(timed.unit,'sec');assert.equal(timed.load,null);assert.equal(entry.unit,'sec');assert.equal(entry.load,null);
 assert.ok(timed.actual.every(row=>row.load===null&&row.reps===null&&row.rir===null&&row.done===false));
 assert.equal(PassoCore.validateState(s).length,0);
});

await test('Account loading blocks editing even with an existing snapshot, while synced and offline states remain usable',()=>{
 const e=create(),before=e.app.getState(),user={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'account@example.invalid'};
 e.app.setAccount({enabled:true,ready:true,user,loaded:true,phase:'loading'});assert.equal(e.el('screen').inert,true);
 e.app.setAccount({phase:'synced'});assert.equal(e.el('screen').inert,false);
 e.app.setAccount({phase:'offline'});assert.equal(e.el('screen').inert,false);
 assert.deepEqual(e.app.getState(),before);
});
