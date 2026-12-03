import { $, esc as h, field, values, button as btn, toast, image } from './ui.mjs';
import { login, logout, session, live, read } from './store.mjs';
import { stop } from './scanner.mjs';
import { attendance, circulation, inventory } from './desks.mjs';
import { analytics, students, reports, settings } from './admin.mjs';
const names = {
    security: 'Login / Logout',
    librarian: 'Book Sector',
    inventory: 'Entry Books',
    admin: 'Admin Panel'
  },
  desc = {
    security: 'Record student arrivals, verify carried books and complete check-out.',
    librarian: 'Review student records, issue physical copies and process returns.',
    inventory: 'Register editions, receive new stock and print copy labels.'
  },
  icons = {
    security: ['scan-line', '⌗'],
    librarian: ['book-open', '▤'],
    inventory: ['library-big', '▥']
  },
  pages = {
    attendance: ['Attendance', attendance],
    circulation: ['Circulation', circulation],
    inventory: ['Inventory', inventory],
    analytics: ['Overview', analytics],
    students: ['Students', students],
    reports: ['Reports', reports],
    settings: ['Settings', settings]
  },
  nav = {
    security: ['attendance'],
    librarian: ['circulation', 'inventory'],
    inventory: ['inventory'],
    admin: ['analytics', 'attendance', 'circulation', 'inventory', 'students', 'reports', 'settings']
  };
const theme = 'library-theme';
document.documentElement.classList.toggle('dark', localStorage.getItem(theme) === 'dark');
$('#theme').onclick = () => {
  const d = document.documentElement.classList.toggle('dark');
  localStorage.setItem(theme, d ? 'dark' : 'light');
};
$('#mode').textContent = live ? 'Live mode' : 'Demo mode';
const icon = r => '<span class="icon"><i data-lucide="' + icons[r][0] + '">' + icons[r][1] + '</i></span>';
function refreshIcons() {
  window.lucide?.createIcons();
}
window.addEventListener('load', refreshIcons);
function brand(cfg) {
  $('#brand').textContent = cfg.college;
  $('.mark').innerHTML = image(cfg.logo) || '▥';
  localStorage.setItem('branding.' + live, JSON.stringify({
    college: cfg.college,
    logo: cfg.logo
  }));
}
brand(JSON.parse(localStorage.getItem('branding.' + live) || '{"college":"Meridian College","logo":""}'));
window.addEventListener('branding', async () => brand((await read()).settings));
function home() {
  return '<section class="hero"><div class="shelves" aria-hidden="true"></div><div><span class="eyebrow">Campus library operations</span><h1>Library workspace</h1><p>One place for student attendance, circulation and the college collection.</p></div></section><section><h2>Select your desk</h2><div class="grid">' + Object.keys(desc).map(r => '<a class="card" href="#/login/' + r + '">' + icon(r) + '<strong>' + names[r] + '</strong><p>' + desc[r] + '</p><b>Open desk →</b></a>').join('') + '</div></section><a class="panel adminlink" href="#/login/admin"><div><h3>Admin Panel</h3><small>Analytics, staff access and library settings</small></div><b>→</b></a>';
}
let version = 0;
async function route() {
  const token = ++version;
  stop();
  $('#modal').close();
  const side = $('#side'),
    main = $('#main');
  side.hidden = true;
  const [, kind, id] = location.hash.slice(1).split('/');
  if (kind === 'login' && names[id]) {
    main.innerHTML = '<section class="login"><a href="#/">← All desks</a><form class="panel" id="login"><span class="eyebrow">' + (live ? 'Staff authentication' : 'Demo workspace') + '</span><h1 style="font-size:2.6rem">' + names[id] + '</h1>' + field('user', '', live ? 'email' : 'text', true, live ? 'Staff email' : 'Username') + field('pass', '', 'password', true, 'Password') + '<label><span><input type="checkbox" id="visible"> Show password</span></label><button class="primary">Sign in →</button><div id="error" role="alert"></div>' + (!live ? '<small>Default demo login · ' + id + ' / admin@123</small>' : '') + '</form></section>';
    $('#visible').onchange = e => $('#login').elements.pass.type = e.target.checked ? 'text' : 'password';
    $('#login').onsubmit = async e => {
      e.preventDefault();
      const {
        user,
        pass
      } = values(e.target);
      try {
        await login(id, user, pass);
        location.hash = '/desk/' + nav[id][0];
      } catch (err) {
        $('#error').textContent = err.message;
      }
    };
    return;
  }
  if (kind !== 'desk') {
    main.innerHTML = home();
    refreshIcons();
    return;
  }
  const a = session();
  if (!a || !nav[a.role]?.includes(id)) {
    location.hash = '/';
    return;
  }
  side.hidden = false;
  side.innerHTML = '<span class="eyebrow">' + names[a.role] + '</span>' + nav[a.role].map(p => '<a class="' + (p === id ? 'current' : '') + '" href="#/desk/' + p + '">' + pages[p][0] + '</a>').join('') + (!live ? '<a href="./assets/demo-labels.pdf" target="_blank" rel="noopener">Sample barcodes ↗</a>' : '') + btn('logout', 'Sign out');
  $('#logout').onclick = () => {
    logout();
    location.hash = '/';
  };
  main.innerHTML = '<span class="eyebrow">' + names[a.role] + '</span><h1>' + pages[id][0] + '</h1><div id="work" aria-live="polite">Loading records…</div>';
  try {
    const s = await read();
    if (token !== version) return;
    brand(s.settings);
    await pages[id][1]();
  } catch (e) {
    if (token === version) $('#work').textContent = e.message;
  }
}
window.addEventListener('hashchange', route);
window.addEventListener('unhandledrejection', e => {
  toast(e.reason?.message || 'Operation failed');
});
window.addEventListener('error', e => {
  if (e.message) toast(e.message);
});
route();
