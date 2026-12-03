import { $, esc as h, field, select, values, table, date, button as btn, modal, labels, receipt, csv, parseCSV, download, toast } from './ui.mjs';
import { day, diff, shift, openLoans, roles, defaults, demand } from './domain.mjs';
import { read, change, live, accounts, credentials, reset } from './store.mjs';
const counts = arr => Object.entries(arr.reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
let chart;
const keys = ['id', 'name', 'department', 'year', 'section', 'email', 'photo', 'active'];
export function studentFile() {
  download('student-template.csv', csv([keys, ['001031', 'Asha Dev', 'Physics', '2', 'A', 'asha@example.invalid', '', 'true']]), 'text/csv');
}
export async function students() {
  const s = await read();
  $('#work').innerHTML = '<div class="actions">' + btn('add', 'Add student', true) + btn('template', 'CSV template') + btn('import', 'Import CSV') + btn('export', 'Export CSV') + btn('labels', 'Print filtered IDs') + '</div><input hidden id="file" type="file" accept=".csv"><div class="panel">' + field('q', '', 'search', false, 'Search name, department or register number') + select('status', ['All', 'Active', 'Inactive']) + '<div id="list"></div></div>';
  let filtered;
  function paint() {
    const q = $('[name=q]').value.toLowerCase(),
      status = $('[name=status]').value;
    filtered = s.students.filter(a => [a.name, a.id, a.department].join(' ').toLowerCase().includes(q) && (status === 'All' || a.active === (status === 'Active')));
    $('#list').innerHTML = table(['Register', 'Student', 'Department', 'Status'], filtered.map(a => [a.id, a.name, a.department, a.active ? 'Active' : 'Inactive'])) + select('student', filtered.map(a => a.id), null, 'Student record') + btn('edit', 'Edit selected') + btn('idlabel', 'Student barcode');
    $('#edit').onclick = () => {
      const a = filtered.find(a => a.id === $('[name=student]').value);
      if (a) form(a);
    };
    $('#idlabel').onclick = () => {
      if (filtered.length) labels([$('[name=student]').value], 'Student ID');
    };
  }
  paint();
  $('[name=q]').oninput = paint;
  $('[name=status]').onchange = paint;
  function form(a = {}) {
    modal(a.id ? 'Edit student' : 'Add student', '<form id="studentForm"><div class="fields">' + keys.slice(0, -1).map((k, i) => field(k, a[k] || '', k === 'email' ? 'email' : 'text', k !== 'photo', ['Register number', 'Name', 'Department', 'Year', 'Section', 'College email', 'Photo URL'][i])).join('') + select('status', ['Active', 'Inactive'], a.active === false ? 'Inactive' : 'Active') + '</div><button class="primary">Save student</button></form>');
    const f = $('#studentForm');
    if (a.id) f.elements.id.readOnly = true;
    f.onsubmit = async e => {
      e.preventDefault();
      const v = values(f);
      await change('students', {
        edit: !!a.id,
        rows: [{
          ...v,
          active: v.status === 'Active'
        }]
      });
      $('#modal').close();
      await students();
      toast('Student saved');
    };
  }
  $('#add').onclick = () => form();
  $('#template').onclick = studentFile;
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    const [header, ...body] = parseCSV((await e.target.files[0].text()).replace(/^\uFEFF/, ''));
    demand(keys.slice(0, 6).every(k => header.includes(k)), 'Use the template column names');
    const rows = body.map(r => {
      const a = Object.fromEntries(header.map((k, i) => [k, r[i] || '']));
      a.active = a.active !== 'false';
      return a;
    });
    await change('students', {
      rows
    });
    await students();
    toast('Imported ' + rows.length + ' students');
  };
  $('#export').onclick = () => download('students.csv', csv([keys, ...filtered.map(a => keys.map(k => a[k]))]), 'text/csv');
  $('#labels').onclick = () => labels(filtered.map(a => a.id), 'Student barcodes');
}
export async function analytics() {
  const s = await read(),
    loans = openLoans(s);
  const stats = {
    'Students': s.students.length,
    'Total visits': s.attendance.length,
    'Currently inside': s.attendance.filter(a => !a.exit).length,
    'Physical copies': s.book_copies.length,
    'Available': s.book_copies.filter(c => c.condition === 'Good').length - loans.length,
    'Issued / pending': loans.length,
    'Overdue': loans.filter(x => x.due < day()).length,
    'Damaged / lost': s.book_copies.filter(x => ['Damaged', 'Lost'].includes(x.condition)).length
  };
  $('#work').innerHTML = '<div class="stats">' + Object.entries(stats).map(([k, v]) => '<div class="stat"><small>' + h(k) + '</small><b>' + v + '</b></div>').join('') + '</div><section class="panel"><div class="row"><h2>Library activity</h2>' + select('range', ['Daily', 'Weekly', 'Monthly'], 'Weekly', 'Period') + '</div><div id="trend"></div></section><div id="breakdown"></div>';
  function paint() {
    const period = $('[name=range]').value,
      n = {
        Daily: 1,
        Weekly: 7,
        Monthly: 30
      }[period],
      dates = Array.from({
        length: n
      }, (_, i) => shift(day(), i - n + 1)),
      visits = s.attendance.filter(x => dates.includes(day(x.entry))),
      items = s.borrowing_items.filter(x => dates.includes(x.issued)),
      values = dates.map(d => visits.filter(x => day(x.entry) === d).length),
      ended = visits.filter(v => v.exit);
    chart?.destroy();
    $('#trend').innerHTML = window.Chart ? '<div class="chart"><canvas aria-label="Visits by day"></canvas></div>' : '<div class="fallbackchart" aria-label="Visits by day">' + dates.map((d, i) => '<div tabindex="0" title="' + d + ' · ' + values[i] + ' visits"><b>' + values[i] + '</b><i style="height:' + Math.max(2, 140 * values[i] / Math.max(1, ...values)) + 'px"></i><small>' + d.slice(8) + '</small></div>').join('') + '</div>';
    if (window.Chart) chart = new Chart($('#trend canvas'), {
      type: 'bar',
      data: {
        labels: dates,
        datasets: [{
          label: 'Library visits',
          data: values,
          backgroundColor: '#14836b',
          borderRadius: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              precision: 0
            }
          }
        }
      }
    });
    const byId = (t, id) => s[t].find(x => x.id === id),
      books = items.map(x => byId('books', byId('book_copies', x.copy).book));
    $('#breakdown').innerHTML = '<div class="grid">' + [['Department visitors', counts(visits.map(x => byId('students', x.student).department))], ['Most borrowed', counts(books.map(x => x.name))], ['Popular categories', counts(books.map(x => x.category))], ['Email delivery', counts(s.notifications.map(x => x.status))]].map(([k, rows]) => '<section class="panel"><h3>' + k + '</h3>' + table(['Group', 'Count'], rows.slice(0, 8)) + '</section>').join('') + '</div><p>Average completed visit · ' + (ended.length ? Math.round(ended.reduce((a, x) => a + Date.parse(x.exit) - Date.parse(x.entry), 0) / ended.length / 60000) + ' minutes' : 'No completed visits') + '</p><section class="panel"><h2>Recent desk activity</h2>' + table(['Action', 'Staff', 'Time'], s.audit_logs.slice(-8).reverse().map(x => [x.action, x.actor, date(x.time)])) + '</section>';
  }
  paint();
  $('[name=range]').onchange = paint();
}
export async function reports() {
  const s = await read();
  const defs = {
    'Attendance': ['attendance', ['student', 'entry', 'exit'], 'entry'],
    'Transactions': ['borrowing_transactions', ['id', 'student', 'type', 'time'], 'time'],
    'Emails': ['notifications', ['subject', 'email', 'status', 'attempts', 'detail', 'updated', 'time'], 'time'],
    'Audit': ['audit_logs', ['action', 'actor', 'time'], 'time'],
    'Stock entries': ['stock_entries', ['book', 'purchase', 'time'], 'time']
  };
  $('#work').innerHTML = '<section class="panel"><div class="fields">' + select('kind', Object.keys(defs)) + field('from', '', 'date', false, 'From') + field('to', '', 'date', false, 'Through') + field('filter', '', 'search', false, 'Search records') + '</div><div class="actions">' + btn('export', 'Export CSV') + btn('print', 'Print report') + (live ? '' : btn('remind', 'Test today’s reminders')) + '</div><div id="report"></div></section>';
  let data;
  function paint() {
    const [t, keys, k] = defs[$('[name=kind]').value],
      from = $('[name=from]').value,
      to = $('[name=to]').value,
      q = $('[name=filter]').value.toLowerCase();
    const rows = s[t].filter(x => (!from || day(x[k]) >= from) && (!to || day(x[k]) <= to) && keys.some(key => String(x[key] || '').toLowerCase().includes(q))).slice().reverse();
    data = [keys, ...rows.map(x => keys.map(k => x[k]))];
    $('#report').innerHTML = table(keys, data.slice(1)) + (t === 'borrowing_transactions' && rows.length ? select('r', rows.map(x => x.id), null, 'Receipt number') + btn('view', 'Preview receipt') : '');
    if (t === 'notifications' && rows.length) {
      $('#report').insertAdjacentHTML('beforeend', select('notificationId', rows.map(x => x.id), null, 'Notification ID') + btn('deliveryHistory', 'Delivery history'));
      $('#deliveryHistory').onclick = () => {
        const note = rows.find(x => x.id === $('[name=notificationId]').value);
        modal('Delivery history', '<p>' + h(note.subject) + ' · ' + h(note.email) + '</p>' + table(['Time', 'Result', 'Detail'], (note.history || [{
          time: note.time,
          status: note.status,
          detail: note.detail || ''
        }]).map(v => [date(v.time), v.status, v.detail])));
      };
    }
    if ($('#view')) $('#view').onclick = () => receipt(s.receipts.find(x => x.id === $('[name=r]').value));
  }
  paint();
  document.querySelectorAll('#work input,#work select').forEach(e => e.oninput = paint);
  $('#export').onclick = () => download('library-report.csv', csv(data), 'text/csv');
  $('#print').onclick = () => print();
  if ($('#remind')) $('#remind').onclick = async () => {
    await change('reminders', {});
    await reports();
    $('[name=kind]').value = 'Emails';
    $('[name=kind]').dispatchEvent(new Event('input'));
    toast('Reminder check completed');
  };
}
export async function settings() {
  const s = await read(),
    cfg = s.settings;
  $('#work').innerHTML = '<form class="panel" id="cfg"><h2>College & circulation</h2><div class="fields">' + Object.keys(defaults).map((k, i) => field(k, cfg[k], typeof defaults[k] === 'number' ? 'number' : 'text', k !== 'logo', ['College name', 'Logo URL', 'Library contact', 'Working hours', 'Borrowing limit', 'Loan duration (days)', 'Reminder days before due', 'Repeat overdue every (days)', 'Daily fine (₹)'][i])).join('') + '</div><button class="primary">Save settings</button></form>' + (live ? '<form id="staff" class="panel"><h2>Staff permissions</h2>' + table(['Auth user ID', 'Role', 'Active'], s.staff_profiles.map(a => [a.id, a.role, a.active])) + field('id', '', 'text', true, 'Supabase Auth user UUID') + select('role', roles) + select('status', ['Active', 'Inactive']) + '<button>Save staff access</button></form>' : '<section class="panel"><h2>Demo accounts</h2><form id="accounts">' + roles.map(r => '<div class="fields">' + field(r + 'user', credentials()[r].user, 'text', true, r + ' username') + field(r + 'pass', credentials()[r].pass, 'password', true, 'Password') + '</div>').join('') + '<button>Save credentials</button></form><div class="actions">' + btn('defaults', 'Restore demo credentials') + btn('reset', 'Reset demo data') + '</div></section>');
  $('#cfg').onsubmit = async e => {
    e.preventDefault();
    await change('settings', values(e.target));
    toast('Settings saved');
    window.dispatchEvent(new Event('branding'));
  };
  if (live) {
    $('#staff').onsubmit = async e => {
      e.preventDefault();
      const p = values(e.target);
      await change('staff', {
        ...p,
        active: p.status === 'Active'
      });
      await settings();
      toast('Staff access saved');
    };
    return;
  }
  $('#accounts').onsubmit = e => {
    e.preventDefault();
    const p = values(e.target);
    accounts(Object.fromEntries(roles.map(r => [r, {
      user: p[r + 'user'],
      pass: p[r + 'pass']
    }])));
    toast('Demo credentials updated');
  };
  $('#defaults').onclick = () => {
    if (confirm('Restore the four default demo logins?')) {
      accounts(null);
      settings();
    }
  };
  $('#reset').onclick = () => {
    if (confirm('Erase all demo changes and restore sample records?')) {
      reset();
      location.hash = '/';
      location.reload();
    }
  };
}
