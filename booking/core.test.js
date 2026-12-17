// Self-check for core.js rules: node booking/core.test.js
const assert = require('assert');
const CORE = require('./core.js');
const items = [
  { id: 'f1', type: 'food', name: 'Nasi', price: '9', active: 'true' },
  { id: 'f2', type: 'food', name: 'Off', price: '5', active: 'false' },
  { id: 's1', type: 'service', name: 'Cut', price: '20', mins: '60', active: 'true' },
  { id: 'r1', type: 'room', name: 'Room', price: '100', active: 'true' }
];
const orders = [], settings = { open: '09:00', close: '18:00', slot: 30, cap: 1, ahead: 30 };
const st = {
  settings: () => settings, items: () => items, orders: () => orders, addOrder: o => orders.push(o),
  setStatus: (id, s) => { const o = orders.find(x => x.id === id); if (o) o.status = s; return !!o; },
  auth: p => p === '9999' || 'Wrong PIN', today: () => '2026-12-17', nowHM: () => '10:00'
};
const who = { name: 'Ali', phone: '012-3456789' };
const order = o => CORE.handle(st, { action: 'order', order: Object.assign({}, who, o) });

// food: server prices it, ignores unavailable items, rejects empty cart and past pickup
let r = order({ type: 'food', lines: [['f1', 2], ['f2', 3]] });
assert.ok(r.ok && r.order.total === 18 && r.order.summary.startsWith('2× Nasi'));
assert.ok(!order({ type: 'food', lines: [['f2', 1]] }).ok);
assert.ok(!order({ type: 'food', lines: [['f1', 1]], time: '09:30' }).ok);
assert.ok(!order({ type: 'food', lines: [['f1', 1]], name: '' }).ok);

// service: 60-min booking at 11:00 blocks 10:30 and 11:30 but not 12:00; past slots refused
assert.ok(order({ type: 'service', itemId: 's1', date: '2026-12-17', time: '11:00' }).ok);
assert.ok(!order({ type: 'service', itemId: 's1', date: '2026-12-17', time: '10:30' }).ok);
assert.ok(!order({ type: 'service', itemId: 's1', date: '2026-12-17', time: '11:30' }).ok);
assert.ok(order({ type: 'service', itemId: 's1', date: '2026-12-17', time: '12:00' }).ok);
assert.ok(!order({ type: 'service', itemId: 's1', date: '2026-12-17', time: '09:30' }).ok);
assert.ok(!order({ type: 'service', itemId: 's1', date: '2026-12-17', time: '17:30' }).ok); // runs past closing

// room: overlapping stays refused, back-to-back allowed, nights priced
r = order({ type: 'room', itemId: 'r1', checkIn: '2026-12-20', checkOut: '2026-12-22' });
assert.ok(r.ok && r.order.total === 200);
assert.ok(!order({ type: 'room', itemId: 'r1', checkIn: '2026-12-21', checkOut: '2026-12-23' }).ok);
assert.ok(order({ type: 'room', itemId: 'r1', checkIn: '2026-12-22', checkOut: '2026-12-23' }).ok);
assert.ok(!order({ type: 'room', itemId: 'r1', checkIn: '2026-12-10', checkOut: '2026-12-11' }).ok);

// cancelling frees the dates; public data never leaks names
const id = r.order.id;
assert.ok(!CORE.handle(st, { action: 'admin', pin: '1', op: 'status', id, status: 'cancelled' }).ok);
assert.ok(CORE.handle(st, { action: 'admin', pin: '9999', op: 'status', id, status: 'cancelled' }).ok);
assert.ok(order({ type: 'room', itemId: 'r1', checkIn: '2026-12-21', checkOut: '2026-12-22' }).ok);
assert.ok(!JSON.stringify(CORE.handle(st, { action: 'public' })).includes('Ali'));
console.log('core ok');
