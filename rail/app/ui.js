import { feedLag, metres, net, load, KINDS, active, place, now, clock, setTime, isLive, dayOf, minuteOf, weekday, hhmm, live, liveFor, lateOf, currentRun, along, geom, fold, applyUpdates, DAY, IST } from './data.js';
import * as M from './map.js';
import * as T3 from './trains.js';
import * as W from './world.js';
import * as X2 from './extras.js';
import * as E from './more.js';
import * as C from './studio.js';
import * as Me from './me.js';
const { me } = Me;

const $ = s => document.querySelector(s), body = $('#body'), panel = $('#panel');
const store = { get: k => { try { return localStorage[k]; } catch { return null; } }, set: (k, v) => { try { localStorage[k] = v; } catch { } } };
let kn = store.get('railLanguage') === 'kn', view = { name: 'home' }, map, in3d = null;
let names = store.get('railNames') || 'local', soundOn = false, voiceOn = false, wxOn = true, wx = null, alarm = null;
const T = (en, k) => kn ? k : en;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sName = s => kn && s.kn ? s.kn : s.name;
const color = t => KINDS[t.kind].color, kName = k => T(KINDS[k].en, KINDS[k].kn);
const phone = () => innerWidth <= 760;
const DN = () => kn ? ['ಭಾ', 'ಸೋ', 'ಮಂ', 'ಬು', 'ಗು', 'ಶು', 'ಶ'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const days = mask => { const off = DN().filter((_, i) => !(mask >> i & 1)); return off.length === 1 ? T(`Daily except ${off[0]}`, `${off[0]} ಹೊರತು ಪ್ರತಿದಿನ`) : dayList(mask); };
const dayList = mask => mask === 127 ? T('Runs daily', 'ಪ್ರತಿದಿನ') : DN().filter((_, i) => mask >> i & 1).join(' · ');
const span = m => m < 60 ? `${m} ${T('min', 'ನಿಮಿಷ')}` : `${m / 60 | 0} ${T('h', 'ಗಂ')} ${m % 60} ${T('min', 'ನಿ')}`;

// ------------------------------------------------------------ live backend
const API = (new URLSearchParams(location.search).get('api') || window.RAIL_API || store.get('railApiUrl')
  || (['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://127.0.0.1:8000' : '')).replace(/\/$/, '');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayNo = s => { const [d, m, y] = s.split('-'); return Date.UTC(+y, MON.indexOf(m), +d) / DAY; };
const dayStr = n => { const d = new Date(n * DAY); return `${String(d.getUTCDate()).padStart(2, '0')}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}`; };
const post = async (p, d) => { const r = await fetch(API + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d || {}), signal: AbortSignal.timeout(35000) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || r.status); return j; };
const get = async p => { const r = await fetch(API + p, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return r.json(); };

async function pollMap() {
  if (!API) return;
  try {
    const d = await get('/api/map'), detail = new Map([...live.map].filter(([, v]) => v.detail));
    if (d.trains && Object.keys(d.trains).length) {
      live.map.clear();
      for (const [no, list] of Object.entries(d.trains)) for (const [date, delay, cancelled, state, hold, seen, read] of list) live.map.set(no + '@' + dayNo(date), { delay, cancelled: !!cancelled, state, hold, seen, read });
      for (const [k, v] of detail) if (Date.now() - v.got < 150000 || !live.map.get(k)?.state) live.map.set(k, v); else live.map.get(k).detail = v.detail;
      markOff();
      live.at = Date.parse(d.at); live.on = true; if (d.feed) { live.feed = d.feed; live.got = Date.now(); }
      active(now(), true); if (view.name === 'home') home();
    }
    setTimeout(pollMap, d.ready ? 60000 : 6000);
  } catch { live.on = false; setTimeout(pollMap, 60000); }
}
// Cancelled, diverted and cut-short runs, with the dates still to come.
const changes = new Map();                      // no -> Map(day -> [flags, text])
const changed = (t, day) => changes.get(t.no)?.get(day), isOff = (t, day) => !!((changed(t, day)?.[0] || 0) & 1);
function learn(no, dates) { const m = changes.get(no) || new Map(); for (const [d, v] of Object.entries(dates)) if (d) m.set(dayNo(d), v); changes.set(no, m); }
function markOff() { for (const [no, m] of changes) for (const [d, [f]] of m) if (f & 1) live.map.set(no + '@' + d, { delay: 0, cancelled: true }); }
async function pollChanges() {
  if (!API) return;
  try { const d = await get('/api/today'); for (const [no, dates] of Object.entries(d.trains || {})) learn(no, dates); markOff(); active(now(), true); if (view.name === 'changes') showChanges(); if (view.name === 'home') home(); setTimeout(pollChanges, d.ready ? 240000 : 20000); } catch { setTimeout(pollChanges, 120000); }
}
let tt = null;
async function pollTimetable() {
  if (!API) return;
  try { const d = await get('/api/updates'), n = applyUpdates(d.trains); tt = { checked: d.checked, of: d.of, changed: Object.keys(d.trains).length }; if (n) refresh(); } catch { }
  setTimeout(pollTimetable, 900000);
}
const FLAG = f => f & 1 ? T('Cancelled', 'ರದ್ದು') : f & 2 ? T('Diverted', 'ಮಾರ್ಗ ಬದಲಾವಣೆ') : f & 16 ? T('Rescheduled', 'ಸಮಯ ಬದಲಾವಣೆ') : f & 12 ? T('Part of route only', 'ಭಾಗಶಃ ಮಾರ್ಗ') : T('Changed', 'ಬದಲಾವಣೆ');
const stamp = s => { const m = /(\d\d):(\d\d)(?: (\d\d)-(\w{3}))?/.exec(s || ''); return m ? m : null; };
async function pollTrain(run) {
  if (!API || !isLive()) return;
  try {
    const d = await get(`/api/live?train=${run.t.no}&date=${dayStr(run.day)}`);
    if (!d.code || view.run !== run) return;
    const old = live.map.get(run.key) || {}; if (d.feed) { live.feed = Math.max(live.feed, d.feed); live.got = Date.now(); }
    live.map.set(run.key, Number.isFinite(d.delay) ? { delay: d.delay, state: d.state, hold: d.hold, seen: d.seen, read: Date.now() / 60000, detail: d, got: Date.now() } : { ...old, detail: d, got: Date.now() });
    const rake = d.stops?.map(s => s.coaches).find(Boolean);
    const cars = rake ? rake.split('-').filter(Boolean) : null; if (cars?.join() !== run.rake?.join()) run.rake = cars; T3.view.rake = run.rake;
    active(now(), true); showTrain();
  } catch { /* the timetable position stays */ }
}

// ------------------------------------------------------------ panel views
function go(name, extra = {}) { view = { name, ...extra }; panel.classList.remove('low'); body.scrollTop = 0; }
const trainRow = (t, right = '', sub) => `<button class="row" data-train="${t.no}"><span class="no" style="background:${color(t)}">${t.no}</span><div><b>${esc(t.name)}</b><small>${sub ?? esc(sName(t.from)) + ' → ' + esc(sName(t.to))}</small></div>${right && `<span class="r">${right}</span>`}</button>`;
const stationRow = s => `<button class="row" data-station="${esc(s.code)}"><span class="code">${esc(s.code)}</span><div><b>${esc(sName(s))}</b><small>${esc(s.state || '')}${s.state && s.trains.length ? ' · ' : ''}${s.trains.length ? s.trains.length + ' ' + T('trains', 'ರೈಲುಗಳು') : ''}</small></div></button>`;
const lateTxt = x => { const d = Math.round(x); return d > 4 ? `<span class="late">${T(`${span(d)} late`, `${span(d)} ತಡ`)}</span>` : `<span class="ok">${T('On time', 'ಸಮಯಕ್ಕೆ ಸರಿ')}</span>`; };

const offToday = () => { const d = dayOf(Date.now()); let n = 0; for (const m of changes.values()) if ((m.get(d)?.[0] || 0) & 1) n++; return n; };
function home() {
  if (view.name !== 'home') return;
  const c = {}; let n = 0, lateN = 0, known = 0;
  for (const r of active(now()).values()) { c[r.t.kind] = (c[r.t.kind] || 0) + 1; n++; const l = liveFor(r.t, r.day); if (l) { known++; if (lateOf(r.t, r.day, l) > 15) lateN++; } }
  const src = live.on && isLive()
    ? T(`${known.toLocaleString('en-IN')} with live delays, ${lateN.toLocaleString('en-IN')} running over 15 min late`, `${known} ರೈಲುಗಳ ಲೈವ್ ಮಾಹಿತಿ, ${lateN} ರೈಲು 15 ನಿಮಿಷಕ್ಕಿಂತ ತಡ`)
    : T('Placed by timetable. Live delays are not connected.', 'ವೇಳಾಪಟ್ಟಿ ಆಧಾರಿತ ಸ್ಥಾನ. ಲೈವ್ ಮಾಹಿತಿ ಸಂಪರ್ಕವಿಲ್ಲ.');
  body.innerHTML = `${hello()}<div class="pad"><div class="count"><b>${n.toLocaleString('en-IN')}</b><span>${isLive() ? T('trains running now', 'ರೈಲುಗಳು ಈಗ ಓಡುತ್ತಿವೆ') : T('trains running then', 'ರೈಲುಗಳು ಆ ಸಮಯದಲ್ಲಿ')}</span></div><p class="src">${src}</p></div>
  <div class="filters">${Object.keys(KINDS).map(k => `<button data-kind="${k}" class="${T3.view.hidden.has(k) ? 'off' : ''}" aria-pressed="${!T3.view.hidden.has(k)}"><i style="background:${KINDS[k].color}"></i><span>${kName(k)}</span><em>${c[k] || 0}</em></button>`).join('')}</div>
  <div class="quick"><button data-go="pnr"><svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2.5a1.5 1.5 0 0 0 0 3V16a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2.500a1.500 1.500 0 0 0 0-3zM14 6v12"/></svg>${T('PNR status', 'ಪಿಎನ್‌ಆರ್ ಸ್ಥಿತಿ')}</button><button data-go="changes"><svg viewBox="0 0 24 24"><path d="M12 3 2.500 20h19zM12 10v4.500M12 17.300v.1"/></svg>${T('Cancelled today', 'ಇಂದು ರದ್ದು')}${offToday() ? `<em>${offToday()}</em>` : ''}</button></div>
  <div><form class="pair" id="pair"><input name="a" list="stl" placeholder="${T('From station', 'ಇಂದ')}" value="${esc(view.a || '')}" autocomplete="off"><input name="b" list="stl" placeholder="${T('To station', 'ಗೆ')}" value="${esc(view.b || '')}" autocomplete="off"><button type="button" class="swap" title="${T('Swap', 'ಬದಲಿಸಿ')}"><svg viewBox="0 0 24 24"><path d="M8 4v15M4.5 15.5 8 19l3.5-3.5M16 20V5M12.5 8.5 16 5l3.5 3.5"/></svg></button><button class="btn main">${T('Find trains', 'ರೈಲು ಹುಡುಕಿ')}</button></form></div>`;
}

const score = (key, q) => key.startsWith(q) ? 0 : key.includes(' ' + q) ? 1 : key.includes(q) ? 2 : 9;
function findStations(q, n = 6) {
  q = fold(q); if (!q) return [];
  return net.stations.map(s => [s.code.toLowerCase() === q ? -1 : score(s.name.toLowerCase(), q) < 9 ? score(s.name.toLowerCase(), q) : score(s.key, q), s]).filter(x => x[0] < 9)
    .sort((a, b) => a[0] - b[0] || b[1].week - a[1].week).slice(0, n).map(x => x[1]);
}
function search(q) {
  const f = fold(q);
  if (!f) { go('home'); return home(); }
  if (/^\d{10}$/.test(f)) { $('#q').value = ''; return showPnr(f); }
  const words = f.split(/\s+/), st = findStations(q, 5);
  const tr = net.trains.filter(t => words.every(w => t.key.includes(w))).sort((a, b) => score(a.key, f) - score(b.key, f) || a.no.localeCompare(b.no)).slice(0, 40);
  go('search', { q });
  const blocks = [st.length && `<h3>${T('Stations', 'ನಿಲ್ದಾಣಗಳು')}</h3>${st.map(stationRow).join('')}`, tr.length && `<h3>${T('Trains', 'ರೈಲುಗಳು')}</h3>${tr.map(t => trainRow(t)).join('')}`].filter(Boolean);
  if (/^\d/.test(f)) blocks.reverse();
  body.innerHTML = blocks.join('') || `<p class="pad soft">${T(`Nothing matches “${esc(q)}”. Try a train number, or a station name or code.`, `“${esc(q)}” ಸಿಗಲಿಲ್ಲ. ರೈಲು ಸಂಖ್ಯೆ ಅಥವಾ ನಿಲ್ದಾಣದ ಹೆಸರು ಪ್ರಯತ್ನಿಸಿ.`)}</p>`;
}

function between(a, b) {
  const list = [];
  for (const [t, i] of a.trains) { const j = t.stops.findIndex((s, x) => x > i && s.s === b.id); if (j > 0) list.push([t, i, j]); }
  const day = dayOf(now());
  list.sort((x, y) => x[0].stops[x[1]].dep % 1440 - y[0].stops[y[1]].dep % 1440);
  const runs = ([t, i]) => t.mask >> weekday(day - (t.stops[i].dep / 1440 | 0)) & 1;
  go('between', { a: a.name, b: b.name });
  const row = ([t, i, j]) => trainRow(t, `<b>${hhmm(t.stops[i].dep)} → ${hhmm(t.stops[j].arr)}</b><small>${span(t.stops[j].arr - t.stops[i].dep)}</small>`, days(t.mask));
  const today = list.filter(runs), other = list.filter(x => !runs(x));
  body.innerHTML = `<div class="head"><div><h2>${esc(sName(a))} → ${esc(sName(b))}</h2><p class="soft">${list.length} ${T('direct trains', 'ನೇರ ರೈಲುಗಳು')}</p></div><button class="x" data-close aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div>`
    + (today.length ? `<h3>${T('Running today', 'ಇಂದು ಓಡುವ ರೈಲುಗಳು')}</h3>` + today.map(row).join('') : '') + (other.length ? `<h3>${T('Other days', 'ಇತರ ದಿನಗಳು')}</h3>` + other.map(row).join('') : '')
    + (list.length ? '' : `<p class="pad soft">${T('No direct train in the timetable.', 'ನೇರ ರೈಲು ಇಲ್ಲ. ಹತ್ತಿರದ ದೊಡ್ಡ ಜಂಕ್ಷನ್ ಪ್ರಯತ್ನಿಸಿ.')}</p>`);
  leave3d(); fit([[a.lon, a.lat], [b.lon, b.lat]]);
  setTimeout(() => { // the search for changes is heavier, so the direct trains appear first
    if (view.name !== 'between') return; const c = X2.connections(a, b, isOff), leg = (t, i, j) => `<button class="leg" data-train="${t.no}"><span class="no" style="background:${color(t)}">${t.no}</span><span>${hhmm(t.stops[i].dep)} ${esc(sName(net.stations[t.stops[i].s]))} → ${hhmm(t.stops[j].arr)} ${esc(sName(net.stations[t.stops[j].s]))}</span></button>`;
    if (c.length) body.insertAdjacentHTML('beforeend', `<h3>${T('With one change, next 24 hours', 'ಒಂದು ಬದಲಾವಣೆಯೊಂದಿಗೆ')}</h3>` + c.map(x => `<div class="trip"><p><b>${hhmm(x.dep)} → ${hhmm(x.arr)}</b> · ${span(x.total)}${x.dep >= 1440 ? ' · ' + T('tomorrow', 'ನಾಳೆ') : ''}</p>${leg(...x.a)}<small>${T(`Change at ${esc(sName(x.via))}, ${span(x.wait)} to spare`, `${esc(sName(x.via))} ನಲ್ಲಿ ಬದಲಿಸಿ, ${span(x.wait)} ಸಮಯ`)}</small>${leg(...x.b)}</div>`).join(''));
  }, 60);
}

// ------------------------------------------------------------ PNR
// The railway asks a small sum before it shows a booking. The passenger answers it; nothing is stored.
function showPnr(no = '') {
  go('pnr', { no }); leave3d();
  const head = `<div class="head"><div><h2>${T('PNR status', 'ಪಿಎನ್‌ಆರ್ ಸ್ಥಿತಿ')}</h2></div><button class="x" data-close aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div>`;
  body.innerHTML = head + `<form class="pnr" id="pnr"><input name="pnr" inputmode="numeric" maxlength="12" autocomplete="off" placeholder="${T('10-digit PNR', '10 ಅಂಕಿಯ ಪಿಎನ್‌ಆರ್')}" value="${esc(no)}"><div id="sum"></div><button class="btn main">${T('Check status', 'ಪರಿಶೀಲಿಸಿ')}</button><p class="src" id="pnrmsg">${API ? T('Straight from Indian Railways. Your PNR is not saved.', 'ಭಾರತೀಯ ರೈಲ್ವೆಯಿಂದ ನೇರವಾಗಿ. ನಿಮ್ಮ ಪಿಎನ್‌ಆರ್ ಉಳಿಸುವುದಿಲ್ಲ.') : T('PNR needs the live server, which is not connected.', 'ಲೈವ್ ಸರ್ವರ್ ಸಂಪರ್ಕವಿಲ್ಲ.')}</p></form><div id="pnrout"></div>`;
  if (API) newSum(); (no ? $('#pnr').pnr : $('#pnr').pnr).focus();
}
async function newSum() {
  const v = view; $('#sum').innerHTML = `<p class="src">${T('Getting the security question…', 'ಭದ್ರತಾ ಪ್ರಶ್ನೆ ಬರುತ್ತಿದೆ…')}</p>`;
  try { const d = await post('/api/pnr/start'); if (view !== v || !$('#sum')) return; v.sum = d.id; $('#sum').innerHTML = `<label>${T('Answer this sum', 'ಈ ಲೆಕ್ಕದ ಉತ್ತರ ಬರೆಯಿರಿ')}<span><img src="${esc(d.image)}" alt="${T('Security sum from Indian Railways', 'ಭದ್ರತಾ ಲೆಕ್ಕ')}"><input name="answer" autocomplete="off" inputmode="numeric" maxlength="6"><button type="button" data-newsum aria-label="${T('Another sum', 'ಬೇರೆ ಲೆಕ್ಕ')}"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6"/></svg></button></span></label>`; }
  catch (e) { if ($('#sum')) $('#sum').innerHTML = `<p class="late">${T('The railway PNR service is not answering. Try again in a minute.', 'ರೈಲ್ವೆ ಪಿಎನ್‌ಆರ್ ಸೇವೆ ಉತ್ತರಿಸುತ್ತಿಲ್ಲ.')}</p><button type="button" class="btn" data-newsum>${T('Try again', 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ')}</button>`; }
}
async function askPnr(f) {
  const no = f.pnr.value.replace(/\D/g, ''), msg = t => { $('#pnrmsg').innerHTML = `<span class="late">${t}</span>`; };
  if (no.length !== 10) { f.pnr.focus(); return msg(T('A PNR has 10 digits.', 'ಪಿಎನ್‌ಆರ್ 10 ಅಂಕಿಗಳು.')); } if (!f.answer?.value.trim()) { f.answer?.focus(); return msg(T('Answer the sum first.', 'ಮೊದಲು ಲೆಕ್ಕಕ್ಕೆ ಉತ್ತರಿಸಿ.')); }
  const b = f.querySelector('.main'); b.disabled = true; $('#pnrmsg').textContent = T('Checking…', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…');
  try {
    const d = await post('/api/pnr/check', { id: view.sum, pnr: no, answer: f.answer.value.trim() }); if (view.name !== 'pnr') return;
    if (d.error) { msg(d.error === 'answer' ? T('That answer was not right. Here is a new sum.', 'ಉತ್ತರ ತಪ್ಪು. ಹೊಸ ಲೆಕ್ಕ ಇಲ್ಲಿದೆ.') : d.error === 'expired' ? T('That sum expired. Here is a new one.', 'ಲೆಕ್ಕದ ಸಮಯ ಮುಗಿದಿದೆ.') : esc(d.message)); newSum(); return; }
    $('#pnrmsg').textContent = ''; newSum(); ticket(d);
  } catch (e) { msg(esc(e.message)); newSum(); } finally { b.disabled = false; }
}
function ticket(d) {
  const t = net.byNo.get(String(d.trainNumber || '').padStart(5, '0')), st = c => { const s = net.byCode.get(c); return s ? esc(sName(s)) : esc(c || ''); }, ok = x => /^(CNF|RAC|[A-Z]{1,3}\d+\/)/.test(x || '');
  const dj = new Date(d.dateOfJourney), date = isNaN(dj) ? esc(d.dateOfJourney) : dj.toLocaleDateString(kn ? 'kn-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  $('#pnrout').innerHTML = `<div class="ticket"><button class="row" ${t ? `data-train="${t.no}" data-coach="${esc(d.passengers.find(p => p.coach)?.coach || '')}"` : ''}><span class="no" style="background:${t ? color(t) : '#566471'}">${esc(d.trainNumber)}</span><div><b>${esc(t?.name || d.trainName)}</b><small>${st(d.boardingPoint || d.sourceStation)} → ${st(d.reservationUpto || d.destinationStation)}</small></div></button>
  <p class="pad">${date} · ${esc(d.journeyClass || '')}${d.quota ? ' · ' + esc(d.quota) : ''}<br><b>${esc(d.chartStatus || '')}</b></p>
  ${d.passengers.map((p, i) => `<div class="pax"><span>${T('Passenger', 'ಪ್ರಯಾಣಿಕ')} ${esc(p.n || i + 1)}</span><b class="${ok(p.current) ? 'ok' : 'late'}">${esc(p.current || '')}</b><small>${T('booked as', 'ಬುಕಿಂಗ್')} ${esc(p.booking || '')}</small></div>`).join('')}
  ${t ? `<div class="pad"><button class="btn main" style="width:100%" data-train="${t.no}" data-coach="${esc(d.passengers.find(p => p.coach)?.coach || '')}">${T('See my train and coach in 3D', 'ನನ್ನ ರೈಲು ಮತ್ತು ಕೋಚ್ 3D ಯಲ್ಲಿ ನೋಡಿ')}</button></div>` : ''}</div>`;
}

// ------------------------------------------------------------ cancelled and changed trains
function showChanges(keep = view.name === 'changes') {
  if (!keep) { go('changes', { f: 1 }); leave3d(); } const day = dayOf(Date.now()), top = body.scrollTop, list = { 1: [], 2: [] };
  for (const [no, m] of changes) { const t = net.byNo.get(no), v = m.get(day) || m.get(day - 1); if (t && v) list[v[0] & 1 ? 1 : 2].push([t, v, [...m].filter(([d, x]) => d > day && x[0] & 1).length]); }
  for (const k in list) list[k].sort((a, b) => b[0].km - a[0].km || a[0].no.localeCompare(b[0].no));
  body.innerHTML = `<div class="head"><div><h2>${T('Changes today', 'ಇಂದಿನ ಬದಲಾವಣೆಗಳು')}</h2><p class="soft">${T('Seen on railway station boards. The list grows as boards are read.', 'ನಿಲ್ದಾಣ ಫಲಕಗಳಿಂದ.')}</p></div><button class="x" data-close aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div>
  <div class="tabs"><button data-flag="1" class="${view.f === 1 ? 'on' : ''}">${T('Cancelled', 'ರದ್ದು')} ${list[1].length}</button><button data-flag="2" class="${view.f === 2 ? 'on' : ''}">${T('Diverted or cut short', 'ಮಾರ್ಗ ಬದಲು')} ${list[2].length}</button></div>`
    + (list[view.f].map(([t, v, more]) => trainRow(t, `<span class="late">${FLAG(v[0])}</span>${more ? `<small>${T(`${more} more days`, `ಇನ್ನೂ ${more} ದಿನ`)}</small>` : ''}`)).join('') || `<p class="pad soft">${API && live.on ? T('None seen so far today.', 'ಇಂದು ಇನ್ನೂ ಕಂಡುಬಂದಿಲ್ಲ.') : T('Waiting for the live server.', 'ಲೈವ್ ಸರ್ವರ್‌ಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.')}</p>`);
  body.scrollTop = top;
}

// ------------------------------------------------------------ train
const COACH = c => /^(ENG|LPR|LOCO)/.test(c) ? '#f0a59b' : /^H/.test(c) ? '#e8c9f5' : /^A/.test(c) ? '#c9d6fb' : /^(B|M|3A)/.test(c) ? '#bfe3f7' : /^(C|E)\d/.test(c) ? '#c8ecd9' : /^S\d/.test(c) ? '#f6dfae' : /^(PC|WCB)/.test(c) ? '#ffd0a8' : '#dfe5ea';
function openTrain(t, run, coach) {
  view.run = null; go('train', { t, run: run || nextRun(t) }); if (coach) view.coach = coach;
  T3.view.selected = t; T3.view.rake = null; T3.view.dim = true;
  history.replaceState(null, '', '#train=' + t.no);
  drawRoute(); showTrain(); freshen(t);
  const v = view, said = pollTrain(view.run); if (view.run.waiting || !place(view.run, now())) { leave3d(); routeMap(); return; }
  // Give the railway a moment to report the delay, so the ride starts at the right place.
  Promise.race([said, new Promise(r => setTimeout(r, 2500))]).then(() => { if (view === v && !view.run.waiting && place(view.run, now())) startRide('chase'); });
  if (!in3d) { const g = geom(view.run.t.hops[view.run.hop]), p = [0, 0]; along(t, view.run.hop, Math.min(view.run.s, g.len), p); map.flyTo({ center: p, zoom: 12.5, pitch: 55, duration: 2200 }); }
}
// Skip the days a train is known to be cancelled.
function nextRun(t) { const r = currentRun(t); if (!r.waiting || !isOff(t, r.day)) return r; for (let d = r.day + 1; d < r.day + 8; d++) if (t.mask >> weekday(d) & 1 && !isOff(t, d)) return { ...r, day: d, key: t.no + '@' + d, skipped: r.day }; return r; }
const routeMap = () => fit(view.t.stops.map(s => [net.stations[s.s].lon, net.stations[s.s].lat]));
/** Read this train's timetable and cancellation dates from the railway right now. */
async function freshen(t) {
  if (!API) return;
  const [a, b] = await Promise.allSettled([get('/api/recheck?train=' + t.no), get('/api/changes?train=' + t.no)]);
  if (b.value) { learn(t.no, b.value.dates); markOff(); }
  const n = a.value?.update ? applyUpdates({ [t.no]: a.value.update }) : 0; t.fresh = !!a.value?.checked;
  if (view.name === 'train' && view.t === t) { if (n || view.run.waiting) { view.run = nextRun(t); drawRoute(); } showTrain(); }
}
function drawRoute() {
  const t = view.t, lines = t.hops.map((h, i) => { const g = geom(h); return { type: 'Feature', properties: { c: color(t), o: i < (view.run.hop || 0) && !view.run.waiting ? .45 : 1 }, geometry: { type: 'LineString', coordinates: g.x.map((x, k) => [x, g.y[k]]) } }; });
  M.setRoute(lines, t.stops.map(s => ({ type: 'Feature', properties: { c: color(t), code: net.stations[s.s].code }, geometry: { type: 'Point', coordinates: [net.stations[s.s].lon, net.stations[s.s].lat] } })));
}
/** Say plainly how old the railway's last sighting is, and when the place shown is only an estimate. */
function seenTxt(l, t) {
  if (!l?.seen || l.state === 'E') return ''; const ago = Math.max(0, Math.round(Date.now() / 60000 - l.seen)), s = net.stations[t.stops[l.ix]?.s];
  const lag = Math.round(feedLag()), old = lag > 6 ? `<b class="late">${T(`Railway updates are running ${lag} min behind for all trains, so this place is an estimate`, `ರೈಲ್ವೆ ಮಾಹಿತಿ ಎಲ್ಲಾ ರೈಲುಗಳಿಗೂ ${lag} ನಿಮಿಷ ತಡವಾಗಿ ಬರುತ್ತಿದೆ, ಇದು ಅಂದಾಜು ಸ್ಥಾನ`)}</b>. ` : l.wait > 1 && s ? `<b class="late">${l.state === 'D' ? T(`Not yet reported at ${esc(s.name)}`, `${esc(sName(s))} ತಲುಪಿದ ವರದಿ ಇನ್ನೂ ಇಲ್ಲ`) : T(`Not yet reported leaving ${esc(s.name)}`, `${esc(sName(s))} ಬಿಟ್ಟ ವರದಿ ಇನ್ನೂ ಇಲ್ಲ`)}</b>. ` : '';
  return `<span class="seen ${ago > 15 ? 'old' : ''}">${T(`Last seen ${ago < 1 ? 'just now' : ago + ' min ago'}`, `ಕೊನೆಯ ವರದಿ ${ago < 1 ? 'ಈಗಷ್ಟೇ' : ago + ' ನಿಮಿಷ ಹಿಂದೆ'}`)}</span> ${old}`;
}
/** The small station the train is passing now, whether or not it stops there. */
function passing(run) {
  const p = [0, 0]; along(run.t, run.hop, run.s, p); const a = run.t.stops[run.hop].s, b = run.t.stops[run.hop + 1].s; let best = null, bd = 3500;
  for (const s of net.stations) { if (Math.abs(s.lat - p[1]) > .04 || s.id === a || s.id === b) continue; const d = metres(s.lon, s.lat, p[0], p[1]); if (d < bd) { bd = d; best = s; } }
  return best ? bd < 700 ? T(`Passing ${best.name}`, `${sName(best)} ದಾಟುತ್ತಿದೆ`) : T(`Near ${best.name}`, `${sName(best)} ಹತ್ತಿರ`) : '';
}
function status() {
  const { t, run } = view, ok = !run.waiting && place(run, now()), l = isLive() ? liveFor(t, run.day) : null, d = l?.detail;
  let head, sub;
  if (l?.cancelled) head = T('Cancelled today', 'ಇಂದು ರದ್ದು');
  else if (!ok) {
    const m = minuteOf(now(), run.day), k = Math.floor((run.day * DAY - IST - now()) / DAY) + 1;
    head = m < t.start ? T(`Leaves ${t.from.name} at ${hhmm(t.start)}${k > 0 ? ', ' + DN()[weekday(run.day)] : ''}`, `${sName(t.from)} ಇಂದ ${hhmm(t.start)} ಕ್ಕೆ ಹೊರಡುತ್ತದೆ${k > 0 ? ', ' + DN()[weekday(run.day)] : ''}`) : T(`Reached ${t.to.name}`, `${sName(t.to)} ತಲುಪಿದೆ`);
  } else {
    const nx = net.stations[t.stops[run.hop + 1].s], at = net.stations[t.stops[run.hop].s];
    if (run.moving) { const km = (geom(t.hops[run.hop]).len - run.s) / 1000; head = T(`${km < 1 ? 'Arriving at' : Math.round(km) + ' km to'} ${nx.name}`, `${sName(nx)} ${km < 1 ? 'ತಲುಪುತ್ತಿದೆ' : 'ಗೆ ' + Math.round(km) + ' ಕಿ.ಮೀ'}`); }
    else if (run.m >= t.end) head = T(`Reached ${t.to.name}`, `${sName(t.to)} ತಲುಪಿದೆ`);
    else head = T(`At ${(run.s > 0 ? nx : at).name}`, `${sName(run.s > 0 ? nx : at)} ನಿಲ್ದಾಣದಲ್ಲಿ`);
  }
  const by = ok && run.moving ? passing(run) : ''; if (by) head += `\n${by}`;
  if (d) sub = seenTxt(l, t) + `${T('Railway report', 'ರೈಲ್ವೆ ವರದಿ')}: ${esc(d.summary)}`;
  else if (l) sub = T('Position worked out from the live delay', 'ಲೈವ್ ವಿಳಂಬದ ಆಧಾರದಲ್ಲಿ ಸ್ಥಾನ');
  else sub = T('Position worked out from the timetable', 'ವೇಳಾಪಟ್ಟಿ ಆಧಾರದಲ್ಲಿ ಸ್ಥಾನ');
  const frac = run.waiting || !ok ? 0 : Math.max(0, Math.min(1, (run.m - t.start) / (t.end - t.start)));
  const [h1, h2] = head.split('\n'); return `<strong>${esc(h1)}</strong>${h2 ? `<span class="by">${esc(h2)}</span>` : ''}${l && !l.cancelled ? (l.wait > 1 && isLive() && feedLag() < 6 ? lateTxt(l.delay) + T(' when last seen', ' (ಕೊನೆಯ ವರದಿಯಂತೆ)') : lateTxt(lateOf(t, run.day, l))) + (ok && run.kmh > 1 ? ' · ' : '') : ''}${ok && run.kmh > 1 ? `<span class="num">${Math.round(run.kmh)} km/h</span>` : ''}<div class="src">${sub}</div><div class="bar"><i style="width:${frac * 100}%;background:${color(t)}"></i></div>`;
}
function notes(t, run) {
  const m = changes.get(t.no), day = dayOf(Date.now()), out = [], v = changed(t, run.day); if (v && !(v[0] & 1)) out.push(`<b class="late">${FLAG(v[0])}</b> ${esc(v[1])}`);
  const off = m ? [...m].filter(([d, x]) => d >= day && x[0] & 1).map(x => x[0]).sort((a, b) => a - b) : [], dd = d => { const x = new Date(d * DAY); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]}`; };
  if (off.length) out.push(`<b class="late">${T('Cancelled on', 'ರದ್ದಾದ ದಿನಗಳು')}</b> ${off.slice(0, 6).map(dd).join(', ')}${off.length > 6 ? T(` and ${off.length - 6} more days`, ` ಮತ್ತು ಇನ್ನೂ ${off.length - 6} ದಿನ`) : ''}`);
  if (t.updated) out.push(T('This timetable changed recently and has been updated.', 'ವೇಳಾಪಟ್ಟಿ ಇತ್ತೀಚೆಗೆ ಬದಲಾಗಿದೆ, ನವೀಕರಿಸಲಾಗಿದೆ.')); else if (t.fresh) out.push(T('Timetable checked with the railway just now.', 'ವೇಳಾಪಟ್ಟಿ ಈಗಷ್ಟೇ ಪರಿಶೀಲಿಸಲಾಗಿದೆ.'));
  return out.map(x => `<p class="src">${x}</p>`).join('');
}
function meetList() {
  const l = X2.meets(view.run); return l.length ? l.slice(0, 14).map(x => trainRow(x.t, `<b>${hhmm(minuteOf(x.at, dayOf(x.at)))}</b>`, `${x.same ? T('overtaking', 'ದಾಟುವಿಕೆ') : T('coming towards you', 'ಎದುರಿನಿಂದ')}, ${T('near', 'ಹತ್ತಿರ')} ${esc(sName(x.near))}`)).join('') : `<p class="pad soft">${T('None in the next 90 minutes.', 'ಮುಂದಿನ 90 ನಿಮಿಷಗಳಲ್ಲಿ ಇಲ್ಲ.')}</p>`;
}
async function heights() {
  const v = view, p = await X2.profile(v.t), hi = Math.max(...p.map(x => x[1])), lo = Math.min(...p.map(x => x[1])), K = p.at(-1)[0], px = x => x / K * 320, py = h => 84 - (h - lo) / Math.max(60, hi - lo) * 66, top = p.find(x => x[1] === hi), run = v.run.waiting ? 0 : (v.run.m - v.t.start) / (v.t.end - v.t.start);
  return `<div class="high"><svg viewBox="0 0 320 90" preserveAspectRatio="none"><path d="M0 90L${p.map(([k, h]) => px(k).toFixed(1) + ' ' + py(h).toFixed(1)).join('L')}L320 90Z" fill="${color(v.t)}" opacity=".22"/><path d="M${p.map(([k, h]) => px(k).toFixed(1) + ' ' + py(h).toFixed(1)).join('L')}" fill="none" stroke="${color(v.t)}" stroke-width="2" vector-effect="non-scaling-stroke"/>${run > 0 && run < 1 ? `<path d="M${run * 320} 0V90" stroke="currentColor" stroke-width="1.500" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` : ''}</svg><p class="src">${T(`Highest point ${Math.round(hi).toLocaleString('en-IN')} m, about ${Math.round(top[0])} km from ${esc(v.t.from.name)}. Lowest ${Math.round(lo)} m.`, `ಅತಿ ಎತ್ತರ ${Math.round(hi)} ಮೀ, ${esc(sName(v.t.from))} ಇಂದ ಸುಮಾರು ${Math.round(top[0])} ಕಿ.ಮೀ. ಕಡಿಮೆ ${Math.round(lo)} ಮೀ.`)}</p></div>`;
}
function watchAlarm() {
  if (!alarm) return; const t = net.byNo.get(alarm.no), left = t.stops[alarm.i].arr + lateOf(t, alarm.day) - minuteOf(Date.now(), alarm.day); if (left > 15) return;
  const n = net.stations[alarm.s].name, a = alarm; alarm = null; let k = 0; const ring = () => { if (k++ < 8 && $('#wake')) { X2.chime(); navigator.vibrate?.([400, 200, 400]); setTimeout(ring, 2600); } };
  const el = document.createElement('div'); el.id = 'wake'; el.className = 'card wake'; el.innerHTML = `<h2>${T(`${esc(n)} in ${Math.max(0, Math.round(left))} min`, `${esc(sName(net.stations[a.s]))} ಇನ್ನು ${Math.max(0, Math.round(left))} ನಿಮಿಷ`)}</h2><p>${T('Time to get ready.', 'ಸಿದ್ಧರಾಗಿ.')}</p><button class="btn main">${T('I am awake', 'ಎಚ್ಚರವಾಗಿದ್ದೇನೆ')}</button>`; el.querySelector('button').onclick = () => el.remove(); document.body.append(el); ring();
  if (window.Notification?.permission === 'granted') try { new Notification(`${n}: ${Math.max(0, Math.round(left))} min`, { body: t.no + ' ' + t.name, requireInteraction: true }); } catch { }
}
function showTrain() {
  const { t, run } = view, l = isLive() ? liveFor(t, run.day) : null, d = l?.detail, ok = !run.waiting && place(run, now()), top = body.scrollTop;
  const by = new Map((d?.stops || []).map(s => [s.code, s]));
  const L = t.stops.length - 1, km = t.stops[L].km;
  body.innerHTML = `<div id="tripb">${view.trip ? tripBanner(view.trip) : ''}</div><div class="head"><div><h2>${esc(t.name)}</h2><p class="soft"><span class="no" style="background:${color(t)}">${t.no}</span> ${kName(t.kind)} · ${days(t.mask)}</p></div><button class="x star ${me.fav.includes(t.no) ? 'on' : ''}" data-star aria-pressed="${me.fav.includes(t.no)}" aria-label="${T('Save this train', 'ಈ ರೈಲು ಉಳಿಸಿ')}"><svg viewBox="0 0 24 24"><path d="m12 3.500 2.600 5.500 6 .8-4.400 4.200 1.100 6L12 17l-5.300 3 1.100-6L3.400 9.800l6-.8z"/></svg></button><button class="x" data-close aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div>
  <div class="now" id="now">${status()}</div>
  <div class="pad" style="padding-bottom:4px"><div class="btns" style="margin:0">${ok ? in3d ? `<button class="btn main" data-route>${T('Route map', 'ಮಾರ್ಗ ನಕ್ಷೆ')}</button>` : `<button class="btn main" data-ride="chase">${T('Ride in 3D', '3D ಯಲ್ಲಿ ಸಾಗಿ')}</button>` : ''}<button class="btn" data-share>${T('Share my trip', 'ಪ್ರಯಾಣ ಹಂಚಿ')}</button></div>${notes(t, run)}</div>
  ${run.rake ? `<h3>${T('Coach order today', 'ಇಂದಿನ ಕೋಚ್ ಕ್ರಮ')}</h3><div class="rake">${run.rake.map(c => `<button data-seat="${esc(c)}" class="${view.coach === c ? 'on' : ''}" style="--c:${COACH(c)}">${esc(c)}</button>`).join('')}</div><p class="src" style="padding:0 16px">${T('Tap your coach to light it up in 3D.', 'ನಿಮ್ಮ ಕೋಚ್ ಒತ್ತಿ, 3D ಯಲ್ಲಿ ಹೊಳೆಯುತ್ತದೆ.')}</p>` : ''}
  ${shadeTxt(run)}
  <details data-d="mom" ${view.mom ? 'open' : ''}><summary>${T('Moments on this trip', 'ಈ ಪ್ರಯಾಣದ ಕ್ಷಣಗಳು')}</summary><div>${view.mom || ''}</div></details>
  <details data-d="win" ${view.win ? 'open' : ''} ${ok ? '' : 'hidden'}><summary>${T('Out of the window', 'ಕಿಟಕಿಯಿಂದ ಕಾಣುವುದು')}</summary><div>${view.win || ''}</div></details>
  <details data-d="meet" ${view.meet ? 'open' : ''} ${ok ? '' : 'hidden'}><summary>${T('Trains you will pass', 'ಎದುರಾಗುವ ರೈಲುಗಳು')}</summary><div>${view.meet || ''}</div></details>
  <details data-d="high" ${view.high ? 'open' : ''}><summary>${T('Hills and plains along the way', 'ದಾರಿಯ ಎತ್ತರ')}</summary><div>${view.high || ''}</div></details>
  <h3>${t.stops.length} ${T('stops', 'ನಿಲುಗಡೆಗಳು')} · ${km.toLocaleString('en-IN')} km · ${span(t.end - t.start)}</h3>
  <div class="alarm">${alarm?.no === t.no ? `<b>${T(`Alarm set for ${esc(net.stations[alarm.s].name)}`, `${esc(sName(net.stations[alarm.s]))} ಗೆ ಅಲಾರಂ`)}</b> <button data-noalarm>${T('Remove', 'ತೆಗೆ')}</button>` : ok ? T('Tap the bell to be woken 15 minutes before a stop. Keep this page open.', 'ನಿಲ್ದಾಣಕ್ಕೆ 15 ನಿಮಿಷ ಮುಂಚೆ ಎಚ್ಚರಿಸಲು ಗಂಟೆ ಒತ್ತಿ. ಈ ಪುಟ ತೆರೆದಿರಲಿ.') : ''}</div>
  <div class="line" style="--rc:${color(t)}">${t.stops.map((s, i) => {
    const st = net.stations[s.s], r = by.get(st.code), tm = i === L ? s.arr : s.dep, late = l ? lateOf(t, run.day, l) : 0, past = ok ? i < run.hop || (i === run.hop && run.s > 0) || run.m >= t.end : !run.waiting;
    const real = past ? stamp(i === L ? r?.arrived : r?.left || r?.arrived) : null, exp = real ? real[1] + ':' + real[2] : late > 4 && !past ? hhmm(tm + late) : null, here = ok && (run.moving ? false : (run.s > 0 ? run.hop + 1 : run.hop) === i);
    return `<button class="stop ${past && !here ? 'past' : ''} ${here ? 'here' : ''}" data-station="${esc(st.code)}"><time>${exp && exp !== hhmm(tm) ? `<span class="late">${exp}</span><s>${hhmm(tm)}</s>` : hhmm(tm)}</time><span class="dot"></span><div><b>${esc(sName(st))}</b><small>${s.km} km${i && i < L ? ` · ${T('stops', 'ನಿಲುಗಡೆ')} ${s.dep - s.arr} ${T('min', 'ನಿ')}` : ''}${tm >= 1440 ? ` · ${T('day', 'ದಿನ')} ${(tm / 1440 | 0) + 1}` : ''}</small></div><span class="pf">${r?.platform && r.platform !== '0' ? T('PF ', 'ಪ್ಲಾ. ') + esc(r.platform) : ''}</span>${ok && !past ? `<i class="bell ${alarm?.no === t.no && alarm.i === i ? 'on' : ''}" data-bell="${i}" role="button" aria-label="${T('Wake me before', 'ಎಚ್ಚರಿಸಿ')} ${esc(st.name)}"><svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4"/></svg></i>` : ''}</button>`;
  }).join('')}</div>`;
  body.scrollTop = top;
  const on = body.querySelector('.rake .on'), rk = on?.parentElement; if (rk) rk.scrollLeft = on.offsetLeft - rk.offsetLeft - rk.clientWidth / 2 + 20;
}

// ------------------------------------------------------------ station
async function openStation(s, fly = true) {
  go('station', { s, tab: 'dep' }); T3.view.selected = null; T3.view.dim = false; M.setRoute([], []);
  history.replaceState(null, '', '#station=' + s.code);
  showStation(); if (fly && W.spot(s)) enter3d({ station: s }, [s.lon, s.lat]); else if (fly) { leave3d(false); map.flyTo({ center: [s.lon, s.lat], zoom: 14, pitch: 50 }); }
  if (API && isLive()) try {
    const d = await get(`/api/station?code=${encodeURIComponent(s.code)}&hours=4`);
    if (view.s === s) { view.live = new Map((d.TrainsAtStation || []).map(x => [x.TrainNumber, x])); showStation(); }
  } catch { }
}
function showStation() {
  const { s, tab } = view, ms = now(), today = dayOf(ms), rows = [];
  for (const [t, i] of s.trains) {
    if (tab === 'dep' && i === t.stops.length - 1 || tab === 'arr' && !i) continue;
    const m = tab === 'dep' ? t.stops[i].dep : t.stops[i].arr;
    for (let day = today + 1; day >= today - 4; day--) {
      if (!(t.mask >> weekday(day) & 1)) continue;
      const l = isLive() ? liveFor(t, day) : null, away = m + (l ? lateOf(t, day, l) : 0) - minuteOf(ms, day);
      if (away > -3 && away < 720) rows.push([away, t, m, l, day]);
    }
  }
  rows.sort((a, b) => a[0] - b[0]);
  const names = [...new Set([s.lang !== 'en' && s.local, kn && s.kn, s.hi, s.name].filter(Boolean))].slice(-3), L = s.lang === 'en' || !s.lang ? 'en' : s.lang;
  body.innerHTML = `<div class="board">${names.map((n, i) => `<p lang="${i ? 'hi' : L}">${esc(n)}</p>`).join('')}<small>${esc(s.code)}${s.state ? ' · ' + esc(s.state) : ''}</small><button class="x" data-close aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div>
  ${in3d || !W.spot(s) ? '' : `<div class="pad" style="padding-bottom:0"><button class="btn main" style="width:100%" data-visit>${T('Walk around in 3D', '3D ಯಲ್ಲಿ ನೋಡಿ')}</button></div>`}
  <div class="tabs"><button data-tab="dep" class="${tab === 'dep' ? 'on' : ''}">${T('Departures', 'ನಿರ್ಗಮನ')}</button><button data-tab="arr" class="${tab === 'arr' ? 'on' : ''}">${T('Arrivals', 'ಆಗಮನ')}</button></div>`
    + (rows.slice(0, 60).map(([, t, m, l]) => {
      const r = view.live?.get(t.no), pf = r?.Platform && r.Platform !== '0' ? ` · ${T('PF', 'ಪ್ಲಾ.')} ${esc(r.Platform)}` : '';
      return trainRow(t, l?.cancelled ? `<span class="late">${T('Cancelled', 'ರದ್ದು')}</span>` : `<b>${hhmm(m)}</b><small>${l ? lateTxt(lateOf(t, day, l)) : ''}</small>`, (tab === 'dep' ? T('to ', '') + esc(sName(t.to)) + T('', ' ಗೆ') : T('from ', '') + esc(sName(t.from)) + T('', ' ಇಂದ')) + pf);
    }).join('') || `<p class="pad soft">${T('No trains in the next 12 hours.', 'ಮುಂದಿನ 12 ಗಂಟೆಗಳಲ್ಲಿ ರೈಲುಗಳಿಲ್ಲ.')}</p>`);
}

// ------------------------------------------------------------ camera
const pad = () => phone() ? { top: 70, bottom: innerHeight * .5, left: 20, right: 20 } : { top: 40, bottom: 100, left: innerWidth > 1000 ? 410 : 345, right: 85 };
function fit(pts) {
  const b = new maplibregl.LngLatBounds(); pts.forEach(p => b.extend(p));
  map.fitBounds(b, { padding: pad(), maxZoom: 12, pitch: phone() ? 0 : 40, bearing: 0, duration: 1800 });
}
const CAMS = { chase: ['Chase', 'ಹಿಂದಿನಿಂದ'], side: ['Side', 'ಪಕ್ಕದಿಂದ'], cab: ['Driver', 'ಚಾಲಕ'], window: ['Window seat', 'ಕಿಟಕಿ'], trackside: ['Trackside', 'ಹಳಿ ಪಕ್ಕ'], drone: ['Drone', 'ಡ್ರೋನ್'] };
const MORE = { lead: ['Face to face', 'ಎದುರಿನಿಂದ'], wheels: ['Wheels', 'ಚಕ್ರಗಳು'], roof: ['Rooftop', 'ಚಾವಣಿ'], crane: ['Crane', 'ಕ್ರೇನ್'], heli: ['Helicopter', 'ಹೆಲಿಕಾಪ್ಟರ್'], top: ['From above', 'ಮೇಲಿಂದ'], tele: ['Telephoto', 'ಟೆಲಿಫೋಟೋ'], wide: ['Landscape', 'ದೂರ ನೋಟ'], tail: ['Goodbye', 'ಬೀಳ್ಕೊಡುಗೆ'] };
const ICON = { film: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="12.500" height="10.500" rx="2"/><path d="m15.500 11 5.500-3v9l-5.500-3z"/></svg>', photo: '<svg viewBox="0 0 24 24"><path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg>', voice: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11h-8l-4.500 4v-4H4zM8 9h8M8 12h5"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700"/></svg>', clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/></svg>', snd: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/></svg>', horn: '<svg viewBox="0 0 24 24"><path d="M3 10v4l4 .5L19 19V5L7 9.500zM7 14.500V19h3v-3.700"/></svg>', tag: '<svg viewBox="0 0 24 24"><path d="M4 5h9l7 7-8 8-8-8zM8.500 9.500v.1"/></svg>' };
function startRide(cam) { W.state.cam = cam; const r = view.run, g = geom(r.t.hops[r.hop]), p = [0, 0]; along(r.t, r.hop, Math.min(r.s, g.len), p); enter3d({ run: r, cam, coach: view.coach }, p); }
/** Fade from the map into the ground-level world. */
async function enter3d(m, at) {
  const el = document.documentElement, pill = $('#wait'), was = W.isOpen(); in3d = m; bar(); panel.classList.add('low'); pill.textContent = m.station ? T(`Building ${m.station.name}…`, `${sName(m.station)} ಸಿದ್ಧವಾಗುತ್ತಿದೆ…`) : T('Going to the train…', 'ರೈಲಿನ ಬಳಿಗೆ…'); pill.hidden = false;
  if (was) $('#world').classList.remove('on'); else map.flyTo({ center: at, zoom: Math.max(13.5, map.getZoom()), pitch: 60, duration: 2200, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
  let ok = false; try { ok = await W.enter(m); } catch (e) { console.error(e); if (in3d === m) { in3d = null; W.leave(); el.classList.remove('in3d'); bar(); } }
  if (in3d !== m) return; pill.hidden = true; if (!ok) return;
  map.stop(); T3.view.paused = true; el.classList.add('in3d'); $('#world').classList.add('on'); if (view.name === 'train') showTrain(); if (view.name === 'station') showStation();
}
function leave3d(back = true) {
  if (!in3d) return; in3d = null; wx = W.state.weather = null; if (E.filming()) film(false); C.stopReel(); $('#angles')?.remove(); $('#card')?.remove(); window.speechSynthesis?.cancel(); $('#cap').hidden = true; const at = W.leave(); $('#wait').hidden = true; document.documentElement.classList.remove('in3d'); $('#world').classList.remove('on'); T3.view.paused = false; X2.sound(false); bar();
  if (at && back) map.jumpTo({ center: at, zoom: 13.5, pitch: 55 });
}
function bar() {
  const el = $('#ride'); el.hidden = !in3d; if (!in3d) return; const sl = [el.scrollLeft, $('#ride .cams')?.scrollLeft || 0], L = W.state.light === 'day', b = (k, on, i, en, k2) => `<button class="ic ${on ? 'on' : ''}" data-${k} title="${T(en, k2)}" aria-label="${T(en, k2)}">${ICON[i]}</button>`;
  el.innerHTML = (in3d.run ? `<span class="speed num"><span id="kmh">0</span> <small>km/h</small></span><span class="cams">${Object.entries(CAMS).map(([k, v]) => `<button data-cam="${k}" class="${k === W.state.cam ? 'on' : ''}">${T(...v)}</button>`).join('')}<button data-more class="${MORE[W.state.cam] ? 'on' : ''}">${MORE[W.state.cam] ? T(...MORE[W.state.cam]) : T('More angles', 'ಇನ್ನಷ್ಟು')}</button></span>` : `<span class="speed">${esc(sName(in3d.station))}</span>`)
    + b('light', !L, L ? 'sun' : 'clock', L ? 'Daylight. Tap for the real light now' : 'Real light now. Tap for daylight', 'ಬೆಳಕು') + (in3d.run ? b('names', W.state.labels, 'tag', 'Coach names', 'ಕೋಚ್ ಹೆಸರು') + b('sound', soundOn, 'snd', 'Rail sound', 'ಶಬ್ದ') + b('horn', false, 'horn', 'Horn', 'ಹಾರ್ನ್') + b('voice', voiceOn, 'voice', 'Station announcements', 'ನಿಲ್ದಾಣ ಘೋಷಣೆ') + b('film', false, 'film', 'Cinema: film and reel', 'ಸಿನಿಮಾ') : '') + b('photo', false, 'photo', 'Make a postcard', 'ಪೋಸ್ಟ್‌ಕಾರ್ಡ್ ಮಾಡಿ') + (wx ? `<button class="wx ${wxOn ? 'on' : ''}" data-wx title="${T('Real weather here now. Tap to switch it on or off', 'ಇಲ್ಲಿನ ಈಗಿನ ಹವಾಮಾನ')}">${wx.temp}° ${T(...E.skyWord(wx.code))}</button>` : '') + `<button class="ic" data-stop aria-label="${T('Back to the map', 'ನಕ್ಷೆಗೆ')}" title="${T('Back to the map', 'ನಕ್ಷೆಗೆ')}">${X}</button>`;
  el.scrollLeft = sl[0]; const c = $('#ride .cams'); if (c) c.scrollLeft = sl[1];
}
// ------------------------------------------------------------ film mode, postcards, announcements, weather
let capT = 0, crossed = null, said = '', reelAt = 0;
function caption(html, ms = 6000) { const c = $('#cap'); c.innerHTML = html; c.hidden = false; clearTimeout(capT); capT = setTimeout(() => { c.hidden = true; }, ms); }
function angles(b) {
  const old = $('#angles'); if (old) return old.remove(); const el = document.createElement('div'); el.id = 'angles'; el.className = 'card angles'; el.innerHTML = Object.entries(MORE).map(([k, v]) => `<button data-cam="${k}" class="${k === W.state.cam ? 'on' : ''}">${T(...v)}</button>`).join(''); document.body.append(el);
  el.onclick = e => { const c = e.target.closest('button'); if (c) { W.setCam(c.dataset.cam); el.remove(); bar(); } }; setTimeout(() => addEventListener('pointerdown', function off(e) { if (!el.contains(e.target) && !b.contains(e.target)) el.remove(); if (!el.isConnected) removeEventListener('pointerdown', off, true); }, true));
}
function film(on) {
  if (!in3d?.run) return; E.film(on, () => { const r = in3d?.run; if (!r) return E.film(false); if (reelAt++ % 2 === 0) { const n = nextStop(r); caption(`<b>${esc(kn ? KINDS[r.t.kind].kn + ' ' + r.t.no : r.t.name)}</b><small>${n ? `${Math.max(1, Math.round(n.left))} ${T('min to', 'ನಿಮಿಷ:')} ${esc(sName(n.st))}` : ''}</small>`, 7000); } });
  C.music(on && !studio.mute); $('#title')?.remove();
  if (on) { const t = in3d.run.t, h = document.createElement('div'); h.id = 'title'; h.className = 'title'; h.innerHTML = `<b>${esc(t.name)}</b><span>${esc(sName(t.from))}  →  ${esc(sName(t.to))}</span><small>${T('Tap anywhere to stop', 'ನಿಲ್ಲಿಸಲು ಎಲ್ಲಾದರೂ ಒತ್ತಿ')}</small>`; document.body.append(h); setTimeout(() => h.remove(), 6500); } else { $('#cap').hidden = true; bar(); }
}
addEventListener('pointerdown', e => { if (E.filming()) { e.preventDefault(); e.stopPropagation(); film(false); } }, true);
addEventListener('keydown', e => { if (e.key === 'Escape') { if (E.filming()) film(false); $('#card')?.remove(); $('#angles')?.remove(); } });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && E.filming()) film(false); });
const nextStop = r => { if (r.waiting) return null; const i = r.moving || r.s > 0 ? r.hop + 1 : r.hop, s = r.t.stops[i]; return s ? { i, st: net.stations[s.s], left: s.arr - r.m, at: !r.moving && r.m >= s.arr - .2 } : null; };
function speakNext(force) {
  const r = in3d?.run; if (!voiceOn || !r) return; const n = nextStop(r); if (!n) return; const k = r.t.no + n.i + (n.at ? 'at' : 'to'); if (said === k || !force && !n.at && n.left > 4) return; if (!n.at && !force && clock.rate > 10) return; said = k;
  E.announce(n.st, n.at ? 'here' : 'soon', kn); caption(`<small>${n.at ? T('Now at', 'ಈಗ') : T('Next station', 'ಮುಂದಿನ ನಿಲ್ದಾಣ')}</small><b>${esc(n.st.name)}</b><small>${[...new Set([n.st.kn, n.st.hi, n.st.local].filter(Boolean))].map(esc).join(' · ')}</small>`, 9000);
}
async function skyNow() {
  if (!in3d || !W.isOpen()) return; if (!isLive()) { if (wx) { wx = W.state.weather = null; bar(); } return; }
  const at = W.here(), was = wx, m = in3d; if (!at) return; const w = await E.weather(...at); if (in3d !== m) return; wx = w; W.state.weather = wxOn ? w : null; if (w !== was) bar();
}
setInterval(skyNow, 4000); setInterval(() => speakNext(), 1500);
// ------------------------------------------------------------ sheets: one dialog at a time
function sheet(html, cls = '') { $('#card')?.remove(); const el = document.createElement('div'); el.id = 'card'; el.className = 'cardbox ' + cls; el.innerHTML = `<div class="card" role="dialog" aria-modal="true">${html}</div>`; el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-x]')) el.remove(); }); document.body.append(el); return el; }
const seg = (name, items, on) => `<div class="seg" data-seg="${name}">${Object.entries(items).map(([k, v]) => `<button type="button" data-v="${k}" class="${k === on ? 'on' : ''}">${Array.isArray(v) ? T(v[0], v[1]) : v}</button>`).join('')}</div>`;
const studio = { style: 'classic', tall: '', feel: 'home', words: '', dear: '', n: 0, light: 'day' };
/** Everything a card or a reel says about the ride (or station) on view, in the chosen language. */
function cardFacts(m, lang) {
  const t = m.run?.t, d = new Date(now() + IST), s = m.station || nextStop(m.run)?.st || t.to, nm = x => C.named(x, lang);
  return { no: t?.no || '', color: t ? color(t) : '#1267e8', name: t ? (lang === 'kn' && kn ? kName(t.kind) : t.name) : nm(s), from: t ? nm(t.from) : s.state || '', to: t ? nm(t.to) : '', near: t ? nm(s) : '', code: s.code, date: `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`, time: hhmm(d.getUTCHours() * 60 + d.getUTCMinutes()), words: (studio.words || C.line(studio.feel, lang, studio.n)).trim(), dear: studio.dear.trim(), by: me.name };
}
function studioForm(film) {
  const lang = me.lang || (kn ? 'kn' : 'en');
  return `<p class="lab">${T('Feeling', 'ಭಾವನೆ')}</p>${seg('feel', C.FEEL, studio.feel)}<p class="lab">${T('Language', 'ಭಾಷೆ')}</p>${seg('lang', C.LANGS, lang)}
  <label class="lab" for="sw">${T('Your words', 'ನಿಮ್ಮ ಮಾತು')} <button type="button" class="lnk" data-more>${T('Another line', 'ಬೇರೆ ಸಾಲು')}</button></label><textarea id="sw" rows="2" maxlength="140">${esc(studio.words || C.line(studio.feel, lang, studio.n))}</textarea>
  <div class="two"><label class="lab">${T('To', 'ಯಾರಿಗೆ')}<input id="sd" maxlength="24" placeholder="${T('Amma, Ravi…', 'ಅಮ್ಮ, ರವಿ…')}" value="${esc(studio.dear)}"></label><label class="lab">${T('From', 'ಯಾರಿಂದ')}<input id="sb" maxlength="24" placeholder="${T('Your name', 'ನಿಮ್ಮ ಹೆಸರು')}" value="${esc(me.name)}"></label></div>
  ${film ? '' : `<p class="lab">${T('Style', 'ಶೈಲಿ')}</p>${seg('style', C.STYLES, studio.style)}${seg('tall', { '': ['Post 4:5', 'ಪೋಸ್ಟ್ 4:5'], y: ['Status 9:16', 'ಸ್ಟೇಟಸ್ 9:16'] }, studio.tall)}`}<p class="lab">${T('Light', 'ಬೆಳಕು')}</p>${seg('light', C.LOOKS, studio.light)}`;
}
/** Wire the shared fields; `change(what)` runs after every edit. */
function studioWire(el, change) {
  const sw = el.querySelector('#sw'), lang = () => me.lang || (kn ? 'kn' : 'en'), fill = () => { studio.words = ''; sw.value = C.line(studio.feel, lang(), studio.n); };
  el.addEventListener('click', e => { const b = e.target.closest('.seg button'); if (e.target.closest('[data-more]')) { studio.n++; fill(); return change('words'); } if (!b) return; const k = b.parentElement.dataset.seg, v = b.dataset.v; for (const x of b.parentElement.children) x.classList.toggle('on', x === b); if (k === 'cam') { W.setCam(v); return change('cam'); } if (k === 'lang') { me.lang = v; Me.keep(); fill(); } else { studio[k] = v; if (k === 'feel') { studio.n = 0; fill(); } } if (k === 'light') W.state.light = v; change(k); });
  let wait = 0; el.addEventListener('input', () => { studio.words = sw.value; studio.dear = el.querySelector('#sd').value; me.name = el.querySelector('#sb').value.trim(); Me.keep(); clearTimeout(wait); wait = setTimeout(() => change('text'), 250); });
}
const ANGLE = { chase: ['Chase', 'ಹಿಂದಿನಿಂದ'], lead: ['Face to face', 'ಎದುರಿನಿಂದ'], side: ['Side', 'ಪಕ್ಕದಿಂದ'], wide: ['Landscape', 'ದೂರ ನೋಟ'], window: ['Window', 'ಕಿಟಕಿ'], heli: ['Helicopter', 'ಹೆಲಿಕಾಪ್ಟರ್'], tele: ['Telephoto', 'ಟೆಲಿಫೋಟೋ'], top: ['From above', 'ಮೇಲಿಂದ'] };
async function postcard() {
  const m = in3d, was = { cam: W.state.cam, light: W.state.light }; if (!m) return; studio.light = C.LOOKS[W.state.light] ? W.state.light : 'day';
  const el = sheet(`<div class="stu"><div class="pre"><img alt="${T('Card preview', 'ಕಾರ್ಡ್ ಮುನ್ನೋಟ')}"></div><div class="sopts"><div class="sh"><h2>${T('Make your card', 'ನಿಮ್ಮ ಕಾರ್ಡ್ ಮಾಡಿ')}</h2><button class="x" data-x aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div>${m.run ? `<p class="lab">${T('Angle', 'ಕೋನ')}</p>${seg('cam', ANGLE, was.cam)}` : ''}${studioForm()}<div class="btns"><a class="btn main" data-save>${T('Save picture', 'ಚಿತ್ರ ಉಳಿಸಿ')}</a><button class="btn" data-send>${T('Share', 'ಹಂಚಿ')}</button></div></div></div>`, 'wide');
  let shot = null, url = '', file = null, turn = 0, ripe = 0; const img = el.querySelector('img'), save = el.querySelector('[data-save]'), send = el.querySelector('[data-send]');
  const draw = async k => {
    const my = ++turn, t = performance.now(); if (['cam', 'light', 'tall'].includes(k)) { shot = null; ripe = Math.max(ripe, t + (k === 'cam' ? 1300 : k === 'light' ? 700 : 0)); }
    if (!shot) { if (ripe > t) await new Promise(q => setTimeout(q, ripe - t)); if (my !== turn || in3d !== m) return; shot = W.photo(1080, studio.tall ? 1500 : 1100); }
    const c = await C.card(shot, { ...cardFacts(m, me.lang || (kn ? 'kn' : 'en')), style: studio.style, tall: !!studio.tall }), blob = await new Promise(q => c.toBlob(q, 'image/jpeg', .93)); if (my !== turn) return;
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); file = new File([blob], `karnata-rail-${m.run?.t.no || m.station.code}.jpg`, { type: 'image/jpeg' }); img.src = url; save.href = url; save.download = file.name; send.hidden = !navigator.canShare?.({ files: [file] });
  };
  studioWire(el, draw); send.onclick = () => navigator.share({ files: [file] }).catch(() => { }); draw();
  const gone = new MutationObserver(() => { if (!el.isConnected) { gone.disconnect(); if (in3d === m) { W.state.light = was.light; if (was.cam !== W.state.cam && m.run) W.setCam(was.cam); bar(); } if (url) setTimeout(() => URL.revokeObjectURL(url), 2000); } }); gone.observe(document.body, { childList: true });
}
/** Film mode and the reel recorder share one sheet. */
function cinema() {
  const m = in3d; if (!m?.run) return; studio.light = C.LOOKS[W.state.light] ? W.state.light : 'day';
  const el = sheet(`<div class="sh"><h2>${T('Cinema', 'ಸಿನಿಮಾ')}</h2><button class="x" data-x aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div><p class="lab">${T('Light', 'ಬೆಳಕು')}</p>${seg('light', C.LOOKS, studio.light)}<label class="chk"><input type="checkbox" id="mus" ${studio.mute ? '' : 'checked'}> ${T('Soft music', 'ಮೃದು ಸಂಗೀತ')}</label><div class="btns"><button class="btn main" data-play>${T('Play full-screen film', 'ಪೂರ್ಣ ಪರದೆ ಚಿತ್ರ')}</button></div>
  ${C.canReel() ? `<hr><h3 class="rh">${T('Or make a 15-second reel to share', 'ಅಥವಾ 15 ಸೆಕೆಂಡಿನ ರೀಲ್ ಮಾಡಿ')}</h3><details class="ed"><summary>${T('Words, language and names', 'ಮಾತು, ಭಾಷೆ, ಹೆಸರು')}</summary><div>${studioForm(true).replace(/<p class="lab">[^<]*<\/p><div class="seg" data-seg="light">.*$/s, '')}</div></details><div class="btns"><button class="btn" data-reel>${T('Record reel', 'ರೀಲ್ ರೆಕಾರ್ಡ್')}</button></div>` : ''}`);
  if (el.querySelector('#sw')) studioWire(el, () => { }); else el.addEventListener('click', e => { const b = e.target.closest('.seg button'); if (b) { W.state.light = studio.light = b.dataset.v; for (const x of b.parentElement.children) x.classList.toggle('on', x === b); } });
  el.querySelector('[data-play]').onclick = () => { studio.mute = !el.querySelector('#mus').checked; el.remove(); film(true); };
  const go = el.querySelector('[data-reel]'); if (go) go.onclick = () => { el.remove(); makeReel(m); };
}
async function makeReel(m) {
  const root = document.documentElement, o = cardFacts(m, me.lang || (kn ? 'kn' : 'en')), hud = document.createElement('div'); hud.className = 'rec'; hud.innerHTML = `<b></b><i></i><button>${T('Stop', 'ನಿಲ್ಲಿಸಿ')}</button>`; document.body.append(hud); hud.querySelector('button').onclick = C.stopReel; root.classList.add('reeling');
  let blob = null; try { blob = await C.reel(o, 15, q => { hud.querySelector('b').textContent = T('Recording', 'ರೆಕಾರ್ಡಿಂಗ್') + ' ' + Math.round(q * 100) + '%'; hud.querySelector('i').style.width = q * 100 + '%'; }); } catch (e) { console.error(e); } root.classList.remove('reeling'); hud.remove(); bar(); if (!blob) { if (in3d === m) caption(T('No reel was made.', 'ರೀಲ್ ಆಗಲಿಲ್ಲ.'), 4000); return; }
  const mp4 = blob.type.includes('mp4'), url = URL.createObjectURL(blob), file = new File([blob], `karnata-rail-${o.no}.${mp4 ? 'mp4' : 'webm'}`, { type: blob.type }), el = sheet(`<video src="${url}" controls autoplay loop playsinline></video><div class="btns"><a class="btn main" href="${url}" download="${file.name}">${T('Save reel', 'ರೀಲ್ ಉಳಿಸಿ')}</a>${navigator.canShare?.({ files: [file] }) ? `<button class="btn" data-send>${T('Share', 'ಹಂಚಿ')}</button>` : ''}<button class="btn" data-x>${T('Close', 'ಮುಚ್ಚಿ')}</button></div>`);
  el.addEventListener('click', e => { if (e.target.closest('[data-send]')) navigator.share({ files: [file] }).catch(() => { }); });
}
// ------------------------------------------------------------ sharing a trip
function tripSheet() {
  const { t, run } = view, st = t.stops.map((s, i) => [i, net.stations[s.s]]), here = run.waiting ? 0 : Math.min(run.hop + 1, t.stops.length - 1), mine = me.trip?.no === t.no && me.trip.day === run.day ? me.trip : null, opt = (l, on) => l.map(([, s]) => `<option value="${esc(s.code)}" ${s.code === on ? 'selected' : ''}>${esc(sName(s))}</option>`).join('');
  const el = sheet(`<div class="sh"><h2>${T('Share my trip', 'ನನ್ನ ಪ್ರಯಾಣ ಹಂಚಿ')}</h2><button class="x" data-x aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div><p class="soft">${T('They open the link and see your train move, with a live countdown to your station.', 'ಲಿಂಕ್ ತೆರೆದರೆ ನಿಮ್ಮ ರೈಲು ಸಾಗುವುದು, ನೀವು ತಲುಪುವ ಸಮಯ ಲೈವ್ ಕಾಣುತ್ತದೆ.')}</p>
  <form id="tf"><label class="lab">${T('Your name', 'ನಿಮ್ಮ ಹೆಸರು')}<input name="who" maxlength="30" value="${esc(me.name)}" autocomplete="given-name"></label><div class="two"><label class="lab">${T('Boarding', 'ಹತ್ತುವುದು')}<select name="from">${opt(st.slice(0, -1), mine?.from || t.from.code)}</select></label><label class="lab">${T('Getting down', 'ಇಳಿಯುವುದು')}<select name="to">${opt(st.slice(Math.max(1, here)), mine?.to || t.to.code)}</select></label></div>
  <label class="lab">${T('A message', 'ಒಂದು ಮಾತು')}<input name="msg" maxlength="140" placeholder="${T('Amma, keep dinner ready!', 'ಅಮ್ಮ, ಊಟ ರೆಡಿ ಇಡು!')}" value="${esc(mine?.msg || '')}"></label><div class="btns"><button class="btn main">${navigator.share ? T('Share', 'ಹಂಚಿ') : T('Copy link', 'ಲಿಂಕ್ ನಕಲಿಸಿ')}</button><a class="btn" data-wa target="_blank" rel="noopener">WhatsApp</a></div><p class="src">${T('The trip is also pinned to your home screen here. Anyone with the link can see it; names are not stored on our server.', 'ಈ ಪ್ರಯಾಣ ನಿಮ್ಮ ಮುಖಪುಟದಲ್ಲೂ ಇರುತ್ತದೆ. ಲಿಂಕ್ ಇರುವ ಯಾರಾದರೂ ನೋಡಬಹುದು; ಹೆಸರುಗಳು ಸರ್ವರ್‌ನಲ್ಲಿ ಉಳಿಯುವುದಿಲ್ಲ.')}</p></form>`);
  const F = el.querySelector('form'), read = () => { const x = { no: t.no, day: run.day, from: F.from.value, to: F.to.value, who: F.who.value.trim(), msg: F.msg.value.trim() }, r = Me.reach(x), link = Me.tripLink(t, run.day, x), nm = sName(net.byCode.get(x.to)); return { x, ok: t.stops.findIndex(s => net.stations[s.s].code === x.from) < t.stops.findIndex(s => net.stations[s.s].code === x.to), link, text: T(`${x.who || 'I'} ${x.who ? 'is' : 'am'} on ${t.name} (${t.no}), reaching ${nm} around ${hhmm(r.at)}.`, `${x.who || 'ನಾನು'} ${t.no} ರೈಲಿನಲ್ಲಿ, ಸುಮಾರು ${hhmm(r.at)} ಕ್ಕೆ ${nm}.`) + (x.msg ? ' ' + x.msg : '') }; };
  const save = o => { me.name = o.x.who || me.name; me.trip = o.x; Me.keep(); }, bad = o => { if (!o.ok) { F.to.focus(); F.querySelector('.src').textContent = T('Choose a getting-down station after the boarding station.', 'ಹತ್ತುವ ನಿಲ್ದಾಣದ ನಂತರದ ನಿಲ್ದಾಣ ಆರಿಸಿ.'); } return !o.ok; };
  F.onsubmit = async e => { e.preventDefault(); const o = read(), b = F.querySelector('.btn.main'); if (bad(o)) return; save(o); if (navigator.share) { try { await navigator.share({ text: o.text, url: o.link }); el.remove(); return; } catch (x) { if (x.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(o.text + ' ' + o.link); b.textContent = T('Link copied', 'ನಕಲಿಸಲಾಗಿದೆ'); } catch { prompt(T('Copy this link', 'ಈ ಲಿಂಕ್ ನಕಲಿಸಿ'), o.link); } };
  const wa = el.querySelector('[data-wa]'); wa.onclick = e => { const o = read(); if (bad(o)) return e.preventDefault(); save(o); wa.href = 'https://wa.me/?text=' + encodeURIComponent(o.text + ' ' + o.link); };
}
const inTime = m => m < 1 ? T('any moment now', 'ಈಗಲೇ') : T(`in ${span(Math.round(m))}`, `ಇನ್ನು ${span(Math.round(m))}`);
/** The banner somebody sees when a trip was shared with them (or their own trip). */
function tripBanner(x, own) {
  const r = x && Me.reach(x); if (!r) return ''; const who = esc(x.who || T('Your traveller', 'ನಿಮ್ಮವರು')), at = esc(sName(r.st)), done = r.left < -1;
  const head = own ? done ? T(`You have reached ${at}`, `ನೀವು ${at} ತಲುಪಿದ್ದೀರಿ`) : T(`You reach ${at}`, `ನೀವು ${at} ತಲುಪುವುದು`) : done ? T(`${who} has reached ${at}`, `${who} ${at} ತಲುಪಿದ್ದಾರೆ`) : r.gone ? T(`${who} is on the way to ${at}`, `${who} ${at} ಗೆ ಬರುತ್ತಿದ್ದಾರೆ`) : T(`${who} is travelling to ${at}`, `${who} ${at} ಗೆ ಹೊರಡಲಿದ್ದಾರೆ`);
  return `<div class="trip2"><small>${head}</small>${done ? '' : `<strong>${inTime(r.left)}</strong><small>${T('around', 'ಸುಮಾರು')} ${hhmm(r.at)}${r.t.stops[r.i].km ? ` · ${esc(r.t.name)}` : ''}</small>`}<div class="bar"><i style="width:${r.frac * 100}%;background:var(--sign)"></i></div>${x.msg && !own ? `<p>“${esc(x.msg)}”</p>` : ''}</div>`;
}
function hello() {
  const h = new Date(Date.now() + IST).getUTCHours(), g = h < 4 || h >= 21 ? T('Good night', 'ಶುಭ ರಾತ್ರಿ') : h < 12 ? T('Good morning', 'ಶುಭೋದಯ') : h < 17 ? T('Good afternoon', 'ಶುಭ ಮಧ್ಯಾಹ್ನ') : T('Good evening', 'ಶುಭ ಸಂಜೆ'), r = me.trip && Me.reach(me.trip); if (r && r.left < -240) { me.trip = null; Me.keep(); }
  const fav = me.fav.map(n => net.byNo.get(n)).filter(Boolean), rides = Object.keys(me.rides).length, states = Object.keys(me.states).length;
  return (me.name ? `<p class="hello">${g}, <b>${esc(me.name)}</b></p>` : '') + (me.trip ? `<button class="mytrip" data-mytrip>${tripBanner(me.trip, true)}</button>` : '') + (fav.length ? `<h3>${T('Your trains', 'ನಿಮ್ಮ ರೈಲುಗಳು')}</h3>` + fav.map(t => { const u = currentRun(t), l = !u.waiting && liveFor(t, u.day); return trainRow(t, u.waiting ? `<small>${T('leaves', 'ಹೊರಡುವುದು')} ${hhmm(t.start)}</small>` : l ? lateTxt(lateOf(t, u.day, l)) : `<small>${T('running', 'ಓಡುತ್ತಿದೆ')}</small>`); }).join('') : '')
    + (rides ? `<button class="pass" data-pass><b>${T('Your rail passport', 'ನಿಮ್ಮ ರೈಲು ಪಾಸ್‌ಪೋರ್ಟ್')}</b><small>${T(`${rides} ${rides === 1 ? 'train' : 'trains'}, ${states} ${states === 1 ? 'state' : 'states'}, ${Math.round(me.km).toLocaleString('en-IN')} km ridden in 3D`, `3D ಯಲ್ಲಿ ${rides} ರೈಲು, ${states} ರಾಜ್ಯ, ${Math.round(me.km)} ಕಿ.ಮೀ`)}</small></button>` : '');
}
function passport() {
  const all = [...new Set(net.stations.filter(s => s.week && s.state).map(s => s.state))].sort(), got = all.filter(s => me.states[s]).length;
  sheet(`<div class="sh"><h2>${T('Your rail passport', 'ನಿಮ್ಮ ರೈಲು ಪಾಸ್‌ಪೋರ್ಟ್')}</h2><button class="x" data-x aria-label="${T('Close', 'ಮುಚ್ಚಿ')}">${X}</button></div><p class="soft">${T(`${got} of ${all.length} stamped. Ride any train in 3D through a state to earn its stamp.`, `${all.length} ರಲ್ಲಿ ${got} ಮುದ್ರೆ. 3D ಯಲ್ಲಿ ರಾಜ್ಯದ ಮೂಲಕ ಸಾಗಿದರೆ ಮುದ್ರೆ ಸಿಗುತ್ತದೆ.`)}</p><div class="stamps">${all.map(s => `<span class="${me.states[s] ? 'got' : ''}">${esc(s)}${me.states[s] ? `<small>${new Date(me.states[s]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</small>` : ''}</span>`).join('')}</div>`);
}
setInterval(() => { const r = in3d?.run; if (!r || r.waiting || !W.isOpen() || clock.rate > 10) return; const p = [0, 0]; along(r.t, r.hop, r.s, p); let b = null, bd = 9; for (const s of net.stations) if (s.state) { const e = Math.abs(s.lon - p[0]) + Math.abs(s.lat - p[1]); if (e < bd) { bd = e; b = s; } } if (Me.ride(r, b?.state) && !E.filming()) caption(`<small>${T('New passport stamp', 'ಹೊಸ ಪಾಸ್‌ಪೋರ್ಟ್ ಮುದ್ರೆ')}</small><b>${esc(b.state)}</b>`, 5000); }, 5000);
function momentList() {
  const M2 = { rise: () => T('Sunrise', 'ಸೂರ್ಯೋದಯ'), set: () => T('Sunset', 'ಸೂರ್ಯಾಸ್ತ'), state: x => T(`Enter ${x.n}`, `${x.n} ಪ್ರವೇಶ`), tea: x => T(`Longest halt, ${x.n} min. Time for tea`, `ದೀರ್ಘ ನಿಲುಗಡೆ, ${x.n} ನಿಮಿಷ. ಚಹಾ ಸಮಯ`), half: () => T('Half the way done', 'ಅರ್ಧ ದಾರಿ ಮುಗಿಯಿತು') }, m = view.run.waiting ? -1 : minuteOf(Date.now(), view.run.day);
  return Me.moments(view.run).map(x => `<div class="mo ${x.m < m ? 'past' : ''}"><time>${hhmm(x.m)}</time><div><b>${esc(M2[x.kind](x))}</b><small>${T('near', 'ಹತ್ತಿರ')} ${esc(sName(x.st))}${x.side ? ` · ${T(`look ${x.side}`, `${SIDE(x.side)} ಬದಿಗೆ ನೋಡಿ`)}` : ''}</small></div></div>`).join('') + '<div style="height:10px"></div>';
}
const SIDE = s => s === 'left' ? T('left', 'ಎಡ') : T('right', 'ಬಲ');
async function outside() {
  const l = await E.sights(view.run); return l.length ? l.map(x => `<a class="row sight" href="${esc(x.url)}" target="_blank" rel="noopener">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : '<i></i>'}<div><b>${esc(x.title)}</b><small>${esc(x.what)}</small></div><em><b>${x.min < 2 ? T('now', 'ಈಗ') : `${x.min} ${T('min', 'ನಿ')}`}</b><small>${SIDE(x.side)} · ${x.km < 1 ? T('beside the line', 'ಹಳಿ ಪಕ್ಕ') : Math.round(x.km) + ' km'}</small></em></a>`).join('') + `<p class="src" style="padding:6px 16px 12px">${T('Left and right as you face the engine. Places from Wikipedia; hills or trees may hide some.', 'ಎಂಜಿನ್ ಕಡೆ ಮುಖ ಮಾಡಿದಾಗಿನ ಎಡ, ಬಲ. ಮಾಹಿತಿ: ವಿಕಿಪೀಡಿಯ.')}</p>` : `<p class="pad soft">${T('No known places close to the next stretch.', 'ಮುಂದಿನ ದಾರಿಯಲ್ಲಿ ಪ್ರಸಿದ್ಧ ಸ್ಥಳಗಳಿಲ್ಲ.')}</p>`;
}
function shadeTxt(run) {
  const k = run.t.no + run.day; if (shadeTxt.k !== k) { shadeTxt.k = k; shadeTxt.v = E.shade(run); } const { left, right } = shadeTxt.v, sum = left + right; if (sum < 30) return `<p class="shade">${T('Mostly after dark or with the sun overhead, so either side is fine.', 'ಹೆಚ್ಚಿನ ಪ್ರಯಾಣ ಕತ್ತಲಲ್ಲಿ. ಯಾವ ಬದಿಯಾದರೂ ಸರಿ.')}</p>`;
  if (Math.abs(left - right) < sum * .12) return `<p class="shade">${T('Both sides get about the same sun on this trip.', 'ಎರಡೂ ಬದಿಗೂ ಒಂದೇ ರೀತಿ ಬಿಸಿಲು.')}</p>`; const s = left < right ? 'left' : 'right', lo = Math.min(left, right), hi = Math.max(left, right);
  return `<p class="shade">${T(`<b>Shady side: ${s}.</b> ${lo < 5 ? 'Almost no direct sun' : span(lo) + ' of direct sun'} there, ${span(hi)} on the other side (facing the engine).`, `<b>ನೆರಳಿನ ಬದಿ: ${SIDE(s)}.</b> ಇಲ್ಲಿ ${span(lo)} ಬಿಸಿಲು, ಇನ್ನೊಂದು ಬದಿ ${span(hi)} (ಎಂಜಿನ್ ಕಡೆ ಮುಖ ಮಾಡಿದಾಗ).`)}</p>`;
}
W.state.onpick = r => openTrain(r.t, r);
setInterval(() => {
  if (!in3d || !W.isOpen()) return; const k = $('#kmh'); if (k) k.textContent = Math.round(W.state.kmh);
  if (soundOn && in3d.run) X2.clack(W.state.kmh, in3d.run.s);
  const cr = W.state.crossing; if (cr && !E.filming() && cr.r !== crossed) { crossed = cr.r; caption(`<b>${T(`${esc(cr.r.t.name)} is waiting for you`, `${cr.r.t.no} ರೈಲು ನಿಮಗಾಗಿ ಕಾಯುತ್ತಿದೆ`)}</b><small>${T('Single line here, so one train waits in the loop.', 'ಇಲ್ಲಿ ಒಂದೇ ಹಳಿ, ಒಂದು ರೈಲು ಲೂಪ್‌ನಲ್ಲಿ ಕಾಯುತ್ತದೆ.')}</small>`, 7000); }
  if (in3d.run && W.state.gone && !in3d.run.waiting) { const m = in3d; setTimeout(() => { if (in3d === m && W.state.gone) { leave3d(); if (view.name === 'train') showTrain(); } }, 4000); }
}, 50);

// ------------------------------------------------------------ time bar
let scrubbing = false;
function tickClock() {
  const ms = now(), d = new Date(ms + IST), m = d.getUTCHours() * 60 + d.getUTCMinutes(), lv = isLive();
  $('#clock').innerHTML = `${hhmm(m)}${phone() ? '' : ':' + String(d.getUTCSeconds()).padStart(2, '0')}<small>${DN()[d.getUTCDay()]}, ${d.getUTCDate()} ${MON[d.getUTCMonth()]}</small>`;
  if (!scrubbing) $('#scrub').value = m;
  const b = $('#back'); b.className = 'back' + (lv ? ' live' : ''); b.textContent = lv ? T('Now', 'ಈಗ') : T('Back to now', 'ಈಗಿನ ಸಮಯ');
  $('#play').textContent = clock.rate + '×';
}
$('#scrub').oninput = e => { scrubbing = true; const day = dayOf(now()); setTime(day * DAY - IST + e.target.value * 60000); tickClock(); refresh(); };
$('#scrub').onchange = () => { scrubbing = false; };
$('#play').onclick = () => { setTime(now(), { 1: 10, 10: 60, 60: 600 }[clock.rate] || 1); tickClock(); refresh(); };
$('#back').onclick = () => { setTime(Date.now(), 1); tickClock(); refresh(); };
function refresh() {
  active(now(), true); map?.triggerRepaint();
  if (view.name === 'home') home();
  if (view.name === 'station') showStation();
  if (view.name === 'train') { const old = view.run; view.run = nextRun(view.t); if (in3d?.run && in3d.run !== view.run) { if (view.run.waiting || !place(view.run, now())) leave3d(); else startRide(W.state.cam); } else if (old !== view.run) leave3d(); T3.view.rake = null; showTrain(); drawRoute(); if (isLive()) pollTrain(view.run); }
}

// ------------------------------------------------------------ layers
let look = store.get('railLook') || 'atlas', mode = 'plain'; if (!M.LOOKS[look]) look = 'atlas';
function layersMenu() {
  const opt = { plain: T('Plain', 'ಸರಳ'), busy: T('How busy each line is', 'ರೈಲು ದಟ್ಟಣೆ'), electric: T('Electrified or not', 'ವಿದ್ಯುದೀಕರಣ') };
  const key = { plain: '', busy: `<i style="background:#3d9a8b"></i>${T('quiet', 'ಕಡಿಮೆ')} <span><i style="background:#e0a100"></i>${T('steady', 'ಮಧ್ಯಮ')}</span><span><i style="background:#b3123f"></i>${T('packed', 'ಹೆಚ್ಚು')}</span>`, electric: `<span><i style="background:#0b6fc2"></i>${T('electric', 'ವಿದ್ಯುತ್')}</span><span><i style="background:#c4451c"></i>${T('not tagged', 'ಗುರುತಿಸಿಲ್ಲ')}</span>` };
  const nm = { local: T('Local language and English', 'ಸ್ಥಳೀಯ ಭಾಷೆ ಮತ್ತು ಇಂಗ್ಲಿಷ್'), en: T('English only', 'ಇಂಗ್ಲಿಷ್ ಮಾತ್ರ'), kn: 'ಕನ್ನಡ' };
  $('#layers').innerHTML = `<h4>${T('Names on the map', 'ನಕ್ಷೆಯ ಹೆಸರುಗಳು')}</h4><div class="opts">${Object.entries(nm).map(([k, v]) => `<button data-names="${k}" class="${k === names ? 'on' : ''}">${v}</button>`).join('')}</div><h4>${T('Map', 'ನಕ್ಷೆ')}</h4><div class="looks">${Object.entries(M.LOOKS).map(([k, v]) => `<button data-look="${k}" class="${k === look ? 'on' : ''}">${T(v.en, v.kn)}</button>`).join('')}</div><h4>${T('Tracks', 'ಹಳಿಗಳು')}</h4><div class="opts" style="margin-bottom:6px">${Object.entries(opt).map(([k, v]) => `<button data-mode="${k}" class="${k === mode ? 'on' : ''}">${v}</button>`).join('')}</div><div class="key">${key[mode]}</div>`;
}
const skin = () => document.documentElement.classList.toggle('night', look === 'night');
$('#layers').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.look && b.dataset.look !== look) { look = b.dataset.look; store.set('railLook', look); skin(); T3.view.night = look === 'night'; M.setLook(look, () => map.addLayer(T3.layer(map))); }
  if (b.dataset.names) { names = b.dataset.names; store.set('railNames', names); M.setNames(names); }
  if (b.dataset.mode) { mode = b.dataset.mode; M.setTrackMode(mode); }
  layersMenu();
};

// ------------------------------------------------------------ events
function words() {
  document.documentElement.lang = kn ? 'kn' : 'en';
  $('#q').placeholder = T('Train, station or PNR', 'ರೈಲು, ನಿಲ್ದಾಣ ಅಥವಾ ಪಿಎನ್‌ಆರ್'); $('#lang').textContent = kn ? 'EN' : 'ಕ'; $('#lang').title = kn ? 'English' : 'ಕನ್ನಡ';
  const names = { layers: ['Map layers', 'ನಕ್ಷೆ ಪದರಗಳು'], tilt: ['Tilt', 'ಓರೆ ನೋಟ'], north: ['Face north', 'ಉತ್ತರ'], me: ['My location', 'ನನ್ನ ಸ್ಥಳ'], in: ['Zoom in', 'ಹಿಗ್ಗಿಸಿ'], out: ['Zoom out', 'ಕುಗ್ಗಿಸಿ'], home: ['All India', 'ಇಡೀ ಭಾರತ'] };
  for (const b of document.querySelectorAll('[data-act]')) { b.title = T(...names[b.dataset.act]); b.setAttribute('aria-label', b.title); }
  $('#play').title = T('Time speed', 'ಸಮಯದ ವೇಗ'); $('#scrub').setAttribute('aria-label', T('Time of day', 'ದಿನದ ಸಮಯ')); layersMenu(); tickClock();
}
$('#lang').onclick = () => { kn = !kn; store.set('railLanguage', kn ? 'kn' : 'en'); words(); ({ home, train: showTrain, station: showStation, changes: showChanges, pnr: showPnr }[view.name] || (() => { }))(); bar(); };
let qt; $('#q').oninput = e => { clearTimeout(qt); qt = setTimeout(() => search(e.target.value), 90); };
$('#q').onfocus = () => panel.classList.remove('low');
$('#q').onkeydown = e => { if (e.key === 'Enter') { clearTimeout(qt); search(e.target.value); body.querySelector('.row')?.click(); e.target.blur(); } };
function close() { leave3d(); $('#q').value = ''; T3.view.selected = null; T3.view.dim = false; M.setRoute([], []); history.replaceState(null, '', location.pathname + location.search); go('home', { a: view.a, b: view.b }); home(); }
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) { if (e.target.closest('.top') || panel.classList.contains('low')) panel.classList.remove('low'); return; }
  const d = b.dataset;
  if (d.bell === undefined && e.target.closest('[data-bell]')) { const i = +e.target.closest('[data-bell]').dataset.bell, t = view.t; alarm = alarm?.no === t.no && alarm.i === i ? null : { no: t.no, i, s: t.stops[i].s, day: view.run.day }; if (alarm) { X2.sound(true); X2.sound(false); if (window.Notification?.permission === 'default') Notification.requestPermission(); } showTrain(); return; }
  if (d.train) { $('#q').value = ''; const t = net.byNo.get(d.train); if (t) openTrain(t, null, d.coach); }
  else if (d.go) d.go === 'pnr' ? showPnr() : showChanges(false);
  else if (d.flag) { view.f = +d.flag; showChanges(); body.scrollTop = 0; }
  else if ('newsum' in d) newSum();
  else if ('noalarm' in d) { alarm = null; showTrain(); }
  else if (d.seat) { view.coach = view.coach === d.seat ? null : d.seat; W.state.coach = view.coach; showTrain(); }
  else if ('route' in d) { leave3d(false); showTrain(); routeMap(); }
  else if ('visit' in d) enter3d({ station: view.s }, [view.s.lon, view.s.lat]);
  else if (d.station) { $('#q').value = ''; openStation(net.byCode.get(d.station)); }
  else if ('star' in d) { Me.star(view.t.no); showTrain(); } else if ('pass' in d) passport(); else if ('mytrip' in d) { const x = me.trip; openTrip(x); }
  else if ('close' in d) close();
  else if (d.kind) { const h = T3.view.hidden; h.has(d.kind) ? h.delete(d.kind) : h.add(d.kind); home(); map.triggerRepaint(); }
  else if (d.ride) startRide(d.ride);
  else if (d.tab) { view.tab = d.tab; showStation(); }
  else if ('share' in d) { if (view.name === 'train') tripSheet(); else navigator.clipboard?.writeText(location.href).then(() => { b.textContent = T('Link copied', 'ನಕಲಿಸಲಾಗಿದೆ'); }, () => { }); }
  else if (b.classList.contains('swap')) { const f = $('#pair'); [f.a.value, f.b.value] = [f.b.value, f.a.value]; }
});
panel.addEventListener('submit', e => {
  e.preventDefault(); if (e.target.id === 'pnr') return askPnr(e.target); const f = e.target, a = findStations(f.a.value, 1)[0], b = findStations(f.b.value, 1)[0];
  if (!a) return f.a.focus(); if (!b || a === b) return f.b.focus();
  between(a, b);
});
// Station suggestions for the from/to fields
const dl = document.createElement('datalist'); dl.id = 'stl'; document.body.append(dl);
panel.addEventListener('input', e => { if (e.target.closest('#pair')) { view[e.target.name] = e.target.value; dl.innerHTML = findStations(e.target.value, 8).map(s => `<option value="${esc(s.name)}">${esc(s.code)}</option>`).join(''); } });
$('#ride').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if ('stop' in d) { leave3d(); if (view.name === 'train') showTrain(); if (view.name === 'station') showStation(); return; }
  if (d.cam) W.setCam(d.cam); if ('light' in d) W.state.light = W.state.light === 'day' ? 'real' : 'day'; if ('names' in d) W.state.labels = !W.state.labels; if ('sound' in d) { soundOn = !soundOn; X2.sound(soundOn); } if ('horn' in d) { X2.horn(in3d.run.t.kind); return; } if ('film' in d) return cinema(); if ('photo' in d) return postcard(); if ('more' in d) return angles(b);
  if ('voice' in d) { voiceOn = !voiceOn; said = ''; if (!voiceOn) window.speechSynthesis?.cancel(); else if (!E.canSpeak()) { voiceOn = false; caption(T('This device has no voice installed.', 'ಈ ಸಾಧನದಲ್ಲಿ ಧ್ವನಿ ಇಲ್ಲ.'), 4000); } else speakNext(true); } if ('wx' in d) { wxOn = !wxOn; W.state.weather = wxOn && isLive() ? wx : null; }
  bar();
};
// Sections that are worked out only when opened
body.addEventListener('toggle', async e => {
  const k = e.target.dataset?.d; if (!k || view.name !== 'train') return; if (!e.target.open) { view[k] = null; return; } if (view[k]) return; const v = view, box = e.target.lastElementChild;
  box.innerHTML = `<p class="pad soft">${T('Working it out…', 'ಲೆಕ್ಕ ಹಾಕಲಾಗುತ್ತಿದೆ…')}</p>`; await new Promise(r => setTimeout(r, 30));
  try { v[k] = k === 'mom' ? momentList() : k === 'meet' ? meetList() : k === 'win' ? await outside() : await heights(); } catch { v[k] = `<p class="pad soft">${T('Could not load this.', 'ಲೋಡ್ ಆಗಲಿಲ್ಲ.')}</p>`; } if (view === v) box.innerHTML = v[k];
}, true);
$('#tools').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'layers') { const l = $('#layers'); l.hidden = !l.hidden; b.setAttribute('aria-expanded', !l.hidden); return; }
  if (in3d && (act === 'in' || act === 'out')) return W.nudge(act === 'in' ? .7 : 1.4);
  leave3d();
  if (act === 'tilt') map.easeTo({ pitch: map.getPitch() > 15 ? 0 : 60 });
  if (act === 'north') map.easeTo({ bearing: 0 });
  if (act === 'in') map.zoomIn(); if (act === 'out') map.zoomOut();
  if (act === 'home') { close(); map.flyTo({ ...homeView(), duration: 2200 }); }
  if (act === 'me') navigator.geolocation?.getCurrentPosition(p => {
    const c = [p.coords.longitude, p.coords.latitude]; map.flyTo({ center: c, zoom: 12, pitch: 55 });
    const near = net.stations.filter(s => s.week).map(s => [Math.hypot((s.lon - c[0]) * Math.cos(c[1] * Math.PI / 180), s.lat - c[1]), s]).sort((a, b) => a[0] - b[0]).slice(0, 8);
    go('near'); body.innerHTML = `<h3>${T('Stations near you', 'ಹತ್ತಿರದ ನಿಲ್ದಾಣಗಳು')}</h3>` + near.map(x => stationRow(x[1])).join('');
  }, () => { go('near'); body.innerHTML = `<p class="pad soft">${T('Your location is blocked. Allow it in the browser to see stations near you.', 'ಸ್ಥಳ ಅನುಮತಿ ಇಲ್ಲ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅನುಮತಿಸಿ.')}</p>`; });
};
/** All of India in the space the panel leaves free. */
function homeView() {
  const f = phone() ? { l: 0, r: 0, t: 56, b: 180 } : { l: innerWidth > 1000 ? 396 : 330, r: 64, t: 10, b: 70 }, w = innerWidth - f.l - f.r, h = innerHeight - f.t - f.b;
  return { center: [82.4, 22.3], zoom: Math.min(Math.log2(w * 360 / 30 / 512), Math.log2(h / 512 / .078)), pitch: 34, bearing: 0, offset: [(f.l - f.r) / 2, (f.t - f.b) / 2], padding: { top: 0, bottom: 0, left: 0, right: 0 } };
}

function mapEvents() {
  const tip = $('#tip');
  map.on('mousemove', e => {
    const { x, y } = e.point, r = T3.pick(x, y);
    let html = '';
    if (r) html = `${r.t.no} ${esc(r.t.name)}${r.live ? '<br>' + (r.late > 4 ? T(span(Math.round(r.late)) + ' late', span(Math.round(r.late)) + ' ತಡ') : T('On time', 'ಸಮಯಕ್ಕೆ ಸರಿ')) : ''}`;
    else { const f = map.queryRenderedFeatures([[x - 4, y - 4], [x + 4, y + 4]], { layers: ['stn', 'stn-name'].filter(l => map.getLayer(l)) })[0]; if (f) html = esc(sName(net.byCode.get(f.properties.code))); }
    map.getCanvas().style.cursor = html ? 'pointer' : ''; tip.hidden = !html || phone(); tip.innerHTML = html; tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
  map.on('mouseout', () => { tip.hidden = true; });
  map.on('click', e => {
    const { x, y } = e.point, r = T3.pick(x, y, phone() ? 26 : 16);
    if (r) return openTrain(r.t, r);
    const f = map.queryRenderedFeatures([[x - 7, y - 7], [x + 7, y + 7]], { layers: ['stn', 'stn-name', 'route-stn'].filter(l => map.getLayer(l)) })[0];
    if (f) return openStation(net.byCode.get(f.properties.code));
    if (phone()) panel.classList.add('low');
  });
  map.on('rotate', () => { $('#needle').style.transform = `rotate(${-map.getBearing()}deg)`; });
}
/** Open a shared trip on the very day it runs. */
function openTrip(x, theirs) {
  const t = net.byNo.get(x.no); if (!t) return false; const run = [...active(now()).values()].find(r => r.t === t && r.day === x.day) || { t, day: x.day, key: t.no + '@' + x.day, waiting: true, hop: 0, s: 0 };
  openTrain(t, run); if (theirs) { view.trip = x; history.replaceState(null, '', location.search + Me.tripLink(t, x.day, x).slice(Me.tripLink(t, x.day, x).indexOf('#'))); showTrain(); } return true;
}
function fromHash() {
  const q = new URLSearchParams(location.hash.slice(1)), x = q.get('to') && Me.readTrip(q); if (x) return openTrip(x, true);
  const [k, v] = decodeURIComponent(location.hash.slice(1)).split('=');
  if (k === 'train' && net.byNo.has(v)) openTrain(net.byNo.get(v)); else if (k === 'station' && net.byCode.has(v)) openStation(net.byCode.get(v)); else return false;
  return true;
}

// ------------------------------------------------------------ start
(async () => {
  skin(); words();
  try {
    const [m] = await Promise.all([M.createMap(look, names), load()]);
    map = m; window.railMap = m;
    m.once('idle', () => { const a = $('.maplibregl-ctrl-attrib'); a?.classList.remove('maplibregl-compact-show'); a?.removeAttribute('open'); });
    map.easeTo({ ...homeView(), duration: 0 }); M.addTracks(); T3.view.night = look === 'night'; map.addLayer(T3.layer(map)); T3.run(); mapEvents();
    if (phone()) panel.classList.add('low');
    home(); $('#load').classList.add('done');
    // Flying before the first terrain tiles arrive would put the camera underground.
    if (location.hash) { await Promise.race([map.once('idle'), new Promise(r => setTimeout(r, 6000))]); fromHash(); }
    window.addEventListener('hashchange', fromHash);
    pollMap(); pollChanges(); pollTimetable(); setInterval(watchAlarm, 15000);
    setInterval(tickClock, 1000);
    setInterval(() => { if (view.name === 'train' && $('#now')) $('#now').innerHTML = status(); if (view.trip && $('#tripb')) $('#tripb').innerHTML = tripBanner(view.trip); }, 1000);
    setInterval(() => { if (view.name === 'home' && !body.contains(document.activeElement)) home(); if (view.name === 'station') showStation(); }, 20000);
    setInterval(() => { if (view.name === 'train') { pollTrain(view.run); if (view.meet && Date.now() - (view.met || 0) > 55000 && (view.met = Date.now())) { view.meet = meetList(); showTrain(); } } }, 30000);
  } catch (err) {
    console.error(err);
    $('#load p').textContent = 'The map could not start: ' + err.message;
  }
})();
