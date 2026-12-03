import { $, esc as h, field, select, table, date, button as btn, modal, values, receipt, labels, image, toast } from './ui.mjs';
import { day, diff, shift, row, editionStock, returnGroup, openLoans, activeVisit, cond, demand } from './domain.mjs';
import { scanner, bindScan } from './scanner.mjs';
import { read, change } from './store.mjs';
const bookOf = (s, c) => row(s, 'books', row(s, 'book_copies', c).book);
function profile(s, a) {
  const v = activeVisit(s, a.id),
    history = s.borrowing_items.filter(l => l.student === a.id),
    pending = openLoans(s, a.id),
    visits = s.attendance.filter(x => x.student === a.id),
    todayEntry = visits.filter(x => day(x.entry) === day()).at(-1);
  return '<div class="row">' + (image(a.photo) || '<span class="icon">' + h(a.name[0]) + '</span>') + '<div><h2>' + h(a.name) + '</h2><small>' + h([a.id, a.department, 'Year ' + a.year, a.section, a.email].filter(Boolean).join(' · ')) + '</small></div></div><p>' + h(v ? 'Currently inside' : 'Outside') + ' · Today’s entry ' + h(date(todayEntry?.entry)) + ' · ' + visits.length + ' visits</p>' + (a.email ? '<p>' + history.length + ' borrowed · ' + history.filter(x => x.returned).length + ' returned · ' + pending.length + ' pending · ' + pending.filter(x => x.due < day()).length + ' overdue · ' + Math.max(0, s.settings.limit - pending.length) + ' remaining</p>' : '') + (pending.length ? table(['Authorized book', 'Copy', ...(a.email ? ['Due', 'Days'] : [])], pending.map(l => [bookOf(s, l.copy).name, l.copy, ...(a.email ? [l.due, Math.abs(diff(l.due, day())) + (l.due < day() ? ' overdue' : ' remaining')] : [])])) : '<span class="pill">No Pending Books</span>');
}
export function attendance() {
  $('#work').innerHTML = scanner('Student attendance', true) +
    '<section class="panel" id="detail" aria-live="polite">Ready for a student ID.</section>';
  const panel = $('#detail');
  bindScan(async code => {
    // Retain the scan ID across transport failures and page reloads.
    const key = 'attendance.pending.' + (window.LIBRARY_CONFIG.url || 'demo') + '.' + code;
    const requestId = sessionStorage.getItem(key) || crypto.randomUUID();
    sessionStorage.setItem(key, requestId);
    const visit = await change('attendanceScan', { student: code, requestId });
    sessionStorage.removeItem(key);
    const seconds = Math.max(0, Math.floor((Date.parse(visit.exit) - Date.parse(visit.entry)) / 1000));
    panel.innerHTML = '<h2>' + h(visit.name) + '</h2><p>' + h(visit.student) +
      '</p><strong>' + (visit.exit ? 'Checked out' : 'Checked in') +
      '</strong><p>Entry · ' + h(date(visit.entry)) + '</p>' +
      (visit.exit ? '<p>Exit · ' + h(date(visit.exit)) + '</p><p>Visit duration · ' +
        Math.floor(seconds / 60) + ' min ' + seconds % 60 + ' sec</p>' : '');
  }, { presentation: true });
}
export function circulation() {
  let student='', action='', busy=false;
  const root=$('#work');
  root.innerHTML=scanner('Scan student ID')+'<div id="detail"></div>';
  const stage=$('#detail'), title=$('#scan h2'), input=$('#manual').elements.code;
  function mode(next){
    action=next;
    const label={issue:'Scan Book UPC / ISBN',return:'Scan return QR'}[next]||'Scan student ID';
    title.textContent=label;
    $('#start').textContent='Open Camera';
    input.placeholder=next==='issue'?'Enter UPC / ISBN':next==='return'?'Enter return QR token':'Enter register number';
    input.setAttribute('aria-label',input.placeholder);
    if($('#basket'))$('#basket').innerHTML=next==='return'?select('singleCondition',cond,'Good','Single-copy return condition'):'';
    input.focus();
  }
  function clear(){student='';stage.innerHTML='';mode('')}
  function show(s){
    const a=row(s,'students',student), loans=s.borrowing_items.filter(l=>l.student===student);
    stage.innerHTML='<section class="panel">'+profile(s,a)+'<div class="actions">'+btn('issue','Issue Book',true)+btn('return','Return Book')+btn('next','Next student')+'</div><div id="basket"></div><details><summary>Borrowing history</summary>'+table(['Title','Copy','Issued','Return by','Returned'],loans.map(l=>[bookOf(s,l.copy).name,l.copy,l.issued,l.due,l.returned||'Pending']))+'</details></section>';
    $('#issue').onclick=()=>{if(!busy)mode('issue')};
    $('#return').onclick=()=>{if(!busy){mode('return');if(!$('#camera').srcObject)$('#start').click()}};
    $('#next').onclick=()=>{if(!busy)clear()};
    const prior=s.receipts.filter(r=>r.student===student).reverse();
    if(prior.length){
      stage.querySelector('details').insertAdjacentHTML('beforeend',select('receiptId',prior.map(r=>r.id),null,'Receipt number')+btn('readReceipt','View receipt'));
      $('#readReceipt').onclick=()=>receipt(prior.find(r=>r.id===$('[name=receiptId]').value));
    }
  }
  async function save(type,p,requestId){
    if(busy)return;
    busy=true;
    const pending='circ.pending.'+(window.LIBRARY_CONFIG.url||'demo')+JSON.stringify([student,type,p]);
    try{
      requestId=sessionStorage.getItem(pending)||requestId;
      sessionStorage.setItem(pending,requestId);
      const id=await change(type,{student,...p,requestId});
      sessionStorage.removeItem(pending);
      clear();
      try{receipt(row(await read(),'receipts',id))}
      catch{modal('Transaction recorded','<p>Receipt '+h(id)+' was saved.</p>'+btn('loadSaved','Retrieve receipt'));
        $('#loadSaved').onclick=async()=>receipt(row(await read(),'receipts',id))}

    }finally{busy=false}
  }
  function issueForm(s,b){
    const stock=editionStock(s,b.id);
    const max=Math.min(stock.available.length,s.settings.limit-openLoans(s,student).length);
    const price=b.price==null||String(b.price).trim()===''?'Price not recorded':'₹'+b.price;
    $('#basket').innerHTML='<h3>'+h(b.name)+'</h3>'+(image(b.cover)||'<p>Cover not recorded</p>')+
      table(['Author','Publisher','Edition','Category','UPC / ISBN','Price per copy','Total','Issued','Available'],[[b.author,b.publisher,b.edition,b.category,b.id,price,stock.total,stock.issued,stock.available.length]])+
      (max>0?'<form id="issueForm"><label>Quantity<input name="quantity" type="number" value="1" min="1" max="'+max+'" required></label>'+field('due',shift(day(),s.settings.days),'date',true,'Return by')+'<button class="primary">Confirm Issue</button></form>':'<p>No copies available within the borrowing limit.</p>');
    if(max<=0)return;
    const f=$('#issueForm'); f.elements.due.min=day();
    const requestId=crypto.randomUUID();
    f.onsubmit=async e=>{e.preventDefault();await save('issue',{edition:b.id,quantity:+f.elements.quantity.value,due:f.elements.due.value},requestId)};
  }
  function returns(s,token,condition){
    const {receipt:r,outstanding}=returnGroup(s,student,token);
    const requestId=crypto.randomUUID();
    if(r.lines.length===1)return save('return',{token,copies:[outstanding[0].copy],conditions:{[outstanding[0].copy]:condition}},requestId);
    $('#basket').innerHTML='<h3>Outstanding copies</h3><form id="returnForm">'+outstanding.map(l=>'<label><span><input type="checkbox" value="'+h(l.copy)+'"> '+h(bookOf(s,l.copy).name)+' · '+h(l.copy)+'</span></label>'+select(l.copy,cond,'Good','Condition')).join('')+'<div class="actions">'+btn('selected','Return selected',true)+btn('all','Return all')+'</div></form>';
    const f=$('#returnForm');
    f.onsubmit=async e=>{
      e.preventDefault();
      const copies=Array.from(f.querySelectorAll('input')).filter(x=>x.checked||e.submitter?.id==='all').map(x=>x.value);
      demand(copies.length,'Select at least one returned copy');
      await save('return',{token,copies,conditions:Object.fromEntries(copies.map(c=>[c,f.elements.namedItem(c).value]))},requestId);
    };
  }
  mode('');
  bindScan(async code=>{
    if(busy)return;
    const s=await read();
    if(!action){row(s,'students',code);student=code;show(s);return}
    if(action==='issue'){
      $('#basket').innerHTML='';
      const b=s.books.find(b=>b.id===code);demand(b,'Book not found');issueForm(s,b);return;
    }
    // Existing pre-QR loans can still be returned by their physical copy label.
    const legacy=openLoans(s,student).find(l=>l.copy===code&&!s.receipts.find(r=>r.id===l.transaction)?.token);
    if(legacy){await save('return',{copies:[legacy.copy]},crypto.randomUUID());return}
    const condition=$('[name=singleCondition]')?.value||'Good';
    $('#basket').innerHTML=select('singleCondition',cond,condition,'Single-copy return condition');
    await returns(s,code,condition);
  },{presentation:true});
}
export function inventory() {
  const area = $('#work');
  area.innerHTML = scanner('Scan publisher ISBN or UPC') + '<div class="actions">' + btn('new', 'Register without publisher barcode') + '</div><div id="entry"></div><section class="panel"><h2>Copy labels & condition</h2><form id="searchCopy">' + field('q', '', 'text', true, 'Copy ID, title or ISBN') + '<button>Find copies</button></form><div id="matches"></div></section>';
  async function form(code) {
    const s = await read(),
      b = s.books.find(x => x.id === code);
    $('#entry').innerHTML = '<form class="panel" id="stock"><h2>' + h(b ? b.name : 'Register new edition') + '</h2><p>' + h(code || 'Library-assigned edition ID') + '</p><div class="fields">' + (b ? '' : [['name', 'Book name'], ['author', 'Author'], ['publisher', 'Publisher'], ['edition', 'Edition'], ['language', 'Language'], ['category', 'Category'], ['shelf', 'Shelf'], ['rack', 'Rack'], ['cover', 'Cover URL'], ['price', 'Price'], ['supplier', 'Supplier'], ['description', 'Description']].map(([k, l], i) => field(k, '', k === 'price' ? 'number' : 'text', i < 8, l)).join('')) + field('purchase', day(), 'date', true, 'Purchase date') + field('qty', 1, 'number', true, 'Purchased quantity') + '</div><button class="primary">Add stock & generate labels</button></form>';
    if (b) {
      const stock = $('#stock');
      stock.insertAdjacentHTML('afterend', '<section class="panel"><h3>Edition details</h3>' + image(b.cover) + table(['Author', 'Publisher', 'Category', 'Shelf', 'Rack'], [[b.author, b.publisher, b.category, b.shelf, b.rack]]) + btn('editEdition', 'Edit edition') + '</section>');
      $('#editEdition').onclick = () => {
        const keys = ['name', 'author', 'publisher', 'category', 'edition', 'language', 'shelf', 'rack', 'cover', 'price', 'supplier', 'description'];
        modal('Edit edition', '<form id="editionForm"><div class="fields">' + keys.map((k, i) => field(k, b[k] || '', 'text', i < 8, k)).join('') + '</div><button>Save edition</button></form>');
        $('#editionForm').onsubmit = async e => {
          e.preventDefault();
          await change('edition', {
            ...values(e.target),
            id: b.id
          });
          $('#modal').close();
          await form(code);
          toast('Edition updated');
        };
      };
    }
    const requestId = crypto.randomUUID();
    $('#stock').onsubmit = async e => {
      e.preventDefault();
      const button = e.target.querySelector('button');
      button.disabled = true;
      try {
        const ids = await change('stock', {
          ...values(e.target),
          isbn: code,
          requestId
        });
        $('#entry').innerHTML = '';
        labels(ids, 'New copy labels');
      } finally {
        button.disabled = false;
      }
    };
  }
  bindScan(form);
  $('#new').onclick = () => form('');
  $('#searchCopy').onsubmit = async e => {
    e.preventDefault();
    const s = await read(),
      q = values(e.target).q.toLowerCase(),
      copies = s.book_copies.filter(c => [c.id, c.book, bookOf(s, c.id).name].join(' ').toLowerCase().includes(q));
    $('#matches').innerHTML = table(['Copy', 'Title', 'Condition'], copies.map(c => [c.id, bookOf(s, c.id).name, c.condition])) + (copies.length ? btn('labels', 'Print matching labels') + '<form id="repair">' + select('copy', copies.map(c => c.id)) + select('condition', cond) + '<button>Update condition</button></form>' : '');
    if (copies.length) {
      $('#labels').onclick = () => labels(copies.map(c => c.id), 'Copy labels');
      $('#repair').onsubmit = async ev => {
        ev.preventDefault();
        await change('condition', values(ev.target));
        toast('Condition saved');
        $('#searchCopy').requestSubmit();
      };
    }
  };
}
