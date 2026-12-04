/** Real app functions in an isolated minimal DOM; this is not a browser rendering test. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { PassoCore } from '../../src/domain/progression.js';
import { ExerciseLibrary } from '../../src/domain/exercises.js';
import Training from '../../src/domain/training.js';
import Analytics from '../../src/domain/analytics.js';
import { CATALOG, MUSCLES, EQUIPMENT, GOALS, getCatalogExercise, toOccurrence, prescription } from '../../src/domain/catalog.js';
import { Generator } from '../../src/domain/generator.js';

const KEY='passo-personal-v1';
const NOW='2026-12-03T12:00:00.000Z';
const plain=x=>JSON.parse(JSON.stringify(x));
class TestDate extends Date {
 constructor(...args){super(...(args.length?args:[NOW]));}
 static now(){return Date.parse(NOW);}
}
// Resolve the production core through ESM. Only remove the app module's import/export wrapper
// so each test gets a fresh VM and independent browser globals without a browser dependency.
const primitivesScript=fs.readFileSync(new URL('../../src/ui/primitives.js',import.meta.url),'utf8').replace(/^export /gm,'');
const experienceScript=fs.readFileSync(new URL('../../src/ui/experience.js',import.meta.url),'utf8').replace(/^import[^\n]*;\s*$/gm,'').replace(/^export function createExperience/m,'function createExperience');
const script=fs.readFileSync(new URL('../../src/app.js',import.meta.url),'utf8')
  .replace(/^import[^\n]*;\s*$/gm,'')
  .replace(/^export function createApp/m,'function createApp');
function create(storage=new Map(),blocked=false,appOptions={}){
 let currentTime=NOW;
 class ClockDate extends Date { constructor(...args){super(...(args.length?args:[currentTime]));} static now(){return Date.parse(currentTime);} }
 const elements=new Map(),downloads=[],blobs=[];
 const decode=value=>String(value??'').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
 function controls(html){
  const fields=[...html.matchAll(/<input\b([^>]*\bid="([^"]+)"[^>]*)>/g)].map(match=>({tag:'input',attrs:match[1],id:match[2],body:''}));
  for(const match of html.matchAll(/<(select|textarea)\b([^>]*\bid="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g))fields.push({tag:match[1],attrs:match[2],id:match[3],body:match[4]});
  for(const{tag,attrs,id,body}of fields){
   const node=element(id);node.value=decode(/\bvalue="([^"]*)"/.exec(attrs)?.[1]??'');node.checked=/\bchecked(?:\s|$|=)/.test(attrs);node.disabled=/\bdisabled(?:\s|$|=)/.test(attrs);
   if(tag==='textarea')node.value=decode(body);
   if(tag==='select'){const choices=[...body.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)],choice=choices.find(option=>/\bselected(?:\s|$|=)/.test(option[1]))||choices[0];node.value=choice?decode(/\bvalue="([^"]*)"/.exec(choice[1])?.[1]??choice[2]):'';}
   elements.set(id,node);
  }
 }
 const classes=()=>{const values=new Set();return{add(...names){names.forEach(name=>values.add(name));},remove(...names){names.forEach(name=>values.delete(name));},toggle(name,force){const next=force??!values.has(name);if(next)values.add(name);else values.delete(name);return next;},contains:name=>values.has(name)};};
 function element(id){return{id,_html:'',_queries:new Map(),_listeners:new Map(),textContent:'',value:'',open:false,hidden:false,style:{setProperty(){}},dataset:{},attributes:{},
  get innerHTML(){return this._html;},set innerHTML(value){this._html=value;this._queries.clear();controls(value);},
  setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];},getAttribute(k){return this.attributes[k];},classList:classes(),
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
 const context=vm.createContext({console,Date:ClockDate,Math,JSON,Number,String,Boolean,Array,Object,Set,Map,RegExp,Error,Intl,document,localStorage,appOptions,Blob,URL:{createObjectURL:blob=>{blobs.push(blob);return'blob:test-'+blobs.length;},revokeObjectURL(){}},crypto:webcrypto,PassoCore,ExerciseLibrary,Training,Analytics,CATALOG,MUSCLES,EQUIPMENT,GOALS,getCatalogExercise,toOccurrence,prescription,Generator,setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},window:{scrollY:0,scrollTo(){},addEventListener(){}}});
 vm.runInContext(primitivesScript+'\nconst esc=escapeHtml,fmt=numberText;\n'+experienceScript+'\n'+script+'\nthis.api=createApp({...appOptions,storage:localStorage});this.api.init();this.core=PassoCore;',context,{filename:'index.html'});
 return{app:context.api,core:context.core,el,storage,downloads,blobs,context,advanceTime:milliseconds=>{currentTime=new Date(Date.parse(currentTime)+milliseconds).toISOString();},now:()=>currentTime};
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
function fillAll(e){const s=e.app.testing.getState().draft;s.exercises.forEach((x,ei)=>{e.app.setFeeling(ei,'technique','ok');x.actual.forEach((_,si)=>{e.app.setActual(ei,si,'reps',String(x.max));e.app.setActual(ei,si,'rpe','8');if(['weight','assist'].includes(x.mode)&&x.load===null)e.app.setActual(ei,si,'load','20');e.app.toggleSet(ei,si);});});}
function customPlan(e,name='La mia scheda'){e.app.testing.setState(e.app.testing.blank());e.app.edit();e.app.setEditorName(name);e.app.setExercise(0,0,'name','Movimento libero 1');e.app.setExercise(0,0,'load','37.5');for(let i=1;i<3;i++){e.app.addDay();e.app.setExercise(i,0,'name','Movimento libero '+(i+1));e.app.setExercise(i,0,'load',String(20+i));}e.app.saveEditor();return e.app.testing.getState().plans[0];}

export {create,sampleApp,startSession,saveLibraryExercise,pickLibraryExercise,changedReference,fillAll,customPlan,KEY,NOW,plain};
