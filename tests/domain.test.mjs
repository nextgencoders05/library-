import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, openLoans, visible, day, shift } from '../js/domain.mjs';
import { seed } from '../js/seed.mjs';
test('Seed contains 30 students, 50 editions, 150 copies, overdue and completed loans', () => {
  const s = seed();
  assert.deepEqual([s.students.length, s.books.length, s.book_copies.length], [30, 50, 150]);
  assert.ok(openLoans(s).some(x => x.due < day()));
  assert.ok(s.borrowing_items.some(x => x.returned));
});
test('Registration through return, receipts and repeat-safe reminders', () => {
  const s = seed(),
    a = {
      ...s.students[0],
      id: '000987',
      email: 'new@example.invalid'
    };
  apply(s, 'admin', 'students', {
    rows: [a]
  });
  apply(s, 'security', 'checkin', {
    student: a.id
  });
  assert.throws(() => apply(s, 'security', 'checkin', {
    student: a.id
  }));
  const copies = apply(s, 'inventory', 'stock', {
    isbn: s.books[0].id,
    qty: 2
  });
  const p = {
    student: a.id,
    copies
  };
  const tx = apply(s, 'librarian', 'issue', p);
  assert.equal(s.receipts.at(-1).id, tx);
  assert.throws(() => apply(s, 'librarian', 'issue', p));
  assert.throws(() => apply(s, 'security', 'checkout', {
    student: a.id,
    carried: ['INVALID'],
    verified: true
  }));
  apply(s, 'security', 'checkout', {
    student: a.id,
    carried: copies,
    verified: true
  });
  const ts = shift(day(), 12) + 'T07:00:00Z';
  apply(s, 'admin', 'reminders', {}, ts);
  const total = s.notifications.length;
  apply(s, 'admin', 'reminders', {}, ts);
  assert.equal(s.notifications.length, total);
  apply(s, 'librarian', 'return', {
    ...p,
    conditions: {
      [copies[0]]: 'Damaged'
    }
  });
  assert.equal(openLoans(s, a.id).length, 0);
  assert.equal(s.book_copies.at(-2).condition, 'Damaged');
  assert.equal(s.receipts.at(-1).type, 'return');
  assert.ok(s.notifications.some(x => x.status === 'cancelled'));
});
test('Desk roles, invalid IDs, limits and duplicate basket', () => {
  const s = seed(),
    student = s.students[0].id;
  assert.throws(() => apply(s, 'security', 'stock', {
    qty: 1
  }));
  assert.throws(() => apply(s, 'inventory', 'checkin', {
    student
  }));
  assert.throws(() => apply(s, 'security', 'checkin', {
    student: 'unknown'
  }));
  assert.equal(visible(s, 'inventory').students.length, 0);
  assert.throws(() => apply(s, 'librarian', 'issue', {
    student,
    copies: Array(6).fill('x').map((_, i) => 'x' + i)
  }), /limit/);
  assert.throws(() => apply(s, 'librarian', 'issue', {
    student,
    copies: ['x', 'x']
  }), /distinct/);
});
test('Restocking preserves the loans of existing copies', () => {
  const s = seed(),
    pending = openLoans(s),
    count = s.book_copies.length;
  apply(s, 'inventory', 'stock', {
    isbn: s.books[0].id,
    qty: 5
  });
  assert.equal(s.book_copies.length, count + 5);
  assert.deepEqual(openLoans(s), pending);
});
