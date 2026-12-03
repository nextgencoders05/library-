import { blank, apply, day, shift } from './domain.mjs';
export function seed() {
  const s = blank(),
    today = day(),
    time = n => shift(today, n) + 'T04:00:00Z';
  const first = 'Ananya Arjun Kavya Vikram Meera Karthik Nila Aadhav Diya Naveen'.split(' '),
    last = ['Raman', 'Kumar', 'Iyer'];
  for (let i = 0; i < 30; i++) s.students.push({
    id: String(1001 + i).padStart(6, '0'),
    name: first[i % 10] + ' ' + last[Math.floor(i / 10)],
    department: ['Computer Science', 'Commerce', 'Physics', 'Literature', 'Mathematics'][i % 5],
    year: String(i % 4 + 1),
    section: i % 2 ? 'B' : 'A',
    email: 'student' + i + '@example.invalid',
    photo: '',
    active: true
  });
  const fields = ['Computer Science', 'Literature', 'Physics', 'Economics', 'Design', 'History', 'Mathematics', 'Biology', 'Architecture', 'Philosophy'],
    series = ['Foundations of', 'Perspectives on', 'A Companion to', 'Explorations in', 'The Handbook of'];
  for (let i = 0; i < 50; i++) {
    const base = '9780000' + String(i).padStart(5, '0');
    const isbn = base + (10 - [...base].reduce((n, x, j) => n + +x * (j % 2 ? 3 : 1), 0) % 10) % 10;
    apply(s, 'inventory', 'stock', {
      isbn,
      name: series[Math.floor(i / 10)] + ' ' + fields[i % 10],
      category: fields[i % 10],
      author: first[i % 10] + ' ' + last[i % 3],
      publisher: 'Meridian Press',
      edition: '1',
      language: 'English',
      purchase: shift(today, -32),
      shelf: 'S' + (i % 5 + 1),
      rack: 'R2',
      qty: 3
    }, time(-32));
  }
  for (let i = 0; i < 24; i++) {
    const student = s.students[i].id;
    apply(s, 'security', 'checkin', {
      student
    }, time(i < 8 ? 0 : -i));
    if (i >= 8) apply(s, 'security', 'checkout', {
      student,
      verified: true
    }, new Date(Date.parse(time(-i)) + 3600000 * (1 + i % 3)).toISOString());
    if (i < 15) {
      const copies = [s.book_copies[i * 3].id];
      apply(s, 'librarian', 'issue', {
        student,
        copies
      }, time(-i - 5));
      if (i % 4 === 0) apply(s, 'librarian', 'return', {
        student,
        copies
      }, time(-1));
    }
  }
  s.notifications.forEach(x => x.status = 'simulated');
  return s;
}
