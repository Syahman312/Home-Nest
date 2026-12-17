/**
 * Tempah: Google Sheets bridge (Apps Script). The Sheet is the database.
 *
 * Setup
 * 1. New Google Sheet "Tempah DB" → Extensions → Apps Script.
 * 2. Paste this file as Code.gs. Add a second file (+ → Script) named "core" and paste core.js into it.
 * 3. Project Settings → Time zone: (GMT+08:00) Kuala Lumpur.
 *    Project Settings → Script properties → add PIN = your owner PIN (6+ digits).
 * 4. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone. Copy the /exec URL
 *    into API_URL at the top of index.html.
 *    After editing code: Deploy → Manage deployments → Edit → Version: New version (keeps the URL).
 *
 * Endpoints (all rules live in core.js → CORE.handle)
 *   GET  ?action=public                         → shop settings, active items, booked times (no names)
 *   POST {action:'order', order}                → validates, prices and saves a customer order
 *   POST {action:'admin', pin, op, ...}          → owner: list | status | item | delItem | settings
 * POSTs are sent as text/plain to avoid a CORS preflight.
 */

const TZ = 'Asia/Kuala_Lumpur';
const COLS = {
  items: ['id', 'type', 'name', 'price', 'mins', 'desc', 'active'],
  orders: ['id', 'at', 'type', 'itemId', 'summary', 'lines', 'date', 'time', 'mins', 'checkIn', 'checkOut', 'total', 'name', 'phone', 'note', 'status'],
  settings: ['key', 'value']
};

function doGet(e) {
  return out_(run_({ action: (e && e.parameter && e.parameter.action) || 'public' }));
}

function doPost(e) {
  let body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out_({ ok: false, error: 'Bad request' }); }
  // Lock so two customers can't grab the same slot at once: CORE re-checks availability inside it.
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    return out_(run_(body));
  } catch (err) {
    return out_({ ok: false, error: 'Busy, please try again' });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function run_(body) {
  try { return CORE.handle(STORE, body); } catch (err) { return { ok: false, error: String(err) }; }
}

const out_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

const STORE = {
  settings: () => { const o = {}; read_('settings').forEach(r => { o[r.key] = r.value; }); return o; },
  items: () => read_('items'),
  orders: () => read_('orders'),
  addOrder: o => append_('orders', o),
  setStatus: (id, status) => update_('orders', id, { status }),
  saveItem: it => { if (!update_('items', it.id, it)) append_('items', it); },
  delItem: id => { const s = sheet_('items'), r = rowOf_(s, id); if (r) s.deleteRow(r); },
  saveSettings: x => {
    const s = sheet_('settings');
    if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, 2).clearContent();
    const rows = Object.keys(x).map(k => [k, safe_(x[k])]);
    if (rows.length) s.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  },
  auth: pin => {
    const real = PropertiesService.getScriptProperties().getProperty('PIN');
    if (!real) return 'Owner PIN is not set yet (Apps Script → Project Settings → Script properties → PIN)';
    const cache = CacheService.getScriptCache(), fails = Number(cache.get('pinFails') || 0);
    if (fails >= 5) return 'Too many wrong PINs. Wait 10 minutes.';
    if (pin === real) return true;
    cache.put('pinFails', String(fails + 1), 600);
    return 'Wrong PIN';
  },
  today: () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'),
  nowHM: () => Utilities.formatDate(new Date(), TZ, 'HH:mm')
};

/* ---------- sheet helpers: everything is stored as plain text so Sheets never turns dates into Date objects ---------- */

function sheet_(name) {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.getRange(1, 1, 1, COLS[name].length).setValues([COLS[name]]).setFontWeight('bold');
    s.setFrozenRows(1);
  }
  return s;
}

function read_(name) {
  const s = sheet_(name), cols = COLS[name], n = s.getLastRow() - 1;
  if (n < 1) return [];
  return s.getRange(2, 1, n, cols.length).getDisplayValues()
    .filter(r => r[0] !== '')
    .map(r => { const o = {}; cols.forEach((k, i) => { o[k] = r[i]; }); return o; });
}

function append_(name, obj) {
  const s = sheet_(name), cols = COLS[name];
  s.getRange(s.getLastRow() + 1, 1, 1, cols.length).setNumberFormat('@').setValues([cols.map(k => safe_(obj[k]))]);
}

function update_(name, id, patch) {
  const s = sheet_(name), cols = COLS[name], r = rowOf_(s, id);
  if (!r) return false;
  const range = s.getRange(r, 1, 1, cols.length), row = range.getDisplayValues()[0];
  range.setNumberFormat('@').setValues([cols.map((k, i) => safe_(k in patch ? patch[k] : row[i]))]);
  return true;
}

function rowOf_(s, id) {
  if (!id || s.getLastRow() < 2) return 0;
  const ids = s.getRange(2, 1, s.getLastRow() - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === String(id)) return i + 2;
  return 0;
}

/* Customer text must never run as a Sheets formula. */
function safe_(v) {
  const t = v == null ? '' : String(v);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}
