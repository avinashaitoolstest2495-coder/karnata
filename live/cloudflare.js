// Shared request handler for Cloudflare Pages Functions and Workers.
// Mirrors functions/rail/status.js
const TRAIN_IDS = ['16575', '16515', '20661', '12079', '12614', '16206'];
function resolveStore(env) {
  if (env.RAIL_REPORTS) return { store: env.RAIL_REPORTS, key: 'status' };
  if (env.NK_DATA) return { store: env.NK_DATA, key: 'rail:status' };
  return null;
}
function jsonResponse(body, status = 200, maxAge = 30) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${maxAge}`,
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
    },
  });
}
async function reportEndpoint(request, env) {
  const resolved = resolveStore(env);
  if (!resolved) return jsonResponse({ ok: false, live: false, generated: null, reports: {} }, 200, 15);
  const { store, key } = resolved;
  if (request.method === 'GET') {
    const raw = await store.get(key);
    return new Response(raw || JSON.stringify({ ok: true, live: false, empty: true, generated: null, reports: {} }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=30', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' },
    });
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const token = env.RAIL_PUSH_TOKEN;
  if (!token || token.length < 32 || request.headers.get('authorization') !== 'Bearer ' + token) return new Response(null, { status: 403 });
  if (Number(request.headers.get('content-length')) > 64000) return new Response(null, { status: 413 });
  try {
    const body = await request.text();
    if (body.length > 64000) return new Response(null, { status: 413 });
    const payload = JSON.parse(body);
    if (!Number.isFinite(Date.parse(payload.generated)) || Math.abs(Date.now() - Date.parse(payload.generated)) > 600000 || !payload.reports || Array.isArray(payload.reports)) throw Error();
    for (const [id, r] of Object.entries(payload.reports)) {
      if (!TRAIN_IDS.includes(id) || r.number !== id || !Number.isFinite(Date.parse(r.at)) || !r.stops || !r.code) throw Error();
    }
    const old = await store.get(key, 'json');
    if (old?.generated && Date.parse(old.generated) >= Date.parse(payload.generated)) return new Response(null, { status: 409 });
    for (const [n, r] of Object.entries(old?.reports || {})) if (!payload.reports[n] || r.at > payload.reports[n].at) payload.reports[n] = r;
    payload.live = true;
    await store.put(key, JSON.stringify(payload), { expirationTtl: 172800 });
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 400 }); }
}
export const onRequest = ({ request, env }) => reportEndpoint(request, env);
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/rail/status') return reportEndpoint(request, env);
    return env.ASSETS.fetch(request);
  },
};
