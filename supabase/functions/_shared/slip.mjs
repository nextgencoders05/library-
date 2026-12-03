// The web desk and email worker render the same immutable receipt snapshot.
import QRCode from './qr/index.mjs';
export function modules(token) {
  const code = new QRCode(4, 0); // Version 4, medium correction, byte mode.
  code.addData(token);
  code.make();
  return code.modules;
}
export function qrSvg(token) {
  const matrix = modules(token), size = matrix.length + 8;
  const path = matrix.flatMap((row,y)=>row.map((dark,x)=>dark?'M'+(x+4)+' '+(y+4)+'h1v1h-1z':'')).join('');
  return '<svg role="img" aria-label="Scan to return" width="176" height="176" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+path+'" fill="black"/></svg>';
}
export function receiptRows(r) {
  return [r.college, r.type==='issue'?'Book issue receipt':'Book returned successfully',
    'Receipt '+r.id, new Date(r.time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST',
    r.name+' | '+r.student, r.email, 'Quantity: '+r.lines.length,
    ...r.lines.flatMap(l=>[l.name+' | '+l.copy,'Issued '+l.issued+' | Return by '+l.due,
      ...(l.returned?['Returned '+l.returned+' | '+l.condition+' | Fine INR '+l.fine]:[])]),
    ...(r.remaining?['Still due: '+r.remaining.length,...r.remaining.map(l=>l.name+' | '+l.copy+' | Due '+l.due)]:[]),
    r.contact];
}
export function slipBytes(r) {
  const pages=[],commands=[];
  let y=790;
  function finish(){pages.push(commands.splice(0).join('\n'));y=790}
  function text(line,size=12){
    // All PDF syntax and offsets stay ASCII. WinAnsi text uses escaped bytes.
    const safe=Array.from(line,c=>{const n=c.codePointAt(0);return n>=32&&n<127?'\\'+n.toString(8).padStart(3,'0'):n>=160&&n<=255?'\\'+n.toString(8):' '}).join('');
    commands.push('BT /F '+size+' Tf 40 '+y+' Td ('+safe+') Tj ET'); y-=size+9;
  }
  if(r.token){
    const matrix=modules(r.token), pitch=3;
    commands.push('0 g');matrix.forEach((row,iy)=>row.forEach((dark,ix)=>{if(dark)commands.push((430+ix*pitch)+' '+(770-iy*pitch)+' '+pitch+' '+pitch+' re f')}));
    commands.push('BT /F 12 Tf 437 657 Td (Scan to return) Tj ET');
  }
  receiptRows(r).forEach((str,i)=>{
    const chars=Array.from(String(str));let offset=0;
    do{if(y<45)finish();const size=i<2?17:11;
      const width=r.token&&!pages.length&&y>=645?350:508;
      const count=Math.floor(width/(size*.75));
      text(chars.slice(offset,offset+count).join(''),size);offset+=count;
    }while(offset<chars.length);
  });finish();
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(4+2*i)+' 0 R').join(' ')+'] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  pages.forEach((page,i)=>objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R >> >> /Contents '+(5+2*i)+' 0 R >>','<< /Length '+page.length+' >>\nstream\n'+page+'\nendstream'));
  let result='%PDF-1.4\n';const offsets=[0];
  objects.forEach((o,i)=>{offsets.push(result.length);result+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
  const xref=result.length;result+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return new TextEncoder().encode(result);
}
export async function attachment(r) {
  const bytes=await renderSlip(r);let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return {filename:'Receipt-'+r.id+'.pdf',content:btoa(raw)};
}

// Use a shaping engine for non-Western names and titles. Loaded only when needed.
let unicodeEngine;
async function loadEngine(){
  if(typeof document==='undefined'){
    const module=await import('npm:pdfmake@0.2.20/build/pdfmake.js');
    return module.default;
  }
  if(globalThis.pdfMake)return globalThis.pdfMake;
  await new Promise((ok,fail)=>{
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/pdfmake@0.2.20/build/pdfmake.min.js';
    script.onload=ok;script.onerror=()=>fail(Error('PDF font engine unavailable'));
    document.head.append(script);
  });
  return globalThis.pdfMake;
}
export async function renderSlip(r){
  const rows=receiptRows(r);
  if(rows.every(x=>/^[\x20-\x7e\xa0-\xff]*$/.test(x)))return slipBytes(r);
  const engine=await (unicodeEngine??=loadEngine().catch(e=>{unicodeEngine=null;throw e}));
  const {default:vfs}=await import('./receipt-fonts.mjs');
  const fonts={};
  for(const [family,file] of Object.entries({Latin:'NotoSans-Regular.ttf',Tamil:'NotoSansTamil-Regular.ttf',Devanagari:'NotoSansDevanagari-Regular.ttf'}))fonts[family]={normal:file};
  const content=rows.map((row,i)=>({
    text:(String(row).match(/[\u0b80-\u0bff]+|[\u0900-\u097f]+|[^\u0b80-\u0bff\u0900-\u097f]+/gu)||[]).map(text=>({
      text,font:/[\u0b80-\u0bff]/u.test(text)?'Tamil':/[\u0900-\u097f]/u.test(text)?'Devanagari':'Latin'
    })),fontSize:i<2?18:11,margin:[0,0,0,6]
  }));
  if(r.token)content.splice(2,0,{svg:qrSvg(r.token),width:130},{text:'Scan to return',margin:[0,0,0,12]});
  return new Promise(resolve=>engine.createPdf({content,defaultStyle:{font:'Latin'}},null,fonts,vfs).getBuffer(resolve));
}
