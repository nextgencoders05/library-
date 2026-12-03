import { $, esc as h, field, select, table, date, button as btn, modal, values, receipt, labels, image, toast } from './ui.mjs';
import { day, diff, shift, row, openLoans, activeVisit, cond, demand } from './domain.mjs';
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
  let mode = 'checkin',
    student = '',
    carried = [],
    blocked = false;
  $('#work').innerHTML = '<div class="actions">' + btn('in', 'Check-in', true) + btn('out', 'Check-out') + '</div>' + scanner('Scan student ID') + '<div class="panel" id="detail">Select a student to view attendance.</div><small>Use designated bag storage where approved by the college.</small>';
  function set(m) {
    mode = m;
    student = '';
    carried = [];
    blocked = false;
    $('#scan h2').textContent = 'Scan student ID · ' + (m === 'checkin' ? 'Check-in' : 'Check-out');
    $('#detail').textContent = 'Ready for student ID';
    $('#in').classList.toggle('primary', m === 'checkin');
    $('#out').classList.toggle('primary', m === 'checkout');
  }
  $('#in').onclick = () => set('checkin');
  $('#out').onclick = () => set('checkout');
  bindScan(async code => {
    let s = await read();
    if (student && mode === 'checkout') {
      if (!openLoans(s, student).some(l => l.copy === code)) {
        blocked = true;
        $('#warning').textContent = 'Unauthorized book · ' + code + ' · Remove it before checkout';
        throw Error('Unauthorized book');
      }
      if (!carried.includes(code)) carried.push(code);
      $('#checked').textContent = carried.join(', ');
      return;
    }
    const a = row(s, 'students', code);
    if (mode === 'checkin') {
      await change('checkin', {
        student: code
      });
      s = await read();
      $('#detail').innerHTML = profile(s, a);
      toast('Checked in');
      return;
    }
    demand(activeVisit(s, code), 'No active visit');
    student = code;
    $('#scan h2').textContent = 'Scan each carried copy';
    $('#detail').innerHTML = profile(s, a) + '<p id="checked"></p><p class="danger" id="warning"></p><div class="actions">' + btn('clear', 'Restart verification') + btn('confirm', 'Books verified · Confirm exit', true) + '</div>';
    $('#clear').onclick = () => set('checkout');
    $('#confirm').onclick = async () => {
      demand(!blocked, 'Restart verification after removing the unauthorized copy');
      const v = activeVisit(s, student);
      await change('checkout', {
        student,
        carried,
        verified: true
      });
      set('checkout');
      $('#detail').textContent = a.name + ' checked out · ' + Math.max(0, Math.round((Date.now() - Date.parse(v.entry)) / 60000)) + ' minutes inside';
    };
  });
}
export function circulation() {
  let student = '',
    action = '',
    basket = [],
    conditions = {},
    target = 1;
  $('#work').innerHTML = scanner('Scan student ID') + '<div id="detail"></div>';
  async function show() {
    const s = await read(),
      a = row(s, 'students', student),
      history = s.borrowing_items.filter(l => l.student === student);
    $('#detail').innerHTML = '<section class="panel">' + profile(s, a) + '<div class="actions">' + btn('issue', 'Issue Book', true) + btn('return', 'Return Book') + btn('next', 'Next student') + '</div><div id="basket"></div><details><summary>Borrowing history</summary>' + table(['Book', 'Copy', 'Issued', 'Due', 'Returned'], history.map(l => [bookOf(s, l.copy).name, l.copy, l.issued, l.due, l.returned || 'Pending'])) + '</details></section>';
    for (const act of ['issue', 'return']) $('#' + act).onclick = () => {
      action = act;
      basket = [];
      conditions = {};
      target = 1;
      $('#scan h2').textContent = 'Scan physical copy · ' + act;
      paint(s);
    };
    $('#next').onclick = clear;
    const receipts = s.receipts.filter(r => r.student === student).reverse();
    if (receipts.length) {
      const area = $('#detail details');
      area.insertAdjacentHTML('beforeend', select('receiptId', receipts.map(r => r.id), null, 'Receipt number') + btn('readReceipt', 'View receipt'));
      $('#readReceipt').onclick = () => receipt(receipts.find(r => r.id === $('[name=receiptId]').value));
    }
    if (action) paint(s);
  }
  function clear() {
    action = '';
    student = '';
    basket = [];
    $('#detail').innerHTML = '';
    $('#scan h2').textContent = 'Scan student ID';
  }
  function paint(s) {
    $('#basket').innerHTML = '<h3>' + h(action === 'issue' ? 'Issue basket' : 'Return basket') + '</h3>' + field('quantity', target, 'number', true, 'Copies in this transaction') + table(['Title', 'Copy', 'Author', 'Publisher', 'ISBN / UPC', 'Category', 'Total', 'Issued', 'Available', 'Condition'], basket.map(c => {
      const b = bookOf(s, c),
        copies = s.book_copies.filter(x => x.book === b.id),
        loans = openLoans(s);
      return [b.name, c, b.author, b.publisher, b.id, b.category, copies.length, copies.filter(x => loans.some(l => l.copy === x.id)).length, copies.filter(x => x.condition === 'Good' && !loans.some(l => l.copy === x.id)).length, conditions[c] || 'Good'];
    })) + basket.map(c => image(bookOf(s, c).cover) + (action === 'return' ? select(c, cond, conditions[c] || 'Good', c + ' condition') : '')).join('') + '<div class="actions">' + btn('preview', 'Preview transaction') + btn('empty', 'Clear basket') + '</div>';
    const q = $('[name=quantity]');
    q.min = 1;
    q.onchange = () => target = Number(q.value);
    $('#basket').querySelectorAll('select').forEach(e => e.onchange = () => conditions[e.name] = e.value);
    $('#empty').onclick = () => {
      basket = [];
      paint(s);
    };
    $('#preview').onclick = () => {
      demand(basket.length && basket.length === target, 'Scan the selected number of unique copies');
      if (action === 'issue') demand(row(s, 'students', student).active && openLoans(s, student).length + basket.length <= s.settings.limit, 'Inactive account or borrowing limit exceeded');
      modal('Confirm ' + action, '<p>' + h(aName(s)) + ' · ' + basket.length + ' copies · ' + day() + '</p>' + table(['Book', 'Copy', 'Due', 'Condition'], basket.map(c => [bookOf(s, c).name, c, action === 'issue' ? shift(day(), s.settings.days) : openLoans(s, student).find(x => x.copy === c)?.due, conditions[c] || 'Good'])) + btn('commit', 'Confirm ' + action, true));
      const requestId = crypto.randomUUID();
      $('#commit').onclick = async e => {
        e.target.disabled = true;
        try {
          const id = await change(action, {
            student,
            copies: basket,
            conditions,
            requestId
          });
          clear();
          async function openSavedReceipt() {
            const latest = await read();
            receipt(row(latest, 'receipts', id));
          }
          try {
            await openSavedReceipt();
          } catch {
            modal('Transaction recorded', '<p>Receipt ' + h(id) + ' was saved. Reconnect to retrieve it.</p>' + btn('retryReceipt', 'Retrieve receipt'));
            $('#retryReceipt').onclick = openSavedReceipt;
          }
        } finally {
          if ($('#commit')) $('#commit').disabled = false;
        }
      };
    };
  }
  const aName = s => row(s, 'students', student).name;
  bindScan(async c => {
    const s = await read();
    if (!action) {
      row(s, 'students', c);
      student = c;
      await show();
      return;
    }
    if (s.books.some(b => b.id === c)) {
      const b = row(s, 'books', c);
      const copies = s.book_copies.filter(x => x.book === b.id),
        issued = new Set(openLoans(s).map(l => l.copy));
      $('#editionPreview')?.remove();
      $('#basket').insertAdjacentHTML('afterbegin', '<div id="editionPreview" class="panel">' + image(b.cover) + '<h3>' + h(b.name) + '</h3><p>' + h([b.author, b.publisher, b.category, b.id].join(' · ')) + '</p>' + table(['Total', 'Issued', 'Available', 'Issue date', 'Due date'], [[copies.length, copies.filter(x => issued.has(x.id)).length, copies.filter(x => x.condition === 'Good' && !issued.has(x.id)).length, day(), shift(day(), s.settings.days)]]) + '</div>');
      toast(b.name + ' · Scan the unique copy label');
      return;
    }
    row(s, 'book_copies', c);
    demand(!basket.includes(c), 'Copy already in basket');
    demand(action === 'return' ? openLoans(s, student).some(l => l.copy === c) : row(s, 'book_copies', c).condition === 'Good' && !openLoans(s).some(l => l.copy === c), 'Copy unavailable for this action');
    basket.push(c);
    paint(s);
  });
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
