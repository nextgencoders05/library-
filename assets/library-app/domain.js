export const tables = ['students', 'books', 'book_copies', 'stock_entries', 'attendance', 'borrowing_transactions', 'borrowing_items', 'receipts', 'notifications', 'audit_logs', 'staff_profiles'];
export const defaults = {
  college: 'Meridian College',
  logo: '',
  contact: 'library@meridian.example',
  hours: '08:30 – 17:00',
  limit: 5,
  days: 14,
  before: 2,
  frequency: 7,
  fine: 0
};
export const roles = ['security', 'librarian', 'inventory', 'admin'];
export const cond = ['Good', 'Damaged', 'Lost', 'Under Maintenance'];
export const blank = () => Object.assign(Object.fromEntries(tables.map(t => [t, []])), {
  settings: {
    ...defaults
  }
});
export const day = (date = new Date()) => new Date(+new Date(date) + 19800000).toISOString().slice(0, 10);
export const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + 86400000 * n).toISOString().slice(0, 10);
export const diff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
export const demand = (ok, msg) => {
  if (!ok) throw Error(msg);
};
export const row = (s, t, id) => {
  const r = s[t].find(x => x.id === id);
  demand(r, 'Unknown ' + t.replaceAll('_', ' ') + ' ID');
  return r;
};
export const openLoans = (s, id) => s.borrowing_items.filter(x => !x.returned && (!id || x.student === id));
export const activeVisit = (s, id) => s.attendance.find(x => x.student === id && !x.exit);
const required = (x, fields) => fields.forEach(k => demand(typeof x[k] === 'string' && x[k].trim() && x[k].length <= 4000, 'Enter ' + k));
const integer = (v, min, max) => demand(Number.isInteger(+v) && +v >= min && +v <= max, 'Value must be a whole number between ' + min + ' and ' + max);
export function editionStock(s, edition) {
  const copies = s.book_copies.filter(c => c.book === edition);
  const issued = new Set(openLoans(s).map(l => l.copy));
  return {total: copies.length, issued: copies.filter(c => issued.has(c.id)).length,
    available: copies.filter(c => c.condition === 'Good' && !issued.has(c.id))};
}
export function returnGroup(s, student, token) {
  const receipt = s.receipts.find(r => r.type === 'issue' && token && r.token === token);
  demand(receipt, 'Invalid return QR');
  demand(receipt.student === student, 'This QR belongs to another student');
  const outstanding = openLoans(s, student).filter(l => l.transaction === receipt.id);
  demand(outstanding.length, 'All copies from this receipt have already been returned');
  return {receipt, outstanding};
}
const allowed = {
  edition: ["inventory", "librarian"],
  attendanceScan: ['security'],
  checkin: ['security'],
  checkout: ['security'],
  issue: ['librarian'],
  return: ['librarian'],
  stock: ['inventory', 'librarian'],
  condition: ['inventory', 'librarian']
};
export function apply(s, role, act, p = {}, now = new Date().toISOString(), actor = role) {
  demand(role === 'admin' || allowed[act]?.includes(role), 'Permission denied');
  const requestId = p.requestId;
  const circulationRequest = act === 'issue' && p.edition
    ? JSON.stringify([p.student, p.edition, Number(p.quantity), p.due || null])
    : act === 'return' && 'token' in p
      ? JSON.stringify([p.student, p.token, (p.copies || []).map(c => [c,p.conditions?.[c] || 'Good']).sort()])
      : null;
  if (requestId) {
    demand(typeof requestId === 'string' && requestId.length <= 80, 'Invalid request ID');
    const prior = s.audit_logs.find(x => x.requestId === requestId && x.actor === actor);
    if (prior) {
      demand(prior.action === act, 'Request ID conflict');
      if (act === 'attendanceScan') demand(prior.result.student === p.student, 'Scan ID belongs to another student');
      if (prior.circulationRequest || circulationRequest) demand(prior.circulationRequest === circulationRequest,'Request ID conflict');
      return prior.result;
    }
  }
  const id = crypto.randomUUID(),
    today = day(now);
  let result = id;
  const add = (t, obj) => s[t].push(obj);
  const log = label => add('audit_logs', {
    id,
    actor,
    action: label,
    time: now,
    ...(requestId ? {
      requestId,
      ...(circulationRequest ? {circulationRequest} : {}),
      result
    } : {})
  });
  if (act === 'students') {
    demand(Array.isArray(p.rows) && p.rows.length > 0, 'Supply student rows');
    for (const a of p.rows) {
      required(a, ['id', 'name', 'department', 'year', 'section', 'email']);
      demand(/^[!-~]+$/.test(a.id) && /^\S+@\S+\.\S+$/.test(a.email), 'Invalid register number or email');
      const prev = s.students.find(x => x.id === a.id);
      demand(!prev || p.edit, 'Register number already exists');
      const data = Object.fromEntries(['id', 'name', 'department', 'year', 'section', 'email', 'photo'].map(k => [k, String(a[k] || '')]));
      data.active = a.active !== false;
      prev ? Object.assign(prev, data) : add('students', data);
    }
  } else if (act === 'staff') {
    demand(roles.includes(p.role) && p.id, 'Invalid staff profile');
    const old = s.staff_profiles.find(x => x.id === p.id);
    demand(actor !== p.id || p.role === 'admin' && p.active, 'Keep your own admin access');
    const data = {
      id: p.id,
      role: p.role,
      active: !!p.active
    };
    old ? Object.assign(old, data) : add('staff_profiles', data);
  } else if (act === 'settings') {
    const v = p;
    required(v, ['college', 'contact', 'hours']);
    for (const k of ['limit', 'days', 'frequency', 'before']) integer(v[k], k === 'before' ? 0 : 1, 365);
    demand(Number.isFinite(+v.fine) && +v.fine >= 0, 'Invalid fine');
    for (const k of Object.keys(defaults)) s.settings[k] = typeof defaults[k] === 'number' ? +v[k] : String(v[k] || '');
  } else if (act === 'edition') {
    const b = row(s, 'books', p.id);
    const keys = ['name', 'author', 'publisher', 'category', 'edition', 'language', 'shelf', 'rack', 'cover', 'price', 'supplier', 'description'];
    required(p, keys.slice(0, 8));
    for (const k of keys) b[k] = String(p[k] || '');
  } else if (act === 'stock') {
    integer(p.qty, 1, 1000);
    const key = p.isbn?.trim() || 'MAN-' + id;
    let book = s.books.find(x => x.id === key);
    if (!book) {
      required(p, ['name', 'author', 'category', 'publisher', 'shelf', 'rack', 'purchase', 'edition', 'language']);
      book = {
        ...Object.fromEntries(['name', 'author', 'category', 'publisher', 'edition', 'language', 'shelf', 'rack', 'cover', 'supplier', 'price', 'description'].map(k => [k, String(p[k] || '')])),
        id: key
      };
      add('books', book);
    }
    const copies = [];
    for (let i = 0; i < +p.qty; i++) {
      const copy = 'LIB-TML-' + String(s.book_copies.length + 1).padStart(5, '0');
      add('book_copies', {
        id: copy,
        book: key,
        condition: 'Good'
      });
      copies.push(copy);
    }
    add('stock_entries', {
      id,
      book: key,
      copies,
      time: now,
      purchase: p.purchase || today
    });
    result = copies;
  } else if (act === 'condition') {
    const c = row(s, 'book_copies', p.copy);
    demand(cond.includes(p.condition) && !openLoans(s).some(l => l.copy === c.id), 'Return this copy before changing its condition');
    c.condition = p.condition;
  } else if (act === 'attendanceScan') {
    demand(requestId, 'Missing scan ID');
    const student = row(s, 'students', p.student);
    let visit = activeVisit(s, student.id);
    if (visit) {
      visit.exit = now;
    } else {
      demand(student.active, 'Student account is inactive');
      visit = { id, student: student.id, entry: now, exit: null };
      add('attendance', visit);
    }
    result = { student: student.id, name: student.name, entry: visit.entry, exit: visit.exit };
  } else if (act === 'checkin' || act === 'checkout') {
    const a = row(s, 'students', p.student),
      v = activeVisit(s, a.id);
    if (act === 'checkin') {
      demand(a.active && !v, 'Inactive student or already checked in');
      add('attendance', {
        id,
        student: a.id,
        entry: now,
        exit: null
      });
    } else {
      demand(v, 'No active visit');
      demand(p.verified === true, 'Verify carried books first');
      for (const c of p.carried || []) demand(openLoans(s, a.id).some(l => l.copy === c), 'Unauthorized book ' + c);
      v.exit = now;
    }
  } else if (act === 'issue' || act === 'return') {
    const a = row(s, 'students', p.student);
    let ids = p.copies;
    let deadline = shift(today, s.settings.days);
    if (act === 'issue' && p.edition) {
      row(s,'books',p.edition);
      integer(p.quantity,1,s.settings.limit);
      const stock = editionStock(s,p.edition);
      demand(stock.available.length >= +p.quantity,'Insufficient available copies');
      ids = stock.available.map(c => c.id).sort().slice(0,+p.quantity);
      deadline = p.due || deadline;
      demand(/^\d{4}-\d{2}-\d{2}$/.test(deadline) && Number.isFinite(Date.parse(deadline)) &&
        shift(deadline,0) === deadline && deadline >= today,'Choose a valid return date');
    }
    if (act === 'return' && 'token' in p) {
      const {outstanding} = returnGroup(s,a.id,p.token);
      demand(Array.isArray(ids) && ids.every(c => outstanding.some(l => l.copy === c)),
        'One or more selected copies are no longer outstanding on this receipt');
    }
    demand(Array.isArray(ids) && ids.length && new Set(ids).size === ids.length, 'Scan distinct copies');
    const loans = openLoans(s, a.id);
    if (act === 'return' && !p.token) {
      const protectedIssues=new Set(s.receipts.filter(r=>r.qrRequired).map(r=>r.id));
      demand(!loans.some(l=>ids.includes(l.copy)&&protectedIssues.has(l.transaction)),'Scan the original return QR');
    }
    if (act === 'issue') demand(a.active && loans.length + ids.length <= s.settings.limit, 'Inactive account or borrowing limit exceeded');
    const lines = [];
    for (const c of ids) {
      const copy = row(s, 'book_copies', c),
        book = row(s, 'books', copy.book);
      let l = loans.find(x => x.copy === c);
      if (act === 'issue') {
        demand(copy.condition === 'Good' && !openLoans(s).some(x => x.copy === c), 'Copy unavailable');
        l = {
          id: crypto.randomUUID(),
          transaction: id,
          copy: c,
          student: a.id,
          issued: today,
          due: deadline,
          returned: null
        };
        add('borrowing_items', l);
      } else {
        demand(l, 'Copy is not borrowed by this student');
        const status = p.conditions?.[c] || 'Good';
        demand(cond.includes(status), 'Invalid condition');
        copy.condition = status;
        l.returned = today;
        l.returnTransaction = id;
        l.fine = Math.max(0, diff(today, l.due)) * s.settings.fine;
        s.notifications.filter(n => n.loan === l.id && ['queued', 'failed'].includes(n.status)).forEach(n => n.status = 'cancelled');
      }
      lines.push({
        name: book.name,
        copy: c,
        issued: l.issued,
        due: l.due,
        returned: l.returned,
        condition: copy.condition,
        fine: l.fine || 0
      });
    }
    add('borrowing_transactions', {
      id,
      type: act,
      student: a.id,
      time: now
    });
    const receipt = {
      id,
      type: act,
      time: now,
      student: a.id,
      name: a.name,
      email: a.email,
      college: s.settings.college,
      contact: s.settings.contact,
      logo: s.settings.logo,
      ...(act === 'issue' ? {token: 'LIB-R-' + crypto.randomUUID(), qrRequired: Boolean(p.edition)} :
        {remaining: openLoans(s,a.id).map(l => ({copy:l.copy, due:l.due, name:row(s,'books',row(s,'book_copies',l.copy).book).name}))}),
      lines
    };
    add('receipts', receipt);
    add('notifications', {
      id,
      email: a.email,
      subject: act === 'issue' ? 'Book issue receipt' : 'Book return receipt',
      body: [receipt.college, a.name + ' · ' + a.id, 'Receipt ' + id, now, ...lines.map(l => [l.name, l.copy, 'Issued ' + l.issued, 'Due ' + l.due, l.returned ? 'Returned ' + l.returned : '', l.condition, 'Fine ' + l.fine].filter(Boolean).join(' | ')), ids.length + ' copies', receipt.contact].join('\n'),
      status: 'queued',
      time: now,
      attempts: 0
    });
  } else if (act === 'reminders') {
    for (const l of openLoans(s)) {
      const days = diff(today, l.due),
        cfg = s.settings;
      if (!(days === -cfg.before || days === 0 || days === 1 || days > 1 && (days - 1) % cfg.frequency === 0)) continue;
      const key = l.id + '-' + today;
      if (s.notifications.some(n => n.id === key)) continue;
      const a = row(s, 'students', l.student),
        b = row(s, 'books', row(s, 'book_copies', l.copy).book);
      add('notifications', {
        id: key,
        loan: l.id,
        email: a.email,
        subject: days > 0 ? 'Overdue book' : days === 0 ? 'Book due today' : 'Upcoming book return',
        body: cfg.college + ' · ' + a.name + ' · ' + b.name + ' · ' + l.copy + ' · Due ' + l.due + ' · ' + cfg.contact,
        time: now,
        status: 'queued',
        attempts: 0
      });
    }
    return;
  } else throw Error('Unknown operation');
  log(act);
  return result;
}
export function visible(s, role) {
  if (role === 'admin') return s;
  const keys = role === 'security' ? ['students', 'attendance', 'borrowing_items', 'book_copies', 'books'] : role === 'inventory' ? ['books', 'book_copies', 'stock_entries'] : ['students', 'attendance', 'books', 'book_copies', 'stock_entries', 'borrowing_items', 'receipts'];
  const out = blank();
  out.settings = s.settings;
  for (const k of keys) out[k] = s[k];
  if (role === 'security') {
    out.students = out.students.map(({
      email,
      ...a
    }) => a);
    out.borrowing_items = openLoans(s).map(({
      student,
      copy
    }) => ({
      student,
      copy
    }));
    const carried = new Set(out.borrowing_items.map(x => x.copy));
    out.book_copies = out.book_copies.filter(c => carried.has(c.id)).map(({
      id,
      book
    }) => ({
      id,
      book
    }));
    const editions = new Set(out.book_copies.map(c => c.book));
    out.books = out.books.filter(b => editions.has(b.id)).map(({
      id,
      name
    }) => ({
      id,
      name
    }));
  }
  return out;
}
