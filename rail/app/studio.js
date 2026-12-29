// Postcards and short films: words for a feeling in nine languages, card styles, music and the reel recorder.
import * as W from './world.js';

export const LANGS = { en: 'English', kn: 'ಕನ್ನಡ', hi: 'हिन्दी', ta: 'தமிழ்', te: 'తెలుగు', ml: 'മലയാളം', mr: 'मराठी', bn: 'বাংলা', gu: 'ગુજરાતી' };
export const FEEL = {
  home: ['Going home', 'ಮನೆಗೆ', { en: ['Every kilometre is closer to home.', 'Home is only a few stations away.'], kn: ['ಪ್ರತಿ ಕಿಲೋಮೀಟರ್ ಮನೆಗೆ ಹತ್ತಿರ.', 'ಇನ್ನು ಕೆಲವೇ ನಿಲ್ದಾಣ, ಊರು ಬಂತು!'], hi: ['हर किलोमीटर घर के और करीब।', 'बस कुछ स्टेशन और, फिर अपना घर।'], ta: ['ஒவ்வொரு கிலோமீட்டரும் வீட்டுக்கு அருகில்.'], te: ['ప్రతి కిలోమీటరు ఇంటికి దగ్గరగా.'], ml: ['ഓരോ കിലോമീറ്ററും വീടിനടുത്തേക്ക്.'], mr: ['प्रत्येक किलोमीटर घराच्या जवळ.'], bn: ['প্রতিটি কিলোমিটার বাড়ির আরও কাছে।'], gu: ['દરેક કિલોમીટર ઘરની વધુ નજીક.'] }],
  miss: ['Missing you', 'ನಿನ್ನ ನೆನಪು', { en: ['The seat next to me is missing you.', 'I wish you could see this window.'], kn: ['ಪಕ್ಕದ ಸೀಟಿನಲ್ಲಿ ನೀನಿರಬೇಕಿತ್ತು.', 'ನಿನ್ನ ನೆನಪಿನ ಜೊತೆ ಈ ಪಯಣ.'], hi: ['बगल वाली सीट तुम्हारे बिना खाली है।', 'यह सफ़र तुम्हारी यादों के साथ।'], ta: ['பக்கத்து இருக்கையில் நீ இருந்திருக்கலாம்.'], te: ['పక్క సీటులో నువ్వు ఉంటే బాగుండేది.'], ml: ['അടുത്ത സീറ്റിൽ നീ ഉണ്ടായിരുന്നെങ്കിൽ.'], mr: ['शेजारची सीट तुझ्याविना रिकामी आहे.'], bn: ['পাশের সিটটা তোমাকে ছাড়া খালি।'], gu: ['બાજુની સીટ તારા વગર ખાલી છે.'] }],
  leave: ['Leaving home', 'ಊರು ಬಿಟ್ಟು', { en: ['Leaving home, and taking it with me.'], kn: ['ಊರು ಬಿಟ್ಟರೂ, ಊರು ಮನಸ್ಸಿನಲ್ಲೇ ಇದೆ.'], hi: ['घर छूटा है, पर दिल में साथ है।'], ta: ['ஊரை விட்டாலும், ஊர் மனதில் இருக்கிறது.'], te: ['ఊరు వదిలినా, ఊరు మనసులోనే ఉంది.'], ml: ['നാടു വിട്ടാലും, നാട് മനസ്സിലുണ്ട്.'], mr: ['गाव सुटलं, तरी मनात गावच आहे.'], bn: ['বাড়ি ছেড়েছি, তবু মনে বাড়িই আছে।'], gu: ['ઘર છોડ્યું, પણ દિલમાં ઘર જ છે.'] }],
  window: ['Window seat', 'ಕಿಟಕಿ ಸೀಟು', { en: ['A window seat, hot tea, and no hurry at all.'], kn: ['ಕಿಟಕಿ ಸೀಟು, ಬಿಸಿ ಚಹಾ, ಅವಸರವೇ ಇಲ್ಲ.'], hi: ['खिड़की वाली सीट, गरम चाय, और कोई जल्दी नहीं।'], ta: ['ஜன்னல் இருக்கை, சூடான தேநீர், அவசரமே இல்லை.'], te: ['కిటికీ సీటు, వేడి టీ, తొందరే లేదు.'], ml: ['ജനൽ സീറ്റ്, ചൂടു ചായ, ഒരു തിരക്കുമില്ല.'], mr: ['खिडकीची सीट, गरम चहा, आणि कसलीच घाई नाही.'], bn: ['জানালার সিট, গরম চা, কোনো তাড়া নেই।'], gu: ['બારીની સીટ, ગરમ ચા, અને કોઈ ઉતાવળ નહીં.'] }],
  friends: ['With friends', 'ಗೆಳೆಯರೊಂದಿಗೆ', { en: ['Same train, same friends, new stories.'], kn: ['ಅದೇ ರೈಲು, ಅದೇ ಗೆಳೆಯರು, ಹೊಸ ಕಥೆಗಳು.'], hi: ['वही ट्रेन, वही दोस्त, नई कहानियाँ।'], ta: ['அதே ரயில், அதே நண்பர்கள், புதிய கதைகள்.'], te: ['అదే రైలు, అదే స్నేహితులు, కొత్త కథలు.'], ml: ['അതേ ട്രെയിൻ, അതേ കൂട്ടുകാർ, പുതിയ കഥകൾ.'], mr: ['तीच ट्रेन, तेच मित्र, नव्या गोष्टी.'], bn: ['সেই ট্রেন, সেই বন্ধুরা, নতুন গল্প।'], gu: ['એ જ ટ્રેન, એ જ મિત્રો, નવી વાતો.'] }],
  family: ['With family', 'ಕುಟುಂಬದೊಂದಿಗೆ', { en: ['The whole family, one coach, endless snacks.'], kn: ['ಇಡೀ ಕುಟುಂಬ, ಒಂದೇ ಕೋಚ್, ಮುಗಿಯದ ತಿಂಡಿ.'], hi: ['पूरा परिवार, एक कोच, और ढेर सारा नाश्ता।'], ta: ['முழு குடும்பம், ஒரே பெட்டி, நிறைய தின்பண்டம்.'], te: ['కుటుంబం అంతా, ఒకే బోగీ, బోలెడు చిరుతిళ్లు.'], ml: ['കുടുംബം മുഴുവൻ, ഒരേ കോച്ച്, നിറയെ പലഹാരം.'], mr: ['सगळं कुटुंब, एकच डबा, आणि भरपूर खाऊ.'], bn: ['পুরো পরিবার, এক কামরা, অনেক খাবার।'], gu: ['આખો પરિવાર, એક જ ડબ્બો, અને ઢગલો નાસ્તો.'] }],
  new: ['New place', 'ಹೊಸ ಊರು', { en: ['A new place, a new story. Here I come.'], kn: ['ಹೊಸ ಊರೇ, ನಾನು ಬಂದೆ!'], hi: ['नई जगह, नया सफ़र।'], ta: ['புதிய ஊர், புதிய பயணம்.'], te: ['కొత్త ఊరు, కొత్త ప్రయాణం.'], ml: ['പുതിയ നാട്, പുതിയ യാത്ര.'], mr: ['नवं ठिकाण, नवा प्रवास.'], bn: ['নতুন জায়গা, নতুন যাত্রা।'], gu: ['નવી જગ્યા, નવી સફર.'] }],
};
export const line = (feel, lang, n = 0) => { const l = FEEL[feel][2][lang] || FEEL[feel][2].en; return l[n % l.length]; };
/** A station's name in a language, where the map knows it; English otherwise. */
export const named = (s, lang) => (lang === 'kn' ? s.kn : lang === 'hi' ? s.hi : s.lang === lang ? s.local : lang === 'mr' ? s.hi : '') || s.name;

export const STYLES = { classic: ['Postcard', 'ಪೋಸ್ಟ್‌ಕಾರ್ಡ್'], full: ['Full picture', 'ಪೂರ್ಣ ಚಿತ್ರ'], ticket: ['Old ticket', 'ಹಳೇ ಟಿಕೆಟ್'], night: ['Dark', 'ಕಪ್ಪು'] };
export const LOOKS = { day: ['Day', 'ಹಗಲು'], gold: ['Sunset', 'ಸಂಜೆ'], blue: ['Dusk', 'ಮುಸ್ಸಂಜೆ'], night: ['Night', 'ರಾತ್ರಿ'], real: ['As it is now', 'ಈಗಿನ ಬೆಳಕು'] };
const FONT = 'Anek, "Noto Sans", "Nirmala UI", sans-serif', f = (w, s) => `${w} ${s}px ${FONT}`;

function wrap(g, text, max) { const out = []; let l = ''; for (const w of text.split(/\s+/)) { const n = l ? l + ' ' + w : w; if (l && g.measureText(n).width > max) { out.push(l); l = w; } else l = n; } if (l) out.push(l); return out; }
/** Text that shrinks until it fits a box; returns the height used. */
function block(g, text, x, y, max, size, weight, rows, lead = 1.22) { let L; do { g.font = f(weight, size); L = wrap(g, text, max); } while ((L.length > rows || L.some(l => g.measureText(l).width > max)) && (size -= 2) > 20); L = L.slice(0, rows); L.forEach((l, i) => g.fillText(l, x, y + size + i * size * lead)); return L.length * size * lead; }
function cover(g, img, x, y, w, h) { const k = Math.max(w / img.width, h / img.height), a = w / k, b = h / k; g.drawImage(img, (img.width - a) / 2, (img.height - b) / 2, a, b, x, y, w, h); }
/** A round cancellation mark with the station code and the date. */
function postmark(g, x, y, r, code, date, ink) {
  g.save(); g.translate(x, y); g.rotate(-.21); g.strokeStyle = g.fillStyle = ink; g.globalAlpha = .82; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.lineWidth = 2.500; g.beginPath(); g.arc(0, 0, r * .8, 0, 7); g.stroke();
  g.textAlign = 'center'; let s = r * .5; do g.font = f(800, s); while (g.measureText(code).width > r * 1.35 && --s > 10); g.fillText(code, 0, r * .06); g.font = f(700, r * .22); g.fillText(date, 0, r * .4); g.lineWidth = 4; for (let i = 0; i < 4; i++) { g.beginPath(); for (let q = 0; q <= 20; q++) g.lineTo(r * 1.08 + q * r * .06, -r * .42 + i * r * .28 + Math.sin(q * .9) * r * .05); g.stroke(); } g.restore();
}
/** o: {style, tall, color, no, name, from, to, near, code, date, time, words, dear, by} */
export async function card(shot, o) {
  await Promise.all(['700 40px Anek', '500 40px Anek'].map(x => document.fonts?.load(x, o.words + o.from + o.to))).catch(() => { });
  const w = 1080, h = o.tall ? 1920 : 1350, c = document.createElement('canvas'), g = c.getContext('2d'), m = 54; c.width = w; c.height = h; g.textBaseline = 'alphabetic';
  const chip = (x, y, s = 36) => { if (!o.no) return x; g.font = f(780, s); const cw = g.measureText(o.no).width + s; g.fillStyle = o.color; g.beginPath(); g.roundRect(x, y, cw, s * 1.62, 9); g.fill(); g.fillStyle = '#fff'; g.fillText(o.no, x + s / 2, y + s * 1.18); return x + cw + 18; };
  const words = (o.dear ? o.dear + ', ' : '') + o.words, route = o.to ? `${o.from}  →  ${o.to}` : o.from;
  if (o.style === 'full' || o.style === 'night') {
    cover(g, shot, 0, 0, w, h); const dark = o.style === 'night'; if (dark) { g.fillStyle = '#0a1420'; g.globalAlpha = .28; g.fillRect(0, 0, w, h); g.globalAlpha = 1; }
    const sh = g.createLinearGradient(0, h * .42, 0, h); sh.addColorStop(0, '#0a142000'); sh.addColorStop(.55, '#0a1420b8'); sh.addColorStop(1, '#0a1420f2'); g.fillStyle = sh; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = f(780, 76); const rows = Math.min(3, wrap(g, words, w - 2 * m).length), top = h - m - 250 - rows * 94 - (o.by ? 50 : 0); const used = block(g, words, m, top, w - 2 * m, 76, 780, 3);
    let y = top + used + 26; if (o.by) { g.fillStyle = '#ffd21f'; g.font = f(650, 38); g.fillText('– ' + o.by, m, y + 30); y += 56; } g.fillStyle = '#ffffff55'; g.fillRect(m, y + 8, w - 2 * m, 2);
    const x = chip(m, y + 34); g.fillStyle = '#fff'; block(g, o.name, x, y + 34, w - m - x, 40, 700, 1); g.fillStyle = '#d5dee6'; block(g, route, m, y + 104, w - 2 * m, 34, 550, 1); g.font = f(550, 28); g.fillStyle = '#aebbc6'; g.fillText([o.near, o.date, o.time].filter(Boolean).join('  ·  '), m, y + 188); g.textAlign = 'right'; g.fillStyle = '#ffd21f'; g.fillText('karnata.in/rail', w - m, h - m + 8);
    postmark(g, w - 190, 190, 104, o.code, o.date, '#ffffff');
  } else if (o.style === 'ticket') {
    g.fillStyle = '#7a3b2e'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3e3bd'; g.beginPath(); g.roundRect(34, 34, w - 68, h - 68, 22); g.fill(); const cut = h * .6; g.fillStyle = '#7a3b2e'; for (const x of [34, w - 34]) { g.beginPath(); g.arc(x, cut, 30, 0, 7); g.fill(); } g.strokeStyle = '#7a3b2e'; g.lineWidth = 5; g.setLineDash([4, 16]); g.lineCap = 'round'; g.beginPath(); g.moveTo(84, cut); g.lineTo(w - 84, cut); g.stroke(); g.setLineDash([]);
    g.save(); g.beginPath(); g.roundRect(74, 74, w - 148, cut - 124, 10); g.clip(); try { g.filter = 'sepia(.42) contrast(1.05) saturate(.9)'; } catch { } cover(g, shot, 74, 74, w - 148, cut - 124); g.restore();
    g.fillStyle = '#3a1d16'; const used = block(g, words, 84, cut + 34, w - 168, o.tall ? 72 : 56, 760, 3); let y = cut + 34 + used + 14; if (o.by) { g.font = f(600, 34); g.fillText('– ' + o.by, 84, y + 26); y += 44; }
    const b = h - 262; const x = chip(84, b); g.fillStyle = '#3a1d16'; block(g, o.name, x, b, w - 330 - x, 36, 700, 1); block(g, route, 84, b + 72, w - 400, 32, 600, 1); g.font = f(550, 26); g.fillText([o.date, o.time].join('  ·  '), 84, b + 160); postmark(g, w - 220, b + 74, 94, o.code, o.date, '#8c2f22');
  } else {
    g.fillStyle = '#fffdf8'; g.fillRect(0, 0, w, h); const ph = o.tall ? 1250 : 800; cover(g, shot, 38, 38, w - 76, ph - 38); g.fillStyle = '#16202a'; const used = block(g, words, m, ph + 26, w - 2 * m - 40, o.tall ? 72 : 60, 760, 3); let y = ph + 26 + used + 12; if (o.by) { g.fillStyle = '#566471'; g.font = f(600, 34); g.fillText('– ' + o.by, m, y + 28); }
    const b = h - 236; g.fillStyle = '#ffd21f'; g.fillRect(m, b - 22, w - 2 * m, 5); const x = chip(m, b + 8); g.fillStyle = '#16202a'; block(g, o.name, x, b + 8, w - 340 - x, 38, 720, 1); g.fillStyle = '#566471'; block(g, route, m, b + 82, w - 400, 32, 560, 1); g.font = f(550, 27); g.fillText([o.near, o.date, o.time].filter(Boolean).join('  ·  '), m, b + 164); g.fillText('karnata.in/rail', m, b + 202); postmark(g, w - 232, b + 104, 90, o.code, o.date, '#1d4f8c');
  }
  return c;
}

// ------------------------------------------------------------ music: slow notes of raga Mohana over a drone, made on the spot
let ac = null, bus = null, playing = 0;
export function music(on, tap) {
  clearTimeout(playing); playing = 0; if (!on) { if (bus) { const b = bus; b.gain.linearRampToValueAtTime(0, ac.currentTime + .8); setTimeout(() => b.disconnect(), 1000); bus = null; } return null; }
  ac ||= new AudioContext(); ac.resume(); bus = ac.createGain(); bus.gain.setValueAtTime(0, ac.currentTime); bus.gain.linearRampToValueAtTime(.55, ac.currentTime + 1.5); bus.connect(ac.destination); const out = tap ? ac.createMediaStreamDestination() : null; if (out) bus.connect(out);
  const echo = ac.createDelay(1), back = ac.createGain(), wet = ac.createGain(); echo.delayTime.value = .42; back.gain.value = .42; wet.gain.value = .5; echo.connect(back); back.connect(echo); echo.connect(wet); wet.connect(bus);
  const mine = bus, low = ac.createBiquadFilter(); low.frequency.value = 520; low.connect(bus); const drones = [98, 146.8, 196, 196.7].map((q, i) => { const o = ac.createOscillator(), a = ac.createGain(); o.type = i > 1 ? 'triangle' : 'sawtooth'; o.frequency.value = q; a.gain.value = i > 1 ? .05 : .035; o.connect(a); a.connect(low); o.start(); return o; });
  const S = [392, 440, 493.9, 587.3, 659.3, 784, 880]; let k = 2; const note = () => { if (bus !== mine) { setTimeout(() => drones.forEach(o => o.stop()), 1200); return; } const t = ac.currentTime + .03, o = ac.createOscillator(), a = ac.createGain(); k = Math.max(0, Math.min(6, k + [-2, -1, -1, 1, 1, 2][Math.random() * 6 | 0])); o.type = 'triangle'; o.frequency.value = S[k] * (Math.random() < .2 ? .5 : 1); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.2, t + .015); a.gain.exponentialRampToValueAtTime(.001, t + 2.2); o.connect(a); a.connect(bus); a.connect(echo); o.start(t); o.stop(t + 2.3); playing = setTimeout(note, [430, 430, 860, 860, 1290][Math.random() * 5 | 0]); }; note(); return out?.stream || true;
}

// ------------------------------------------------------------ reel: a 9:16 film of the train, recorded in the browser
export const canReel = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
const SHOTS = ['crane', 'lead', 'window', 'heli', 'tail'];
let rec = null;
export const stopReel = () => rec?.stop();
/** o as for card(); tick(0..1). Resolves to a video Blob, or null when stopped. */
export async function reel(o, secs, tick) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), w = 720, h = 1280; c.width = w; c.height = h; const was = W.state.cam, sound = music(true, true), v = c.captureStream(30); sound.getAudioTracks().forEach(t => v.addTrack(t));
  const type = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(x => MediaRecorder.isTypeSupported(x)), r = new MediaRecorder(v, { mimeType: type, videoBitsPerSecond: 7e6 }), bits = []; r.ondataavailable = e => e.data.size && bits.push(e.data);
  W.frameAs([w, h]); let t0 = 0, warm = null, shot = -1, stop = false, finish; const done = new Promise(q => { finish = q; });
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  W.state.onframe = cv => {
    const now = performance.now();
    // The video encoder drops its first frames while it wakes up, so a throwaway recording runs first.
    if (!t0) { if (!warm) { warm = new MediaRecorder(v, { mimeType: type, videoBitsPerSecond: 7e6 }); warm.t = now; warm.start(200); W.setCam(SHOTS[0]); } g.drawImage(cv, 0, 0, w, h); if (now - warm.t < 2500 && !stop) return; warm.stop(); t0 = now; r.start(500); } const t = (now - t0) / 1000, each = secs / SHOTS.length, k = Math.min(SHOTS.length - 1, t / each | 0); if (k !== shot) { shot = k; W.setCam(SHOTS[k]); }
    g.drawImage(cv, 0, 0, w, h); const u = t - k * each, dip = Math.max(0, 1 - u / .3, k < SHOTS.length - 1 ? 1 - (each - u) / .22 : 0); if (dip > 0 && t > .05) { g.globalAlpha = Math.min(1, dip); g.fillStyle = '#05090d'; g.fillRect(0, 0, w, h); g.globalAlpha = 1; }
    const sh = g.createLinearGradient(0, h * .62, 0, h); sh.addColorStop(0, '#0a142000'); sh.addColorStop(1, '#0a1420d0'); g.fillStyle = sh; g.fillRect(0, h * .62, w, h * .38); g.textAlign = 'left';
    const say = (a, b, draw) => { const q = Math.min(ease((t - a) / .7), ease((b - t) / .5)); if (q > 0) { g.globalAlpha = q; draw((1 - q) * 14); g.globalAlpha = 1; } };
    say(.4, secs * .4, y => { g.fillStyle = '#fff'; block(g, (o.dear ? o.dear + ', ' : '') + o.words, 44, h - 400 + y, w - 88, 56, 780, 3); });
    say(secs * .42, secs * .78, y => { g.fillStyle = o.color; g.font = f(780, 30); const cw = g.measureText(o.no).width + 28; g.beginPath(); g.roundRect(44, h - 330 + y, cw, 48, 8); g.fill(); g.fillStyle = '#fff'; g.fillText(o.no, 58, h - 295 + y); block(g, o.name, 44, h - 262 + y, w - 88, 46, 760, 2); g.fillStyle = '#d5dee6'; block(g, `${o.from}  →  ${o.to}`, 44, h - 150 + y, w - 88, 28, 560, 1); });
    say(secs * .8, secs + 1, y => { g.fillStyle = '#fff'; block(g, o.by || o.near || o.name, 44, h - 270 + y, w - 88, 54, 780, 1); g.fillStyle = '#ffd21f'; g.font = f(650, 30); g.fillText('karnata.in/rail', 44, h - 160 + y); });
    tick(Math.min(1, t / secs)); if (t >= secs || stop) { W.state.onframe = null; r.stop(); }
  };
  rec = { stop: () => { stop = true; } }; r.onstop = () => finish(); const guard = setTimeout(() => { if (r.state !== 'inactive') { stop = true; W.state.onframe = null; r.stop(); } else finish(); }, secs * 1000 + 12000); await done; clearTimeout(guard);
  rec = null; music(false); v.getTracks().forEach(t => t.stop()); W.state.onframe = null; W.frameAs(null); W.setCam(was); return stop || !bits.length ? null : new Blob(bits, { type: type.split(';')[0] });
}
