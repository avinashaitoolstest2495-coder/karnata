// temporary crossing check, removed after testing
import * as D from './app/data.js'; import * as W from './app/world.js'; import * as X2 from './app/extras.js';
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const out = [], state = { done: false, n: 0 };
export async function go(n, skip = 0, box = null, ids = null) {
  state.done = false; out.length = 0; let k = 0; const runs = [...D.active(D.now(), true).values()].filter((r, _, l) => l.filter(z => z.t === r.t).length === 1 && r.moving && r.kmh > 30 && ['SF', 'EXP', 'VB', 'RAJ'].includes(r.t.kind) && D.geom(r.t.hops[r.hop]).real).filter(r => { if (!box) return true; const g = D.geom(r.t.hops[r.hop]); return g.x[0] > box[0] && g.x[0] < box[2] && g.y[0] > box[1] && g.y[0] < box[3]; });
  for (let i = skip; i < runs.length && k < n; i += 1 + (runs.length / 60 | 0)) {
    const r = runs[i], m = X2.meets(r, 25).find(x => !x.same && x.at > D.now() + 150000); if (!m) continue; k++;
    D.setTime(m.at - 80000, 1); const b = document.createElement('button'); b.dataset.train = r.t.no; document.querySelector('.card').append(b); b.click(); b.remove();
    let w = 0; while (w++ < 45 && !(W.isOpen() && W.audit()[0]?.no === r.t.no)) await sleep(250); await sleep(2200);
    D.setTime(D.now(), 15); const rec = { me: r.t.no, other: m.t.no, near: m.near?.code, maxMe: 0, maxOther: 0, seen: false, how: {}, minGap: 1e9, pops: 0, frames: 0 }; let was = {};
    for (let q = 0; q < 40; q++) { await sleep(200); const a = W.audit(); if (!a.length) continue; rec.frames++; const pos = {}; for (const [j, x] of a.entries()) { if (!j) rec.maxMe = Math.max(rec.maxMe, x.off); else { if (x.off > rec.maxOther) { rec.maxOther = x.off; rec.worst = { ...x, q, ok: x.d < 1500 }; } if (x.d < 1500) rec.near1500 = Math.max(rec.near1500 || 0, x.off); rec.how[x.no + ':' + x.how] = (rec.how[x.no + ':' + x.how] || 0) + 1; rec.minGap = Math.min(rec.minGap, x.d); pos[x.no] = x.at; } } const o = [...D.active(D.now()).values()].find(z => z.t === m.t); if (o && q % 5 === 0) (rec.plan ||= []).push([o.meet?.how || '-', Math.round(o.lag || 0), o.shown ? 1 : 0].join()); if (pos[m.t.no]) rec.seen = true; for (const z in was) if (!pos[z]) { const d = was[z].d; if (d < 1200) { rec.pops++; (rec.popAt ||= []).push([z, d, was[z].how, q]); } } was = Object.fromEntries(a.slice(1).map(x => [x.no, x])); }
    rec.meetSeen = [...D.active(D.now()).values()].some(z => z.t === m.t); out.push(rec); D.setTime(Date.now(), 1); await sleep(300);
  }
  D.setTime(Date.now(), 1); state.done = true;
}
