import {receiptPDF} from './receipt-pdf.mjs';
import { qrSvg, renderSlip } from '../supabase/functions/_shared/slip.mjs';
export const $ = q => document.querySelector(q),
  esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
export const date = v => v ? new Date(v).toLocaleString('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short'
}) : '—';
export const image = (v, cls = 'avatar') => /^https:\/\//i.test(v || '') ? '<img class="' + cls + '" alt="" src="' + esc(v) + '">' : '';
export function toast(msg) {
  $('#toast').textContent = msg;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('#toast').textContent = '', 4000);
}
export function modal(title, body) {
  const d = $('#modal');
  d.innerHTML = '<h2>' + esc(title) + '</h2>' + body + '<div class="actions"><button id="close">Close</button></div>';
  if (!d.open) d.showModal();
  $('#close').onclick = () => d.close();
}
export const table = (headers, rows) => '<div class="scroll"><table><thead><tr>' + headers.map(x => '<th>' + esc(x) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(x => '<td>' + esc(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' + (!rows.length ? '<p>No matching records.</p>' : '');
export const field = (name, value = '', type = 'text', required = true, label = name) => '<label>' + esc(label) + '<input name="' + esc(name) + '" type="' + type + '" ' + (['fine', 'price'].includes(name) ? 'step="0.01" min="0" ' : '') + (required ? 'required' : '') + ' value="' + esc(value) + '"></label>';
export const select = (name, options, value, label = name) => '<label>' + esc(label) + '<select name="' + name + '">' + options.map(x => '<option ' + (x === value ? 'selected' : '') + '>' + esc(x) + '</option>').join('') + '</select></label>';
export const values = f => Object.fromEntries(new FormData(f));
export const button = (id, label, primary = false) => '<button id="' + id + '" class="' + (primary ? 'primary' : '') + '">' + esc(label) + '</button>';
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], {
      type
    })),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export function csv(rows) {
  return rows.map(r => r.map(v => '"' + String(v ?? '').replace(/^[=+@\-\t\r]/, x => "'" + x).replaceAll('"', '""') + '"').join(',')).join('\r\n');
}
export function parseCSV(text) {
  const rows = [],
    r = [];
  let cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === ',') {
      r.push(cell);
      cell = '';
    } else if (!quoted && c === '\n') {
      r.push(cell.replace(/\r$/, ''));
      rows.push(r.splice(0));
      cell = '';
    } else cell += c;
  }
  if (quoted) throw Error('Unclosed CSV quote');
  r.push(cell.replace(/\r$/, ''));
  if (r.some(Boolean)) rows.push(r);
  return rows;
}
export function barcode(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (window.JsBarcode) {
    window.JsBarcode(svg, id, {
      format: 'CODE128',
      height: 48,
      width: 2,
      displayValue: false,
      margin: 12
    });
    return svg.outerHTML;
  }
  const nums = [104, ...Array.from(id, c => c.charCodeAt(0) - 32)];
  if (nums.slice(1).some(n => n < 0 || n > 94)) throw Error('Use printable ASCII for barcodes');
  const sum = nums.reduce((v, n, i) => v + n * (i || 1), 0);
  nums.push(sum % 103, 106);
  let x = 10,
    bars = '';
  for (const n of nums) {
    [...window.CODE128[n]].forEach((v, i) => {
      if (i % 2 === 0) bars += '<rect x="' + x + '" y="2" width="' + v + '" height="46"/>';
      x += +v;
    });
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (x + 10) + ' 50"><rect width="100%" height="100%" fill="white"/>' + bars + '</svg>';
}
export function labels(ids, title) {
  modal(title, '<div class="labelgrid">' + ids.map(id => '<div class="labelbox">' + barcode(id) + '<div>' + esc(id) + '</div><button data-svg="' + esc(id) + '">Download SVG</button></div>').join('') + '</div><div class="actions">' + button('print', 'Print A4 / Save PDF') + '</div>');
  $('#print').onclick = () => print();
  document.querySelectorAll('[data-svg]').forEach(b => b.onclick = () => download(b.dataset.svg + '.svg', barcode(b.dataset.svg), 'image/svg+xml'));
}
export function receipt(r) {
  const pdf=renderSlip(r).catch(()=>receiptPDF(r));
  modal('Library receipt', image(r.logo) + '<span class="eyebrow">' + esc(r.college) + '</span><h2>' + esc(r.type === 'issue' ? 'Books issued' : 'Book returned successfully') + '</h2><p>' + esc(r.name) + ' · ' + esc(r.student) + ' · ' + esc(r.email) + '</p><small>' + esc(date(r.time)) + ' · ' + esc(r.id) + '</small>' + table(['Title', 'Copy', 'Issued', 'Due', 'Returned', 'Fine'], r.lines.map(l => [l.name, l.copy, l.issued, l.due, l.returned || '—', l.fine])) + '<p>' + r.lines.length + ' copies · ' + esc(r.contact) + '</p>' + (r.token ? '<figure>'+qrSvg(r.token)+'<figcaption>Scan to return</figcaption></figure>' : '') + (r.remaining ? '<h3>Still due · '+r.remaining.length+'</h3>'+table(['Title','Copy','Return by'],r.remaining.map(l=>[l.name,l.copy,l.due])) : '') + button('print', 'Print receipt') + button('pdf', 'Download PDF'));
  $('#print').onclick = () => print();
  $('#pdf').onclick = async () => download('Receipt-' + r.id + '.pdf', await pdf, 'application/pdf');
}
