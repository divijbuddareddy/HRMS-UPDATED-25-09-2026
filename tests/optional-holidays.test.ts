import { it } from 'vitest';
import assert from 'node:assert/strict';
import { applicableHolidays, pickBlockReason } from '../src/lib/holidays';

it('applies optional holidays only when picked, and blocks bad picks', () => {
  const list = [
    { id: 'public', isOptional: false },
    { id: 'a', isOptional: true },
    { id: 'b', isOptional: true },
  ];
  assert.deepEqual(applicableHolidays(list, null, new Set()).map((h) => h.id), ['public', 'a', 'b']);
  assert.deepEqual(applicableHolidays(list, 2, new Set(['b'])).map((h) => h.id), ['public', 'b']);

  const now = new Date(2027, 2, 1, 12);
  assert.equal(pickBlockReason({ date: new Date(2027, 2, 10), isOptional: true }, now), null);
  assert.match(pickBlockReason({ date: new Date(2027, 2, 6), isOptional: true }, now)!, /weekend/);
  assert.match(pickBlockReason({ date: new Date(2027, 2, 1), isOptional: true }, now)!, /arrived/);
  assert.match(pickBlockReason({ date: new Date(2027, 2, 10), isOptional: false }, now)!, /Only optional/);
});
