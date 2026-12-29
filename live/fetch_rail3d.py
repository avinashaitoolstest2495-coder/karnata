"""Download everything live/build_rail3d.py needs. Resumable: files already in the cache are kept.

    python live/fetch_rail3d.py <cache-dir>              # what is missing
    python live/fetch_rail3d.py <cache-dir> --timetable  # refresh timetables as well

Trains are found by asking the railway's own search for every three-digit beginning (000 to 999),
which lists all of about 13,400. The first run takes some hours; later runs only fetch what is new.
"""
import json, pathlib, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
import requests
from ntes import NTESClient

CACHE = pathlib.Path(sys.argv[1]); FRESH = '--timetable' in sys.argv
UA = {'User-Agent': 'rail-map-builder/1.0'}
MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']
NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
LANGS = 'kn ta te ml mr hi bn gu pa or as'.split()
for d in ('osm', 'ne', 'ntes', 'wd'): (CACHE / d).mkdir(parents=True, exist_ok=True)


def osm():
    jobs = []
    for la in range(6, 38, 4):
        for lo in range(68, 98, 5):
            b = (la, lo, la + 4, min(lo + 5, 98)); q = ','.join(map(str, b))
            jobs.append(('w_' + '_'.join(map(str, b)), f'[out:json][timeout:170];way[railway~"^(rail|narrow_gauge)$"][!service]({q});out geom;'))
    for la in (6, 14, 22, 30):
        jobs.append((f's_{la}', f'[out:json][timeout:170];nwr[railway~"^(station|halt)$"]({la},68,{la + 8},98);out center tags;'))
    for name, query in jobs:
        p = CACHE / 'osm' / (name + '.json')
        if p.exists(): continue
        for attempt in range(6):
            try:
                r = requests.post(MIRRORS[attempt // 3], data={'data': query}, headers=UA, timeout=200); r.raise_for_status()
                if 'remark' in r.json(): raise ValueError(r.json()['remark'][:80])
                p.write_bytes(r.content); print(name, len(r.content) // 1024, 'KB', flush=True); break
            except (requests.RequestException, ValueError) as e:
                print(name, 'retry', str(e)[:80], flush=True); time.sleep(10 + attempt * 10)
        else: raise SystemExit('Could not download ' + name + '. Run again later; finished parts are kept.')


def timetables():
    local = threading.local()
    def client():
        if not hasattr(local, 'c'): local.c = NTESClient(timeout=12, retries=1)
        return local.c
    def starting(prefix):
        try: return [t['TrainNumber'] for t in client().search(f'{prefix:03d}').get('Trains') or []]
        except Exception: return []                          # the search also fails when nothing matches
    def schedule(no):
        try:
            d = client().schedule(no)
            if d.get('stations'): (CACHE / 'ntes' / f'{no}.json').write_text(json.dumps(d, ensure_ascii=False), encoding='utf8'); return 1
        except Exception: pass
        return 0
    have = {p.stem for p in (CACHE / 'ntes').glob('[0-9]*.json')}
    with ThreadPoolExecutor(3) as ex:
        seen = {n for found in ex.map(starting, range(1000)) for n in found if len(n) == 5}
        todo = sorted(seen | have if FRESH else seen - have)
        print('trains', len(seen), 'to fetch', len(todo), flush=True)
        print('saved', sum(ex.map(schedule, todo)))


def borders():
    p = CACHE / 'ne' / 'ind.geojson'
    if not p.exists(): p.write_bytes(requests.get(NE + 'ne_10m_admin_0_countries_ind.geojson', headers=UA, timeout=120).content)
    p = CACHE / 'ne' / 'states.json'
    if not p.exists():
        d = requests.get(NE + 'ne_10m_admin_1_states_provinces.geojson', headers=UA, timeout=300).json()
        p.write_text(json.dumps([f for f in d['features'] if f['properties'].get('adm0_a3') == 'IND']), encoding='utf8')


def names():
    """Station names in Indian languages from Wikidata, by station code."""
    p, out = CACHE / 'wd' / 'names.json', {}
    if p.exists(): return
    for lang in LANGS:
        q = f'SELECT ?c ?n WHERE {{ ?s wdt:P17 wd:Q668; wdt:P296 ?c; rdfs:label ?n. FILTER(LANG(?n)="{lang}") }}'
        r = requests.get('https://query.wikidata.org/sparql', params={'query': q}, headers={**UA, 'Accept': 'application/sparql-results+json'}, timeout=90); r.raise_for_status()
        for x in r.json()['results']['bindings']: out.setdefault(x['c']['value'].strip().upper(), {})[lang] = x['n']['value']
    p.write_text(json.dumps(out, ensure_ascii=False), encoding='utf8')


if __name__ == '__main__':
    borders(); names(); osm(); timetables()
    print('Now run: python live/build_rail3d.py', CACHE)
