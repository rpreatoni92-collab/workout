import test from 'node:test';
import assert from 'node:assert/strict';
import { bindActions } from '../src/services/actions.js';

function fixture(api) {
  const handlers=new Map();
  const document={addEventListener:(name,fn)=>handlers.set(name,fn),removeEventListener:(name,fn)=>{if(handlers.get(name)===fn)handlers.delete(name);}};
  const dispose=bindActions(document,api);
  function dispatch(type,command,values={}) {
    const attribute=type==='click'?'data-onclick':type==='input'?'data-oninput':'data-onchange';
    const element={disabled:false,value:'',checked:false,...values,getAttribute:name=>name===attribute?command:null,closest:()=>element};
    handlers.get(type)?.({type,target:element,preventDefault(){}});
  }
  return{dispatch,dispose,handlers};
}

test('Delegated navigation reaches a declared app action',()=>{
  const calls=[],f=fixture({go:page=>calls.push(page)});
  f.dispatch('click',"App.go('profile')");assert.deepEqual(calls,['profile']);
});

test('Free exercise text is passed as a value even when it contains code-like characters',()=>{
  const calls=[],f=fixture({setExercise:(...args)=>calls.push(args)}),value="Apostrofo ' e ; parentesi () <script>";
  f.dispatch('change',"App.setExercise(0,1,'name',this.value)",{value});
  assert.deepEqual(calls,[[0,1,'name',value]]);
});

test('Checkboxes and numeric arguments preserve their actual types',()=>{
  const calls=[],f=fixture({setEditorMain:value=>calls.push(value),moveExercise:(...args)=>calls.push(args)});
  f.dispatch('change','App.setEditorMain(this.checked)',{checked:true});
  f.dispatch('click','App.moveExercise(0,2,-1)');assert.deepEqual(calls,[true,[0,2,-1]]);
});

test('A declared close-and-open action chain runs in order',()=>{
  const calls=[],f=fixture({closeModal:()=>calls.push('close'),freeSetup:()=>calls.push('free')});
  f.dispatch('click','App.closeModal();App.freeSetup()');assert.deepEqual(calls,['close','free']);
});

test('Exercise search receives typed text through the delegated input listener',()=>{
  const calls=[],f=fixture({searchExercises:value=>calls.push(value)});
  f.dispatch('input','App.searchExercises(this.value)',{value:'Panca "libera"'});
  assert.deepEqual(calls,['Panca "libera"']);
  f.dispose();assert.equal(f.handlers.size,0);
});

test('Undeclared functions and expressions are rejected',()=>{
  let called=false;const f=fixture({go:()=>{called=true;}});
  assert.throws(()=>f.dispatch('click','App.constructor()'));
  assert.throws(()=>f.dispatch('click','App.go(window.location)'));
  assert.throws(()=>f.dispatch('click','alert(1)'));
  assert.equal(called,false);
});

test('Disabled controls and removed listeners cannot trigger app mutations',()=>{
  let calls=0;const f=fixture({go:()=>calls++});
  f.dispatch('click',"App.go('home')",{disabled:true});assert.equal(calls,0);
  f.dispose();assert.equal(f.handlers.size,0);f.dispatch('click',"App.go('home')");assert.equal(calls,0);
});
