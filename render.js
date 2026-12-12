// Rendert Kalender (Google, ICS) + Wetter (Open-Meteo) als Graustufen-PNG für ein Kindle Paperwhite 4.
process.env.TZ = process.env.TZ_NAME || 'Europe/Berlin';

import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import ical from 'node-ical';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const fontDir = path.join(path.dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf');
GlobalFonts.registerFromPath(path.join(fontDir, 'DejaVuSans.ttf'), 'DV');
GlobalFonts.registerFromPath(path.join(fontDir, 'DejaVuSans-Bold.ttf'), 'DVB');
GlobalFonts.registerFromPath(path.join(fontDir, 'DejaVuSansCondensed.ttf'), 'DVC');

const demo = process.argv.includes('--demo');
const ICS_URL = process.env.ICS_URL;
const LAT = process.env.LAT || '50.7757'; // Standard: Hennef (Sieg), 53721
const LON = process.env.LON || '7.2833';
const CITY = process.env.CITY || 'Hennef';
// Kindle-Bildschirm ist 1072x1448 (Hochformat). Wird das Gerät im Querformat aufgestellt,
// wird das Bild um 90° gedreht gespeichert. ROTATE=0 für unrotiert, 90 oder 270.
const ROTATE = Number(process.env.ROTATE ?? 90);
// Geheimer Ordnername (GitHub-Secret DASH_PATH), damit die Bild-Adresse nicht erratbar ist.
const DASH_PATH = process.env.DASH_PATH || '';
if (DASH_PATH && !/^[A-Za-z0-9_-]{16,}$/.test(DASH_PATH)) {
  throw new Error('DASH_PATH muss mind. 16 Zeichen lang sein (nur Buchstaben, Zahlen, - und _)');
}
const OUT = process.env.OUT || (DASH_PATH ? `public/${DASH_PATH}/dashboard.png` : 'public/dashboard.png');

const W = 1448, H = 1072;
const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const DAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// ---------- Daten ----------
async function loadEvents(now) {
  const from = startOfDay(now);
  const to = addDays(from, 2);
  if (demo) return demoEvents(from);
  if (!ICS_URL) throw new Error('ICS_URL fehlt (Secret nicht gesetzt?)');
  const data = await ical.async.fromURL(ICS_URL);
  const out = [];
  for (const ev of Object.values(data)) {
    if (ev.type !== 'VEVENT') continue;
    if (ev.status === 'CANCELLED') continue;
    for (const inst of ical.expandRecurringEvent(ev, { from, to, expandOngoing: true })) {
      out.push({
        start: inst.start,
        end: inst.end,
        title: String(inst.summary?.val ?? inst.summary ?? '(ohne Titel)'),
        allDay: inst.isFullDay,
      });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

function demoEvents(from) {
  const t = (d, h, m = 0) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + d, h, m);
  return [
    { start: t(0, 0), end: t(9, 0), title: 'Franzi Urlaub (9 Tage insgesamt)', allDay: true },
    { start: t(0, 0), end: t(1, 0), title: 'Kita Notbetrieb', allDay: true },
    { start: t(0, 0), end: t(1, 0), title: 'Adventskalender: Plätzchen backen', allDay: true },
    { start: t(1, 0), end: t(2, 0), title: 'Fabian Büro', allDay: true },
    { start: t(0, 9), end: t(0, 9, 30), title: 'Daily Stand-up', allDay: false },
    { start: t(0, 11), end: t(0, 12), title: 'Redaktionskonferenz', allDay: false },
    { start: t(0, 14), end: t(0, 15, 30), title: 'Newsletter-Planung Q1 mit Marketing', allDay: false },
    { start: t(1, 10), end: t(1, 11), title: 'Kundengespräch', allDay: false },
    { start: t(1, 15), end: t(1, 16), title: '1:1 mit Teamleitung', allDay: false },
    { start: t(2, 0), end: t(3, 0), title: 'Feiertag Brückentag', allDay: true },
    { start: t(3, 9, 30), end: t(3, 11), title: 'Workshop Content-Strategie', allDay: false },
    { start: t(4, 13), end: t(4, 14), title: 'Abstimmung IT', allDay: false },
    { start: t(5, 10), end: t(5, 12), title: 'Jahresplanung 2027', allDay: false },
  ];
}

const WMO = (c) => {
  if (c === 0) return ['Klar', 'sun'];
  if (c <= 2) return ['Heiter', 'partly'];
  if (c === 3) return ['Bedeckt', 'cloud'];
  if (c === 45 || c === 48) return ['Nebel', 'fog'];
  if (c >= 51 && c <= 57) return ['Nieselregen', 'rain'];
  if (c >= 61 && c <= 67) return ['Regen', 'rain'];
  if (c >= 71 && c <= 77) return ['Schnee', 'snow'];
  if (c >= 80 && c <= 82) return ['Schauer', 'rain'];
  if (c === 85 || c === 86) return ['Schneeschauer', 'snow'];
  if (c >= 95) return ['Gewitter', 'storm'];
  return ['–', 'cloud'];
};

const PARTS = [['Morgens', 8], ['Mittags', 13], ['Abends', 19]];
const emptyWeather = () => ({
  now: { temp: 0, code: -1 },
  days: [0, 1].map(() => PARTS.map(([label, h]) => ({ label, h, temp: 0, code: -1, rain: 0 }))),
});

async function loadWeather() {
  if (demo) {
    const mk = (arr) => PARTS.map(([label, h], i) => ({ label, h, temp: arr[i][0], code: arr[i][1], rain: arr[i][2] }));
    return {
      now: { temp: 4, code: 3 },
      days: [mk([[2, 3, 10], [5, 61, 70], [3, 80, 40]]), mk([[1, 71, 60], [4, 0, 0], [0, 0, 0]])],
    };
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
    `&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code,precipitation_probability` +
    `&timezone=${encodeURIComponent(process.env.TZ)}&forecast_days=2`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
  const j = await r.json();
  const at = (dayOffset, h) => {
    const d = addDays(startOfDay(new Date()), dayOffset);
    const i = j.hourly.time.indexOf(`${dayKey(d)}T${pad(h)}:00`);
    if (i < 0) return { temp: 0, code: -1, rain: 0 };
    return {
      temp: Math.round(j.hourly.temperature_2m[i]),
      code: j.hourly.weather_code[i],
      rain: j.hourly.precipitation_probability[i] ?? 0,
    };
  };
  return {
    now: { temp: Math.round(j.current.temperature_2m), code: j.current.weather_code },
    days: [0, 1].map((d) => PARTS.map(([label, h]) => ({ label, h, ...at(d, h) }))),
  };
}

// ---------- Zeichnen ----------
const BLACK = '#000', DARK = '#333', MID = '#777', LIGHT = '#ccc', PAPER = '#fff';

function icon(ctx, kind, cx, cy, s) {
  ctx.save();
  ctx.strokeStyle = BLACK; ctx.fillStyle = BLACK; ctx.lineWidth = Math.max(3, s / 16); ctx.lineCap = 'round';
  const sun = (x, y, r) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r + s * 0.08), y + Math.sin(a) * (r + s * 0.08));
      ctx.lineTo(x + Math.cos(a) * (r + s * 0.2), y + Math.sin(a) * (r + s * 0.2));
      ctx.stroke();
    }
  };
  const cloud = (x, y, k) => {
    const lw = ctx.lineWidth;
    const shapes = (inset) => {
      const circ = [[-0.28, 0.05, 0.2], [0.0, -0.1, 0.28], [0.3, 0.05, 0.2]];
      ctx.beginPath();
      for (const [dx, dy, r] of circ) { ctx.moveTo(x + dx * k + r * k - inset, y + dy * k); ctx.arc(x + dx * k, y + dy * k, r * k - inset, 0, Math.PI * 2); }
      ctx.rect(x - 0.28 * k, y + 0.05 * k - 0.0 * k, 0.58 * k, 0.2 * k - inset);
      ctx.fill();
    };
    ctx.fillStyle = BLACK; shapes(0);
    ctx.fillStyle = PAPER; shapes(lw);
    ctx.fillStyle = BLACK;
  };
  if (kind === 'sun') sun(cx, cy, s * 0.22);
  else if (kind === 'partly') { sun(cx + s * 0.12, cy - s * 0.14, s * 0.16); cloud(cx - s * 0.04, cy + s * 0.1, s); }
  else if (kind === 'cloud') cloud(cx, cy, s);
  else if (kind === 'fog') {
    cloud(cx, cy - s * 0.1, s * 0.9);
    for (const dy of [0.28, 0.4]) { ctx.beginPath(); ctx.moveTo(cx - s * 0.35, cy + s * dy); ctx.lineTo(cx + s * 0.35, cy + s * dy); ctx.stroke(); }
  } else if (kind === 'rain') {
    cloud(cx, cy - s * 0.1, s * 0.9);
    for (const dx of [-0.22, 0, 0.22]) { ctx.beginPath(); ctx.moveTo(cx + dx * s, cy + s * 0.25); ctx.lineTo(cx + dx * s - s * 0.06, cy + s * 0.4); ctx.stroke(); }
  } else if (kind === 'snow') {
    cloud(cx, cy - s * 0.1, s * 0.9);
    for (const dx of [-0.22, 0, 0.22]) { ctx.beginPath(); ctx.arc(cx + dx * s, cy + s * 0.33, s * 0.035, 0, Math.PI * 2); ctx.fill(); }
  } else if (kind === 'storm') {
    cloud(cx, cy - s * 0.1, s * 0.9);
    ctx.beginPath(); ctx.moveTo(cx + s * 0.04, cy + s * 0.2); ctx.lineTo(cx - s * 0.08, cy + s * 0.34); ctx.lineTo(cx + s * 0.02, cy + s * 0.34); ctx.lineTo(cx - s * 0.06, cy + s * 0.46); ctx.stroke();
  }
  ctx.restore();
}

function ellipsize(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

function draw(now, events, weather, warn) {
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  const LEFT_W = 520;
  const PAD = 44;

  // Kopf: Wochentag (Schrift schrumpft, bis er in die Spalte passt) + Datum
  const dayName = DAYS[now.getDay()];
  let fs = 76;
  ctx.font = `${fs}px DVB`;
  while (ctx.measureText(dayName).width > LEFT_W - PAD - 36 && fs > 40) { fs -= 2; ctx.font = `${fs}px DVB`; }
  ctx.fillStyle = BLACK;
  ctx.fillText(dayName, PAD, 100);
  ctx.font = '40px DV'; ctx.fillStyle = DARK;
  ctx.fillText(`${now.getDate()}. ${MONTHS[now.getMonth()]} ${now.getFullYear()}`, PAD, 156);

  ctx.fillStyle = BLACK; ctx.fillRect(LEFT_W, 40, 3, H - 80);

  // ---- Wetter links: heute groß, morgen klein ----
  const RIGHT = LEFT_W - PAD;

  // Heute
  let top = 244;
  ctx.fillStyle = BLACK; ctx.font = '40px DVB';
  ctx.fillText('Heute', PAD, top);
  ctx.fillStyle = LIGHT; ctx.fillRect(PAD, top + 16, LEFT_W - 2 * PAD, 2);
  weather.days[0].forEach((p, i) => {
    const ry = top + 96 + i * 122;
    ctx.fillStyle = BLACK; ctx.font = '34px DVB';
    ctx.fillText(p.label, PAD, ry);
    ctx.fillStyle = MID; ctx.font = '24px DV';
    ctx.fillText(`${p.h} Uhr`, PAD, ry + 34);
    icon(ctx, WMO(p.code)[1], PAD + 250, ry - 8, 104);
    ctx.textAlign = 'right';
    ctx.fillStyle = BLACK; ctx.font = '58px DVB';
    ctx.fillText(`${p.temp}°`, RIGHT, ry + 6);
    ctx.fillStyle = MID; ctx.font = '26px DV';
    ctx.fillText(`${p.rain} %`, RIGHT, ry + 42);
    ctx.textAlign = 'left';
  });

  // Morgen
  top = 722;
  ctx.fillStyle = BLACK; ctx.font = '28px DVB';
  ctx.fillText('Morgen', PAD, top);
  ctx.fillStyle = LIGHT; ctx.fillRect(PAD, top + 12, LEFT_W - 2 * PAD, 2);
  weather.days[1].forEach((p, i) => {
    const ry = top + 64 + i * 72;
    ctx.fillStyle = BLACK; ctx.font = '23px DVB';
    ctx.fillText(p.label, PAD, ry);
    icon(ctx, WMO(p.code)[1], PAD + 190, ry - 8, 56);
    ctx.textAlign = 'right';
    ctx.fillStyle = BLACK; ctx.font = '34px DVB';
    ctx.fillText(`${p.temp}°`, PAD + 345, ry + 2);
    ctx.fillStyle = MID; ctx.font = '22px DV';
    ctx.fillText(`${p.rain} %`, RIGHT, ry + 2);
    ctx.textAlign = 'left';
  });

  // ---- Kalender rechts: heute groß, morgen klein ----
  const X0 = LEFT_W + 50, XR = W - PAD;
  const days = [startOfDay(now), addDays(startOfDay(now), 1)];
  const list = days.map((ds) => {
    const de = addDays(ds, 1);
    return events
      .filter((e) => e.start < de && e.end > ds)
      .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
  });
  const cleanTitle = (e) => {
    let t = e.title.replace(/\s*\(\d+\s*Tage?\s*insgesamt\)/i, '');
    if (e.allDay && e.end - e.start > 36 * 3600 * 1000) {
      const l = addDays(startOfDay(e.end), -1);
      t += ` (bis ${DAYS_SHORT[l.getDay()]} ${l.getDate()}.${l.getMonth() + 1}.)`;
    }
    return t;
  };

  // Ein Tagesblock: ganztägige Termine kompakt, dann Termine mit Uhrzeit
  const drawBlock = (di, title, y0, yLimit, s) => {
    ctx.fillStyle = BLACK; ctx.font = `${s.title}px DVB`;
    ctx.fillText(title, X0, y0);
    let y = y0 + 14;
    const items = list[di];
    ctx.font = `${s.timed.f}px DVB`;
    const tw = ctx.measureText('00:00').width + 34;
    if (!items.length) {
      y += s.timed.h;
      ctx.fillStyle = MID; ctx.font = `${s.timed.f}px DV`;
      ctx.fillText('Keine Termine', X0, y);
      return y;
    }
    for (let i = 0; i < items.length; i++) {
      const e = items[i];
      const sz = e.allDay ? s.allDay : s.timed;
      const reserve = i < items.length - 1 ? 44 : 0;
      if (y + sz.h > yLimit - reserve) {
        ctx.fillStyle = MID; ctx.font = '26px DV';
        y += 44;
        ctx.fillText(`+ ${items.length - i} weitere`, X0, y);
        return y;
      }
      y += sz.h;
      const past = !e.allDay && di === 0 && e.end < now;
      ctx.fillStyle = past ? MID : BLACK;
      if (e.allDay) {
        ctx.font = `${sz.f}px DV`;
        ctx.fillText('•', X0 + 6, y);
        ctx.fillText(ellipsize(ctx, cleanTitle(e), XR - X0 - 44), X0 + 38, y);
      } else {
        ctx.font = `${sz.f}px DVB`;
        ctx.fillText(hm(e.start), X0, y);
        ctx.font = `${sz.f}px DV`;
        ctx.fillText(ellipsize(ctx, cleanTitle(e), XR - X0 - tw), X0 + tw, y);
      }
    }
    return y;
  };

  const todaySizes = { title: 52, allDay: { f: 36, h: 56 }, timed: { f: 44, h: 76 } };
  const tomorrowSizes = { title: 32, allDay: { f: 25, h: 40 }, timed: { f: 29, h: 46 } };

  const endToday = drawBlock(0, 'Heute', 106, 770, todaySizes);
  const sepY = Math.min(endToday + 40, 790);
  ctx.fillStyle = LIGHT; ctx.fillRect(X0, sepY, XR - X0, 2);
  const tm = days[1];
  drawBlock(1, `Morgen, ${DAYS_SHORT[tm.getDay()]} ${tm.getDate()}.${tm.getMonth() + 1}.`, sepY + 50, H - 50, tomorrowSizes);

  ctx.fillStyle = MID; ctx.font = '20px DV'; ctx.textAlign = 'right';
  ctx.fillText(`Stand ${hm(now)}${warn ? ' · ' + warn : ''}`, XR, H - 20);
  ctx.textAlign = 'left';
  return c;
}

// ---------- Main ----------
const now = process.env.NOW ? new Date(process.env.NOW) : new Date();
let events = [], weather, warn = '';
try { events = await loadEvents(now); } catch (e) { console.error('Kalender:', e.message); if (!demo) warn = 'Kalender nicht erreichbar'; }
try { weather = await loadWeather(); } catch (e) { console.error('Wetter:', e.message); warn = (warn ? warn + ', ' : '') + 'Wetter nicht erreichbar'; weather = emptyWeather(); }
if (!demo && warn.includes('Kalender') && !events.length && !weather) process.exit(1);

let canvas = draw(now, events, weather, warn);
if (ROTATE) {
  const r = createCanvas(H, W);
  const rc = r.getContext('2d');
  rc.fillStyle = PAPER; rc.fillRect(0, 0, H, W);
  rc.translate(H / 2, W / 2);
  rc.rotate((ROTATE * Math.PI) / 180);
  rc.drawImage(canvas, -W / 2, -H / 2);
  canvas = r;
}

// In 8-bit Graustufen umwandeln (Kindle erwartet Graustufen ohne Alpha); PNG-Encoder von skia liefert RGBA,
// daher Graustufen-PNG von Hand schreiben.
import zlib from 'node:zlib';
const cw = canvas.width, ch = canvas.height;
const rgba = canvas.getContext('2d').getImageData(0, 0, cw, ch).data;
const raw = Buffer.alloc((cw + 1) * ch);
for (let y = 0; y < ch; y++) {
  raw[y * (cw + 1)] = 0;
  for (let x = 0; x < cw; x++) {
    const i = (y * cw + x) * 4;
    raw[y * (cw + 1) + 1 + x] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, cr]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(cw, 0); ihdr.writeUInt32BE(ch, 4); ihdr[8] = 8; ihdr[9] = 0; // 8 Bit, Graustufen
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, png);
console.log(`geschrieben: ${OUT} (${cw}x${ch}, ${png.length} Bytes)`);
