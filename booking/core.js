/**
 * Tempah core: rules shared by the web page (demo mode) and Apps Script.
 * In Apps Script, paste this file as a second script file named "core".
 * Storage-agnostic: handle(store, body) works on any object with the store methods
 * (see Code.gs for the Sheet version, index.html for the localStorage demo).
 */
var CORE = (function () {
  const STATUS = ['new', 'confirmed', 'done', 'cancelled'];
  const TYPES = ['food', 'service', 'room'];
  const DEF = { name: 'My Shop', about: '', wa: '', open: '09:00', close: '18:00', slot: 30, cap: 1, ahead: 60 };

  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const num = v => (isNaN(Number(v)) ? 0 : Number(v));
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const isTime = t => /^\d{2}:\d{2}$/.test(t);
  const min = t => { const p = String(t).split(':'); return (+p[0]) * 60 + (+p[1] || 0); };
  const hm = m => ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2);
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const nights = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  const active = i => String(i.active) !== 'false';
  const err = e => ({ ok: false, error: e });

  function cfg(s) {
    const o = {};
    Object.keys(DEF).forEach(k => { o[k] = s && s[k] !== '' && s[k] != null ? s[k] : DEF[k]; });
    o.slot = Math.max(5, num(o.slot) || 30); o.cap = Math.max(1, num(o.cap) || 1); o.ahead = Math.max(1, num(o.ahead) || 60);
    return o;
  }

  function slots(s) {
    s = cfg(s);
    const out = [];
    for (let m = min(s.open); m + s.slot <= min(s.close); m += s.slot) out.push(hm(m));
    return out;
  }

  /* What the public page may know about bookings: times and dates only, no names. */
  function busy(orders, today) {
    const b = { appts: [], stays: [] };
    orders.forEach(o => {
      if (o.status === 'cancelled') return;
      if (o.type === 'service' && o.date >= today) b.appts.push({ date: o.date, time: o.time, mins: num(o.mins) });
      if (o.type === 'room' && o.checkOut > today) b.stays.push({ itemId: o.itemId, checkIn: o.checkIn, checkOut: o.checkOut });
    });
    return b;
  }

  // shortcut: counts every booking that overlaps the new one, so it can under-book when cap > 1; fine for small shops.
  function freeAt(b, s, date, time, mins) {
    s = cfg(s);
    const a = min(time), z = a + mins;
    if (a < min(s.open) || z > min(s.close)) return false;
    const n = b.appts.filter(x => x.date === date && min(x.time) < z && min(x.time) + x.mins > a).length;
    return n < s.cap;
  }

  const roomFree = (b, itemId, ci, co) => !b.stays.some(x => x.itemId === itemId && ci < x.checkOut && co > x.checkIn);

  /* Validate a customer's order and work out the total on the server side. */
  function check(input, items, orders, settings, today, nowHM) {
    input = input || {};
    const s = cfg(settings), b = busy(orders, today), byId = {};
    items.filter(active).forEach(i => { byId[i.id] = i; });
    const o = {
      type: str(input.type, 10), name: str(input.name, 60),
      phone: str(input.phone, 20).replace(/[^\d+]/g, ''), note: str(input.note, 300), status: 'new'
    };
    if (!TYPES.includes(o.type)) return err('Unknown order type');
    if (!o.name) return err('Please enter your name');
    if (o.phone.replace(/\D/g, '').length < 9) return err('Please enter a valid phone number');
    const last = addDays(today, s.ahead);

    if (o.type === 'food') {
      const lines = [];
      let total = 0;
      (Array.isArray(input.lines) ? input.lines : []).forEach(l => {
        const it = byId[l && l[0]], q = Math.floor(num(l && l[1]));
        if (it && it.type === 'food' && q > 0 && q <= 99) { lines.push([it.id, q]); total += num(it.price) * q; }
      });
      if (!lines.length) return err('Your cart is empty');
      const t = str(input.time, 5);
      if (t && (!isTime(t) || t < nowHM)) return err('Pick a pickup time later today');
      return { ok: true, order: Object.assign(o, {
        lines: JSON.stringify(lines), date: today, time: t, total,
        summary: lines.map(l => l[1] + '× ' + byId[l[0]].name).join(', ') + (t ? ' · pickup ' + t : ' · ASAP')
      }) };
    }

    const it = byId[input.itemId];
    if (!it || it.type !== o.type) return err('That item is not available');

    if (o.type === 'service') {
      const d = str(input.date, 10), t = str(input.time, 5), mins = Math.max(s.slot, num(it.mins) || s.slot);
      if (!isDate(d) || d < today || d > last) return err('Pick a date within the next ' + s.ahead + ' days');
      if (!slots(s).includes(t) || (d === today && t <= nowHM)) return err('Pick one of the open time slots');
      if (!freeAt(b, s, d, t, mins)) return err('Sorry, that slot was just taken. Pick another.');
      return { ok: true, order: Object.assign(o, {
        itemId: it.id, date: d, time: t, mins, total: num(it.price), summary: it.name + ' · ' + d + ' ' + t
      }) };
    }

    const ci = str(input.checkIn, 10), co = str(input.checkOut, 10);
    if (!isDate(ci) || !isDate(co) || ci < today || ci > last) return err('Pick a check-in date within the next ' + s.ahead + ' days');
    const n = nights(ci, co);
    if (n < 1 || n > 30) return err('Stay must be 1 to 30 nights');
    if (!roomFree(b, it.id, ci, co)) return err('Sorry, those dates are already booked');
    return { ok: true, order: Object.assign(o, {
      itemId: it.id, checkIn: ci, checkOut: co, total: num(it.price) * n,
      summary: it.name + ' · ' + ci + ' → ' + co + ' (' + n + ' night' + (n > 1 ? 's' : '') + ')'
    }) };
  }

  function cleanItem(i) {
    i = i || {};
    const it = {
      id: str(i.id, 20) || 'i' + Date.now().toString(36), type: str(i.type, 10), name: str(i.name, 60),
      price: Math.max(0, num(i.price)), mins: Math.max(0, Math.floor(num(i.mins))), desc: str(i.desc, 200),
      active: String(i.active) === 'false' ? 'false' : 'true'
    };
    if (!TYPES.includes(it.type)) return err('Pick a type');
    if (!it.name) return err('Name is required');
    return { ok: true, item: it };
  }

  function cleanSettings(x) {
    const o = {};
    Object.keys(DEF).forEach(k => { o[k] = str(x && x[k], k === 'about' ? 300 : 60); });
    o.wa = o.wa.replace(/\D/g, '');
    if (!isTime(o.open) || !isTime(o.close) || o.open >= o.close) return err('Opening hours look wrong');
    return { ok: true, settings: o };
  }

  function handle(st, body) {
    body = body || {};
    const a = body.action;
    if (a === 'public') {
      return { ok: true, settings: cfg(st.settings()), items: st.items().filter(active), busy: busy(st.orders(), st.today()) };
    }
    if (a === 'order') {
      const r = check(body.order, st.items(), st.orders(), st.settings(), st.today(), st.nowHM());
      if (!r.ok) return r;
      r.order.id = Date.now().toString(36).slice(-6).toUpperCase();
      r.order.at = Date.now();
      st.addOrder(r.order);
      return { ok: true, order: r.order };
    }
    if (a !== 'admin') return err('Unknown action');
    const g = st.auth(str(body.pin, 40));
    if (g !== true) return err(g || 'Wrong PIN');
    if (body.op === 'list') {
      return { ok: true, orders: st.orders().sort((x, y) => num(y.at) - num(x.at)).slice(0, 500), items: st.items(), settings: cfg(st.settings()) };
    }
    if (body.op === 'status') {
      if (!STATUS.includes(body.status)) return err('Bad status');
      return st.setStatus(str(body.id, 20), body.status) ? { ok: true } : err('Order not found');
    }
    if (body.op === 'item') { const r = cleanItem(body.item); if (r.ok) st.saveItem(r.item); return r; }
    if (body.op === 'delItem') { st.delItem(str(body.id, 20)); return { ok: true }; }
    if (body.op === 'settings') { const r = cleanSettings(body.settings); if (r.ok) st.saveSettings(r.settings); return r; }
    return err('Unknown op');
  }

  return { handle, slots, busy, freeAt, roomFree, cfg, addDays, nights, min, TYPES };
})();
if (typeof module !== 'undefined') module.exports = CORE;
