import {modules} from '../supabase/functions/_shared/slip.mjs';
// Embed high-resolution canvas pages so the browser's Unicode fonts also work in PDF.
export function receiptPDF(r) {
  const chunks = [],
    encoder = new TextEncoder(),
    offsets = [0];
  let size = 0;
  function push(data) {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    chunks.push(bytes);
    size += bytes.length;
  }
  function obj(id, body) {
    offsets[id] = size;
    push(id + ' 0 obj\n');
    body();
    push('\nendobj\n');
  }
  const pages = [];
  let c, ctx, y;
  function page() {
    c = document.createElement('canvas');
    c.width = 1240;
    c.height = 1754;
    ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#132a3c';
    ctx.fillRect(0, 0, c.width, 190);
    ctx.fillStyle = '#a4dbc5';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(r.college, 72, 68, 1090);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px serif';
    ctx.fillText(r.type === 'issue' ? 'Book issue receipt' : 'Book return receipt', 72, 147);
    y = 255;
  }
  function save() {
    ctx.fillStyle = '#536779';
    ctx.font = '22px sans-serif';
    ctx.fillText(r.contact, 72, 1680, 850);
    ctx.fillText(String(pages.length + 1), 1120, 1680);
    pages.push(Uint8Array.from(atob(c.toDataURL('image/jpeg', .91).split(',')[1]), x => x.charCodeAt(0)));
  }
  function line(v, bold = false) {
    if (y > 1570) {
      save();
      page();
    }
    ctx.fillStyle = bold ? '#115d4a' : '#263c4b';
    ctx.font = (bold ? 'bold ' : '') + '27px sans-serif';
    ctx.fillText(String(v), 72, y, 1090);
    y += 47;
  }
  page();
  if(r.token){
    const matrix=modules(r.token);
    ctx.fillStyle='#000';
    matrix.forEach((row,iy)=>row.forEach((dark,ix)=>{if(dark)ctx.fillRect(78+ix*6,y+iy*6,6,6)}));
    y+=matrix.length*6+46;line('Scan to return',true);
  }
  line(r.name + ' · ' + r.student, true);
  line(r.email);
  line(new Date(r.time).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata'
  }) + ' IST');
  line('Receipt ' + r.id);
  line(r.lines.length + ' physical copies', true);
  y += 18;
  for (const a of r.lines) {
    if (y > 1360) {
      save();
      page();
    }
    line(a.name, true);
    line(a.copy + ' · ' + a.condition);
    line('Issue ' + a.issued + '     Due ' + a.due);
    if (a.returned) line('Returned ' + a.returned + '     Fine ₹' + a.fine);
    y += 18;
  }
  if(r.remaining){line('Still due: '+r.remaining.length,true);for(const l of r.remaining)line(l.name+' · '+l.copy+' · '+l.due)}
  save();
  push('%PDF-1.4\n');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push('<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ') + '] >>'));
  pages.forEach((jpeg, i) => {
    const id = 3 + i * 3,
      draw = 'q 595 0 0 842 0 0 cm /PageImage Do Q';
    obj(id, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage ' + (id + 1) + ' 0 R >> >> /Contents ' + (id + 2) + ' 0 R >>'));
    obj(id + 1, () => {
      push('<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n');
      push(jpeg);
      push('\nendstream');
    });
    obj(id + 2, () => push('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream'));
  });
  const start = size;
  push('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  offsets.slice(1).forEach(n => push(String(n).padStart(10, '0') + ' 00000 n \n'));
  push('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF');
  return new Blob(chunks, {
    type: 'application/pdf'
  });
}
