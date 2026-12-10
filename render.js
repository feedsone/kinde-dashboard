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
const OUT = process.env.OUT || 'public/dashboard.png';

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
    { start: t(0, 0), end: t(1, 0), title: 'Betriebsausflug Team Redaktion', allDay: true },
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

  // Kopf: Wochentag + Datum
  ctx.fillStyle = BLACK; ctx.font = '76px DVB';
  ctx.fillText(DAYS[now.getDay()], PAD, 100);
  ctx.font = '40px DV'; ctx.fillStyle = DARK;
  ctx.fillText(`${now.getDate()}. ${MONTHS[now.getMonth()]} ${now.getFullYear()}`, PAD, 156);

  ctx.fillStyle = BLACK; ctx.fillRect(LEFT_W, 40, 3, H - 80);

  // Wetter links: aktuell + Tagesverlauf heute / morgen
  ctx.fillStyle = MID; ctx.font = '26px DV';
  ctx.fillText(`${CITY.toUpperCase()}  ·  jetzt ${weather.now.temp}°, ${WMO(weather.now.code)[0]}`, PAD, 220);

  const blockTop = [290, 640];
  ['Heute', 'Morgen'].forEach((title, di) => {
    const top = blockTop[di];
    ctx.fillStyle = BLACK; ctx.font = '36px DVB';
    ctx.fillText(title, PAD, top);
    ctx.fillStyle = LIGHT; ctx.fillRect(PAD, top + 14, LEFT_W - 2 * PAD, 2);
    weather.days[di].forEach((p, i) => {
      const ry = top + 74 + i * 92;
      ctx.fillStyle = BLACK; ctx.font = '30px DVB';
      ctx.fillText(p.label, PAD, ry);
      ctx.fillStyle = MID; ctx.font = '22px DV';
      ctx.fillText(`${p.h} Uhr`, PAD, ry + 28);
      icon(ctx, WMO(p.code)[1], PAD + 205, ry - 6, 84);
      ctx.textAlign = 'right';
      ctx.fillStyle = BLACK; ctx.font = '46px DVB';
      ctx.fillText(`${p.temp}°`, PAD + 355, ry + 6);
      ctx.fillStyle = MID; ctx.font = '26px DV';
      ctx.fillText(`${p.rain} %`, LEFT_W - PAD, ry + 6);
      ctx.textAlign = 'left';
    });
  });

  // Kalender rechts: heute + morgen
  const X0 = LEFT_W + 50, XR = W - PAD;
  const days = [startOfDay(now), addDays(startOfDay(now), 1)];
  const list = days.map((ds) => {
    const de = addDays(ds, 1);
    return events.filter((e) => e.start < de && e.end > ds);
  });
  const lastDay = (e) => addDays(startOfDay(e.end), -1);
  const label = (e) => {
    let t = e.title;
    if (e.allDay && e.end - e.start > 36 * 3600 * 1000) {
      const l = lastDay(e);
      t += ` (bis ${DAYS_SHORT[l.getDay()]} ${l.getDate()}.${l.getMonth() + 1}.)`;
    }
    return t;
  };

  let y = 100;
  const drawBlock = (di, title, font, rowH, maxRows) => {
    ctx.fillStyle = BLACK; ctx.font = `${di === 0 ? 44 : 38}px DVB`;
    ctx.fillText(title, X0, y);
    y += 24;
    ctx.font = `${font}px DVB`;
    const tw = ctx.measureText('ganztägig').width + 28;
    const l = list[di];
    if (!l.length) {
      y += rowH;
      ctx.fillStyle = MID; ctx.font = `${font}px DV`;
      ctx.fillText('Keine Termine', X0, y);
      y += 12;
      return;
    }
    const shown = l.length > maxRows ? maxRows - 1 : l.length;
    l.slice(0, shown).forEach((e) => {
      y += rowH;
      const past = !e.allDay && di === 0 && e.end < now;
      ctx.fillStyle = past ? MID : BLACK;
      ctx.font = `${font}px DVB`;
      ctx.fillText(e.allDay ? 'ganztägig' : hm(e.start), X0, y);
      ctx.font = `${font}px DV`;
      ctx.fillText(ellipsize(ctx, label(e), XR - X0 - tw), X0 + tw, y);
    });
    if (l.length > shown) {
      y += rowH;
      ctx.fillStyle = MID; ctx.font = `${font - 6}px DV`;
      ctx.fillText(`+ ${l.length - shown} weitere`, X0, y);
    }
    y += 12;
  };

  drawBlock(0, 'Heute', 38, 68, 7);
  y += 30;
  ctx.fillStyle = LIGHT; ctx.fillRect(X0, y - 18, XR - X0, 2);
  y += 36;
  const tm = days[1];
  const maxRows = Math.max(2, Math.floor((H - 70 - y - 30) / 58));
  drawBlock(1, `Morgen, ${DAYS_SHORT[tm.getDay()]} ${tm.getDate()}.${tm.getMonth() + 1}.`, 34, 58, maxRows);

  ctx.fillStyle = MID; ctx.font = '20px DV'; ctx.textAlign = 'right';
  ctx.fillText(`Stand ${hm(now)}${warn ? ' · ' + warn : ''}`, XR, H - 20);
  ctx.textAlign = 'left';
  return c;
}

// ---------- Main ----------
const now = new Date();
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
