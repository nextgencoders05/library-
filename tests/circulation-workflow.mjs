// Run with Node 24, Python/PyMuPDF and ZXing-C. DOM and camera callbacks are fixtures.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
globalThis.window={LIBRARY_CONFIG:{url:''}};
globalThis.localStorage=storage();globalThis.sessionStorage=storage();
const nodes=new Map();
function el(k){
 if(!nodes.has(k))nodes.set(k,{innerHTML:'',textContent:'',value:'',elements:{},classList:{add(){},remove(){}},
  setAttribute(){},focus(){},querySelector:el,insertAdjacentHTML(){},click(){return this.onclick?.()},
  showModal(){this.open=true},close(){this.open=false}});
 return nodes.get(k);
}
globalThis.document={querySelector:el,createElement:()=>({}),head:{append:s=>s.onload()}};
const input=el('manualInput');el('#manual').elements.code=input;
const f=el('#issueForm');f.elements={quantity:{value:1},due:{value:''}};
let callback;
globalThis.ZXingBrowser={BrowserMultiFormatReader:class{async decodeFromStream(m,v,cb){callback=cb;return {stop(){}}}}};
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>({getVideoTracks:()=>[{getSettings:()=>({})}],getTracks:()=>[]})}});
const {circulation}=await import('../js/desks.mjs');
const {login,read}=await import('../js/store.mjs');
const {shift,day,editionStock}=await import('../js/domain.mjs');
const {renderSlip}=await import('../supabase/functions/_shared/slip.mjs');
const tick=()=>new Promise(r=>setTimeout(r,35));
const scan=async value=>{input.value=value;el('#manual').onsubmit({preventDefault(){},target:el('#manual')});await tick()};
const dir=mkdtempSync(join(tmpdir(),'library-qr-'));
try{
 await login('librarian','librarian','admin@123');
 const s=await read(),book=s.books.at(-1),due=shift(day(),18);
 circulation();await scan('001030');await el('#issue').click();
 assert.equal(el('#scan h2').textContent,'Scan Book UPC / ISBN');
 await scan('no-such-book');assert.equal(el('#scanstate').textContent,'Book not found');
 await scan(book.id);assert.match(el('#basket').innerHTML,/Price not recorded/);
 assert.match(el('#basket').innerHTML,/max="3"/);
 f.elements.quantity.value=1;f.elements.due.value=due;
 await Promise.all([f.onsubmit({preventDefault(){}}),f.onsubmit({preventDefault(){}})]);
 const issued=await read(),receipt=issued.receipts.at(-1);
 assert.equal(issued.receipts.length,s.receipts.length+1);assert.equal(receipt.lines[0].due,due);
 assert.equal(editionStock(issued,book.id).available.length,2);
 assert.match(el('#modal').innerHTML,/Scan to return/);
 const pdf=join(dir,'receipt.pdf');writeFileSync(pdf,await renderSlip(receipt));
 const token=execFileSync('python',[fileURLToPath(new URL('./decode-receipt.py',import.meta.url)),pdf],{encoding:'utf8'}).trim();
 assert.equal(token,receipt.token);
 el('#modal').close();await scan('001030');await el('#return').click();await tick();
 callback({getText:()=>token});await tick();callback({getText:()=>token});await tick();
 const returned=await read();assert.equal(returned.receipts.length,issued.receipts.length+1);
 assert.equal(editionStock(returned,book.id).available.length,3);
 assert.match(el('#modal').innerHTML,/Book returned successfully/);
 console.log('PASS: student identification, manual ISBN lookup, missing price, unknown code, custom due date, double Confirm Issue, rendered PDF decoded by ZXing, simulated camera QR return and duplicate frame, final stock.');
}finally{rmSync(dir,{recursive:true,force:true})}
