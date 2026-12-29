"""Build the data behind /rail/ : real OSM tracks, stations and routed trains.

    python live/build_rail3d.py <cache-dir>

<cache-dir> holds what live/fetch_rail3d.py downloads:
    osm/w_*.json  osm/s_*.json   OpenStreetMap railway ways / stations (ODbL)
    ne/ind.geojson               Natural Earth countries, India point of view (public domain)
    ntes/<number>.json           current timetable per train

Writes rail/data/net.bin (tracks), rail/data/rail.bin (stations, routes, trains),
rail/data/india.json (boundary). Both .bin files are gzip, unpacked in the browser.

How trains get onto the rails: tracks become a graph, stations are inserted as nodes on
every track beside them, and each stop-to-stop hop is a shortest path through that graph.
"""
import collections, gzip, heapq, json, math, pathlib, re, sys
sys.path[:0] = [str(pathlib.Path(__file__).resolve().parent), str(pathlib.Path(__file__).resolve().parent.parent / 'live-api')]
import indic, timetable
import numpy as np
from scipy.spatial import cKDTree
from shapely import contains_xy, prepare
from shapely.geometry import box, shape
from shapely.ops import unary_union

CACHE = pathlib.Path(sys.argv[1])
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'rail' / 'data'
OUT.mkdir(parents=True, exist_ok=True)
KX, KY = 111320 * math.cos(math.radians(21)), 110574     # rough metres per degree, for the KD-tree only


def dist(a, b):
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * 111320 * k, (a[1] - b[1]) * 110574)


# ---------------------------------------------------------------- boundary
def boundary():
    d = json.load(open(CACHE / 'ne' / 'ind.geojson', encoding='utf8'))
    g = next(shape(f['geometry']) for f in d['features'] if f['properties'].get('ADM0_A3') == 'IND')
    s = g.simplify(0.003)
    rnd = lambda c: [round(c[0], 4), round(c[1], 4)]
    polys = [[[rnd(c) for c in p.exterior.coords]] for p in s.geoms if p.area > 0.0004]
    (OUT / 'india.json').write_text(json.dumps({'type': 'Feature', 'properties': {}, 'geometry': {
        'type': 'MultiPolygon', 'coordinates': polys}}, separators=(',', ':')))
    # The outline is coarser than the tracks, so sea bridges and beach lines fall outside it.
    # Keep everything that is not inside a neighbouring country.
    near = ('PAK', 'NPL', 'BGD', 'BTN', 'CHN', 'MMR', 'LKA')
    others = unary_union([shape(f['geometry']).buffer(0) for f in d['features'] if f['properties'].get('ADM0_A3') in near])
    return box(67, 6, 98.5, 38).difference(others.difference(g.buffer(0.01)))


# ---------------------------------------------------------------- tracks
def load_tracks(india):
    ways, pos = {}, {}
    for p in sorted((CACHE / 'osm').glob('w_*.json')):
        for w in json.load(open(p, encoding='utf8'))['elements']:
            if w['id'] not in ways and w.get('geometry'):
                ways[w['id']] = (w['nodes'], w.get('tags', {}))
                for n, g in zip(w['nodes'], w['geometry']):
                    if g:
                        pos[n] = (g['lon'], g['lat'])
    ids = list(pos)
    xy = np.array([pos[i] for i in ids])
    prepare(india)
    inside = dict(zip(ids, contains_xy(india, xy[:, 0], xy[:, 1])))
    print('ways', len(ways), 'nodes', len(pos))
    runs = []; built = {}
    for nodes, t in ways.values():
        kind = 2 if t.get('tunnel', 'no') != 'no' else 1 if t.get('bridge', 'no') != 'no' else 0
        if kind:
            for a, b in zip(nodes, nodes[1:]): built[(a, b)] = built[(b, a)] = kind
        elec = 1 if t.get('electrified') in ('contact_line', 'yes', 'rail', '3rd_rail') else 0
        g = re.match(r'\d+', t.get('gauge', '1676'))
        gauge = 0 if not g or int(g[0]) > 1200 else 1
        try: vmax = int(re.match(r'\d+', t.get('maxspeed', '0'))[0])
        except TypeError: vmax = 0
        cur = []
        for n in nodes + [None]:
            if n is not None and inside.get(n):
                cur.append(n)
            else:
                if len(cur) > 1: runs.append((cur, elec, gauge, vmax))
                cur = []
    return runs, pos, built


def build_graph(runs, pos, stations):
    """Contract ways to edges between junctions, line ends and stations."""
    ends = collections.Counter(n for r in runs for n in (r[0][0], r[0][-1]))
    # densify the search index so a station beside a long straight still finds its track
    pts, own = [], []
    for ri, (nodes, *_) in enumerate(runs):
        for i, n in enumerate(nodes):
            pts.append((pos[n][0] * KX, pos[n][1] * KY)); own.append((ri, i))
            if i + 1 < len(nodes):
                a, b = pos[n], pos[nodes[i + 1]]
                L = dist(a, b)
                for k in range(1, int(L // 120) + 1):
                    f = k / (int(L // 120) + 1)
                    pts.append(((a[0] + (b[0] - a[0]) * f) * KX, (a[1] + (b[1] - a[1]) * f) * KY)); own.append((ri, i))
    tree = cKDTree(np.array(pts))
    snap = {}                                  # station code -> node ids
    split = collections.defaultdict(set)       # run -> node indexes to cut at
    for code, s in stations.items():
        p = (s['lon'], s['lat'])
        q = (p[0] * KX, p[1] * KY)
        for radius in (250, 700, 1600):
            hits = tree.query_ball_point(q, radius)
            if hits: break
        else: continue
        best = {}
        for h in hits:
            ri, i = own[h]
            nodes = runs[ri][0]
            j = i if i + 1 >= len(nodes) or dist(pos[nodes[i]], p) <= dist(pos[nodes[i + 1]], p) else i + 1
            d = dist(pos[nodes[j]], p)
            if ri not in best or d < best[ri][0]: best[ri] = (d, j)
        near = sorted(best.items(), key=lambda kv: kv[1][0])[:14]
        snap[code] = {}
        for ri, (d, j) in near:
            split[ri].add(j)
            snap[code][runs[ri][0][j]] = d
    junction = set(ends)
    cut = set()
    for ri, js in split.items():
        for j in js: cut.add(runs[ri][0][j])
    adj_way = collections.defaultdict(list)    # end node -> pieces
    pieces = []
    for nodes, e, g, v in runs:
        a = 0
        for i in range(1, len(nodes)):
            if i == len(nodes) - 1 or nodes[i] in junction or nodes[i] in cut:
                k = len(pieces); pieces.append([nodes[a:i + 1], e, g, v])
                adj_way[nodes[a]].append(k); adj_way[nodes[i]].append(k); a = i
    # join pieces across plain way ends (degree 2, not a station)
    alive = [True] * len(pieces)
    for n in list(adj_way):
        if n in cut: continue
        ks = [k for k in adj_way[n] if alive[k]]
        if len(ks) != 2 or ks[0] == ks[1]: continue
        A, B = pieces[ks[0]], pieces[ks[1]]
        if (A[1], A[2]) != (B[1], B[2]) or len(A[0]) + len(B[0]) > 3000: continue
        an = A[0] if A[0][-1] == n else A[0][::-1]
        bn = B[0] if B[0][0] == n else B[0][::-1]
        if an[-1] != n or bn[0] != n or an[0] == bn[-1]: continue
        A[0] = an + bn[1:]; A[3] = max(A[3], B[3]); alive[ks[1]] = False
        other = bn[-1]
        adj_way[other] = [ks[0] if k == ks[1] else k for k in adj_way[other]]
    edges = [p for k, p in enumerate(pieces) if alive[k]]
    adj = collections.defaultdict(list)
    length = []
    for k, (nodes, *_) in enumerate(edges):
        L = sum(dist(pos[a], pos[b]) for a, b in zip(nodes, nodes[1:]))
        length.append(L)
        adj[nodes[0]].append((nodes[-1], L, k * 2)); adj[nodes[-1]].append((nodes[0], L, k * 2 + 1))
    # Crossovers and yard throats are left out of the download, so parallel tracks can look
    # disconnected. Allow a penalised hop between track ends / station nodes a few metres apart.
    nl = list(adj)
    t = cKDTree(np.array([(pos[n][0] * KX, pos[n][1] * KY) for n in nl]))
    links = 0
    for i, js in enumerate(t.query_ball_point(t.data, 90)):
        a = nl[i]
        for j in js:
            if j == i: continue
            adj[a].append((nl[j], 250 + 6 * dist(pos[a], pos[nl[j]]), -1)); links += 1
    # A wider net for genuine gaps (a line that stops short of its junction).
    dead = [i for i, n in enumerate(nl) if sum(1 for x in adj[n] if x[2] >= 0) == 1]
    for i in dead:
        a = nl[i]
        for j in t.query_ball_point(t.data[i], 450):
            if j != i:
                w = 900 + 8 * dist(pos[a], pos[nl[j]])
                adj[a].append((nl[j], w, -1)); adj[nl[j]].append((a, w, -1)); links += 1
    # Short holes in the map itself (Mulki, for one): join a dead end to the nearest others.
    dt = cKDTree(t.data[dead])
    for i in dead:
        ds, js = dt.query(t.data[i], k=8, distance_upper_bound=2500)
        for d, j in zip(ds, js):
            if 450 < d < 2500:
                adj[nl[i]].append((nl[dead[j]], 2500 + 5 * d, -1)); links += 1
    print('edges', len(edges), 'track km', round(sum(length) / 1000), 'links', links, 'stations on track', len(snap))
    return edges, adj, length, snap


def wrong_side(edges, pos):
    """Edge refs (edge*2+direction) that have a parallel track on their left: on double line in India
    trains keep left, so those are the wrong track for that direction."""
    P, H, E = [], [], []
    for k, (nodes, *_) in enumerate(edges):
        acc = 60
        for u, v in zip(nodes, nodes[1:]):
            a, b = pos[u], pos[v]; L = dist(a, b)
            if L < .5: continue
            h = math.atan2((b[1] - a[1]) * KY, (b[0] - a[0]) * 111320 * math.cos(math.radians(a[1])))
            while acc < L:
                f = acc / L; P.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)); H.append(h); E.append(k); acc += 120
            acc -= L
    P, H, E = np.array(P), np.array(H), np.array(E)
    k = np.cos(np.radians(P[:, 1])); XY = np.c_[P[:, 0] * KX, P[:, 1] * KY]
    left = np.zeros(len(edges)); right = np.zeros(len(edges)); total = np.bincount(E, minlength=len(edges))
    d, j = cKDTree(XY).query(XY, k=9, distance_upper_bound=90, workers=-1)
    for c in range(1, 9):
        ok = np.isfinite(d[:, c]); i = np.where(ok)[0]; q = j[i, c]
        par = np.abs(np.sin(H[i] - H[q])) < .2
        i, q = i[par], q[par]
        dx = (P[q, 0] - P[i, 0]) * 111320 * k[i]; dy = (P[q, 1] - P[i, 1]) * KY
        side = -dx * np.sin(H[i]) + dy * np.cos(H[i])
        near = (np.abs(side) > 2.5) & (np.abs(side) < 16) & (E[i] != E[q])
        for arr, m in ((left, side > 0), (right, side < 0)):
            hit = np.unique(i[near & m]); np.add.at(arr, E[hit], 1. / c)
    bad = set()
    for e in range(len(edges)):
        n = max(1, total[e])
        l, r_ = left[e] / n, right[e] / n
        if l > .3 and l > r_ * 1.5: bad.add(e * 2)          # another track to the left when going forward
        if r_ > .3 and r_ > l * 1.5: bad.add(e * 2 + 1)     # ... to the left when going backward
    print('one-way sides', len(bad))
    return bad


def route(adj, pos, snap, a, b, ca, cb):
    """A* from any track at station a to any track at station b. Returns edge refs, metres."""
    goal = snap[b]
    crow = dist(ca, cb)
    limit = crow * 2.6 + 14000
    slack = max(goal.values()) + 50
    best, prev, heap = {}, {}, []
    for n, d in snap[a].items():
        best[n] = d * 2; heapq.heappush(heap, (d * 2 + max(0, dist(pos[n], cb) - slack), n))
    done = set(); end = None; endcost = 1e18
    while heap:
        f, n = heapq.heappop(heap)
        if f >= endcost or f > limit + 3000: break
        if n in done: continue
        done.add(n)
        g = best[n]
        if n in goal and g + goal[n] * 2 < endcost: endcost = g + goal[n] * 2; end = n
        for m, L, e in adj[n]:
            ng = g + L
            if ng < best.get(m, 1e18):
                best[m] = ng; prev[m] = (n, e)
                heapq.heappush(heap, (ng + max(0, dist(pos[m], cb) - slack), m))
    if end is None: return None
    path = []; n = end
    while n in prev:
        n, e = prev[n]
        if e >= 0: path.append(e)
    return path[::-1]


# ---------------------------------------------------------------- stations
CODE = re.compile(r'^[A-Z]{1,5}$')


def load_stations(india):
    st = {}
    for f in json.load(open(ROOT / 'rail' / 'india_stations.json', encoding='utf8')):
        code, name, native, lat, lon, state, zone = f
        st[code] = dict(name=name, native=native, lat=lat, lon=lon, state=state, zone=zone, kn='', hi='', src=0)
    n = 0
    for p in sorted((CACHE / 'osm').glob('s_*.json')):
        for e in json.load(open(p, encoding='utf8'))['elements']:
            t = e.get('tags', {})
            if t.get('station') in ('subway', 'light_rail', 'monorail', 'miniature', 'funicular'): continue
            code = (t.get('ref') or t.get('railway:ref') or '').strip().upper()
            c = e.get('center') or e
            if not CODE.match(code) or 'lat' not in c or not contains_xy(india, c['lon'], c['lat']): continue
            old = st.get(code)
            if old and old['src'] == 1: continue
            s = old or dict(name='', native='', state='', zone='')
            # A code reused by mistake in OSM shows up as a jump of hundreds of km.
            if old and dist((old['lon'], old['lat']), (c['lon'], c['lat'])) > 60000: continue
            s.update(lat=round(c['lat'], 5), lon=round(c['lon'], 5), src=1, names={k[5:]: x for k, x in t.items() if k.startswith('name:')}, kn=t.get('name:kn', ''), hi=t.get('name:hi', ''))
            s['name'] = t.get('name:en') or (t.get('name') if (t.get('name') or '').isascii() else '') or s['name'] or code
            st[code] = s; n += 1
    print('stations', len(st), 'placed by OSM', n)
    return st


NAMES = {'SBC': ('KSR Bengaluru', 'ಕೆಎಸ್‌ಆರ್ ಬೆಂಗಳೂರು', 'केएसआर बेंगलुरु'), 'BNC': ('Bengaluru Cantonment', 'ಬೆಂಗಳೂರು ಕಂಟೋನ್ಮೆಂಟ್', ''),
         'SMVB': ('SMVT Bengaluru', 'ಎಸ್‌ಎಂವಿಟಿ ಬೆಂಗಳೂರು', 'एसएमवीटी बेंगलुरु'), 'UBL': ('Hubballi Junction', 'ಹುಬ್ಬಳ್ಳಿ ಜಂ.', 'हुब्बल्लि जं'),
         'MAS': ('Chennai Central', 'ಚೆನ್ನೈ ಸೆಂಟ್ರಲ್', 'चेन्नई सेंट्रल'), 'CSMT': ('Mumbai CSMT', 'ಮುಂಬೈ ಸಿಎಸ್‌ಎಂಟಿ', 'मुंबई सीएसएमटी')}
CUT = re.compile(r'\s*(ರೈಲ್ವೆ|ರೈಲು|रेलवे|रेल)\s*(ನಿಲ್ದಾಣ|स्टेशन)\s*$')


def tidy(name):
    name = re.sub(r'\s+', ' ', name).strip()
    name = re.sub(r'\s+(railway station|station)$', '', name, flags=re.I)
    if name.isupper():
        name = ' '.join(w if len(w) <= 3 and w in ('KSR', 'SMVT', 'BG', 'NG', 'KR', 'MG', 'PF') else w.capitalize() for w in name.split())
    return re.sub(r'\bJn\.?$', 'Junction', name, flags=re.I)


# ---------------------------------------------------------------- trains
def load_trains():
    out = [timetable.read(json.load(open(p, encoding='utf8'))) for p in sorted((CACHE / 'ntes').glob('[0-9]*.json'))]
    return [t for t in out if t]


# ---------------------------------------------------------------- packing
class Var:
    def __init__(self): self.b = bytearray()
    def u(self, n):
        while n > 127: self.b.append(n & 127 | 128); n >>= 7
        self.b.append(n)
    def s(self, n): self.u(n * 2 if n >= 0 else -n * 2 - 1)


def thin(pts, tol):
    """Douglas-Peucker in metres."""
    if len(pts) < 3: return pts
    k = math.cos(math.radians(pts[0][1])) * 111320
    P = [(p[0] * k, p[1] * 110574) for p in pts]
    keep = [False] * len(P); keep[0] = keep[-1] = True
    stack = [(0, len(P) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2: continue
        ax, ay = P[a]; dx, dy = P[b][0] - ax, P[b][1] - ay; L = math.hypot(dx, dy)
        m, mi = -1, 0
        for i in range(a + 1, b):
            d = abs((P[i][0] - ax) * dy - (P[i][1] - ay) * dx) / L if L > 1e-6 else math.hypot(P[i][0] - ax, P[i][1] - ay)
            if d > m: m, mi = d, i
        if m > tol: keep[mi] = True; stack += [(a, mi), (mi, b)]
    return [p for p, k_ in zip(pts, keep) if k_]


def local_names(stations, keep, called, kannada):
    """code -> (language, local name, kannada name, state)."""
    wd = json.load(open(CACHE / 'wd' / 'names.json', encoding='utf8')) if (CACHE / 'wd' / 'names.json').exists() else {}
    states = [(f['properties']['name'], shape(f['geometry']).buffer(0)) for f in json.load(open(CACHE / 'ne' / 'states.json', encoding='utf8'))]
    groups = collections.defaultdict(list)
    for n, g in states: groups[indic.LANG.get(n, 'hi')].append(g)
    rnd = lambda c: [round(c[0], 3), round(c[1], 3)]
    feats = []
    for l, gs in groups.items():
        g = unary_union(gs).buffer(.01).simplify(.02)
        polys = [[[rnd(c) for c in p.exterior.coords]] for p in getattr(g, 'geoms', [g]) if p.area > .003]
        feats.append({'type': 'Feature', 'properties': {'lang': l}, 'geometry': {'type': 'MultiPolygon', 'coordinates': polys}})
    (OUT / 'lang.json').write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, separators=(',', ':')))
    xy = np.array([(stations[c]['lon'], stations[c]['lat']) for c in keep]); state = [''] * len(keep)
    for n, g in states:
        prepare(g)
        for i in np.where(contains_xy(g, xy[:, 0], xy[:, 1]))[0]: state[i] = n
    out, how = {}, collections.Counter()
    drop = re.compile(r'\s*(ரயில்|ரயில்வே|தொடருந்து|రైల్వే|రైలు|റെയിൽവേ|റെയിൽവെ|রেল|রেলওয়ে|रेल्वे|रेलवे|रेल|ರೈಲು|ರೈಲ್ವೆ|ರೈಲ್ವೇ)?\s*(நிலையம்|స్టేషన్|స్టేషను|നിലയം|സ്റ്റേഷൻ|তীવ|স্টেশন|स्थानक|स्टेशन|ನಿಲ್ದಾಣ|ਸਟੇਸ਼ਨ)\s*$')
    for i, c in enumerate(keep):
        s = stations[c]; st = state[i] or s['state'] or ''; l = indic.LANG.get(st, 'hi') if st else 'hi'
        hi = s['hi'] or called.get(c, ('', ''))[1]
        def find(l):
            for src, x in (('open map', (s.get('names') or {}).get(l)), ('dataset', s['native']), ('wikidata', wd.get(c, {}).get(l))):
                if indic.right_script(x, l): return src, drop.sub('', x)
            if l in ('hi', 'mr'): return ('railway', hi) if hi else ('none', '')
            x = indic.from_hindi(hi, l)
            return ('spelled from Hindi', x) if x else ('none', '')
        k = kannada(s) or find('kn')[1]
        src, x = ('english', '') if l == 'en' else ('kannada', k) if l == 'kn' and kannada(s) else find(l)
        how[src] += 1; out[c] = (l, x, k, st)
    return out, dict(how)


def main():
    india = boundary()
    stations = load_stations(india)
    trains = load_trains()
    called = {}
    for t in trains:
        for s in t['stops']: called[s[0]] = s[4]
    # A station much further from its neighbours than the railway's own distance is misplaced: drop it
    # when most neighbours disagree, worst first, so good stations beside it are not blamed.
    for _ in range(4):
        bad, all_ = collections.Counter(), collections.Counter()
        for t in trains:
            for a, b in zip(t['stops'], t['stops'][1:]):
                if a[0] not in stations or b[0] not in stations or a[0] == b[0]: continue
                A, B = stations[a[0]], stations[b[0]]
                off = dist((A['lon'], A['lat']), (B['lon'], B['lat'])) / 1000 > (b[3] - a[3]) * 1.25 + 12
                for c in (a[0], b[0]): all_[c] += 1; bad[c] += off
        wrong = [c for c in bad if bad[c] > .7 * all_[c]]
        print('misplaced stations', len(wrong), wrong[:10])
        for c in wrong: called[c] = called.get(c) or (stations[c]['name'], ''); del stations[c]
        if not wrong: break
    # Stations the open datasets lack: place them between the stops on either side.
    for _ in range(3):
        for t in trains:
            st = t['stops']
            for i in range(1, len(st) - 1):
                c, a, b = st[i][0], st[i - 1], st[i + 1]
                if c in stations or a[0] not in stations or b[0] not in stations or b[3] <= a[3]: continue
                A, B, f = stations[a[0]], stations[b[0]], (st[i][3] - a[3]) / (b[3] - a[3])
                if b[3] - a[3] > 40: continue
                stations[c] = dict(name=st[i][4][0], native='', kn='', hi='', state=A['state'], zone=A['zone'], src=0, guess=1,
                                   lat=round(A['lat'] + (B['lat'] - A['lat']) * f, 5), lon=round(A['lon'] + (B['lon'] - A['lon']) * f, 5))
    for t in trains: t['sign'] = t.get('sign') or timetable.sign(t)
    print('trains', len(trains), 'codes they call at', len(called), 'unknown', len([c for c in called if c not in stations]))
    runs, pos, built = load_tracks(india)
    edges, adj, length, snap = build_graph(runs, pos, stations)

    for c, (en, kn, hi_) in NAMES.items():
        if c in stations: stations[c].update(name=en, src=1, native=kn, kn=kn, hi=hi_ or stations[c]['hi'])

    # every distinct hop once, direction-free
    hops = {}
    cnt = collections.Counter()
    for t in trains:
        run_days = bin(t['mask']).count('1')
        codes = [s for s in t['stops'] if s[0] in stations]
        t['stops'] = codes
        for a, b in zip(codes, codes[1:]):
            k = (a[0], b[0]); cnt[k] += run_days
            hops.setdefault(k, None)
    bad = wrong_side(edges, pos)
    for n in adj: adj[n] = [(m, L * (1.35 if e in bad else 1), e) for m, L, e in adj[n]]
    fail = []
    for i, (a, b) in enumerate(list(hops)):
        if a == b or a not in snap or b not in snap: fail.append((a, b)); continue
        A, B = stations[a], stations[b]
        hops[(a, b)] = route(adj, pos, snap, a, b, (A['lon'], A['lat']), (B['lon'], B['lat']))
        if hops[(a, b)] is None: fail.append((a, b))
        if i % 3000 == 0: print('routed', i, '/', len(hops), flush=True)
    # the way back is stored only where it uses other tracks
    for k in list(hops):
        back = hops.get((k[1], k[0]))
        if k in hops and back is not None and hops[k] is not None and k[0] < k[1] and [x ^ 1 for x in reversed(back)] == hops[k]:
            cnt[k] += cnt[(k[1], k[0])]; del hops[(k[1], k[0])]
    print('hops', len(hops), 'without track', len(fail), fail[:12])

    traffic = collections.Counter()
    for k, path in hops.items():
        for e in set(x >> 1 for x in path or ()): traffic[e] += cnt[k]

    # net.bin
    v = Var(); v.u(len(edges)); px = py = 0; npts = 0
    for i, (nodes, elec, gauge, vmax) in enumerate(edges):
        pts = thin([pos[n] for n in nodes], 2)
        v.u(len(pts)); v.u(elec | gauge << 1); v.u(min(traffic[i], 65535)); v.u(min(vmax, 250))
        npts += len(pts)
        for x, y in pts:
            X, Y = round(x * 5e5), round(y * 5e5); v.s(X - px); v.s(Y - py); px, py = X, Y
    # bridges and tunnels: edge, from metre, length, kind
    spans = []
    for i, (nodes, *_) in enumerate(edges):
        d, cur = 0, None
        for u, w in zip(nodes, nodes[1:]):
            L = dist(pos[u], pos[w]); kd = built.get((u, w), 0)
            if cur and cur[2] != kd:
                if cur[1] - cur[0] > 12: spans.append((i, *cur))
                cur = None
            if kd: cur = [cur[0] if cur else d, d + L, kd]
            d += L
        if cur and cur[1] - cur[0] > 12: spans.append((i, *cur))
    v.u(len(spans)); last = 0
    for i, a, b, kd in spans: v.u(i - last); last = i; v.u(round(a)); v.u(round(b - a)); v.u(kd)
    print('bridges', sum(1 for x in spans if x[3] == 1), 'tunnels', sum(1 for x in spans if x[3] == 2))
    (OUT / 'net.bin').write_bytes(gzip.compress(bytes(v.b), 9))

    # rail.json
    calls = collections.Counter(s[0] for t in trains for s in t['stops'])
    keep = [c for c, s in stations.items() if calls[c] or s['src'] == 1 or c in snap]
    keep.sort(key=lambda c: -calls[c]); ix = {c: i for i, c in enumerate(keep)}
    best = lambda c: stations[c]['name'] if stations[c]['src'] else called.get(c, ('', ''))[0] or stations[c]['name'] or c
    kannada = lambda s: s['native'] if re.search('[\u0c80-\u0cff]', s['native']) else CUT.sub('', s['kn'])
    local, how = local_names(stations, keep, called, kannada)
    S = [[c, tidy(best(c)), local[c][2], CUT.sub('', stations[c]['hi'] or called.get(c, ('', ''))[1]), stations[c]['lon'], stations[c]['lat'],
          local[c][3], stations[c]['zone'] or '', calls[c], local[c][0], local[c][1]] for c in keep]
    print('local names', how)
    hk = [k for k in hops if k[0] in ix and k[1] in ix]; hi = {k: i for i, k in enumerate(hk)}
    H = [[ix[a], ix[b], hops[(a, b)] or 0] for a, b in hk]
    T = []
    for t in trains:
        st = t['stops']
        if len(st) < 2: continue
        t0 = st[0][2]; flat = []; prev = 0
        for c, a, b, d, _ in st:
            flat += [ix[c], a - prev, b - a, d]; prev = b
        T.append([t['no'], t['name'], t['kind'], t['mask'], flat])
    (ROOT / 'live-api' / 'signs.json').write_text(json.dumps({t['no']: t['sign'] for t in trains}, separators=(',', ':')))
    # days of the week, minute of the first departure, minute of the last arrival: tells the live server which trains to follow now
    (ROOT / 'live-api' / 'runs.json').write_text(json.dumps({t['no']: [t['mask'], t['stops'][0][2], t['stops'][-1][1]] for t in trains}, separators=(',', ':')))
    data = dict(built=__import__('datetime').date.today().isoformat(), stations=S, hops=H, trains=T)
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    (OUT / 'rail.bin').write_bytes(gzip.compress(raw, 9))
    print('points', npts, 'net.bin', (OUT / 'net.bin').stat().st_size // 1024, 'KB  rail.bin', (OUT / 'rail.bin').stat().st_size // 1024, 'KB  trains', len(T), 'stations', len(S))


if __name__ == '__main__':
    main()
