import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
function storage() {
  const m = new Map();
  return {
    getItem: k => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k)
  };
}
globalThis.window = {
  LIBRARY_CONFIG: {
    url: '',
    publishableKey: ''
  }
};
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
let lock = Promise.resolve();
Object.defineProperty(navigator, 'locks', {
  value: {
    request(k, fn) {
      const p = lock.then(fn);
      lock = p.catch(() => {});
      return p;
    }
  }
});
const store = await import('../js/store.mjs');
test('Demo login, role projection, retry-safe inventory and competing issue operations', async () => {
  await assert.rejects(store.login('admin', 'security', 'admin@123'));
  await store.login('inventory', 'inventory', 'admin@123');
  let s = await store.read();
  assert.equal(s.students.length, 0);
  const p = {
    isbn: s.books[0].id,
    qty: 1,
    requestId: crypto.randomUUID()
  };
  const ids = await store.change('stock', p);
  assert.deepEqual(await store.change('stock', p), ids);
  assert.equal((await store.read()).book_copies.length, 151);
  await store.login('librarian', 'librarian', 'admin@123');
  const jobs = await Promise.allSettled(['001001', '001002'].map(student => store.change('issue', {
    student,
    copies: ids
  })));
  assert.deepEqual(jobs.map(x => x.status).sort(), ['fulfilled', 'rejected']);
  store.logout();
  await store.login('admin', 'admin', 'admin@123');
  s = await store.read();
  assert.equal(s.notifications.at(-1).status, 'simulated');
  const before = JSON.stringify(s);
  await assert.rejects(store.change('stock', {
    qty: -1
  }));
  assert.equal(JSON.stringify(await store.read()), before);
  store.reset();
  assert.equal(store.session(), null);
});
test('Live authentication network failure never opens a demo session', async () => {
  window.LIBRARY_CONFIG = {
    url: 'https://unit-test.invalid',
    publishableKey: 'public-test-key'
  };
  const adapter = await import('../js/store.mjs?live');
  globalThis.fetch = async () => {
    throw Error('Network unavailable');
  };
  await assert.rejects(adapter.login('admin', 'a@b.c', 'pw'), /Network/);
  assert.equal(adapter.session(), null);
});
test('Code 128B checksum, stop character and quiet zones for a leading-zero ID', async () => {
  globalThis.document = {
    createElementNS: () => ({})
  };
  vm.runInThisContext(readFileSync(new URL('../assets/patterns.js', import.meta.url), 'utf8'));
  const {
    barcode
  } = await import('../js/ui.mjs');
  const v = barcode('001001');
  const checksum = (104 + 16 + 16 * 2 + 17 * 3 + 16 * 4 + 16 * 5 + 17 * 6) % 103;
  const pattern = [104, 16, 16, 17, 16, 16, 17, checksum, 106].map(i => window.CODE128[i]).join('');
  const bars = [...v.matchAll(/<rect x="(\d+)" y="2" width="(\d+)"/g)].map(m => [+m[1], +m[2]]);
  let x = 10;
  for (const [i, n] of [...pattern].entries()) {
    if (i % 2 === 0) assert.deepEqual(bars.shift(), [x, +n]);
    x += +n;
  }
  assert.equal(bars.length, 0);
  assert.ok(v.includes('0 0 ' + (x + 10) + ' 50'));
  assert.throws(() => barcode('தமிழ்'));
});
test('Manual scanner retains leading zeros and permission-denied camera reports error', async () => {
  const els = new Map();
  const el = k => {
    if (!els.has(k)) els.set(k, {
      textContent: '',
      classList: {
        remove() {}
      },
      className: ''
    });
    return els.get(k);
  };
  globalThis.document = {
    querySelector: el
  };
  globalThis.BarcodeDetector = class {
    static async getSupportedFormats() {
      return ['code_128', 'qr_code', 'ean_13', 'upc_a'];
    }
  };
  window.BarcodeDetector = BarcodeDetector;
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: async () => {
        throw Error('Camera permission denied');
      }
    }
  });
  const {
    bindScan
  } = await import('../js/scanner.mjs');
  let scanned;
  bindScan(async x => scanned = x);
  const input = {
    value: '001001',
    focus() {}
  };
  el('#manual').onsubmit({
    preventDefault() {},
    target: {
      elements: {
        code: input
      }
    }
  });
  assert.equal(scanned, '001001');
  assert.equal(input.value, '');
  await el('#start').onclick();
  assert.match(el('#scanstate').textContent, /permission denied/);
});
