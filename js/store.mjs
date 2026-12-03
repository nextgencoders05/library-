import { seed } from './seed.mjs';
import { roles, visible, apply, demand } from './domain.mjs';
const key = 'meridian.desk.v1',
  cfg = window.LIBRARY_CONFIG,
  auth = key + '.session' + (cfg.url ? '.' + cfg.url : '');
export const live = !!cfg.url,
  credentials = () => JSON.parse(localStorage.getItem(key + '.accounts') || 'null') || Object.fromEntries(roles.map(r => [r, {
    user: r,
    pass: 'admin@123'
  }]));
export function accounts(v) {
  demand(!live && session()?.role === 'admin', 'Admin only');
  localStorage.setItem(key + '.accounts', JSON.stringify(v));
}
export const session = () => JSON.parse(sessionStorage.getItem(auth) || 'null');
function state() {
  let raw = localStorage.getItem(key);
  if (!raw) {
    raw = JSON.stringify(seed());
    localStorage.setItem(key, raw);
  }
  return JSON.parse(raw);
}
async function request(path, body, access) {
  const res = await fetch(cfg.url.replace(/\/$/, '') + path, {
    method: 'POST',
    headers: {
      apikey: cfg.publishableKey,
      'Content-Type': 'application/json',
      ...(access ? {
        Authorization: 'Bearer ' + access
      } : {})
    },
    body: JSON.stringify(body)
  });
  let v = await res.json();
  if (!res.ok || v.error) throw Error(v.message || v.error_description || v.error || 'Request failed');
  return v;
}
export async function login(role, user, pass) {
  let data = {
    role
  };
  if (live) {
    const v = await request('/auth/v1/token?grant_type=password', {
      email: user,
      password: pass
    });
    data = {
      role,
      token: v.access_token,
      refresh: v.refresh_token,
      expires: v.expires_at
    };
    await request('/functions/v1/desk', {
      mode: 'read',
      role
    }, data.token);
  } else {
    const c = credentials()[role];
    demand(c.user === user && c.pass === pass, 'Incorrect username or password');
  }
  sessionStorage.setItem(auth, JSON.stringify(data));
}
export async function logout() {
  const token = session()?.token;
  sessionStorage.removeItem(auth);
  if (live && token) {
    const response = await fetch(cfg.url.replace(/\/$/, '') + '/auth/v1/logout?scope=local', {
      method: 'POST',
      headers: {
        apikey: cfg.publishableKey,
        Authorization: 'Bearer ' + token
      }
    });
    if (!response.ok) throw Error('Signed out of this browser. Server session revocation could not be confirmed.');
  }
}
async function api(payload) {
  const a = session();
  demand(a, 'Please sign in');
  if (a.expires < Date.now() / 1000 + 60) {
    const v = await request('/auth/v1/token?grant_type=refresh_token', {
      refresh_token: a.refresh
    });
    Object.assign(a, {
      token: v.access_token,
      refresh: v.refresh_token,
      expires: v.expires_at
    });
    sessionStorage.setItem(auth, JSON.stringify(a));
  }
  return request('/functions/v1/desk', {
    ...payload,
    role: a.role
  }, a.token);
}
export async function read() {
  return live ? (await api({
    mode: 'read'
  })).state : visible(state(), session().role);
}
export async function change(action, payload) {
  if (live) return (await api({
    mode: 'write',
    action,
    payload
  })).result;
  const work = () => {
    const s = state();
    const r = apply(s, session()?.role, action, payload);
    s.notifications.filter(n => n.status === 'queued').forEach(n => n.status = 'simulated');
    localStorage.setItem(key, JSON.stringify(s));
    return r;
  };
  return navigator.locks ? navigator.locks.request(key, action === 'attendanceScan' ? async () => work() : work) : work();
}
export function reset() {
  demand(!live && session()?.role === 'admin', 'Demo admin only');
  localStorage.removeItem(key);
  localStorage.removeItem(key + '.accounts');
  localStorage.removeItem('branding.false');
  logout();
}
