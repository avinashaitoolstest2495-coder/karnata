// Extras for a ride: shade side, places outside the window, real weather, film mode, postcards, announcements.
import { net, place, geom, along, now, metres, minuteOf, lateOf, liveFor, DAY, IST } from './data.js';
import * as W from './world.js';

const R = Math.PI / 180;
const point = (run, ms, o) => { if (!place(run, ms)) return false; along(run.t, run.hop, run.s, o); return true; };

/** Which side of the train the sun falls on over the whole journey: minutes of direct sun left and right. */
export function shade(run) {
  const t = run.t, p = [0, 0], q = [0, 0], late = liveFor(t, run.day) ? lateOf(t, run.day) : 0; let left = 0, right = 0;
  for (let k = 0; k < t.hops.length; k++) {
    const a = t.stops[k].dep, b = t.stops[k + 1].arr, g = geom(t.hops[k]), n = Math.max(1, Math.ceil((b - a) / 6)), w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const u = (i + .5) / n * g.len; along(t, k, Math.max(0, u - 150), p); along(t, k, Math.min(g.len, u + 150), q);
      const ms = run.day * DAY - IST + (a + (i + .5) * w + late) * 60000, [alt, az] = W.sunAt(ms, p[1], p[0]); if (alt < 4 * R || alt > 72 * R) continue;
      const head = Math.atan2((q[0] - p[0]) * Math.cos(p[1] * R), q[1] - p[1]), s = Math.sin(az - head) * Math.cos(alt); if (Math.abs(s) < .25) continue; s > 0 ? right += w : left += w;
    }
  }
  return { left: Math.round(left), right: Math.round(right) };
}

const DULL = /railway station|village|\btown\b|\bcity\b|municipal|\briver (in|of)\b|tributary|constituency|district|taluk|tehsil|school|college|metro station|suburb|neighbou?rhood|company|region|block in|police|census|locality|human settlement|gram panchayat|legislative|hospital|language|dynasty|battle|people/i, GOOD = /\bfort\b|temple|\bdam\b|\blake\b|hill|mountain|peak|waterfall|falls|palace|park|sanctuary|reserve|monument|tomb|mosque|church|basilica|bridge|cave|museum|heritage|statue|beach|reservoir|stupa|archaeolog|observatory|port/i;
const seenPages = new Map();
/** Known places within 10 km of the next stretch of line: [{title, what, img, side, km, away, min}] */
export async function sights(run, reach = 70) {
  const me = { t: run.t, day: run.day }, t0 = now(), track = [], p = [0, 0]; let was = null, d = 0;
  for (let m = 0; m <= 150 && d < reach * 1000; m += 1) { if (!point(me, t0 + m * 60000, p)) break; if (was) d += metres(p[0], p[1], was[0], was[1]); was = [...p]; track.push([m, d, ...p]); }
  if (track.length < 2) return []; const ask = []; let next = 0; for (const x of track) if (x[1] >= next) { ask.push(x); next = x[1] + 15000; }
  await Promise.all(ask.slice(0, 6).map(async x => {
    const key = x[3].toFixed(2) + '|' + x[2].toFixed(2); const u = new URLSearchParams({ action: 'query', generator: 'geosearch', ggscoord: key, ggsradius: 10000, ggslimit: 50, prop: 'coordinates|description|pageimages|info', piprop: 'thumbnail', pithumbsize: 160, pilimit: 50, colimit: 50, format: 'json', origin: '*' });
    const r = await fetch('https://en.wikipedia.org/w/api.php?' + u, { signal: AbortSignal.timeout(12000) }); for (const g of Object.values((await r.json()).query?.pages || {})) if (g.coordinates) seenPages.set(g.pageid, g);
  }));
  const out = [];
  for (const g of seenPages.values()) {
    const c = g.coordinates[0], what = g.description || ''; if (DULL.test(what) && !/temple|\bfort\b|monument|palace|heritage/i.test(what) || DULL.test(g.title) || !what && !GOOD.test(g.title)) continue; let b = null, bd = 10000, bi = 0;
    track.forEach((x, i) => { const e = metres(c.lon, c.lat, x[2], x[3]); if (e < bd) { bd = e; b = x; bi = i; } }); if (!b || !bi && track[1][1] > 200 && bd > 4000) continue;
    const a = track[Math.max(0, bi - 1)], z = track[Math.min(track.length - 1, bi + 1)], side = (z[2] - a[2]) * (c.lat - b[3]) - (z[3] - a[3]) * (c.lon - b[2]);
    out.push({ title: g.title, what, img: g.thumbnail?.source, url: 'https://en.wikipedia.org/?curid=' + g.pageid, side: side > 0 ? 'left' : 'right', km: bd / 1000, min: b[0], away: b[1] / 1000, w: Math.log(g.length || 1) + (GOOD.test(what + g.title) ? 3 : 0) + (g.thumbnail ? 1 : 0) - bd / 4000 });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, 10).sort((a, b) => a.min - b.min);
}

/** The weather at a place right now (Open-Meteo). */
let wxAt = null;
export async function weather(lon, lat) {
  if (wxAt && Date.now() - wxAt.t < 600000 && metres(lon, lat, wxAt.lon, wxAt.lat) < 20000) return wxAt.w; const near = wxAt = { t: Date.now(), lon, lat, w: null };
  try {
    const d = (await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&current=temperature_2m,precipitation,weather_code,cloud_cover,visibility`, { signal: AbortSignal.timeout(10000) })).json()).current, c = d.weather_code;
    near.w = { temp: Math.round(d.temperature_2m), cloud: d.cloud_cover / 100, rain: c >= 51 && c < 70 || c >= 80 && c < 83 || c >= 95 ? Math.max(.3, d.precipitation * 4) : 0, fog: c === 45 || c === 48 ? 400 : d.visibility < 4000 ? d.visibility : 0, storm: c >= 95, code: c };
  } catch { near.t = Date.now() - 540000; } return near.w;
}
export const skyWord = c => c === 0 ? ['Clear', 'ಶುಭ್ರ ಆಕಾಶ'] : c < 3 ? ['Partly cloudy', 'ಭಾಗಶಃ ಮೋಡ'] : c === 3 ? ['Cloudy', 'ಮೋಡ'] : c < 50 ? ['Fog', 'ಮಂಜು'] : c < 60 ? ['Drizzle', 'ತುಂತುರು ಮಳೆ'] : c < 70 || c >= 80 && c < 83 ? ['Rain', 'ಮಳೆ'] : c < 80 || c < 90 ? ['Snow', 'ಹಿಮ'] : ['Thunderstorm', 'ಗುಡುಗು ಮಳೆ'];

/** Film mode: cut between cameras the way a travel film would, never the same kind of shot twice running. */
const FAR = [['crane', 10], ['heli', 12], ['wide', 11], ['top', 9], ['drone', 10], ['tele', 10]], NEAR = [['lead', 9], ['window', 9], ['wheels', 7], ['trackside', 10], ['roof', 8], ['tail', 9], ['cab', 8]]; let filmT = 0;
export const filming = () => !!filmT;
export function film(on, tick) {
  clearTimeout(filmT); filmT = 0; document.documentElement.classList.toggle('film', on); document.body.classList.toggle('wide', on); if (!on) { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { }); return; }
  document.documentElement.requestFullscreen?.().catch(() => { }); const pack = l => l.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); let far = pack(FAR).sort((a, b) => (b[0] === 'crane') - (a[0] === 'crane')), near = pack(NEAR), n = 0;
  const dip = document.querySelector('#dip') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'dip' })), cut = () => { const l = n++ % 2 ? near : far, [c, s] = l.shift(); if (!far.length) far = pack(FAR); if (!near.length) near = pack(NEAR); dip.classList.remove('go'); void dip.offsetWidth; dip.classList.add('go'); W.setCam(c); tick?.(c); filmT = setTimeout(cut, s * 1000); }; cut();
}

export const canSpeak = () => !!window.speechSynthesis?.getVoices().length;
window.speechSynthesis?.getVoices();
/** Speak a station announcement in the languages this device has a voice for. Returns the languages used. */
export function announce(st, kind, kannada) {
  const S = window.speechSynthesis; if (!S) return []; const v = S.getVoices(), voice = l => v.find(x => x.lang.replace('_', '-').toLowerCase().startsWith(l)), en = st.name, say = [];
  if (kannada && st.kn && voice('kn')) say.push(['kn', kind === 'soon' ? `ದಯವಿಟ್ಟು ಗಮನಿಸಿ. ಮುಂದಿನ ನಿಲ್ದಾಣ, ${st.kn}.` : `${st.kn} ನಿಲ್ದಾಣಕ್ಕೆ ಸ್ವಾಗತ.`]);
  if (st.hi && voice('hi')) say.push(['hi', kind === 'soon' ? `कृपया ध्यान दें। अगला स्टेशन, ${st.hi}।` : `${st.hi} स्टेशन पर आपका स्वागत है।`]);
  const e = voice('en-in') || voice('en'); if (e) say.push([e.lang, kind === 'soon' ? `May I have your attention please. The next station is ${en}.` : `Welcome to ${en}.`]);
  S.cancel(); for (const [l, text] of say) { const u = new SpeechSynthesisUtterance(text); u.voice = l.length > 2 ? e : voice(l); u.lang = u.voice.lang; u.rate = .88; S.speak(u); } return say.map(x => x[0]);
}
