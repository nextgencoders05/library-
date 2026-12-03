import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, blank } from '../js/domain.mjs';

test('Live domain replay after a lost response returns original result, including after another scan', () => {
  const s=blank();
  s.students.push({id:'0001',name:'A',active:true});
  const submit=(id,time)=>apply(s,'security','attendanceScan',{student:'0001',requestId:id},time);
  const entry=submit('first','2026-12-03T04:00:00Z');
  const exit=submit('second','2026-12-03T05:00:00Z');
  assert.deepEqual(submit('first','2026-12-03T06:00:00Z'),entry);
  assert.equal(exit.exit,'2026-12-03T05:00:00Z');
  assert.equal(s.attendance.length,1);
  assert.equal(s.attendance[0].exit,exit.exit);
});

test('Security desk handles mixed IDs, manual double-submit, camera presence, re-entry, storage failure and reload', async () => {
  const backing=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
  globalThis.localStorage=backing();
  globalThis.sessionStorage=backing();
  globalThis.window={LIBRARY_CONFIG:{url:''}};
  const nodes=new Map();
  function el(k){if(!nodes.has(k))nodes.set(k,{classList:{add(){},remove(){}},textContent:'',innerHTML:''});return nodes.get(k)}
  let callback;
  globalThis.ZXingBrowser={BrowserMultiFormatReader:class{async decodeFromStream(media,video,fn){callback=fn;return {stop(){}}}}};
  globalThis.document={querySelector:el,createElement:()=>({}),head:{append:s=>s.onload()}};
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getVideoTracks:()=>[{getSettings:()=>({})}],getTracks:()=>[]})}});
  const {attendance}=await import('../js/desks.mjs');
  const {login,read}=await import('../js/store.mjs');
  await login('security','security','admin@123');
  const settle=()=>new Promise(r=>setTimeout(r,35));
  const input={value:'',focus(){}};
  const send=()=>el('#manual').onsubmit({preventDefault(){},target:{elements:{code:input}}});
  const manual=async id=>{input.value=id;send();await settle()};
  const visits=async id=>(await read()).attendance.filter(v=>v.student===id);
  attendance();
  input.value='001030';send();send();await settle();
  assert.match(el('#detail').innerHTML,/001030.*Checked in/);
  await manual('001029');
  await manual('001030');
  assert.match(el('#detail').innerHTML,/Checked out.*Visit duration/s);
  assert.equal((await visits('001029'))[0].exit,null);
  attendance(); // Remount with persisted LocalStorage and an empty in-memory scanner.
  await manual('001030');
  assert.equal((await visits('001030')).length,2);
  await el('#start').onclick();
  const frame=async code=>{callback(code?{getText:()=>code}:null,code?null:{name:'NotFoundException'});await settle()};
  await frame('001030');assert.match(el('#detail').innerHTML,/Checked out/);
  await new Promise(r=>setTimeout(r,2300));
  await frame('001030');assert.equal((await visits('001030')).length,2);
  await frame(null);await new Promise(r=>setTimeout(r,550));await frame(null);
  await frame('001030');assert.equal((await visits('001030')).length,3);
  await manual('wrong-id');assert.match(el('#scanstate').textContent,/Unknown/);
  const save=localStorage.setItem;localStorage.setItem=()=>{throw Error('Storage unavailable')};
  await manual('001029');assert.match(el('#scanstate').textContent,/Storage unavailable/);
  localStorage.setItem=save;assert.equal((await visits('001029'))[0].exit,null);
  await manual('001029');assert.ok((await visits('001029'))[0].exit);
  const refreshed=await import('../js/store.mjs?reload');
  assert.equal((await refreshed.read()).attendance.filter(v=>v.student==='001030').length,3);
});
