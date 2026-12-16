/*
 * Usage Monitor - backend + company dashboard
 * Single file, no dependencies. Data in a JSON file next to the server.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const ADMIN_CODE = process.env.ADMIN_CODE || 'ADMIN-2026';

// ---------- storage ----------
let db = { companies: {} };

function load() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.companies) db = parsed;
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('load failed:', e.message);
  }
}
let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(db));
    } catch (e) {
      console.error('save failed:', e.message);
    }
  }, 400);
}
load();

function company(code) {
  if (!db.companies[code]) {
    db.companies[code] = { code, name: '', createdAt: Date.now(), devices: {} };
  }
  return db.companies[code];
}

// ---------- helpers ----------
const PRUNE_DAYS = 30;

// latest live-screen frame per device: key "CODE|deviceId" -> {buf, at}
const screens = new Map();

function readRaw(req, cb) {
  const chunks = [];
  let size = 0;
  let killed = false;
  req.on('data', (c) => {
    size += c.length;
    if (size > 3 * 1024 * 1024) {
      killed = true;
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on('end', () => {
    if (killed) return cb(new Error('frame too large'));
    cb(null, Buffer.concat(chunks));
  });
  req.on('error', (e) => cb(e));
}

function send(res, status, body, type) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readBody(req, cb) {
  let raw = '';
  let tooBig = false;
  req.on('data', (c) => {
    raw += c;
    if (raw.length > 2 * 1024 * 1024) {
      tooBig = true;
      req.destroy();
    }
  });
  req.on('end', () => {
    if (tooBig) return cb(new Error('payload too large'));
    try {
      cb(null, raw ? JSON.parse(raw) : {});
    } catch (e) {
      cb(e);
    }
  });
  req.on('error', (e) => cb(e));
}

function cleanApps(apps) {
  if (!Array.isArray(apps)) return [];
  return apps
    .filter((a) => a && typeof a.pkg === 'string')
    .map((a) => ({
      pkg: String(a.pkg).slice(0, 120),
      name: String(a.name || a.pkg).slice(0, 120),
      minutes: Math.max(0, Math.round(Number(a.minutes) || 0)),
      lastUsed: Math.max(0, Number(a.lastUsed) || 0),
      launches: Math.max(0, Math.round(Number(a.launches) || 0)),
    }))
    .slice(0, 60);
}

// ---------- API ----------
function handleReport(body, res) {
  const code = String(body.code || '').trim().toUpperCase();
  const deviceId = String(body.deviceId || '').trim();
  if (!code || !deviceId) return send(res, 400, { ok: false, error: 'missing code or deviceId' });

  const c = company(code);
  if (body.companyName && !c.name) c.name = String(body.companyName).slice(0, 80);

  const now = Date.now();
  let dev = c.devices[deviceId];
  if (!dev) {
    dev = c.devices[deviceId] = { id: deviceId, firstSeen: now, days: {} };
  }

  dev.employee = String(body.employee || dev.employee || '').slice(0, 60);
  dev.model = String(body.model || dev.model || '').slice(0, 60);
  dev.os = String(body.os || dev.os || '').slice(0, 30);
  dev.appVersion = String(body.appVersion || dev.appVersion || '').slice(0, 20);
  dev.lastSeen = now;
  dev.permission = body.permission === true;
  dev.permissionReason = dev.permission
    ? ''
    : String(body.permissionReason || 'الصلاحية مش ممنوحة').slice(0, 160);

  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(body.day || ''))
    ? String(body.day)
    : new Date(now).toISOString().slice(0, 10);

  const apps = cleanApps(body.apps);
  dev.days[day] = {
    at: now,
    apps,
    totalMinutes: apps.reduce((s, a) => s + a.minutes, 0),
  };

  // keep the last 30 days only
  const keys = Object.keys(dev.days).sort();
  while (keys.length > PRUNE_DAYS) delete dev.days[keys.shift()];

  save();
  send(res, 200, { ok: true, devices: Object.keys(c.devices).length });
}

function handleAdmin(body, res) {
  if (String(body.adminCode || '') !== ADMIN_CODE) {
    return send(res, 403, { ok: false, error: 'bad admin code' });
  }
  const action = String(body.action || '');
  if (action === 'create-company') {
    const code = String(body.code || '').trim().toUpperCase();
    if (!code) return send(res, 400, { ok: false, error: 'missing code' });
    const c = company(code);
    if (body.name) c.name = String(body.name).slice(0, 80);
    save();
    return send(res, 200, { ok: true, code, name: c.name });
  }
  return send(res, 400, { ok: false, error: 'unknown action' });
}

function summary(code) {
  const c = db.companies[code];
  if (!c) return null;
  const today = new Date().toISOString().slice(0, 10);
  const devices = Object.values(c.devices).map((d) => {
    const frame = screens.get(code + '|' + d.id);
    const day = d.days[today] || null;
    return {
      id: d.id,
      employee: d.employee || '',
      model: d.model || '',
      os: d.os || '',
      appVersion: d.appVersion || '',
      lastSeen: d.lastSeen || 0,
      screenAt: frame ? frame.at : 0,
      permission: d.permission === true,
      permissionReason: d.permissionReason || '',
      today: day ? { totalMinutes: day.totalMinutes, apps: day.apps, at: day.at } : null,
      days: Object.keys(d.days).sort().reverse().slice(0, 7).map((k) => ({
        day: k,
        totalMinutes: d.days[k].totalMinutes,
      })),
    };
  });
  devices.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  return { code, name: c.name || '', today, devices, serverTime: Date.now() };
}

// ---------- dashboard ----------
function dashboardHtml() {
  return fs.readFileSync(path.join(__dirname, 'dashboard.html'), 'utf8');
}

// ---------- server ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    });
    return res.end();
  }

  if (p === '/api/health') return send(res, 200, { ok: true, at: Date.now() });

  if (p === '/api/report' && req.method === 'POST') {
    return readBody(req, (err, body) => {
      if (err) return send(res, 400, { ok: false, error: err.message });
      handleReport(body, res);
    });
  }

  if (p === '/api/admin' && req.method === 'POST') {
    return readBody(req, (err, body) => {
      if (err) return send(res, 400, { ok: false, error: err.message });
      handleAdmin(body, res);
    });
  }

  if (p === '/api/screen' && req.method === 'POST') {
    const code = String(url.searchParams.get('c') || '').trim().toUpperCase();
    const dev = String(url.searchParams.get('d') || '').trim();
    if (!code || !dev) return send(res, 400, { ok: false, error: 'missing c or d' });
    return readRaw(req, (err, buf) => {
      if (err) return send(res, 400, { ok: false, error: err.message });
      if (!buf || buf.length < 100) return send(res, 400, { ok: false, error: 'empty frame' });
      screens.set(code + '|' + dev, { buf, at: Date.now() });
      if (!db.companies[code]) company(code);
      const d = db.companies[code].devices[dev];
      if (d) {
        d.screenAt = Date.now();
        save();
      }
      send(res, 200, { ok: true, bytes: buf.length });
    });
  }

  if (p === '/api/screen' && req.method === 'GET') {
    const code = String(url.searchParams.get('c') || '').trim().toUpperCase();
    const dev = String(url.searchParams.get('d') || '').trim();
    const frame = screens.get(code + '|' + dev);
    if (!frame) return send(res, 404, { ok: false, error: 'no frame yet' });
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Frame-At': String(frame.at),
    });
    return res.end(frame.buf);
  }

  if (p === '/api/summary') {
    const code = String(url.searchParams.get('c') || '').trim().toUpperCase();
    const s = summary(code);
    if (!s) return send(res, 404, { ok: false, error: 'company not found' });
    return send(res, 200, Object.assign({ ok: true }, s));
  }

  if (p === '/' || p === '/index.html') {
    return send(res, 200, dashboardHtml(), 'text/html; charset=utf-8');
  }

  send(res, 404, { ok: false, error: 'not found' });
});

server.listen(PORT, () => console.log('usage-monitor listening on ' + PORT));
