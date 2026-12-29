"""Build compact All-India stations, trains & route geometry datasets from DataMeet (CC0).
Also attaches verified Kannada names for Karnataka & major Indian junctions."""
import json, urllib.request, pathlib, math

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'rail'
OUT.mkdir(parents=True, exist_ok=True)

KN_MAP = {
    # All 52 Karnataka corridor stations + major state & local stations
    'SBC': 'ಕೆಎಸ್‌ಆರ್ ಬೆಂಗಳೂರು', 'YPR': 'ಯಶವಂತಪುರ ಜಂ.', 'SMVB': 'ಸರ್ ಎಂ. ವಿಶ್ವೇಶ್ವರಯ್ಯ ಟರ್ಮಿನಲ್',
    'KJM': 'ಕೃಷ್ಣರಾಜಪುರಂ', 'BNC': 'ಬೆಂಗಳೂರು ಕಂಟೋನ್ಮೆಂಟ್', 'KGI': 'ಕೆಂಗೇರಿ', 'YKN': 'ಯಲಹಂಕ ಜಂ.',
    'YNK': 'ಯಲಹಂಕ ಜಂ.', 'WFD': 'ವೈಟ್‌ಫೀಲ್ಡ್', 'HSRA': 'ಹೊಸೂರು', 'BAW': 'ಚಿಕ್ಕಬಾಣಾವರ',
    'NMGA': 'ನೆಲಮಂಗಲ', 'KIGL': 'ಕುಣಿಗಲ್', 'YY': 'ಯಡಿಯೂರು', 'BGNR': 'ಬಿ.ಜಿ. ನಗರ',
    'SBGA': 'ಶ್ರವಣಬೆಳಗೊಳ', 'CNPA': 'ಚನ್ನರಾಯಪಟ್ಟಣ', 'HAS': 'ಹಾಸನ', 'SKLR': 'ಸಕಲೇಶಪುರ',
    'SBHR': 'ಸುಬ್ರಹ್ಮಣ್ಯ ರೋಡ್', 'KBPR': 'ಕಬಕ ಪುತ್ತೂರು', 'BNTL': 'ಬಂಟ್ವಾಳ',
    'MAJN': 'ಮಂಗಳೂರು ಜಂ.', 'MAQ': 'ಮಂಗಳೂರು ಸೆಂಟ್ರಲ್', 'SL': 'ಸುರತ್ಕಲ್', 'UD': 'ಉಡುಪಿ',
    'KUDA': 'ಕುಂದಾಪುರ', 'BYNR': 'ಬೈಂದೂರು', 'BTJL': 'ಭಟ್ಕಳ', 'MRDW': 'ಮುರುಡೇಶ್ವರ',
    'HNA': 'ಹೊನ್ನಾವರ', 'KT': 'ಕುಮಟಾ', 'GOK': 'ಗೋಕರ್ಣ ರೋಡ್', 'ANKL': 'ಅಂಕೋಲಾ', 'KAWR': 'ಕಾರವಾರ',
    'TK': 'ತುಮಕೂರು', 'TTR': 'ತಿಪಟೂರು', 'DVG': 'ದಾವಣಗೆರೆ', 'HVR': 'ಹಾವೇರಿ',
    'UBL': 'ಹುಬ್ಬಳ್ಳಿ ಜಂ.', 'DWR': 'ಧಾರವಾಡ', 'MYS': 'ಮೈಸೂರು ಜಂ.', 'KRNR': 'ಕೆ.ಆರ್. ನಗರ',
    'HLN': 'ಹೊಳೆನರಸೀಪುರ', 'ASK': 'ಅರಸೀಕೆರೆ ಜಂ.', 'DRU': 'ಕಡೂರು', 'RRB': 'ಬೀರೂರು ಜಂ.',
    'TKE': 'ತರೀಕೆರೆ', 'BDVT': 'ಭದ್ರಾವತಿ', 'SMET': 'ಶಿವಮೊಗ್ಗ ಟೌನ್', 'KMSI': 'ಕುಂಸಿ',
    'ARU': 'ಅರಸಾಳು', 'ANF': 'ಆನಂದಪುರ', 'SRF': 'ಸಾಗರ ಜಂಬಗಾರು', 'TLGP': 'ತಾಳಗುಪ್ಪ',
    'RMGM': 'ರಾಮನಗರ', 'CPT': 'ಚನ್ನಪಟ್ಟಣ', 'MAD': 'ಮದ್ದೂರು', 'MYA': 'ಮಂಡ್ಯ', 'PANP': 'ಪಾಂಡವಪುರ',
    'JRU': 'ಚಿಕ್ಕಜಾಜೂರು ಜಂ.', 'HRR': 'ಹರಿಹರ', 'RNR': 'ರಾಣೆಬೆನ್ನೂರು', 'CTA': 'ಚಿತ್ರದುರ್ಗ',
    'BGM': 'ಬೆಳಗಾವಿ', 'LWR': 'ಲೋಂಡಾ ಜಂ.', 'GDG': 'ಗದಗ ಜಂ.', 'KBL': 'ಕೊಪ್ಪಳ',
    'HPT': 'ಹೊಸಪೇಟೆ ಜಂ.', 'TNGL': 'ತೋರಣಗಲ್ಲು', 'BAY': 'ಬಳ್ಳಾರಿ ಜಂ.', 'BJP': 'ವಿಜಯಪುರ',
    'BGK': 'ಬಾಗಲಕೋಟೆ', 'ALM': 'ಆಲಮಟ್ಟಿ', 'BDM': 'ಬಾದಾಮಿ', 'KLBG': 'ಕಲಬುರಗಿ ಜಂ.',
    'WADI': 'ವಾಡಿ ಜಂ.', 'YG': 'ಯಾದಗಿರಿ', 'RC': 'ರಾಯಚೂರು', 'BIDR': 'ಬೀದರ್',
    'BSB': 'ಬಸವಕಲ್ಯಾಣ', 'BWT': 'ಬಂಗಾರಪೇಟೆ ಜಂ.', 'KPN': 'ಕುಪ್ಪಂ', 'CMNR': 'ಚಾಮರಾಜನಗರ',
    'NTW': 'ನಂಜನಗೂಡು ಟೌನ್', 'CMGR': 'ಚಿಕ್ಕಮಗಳೂರು', 'KTY': 'ಕೋಟ್ಯಾಳ', 'DBD': 'ದೊಡ್ಡಬಳ್ಳಾಪುರ',
    'CBH': 'ಚಿಕ್ಕಬಳ್ಳಾಪುರ', 'PKD': 'ಪೆನುಕೊಂಡ', 'DMM': 'ಧರ್ಮಾವರಂ', 'HUP': 'ಹಿಂದೂಪುರ',
    'SHD': 'ಶಹಬಾದ್', 'SDB': 'ಶಾಹಾಬಾದ್', 'VKB': 'ವಿಕಾರಾಬಾದ್', 'KUDL': 'ಕುಡಾಳ್',
    'CKI': 'ಚಿಕ್ಕಬಳ್ಳಾಪುರ', 'KGI': 'ಕೆಂಗೇರಿ', 'BYPL': 'ಬೈಯಪ್ಪನಹಳ್ಳಿ', 'KRPK': 'ಕೆ.ಆರ್. ಪುರಂ',
    'HLD': 'ಹೊಳಲ್ಕೆರೆ', 'CHKE': 'ಚಳ್ಳಕೆರೆ', 'RCR': 'ರಾಯಚೂರು', 'SHM': 'ಶಿವಮೊಗ್ಗ',
    'MNG': 'ಮಂಗಳೂರು', 'MYSU': 'ಮೈಸೂರು', 'SPT': 'ಶಿರಸಿ', 'HSS': 'ಹಾಸನ',
    'DGD': 'ಧಾರವಾಡ', 'KWR': 'ಕಾರವಾರ', 'MRJ': 'ಮೀರಜ್ ಜಂ.', 'GK': 'ಗೋಕಾಕ ರೋಡ್',
    'GPB': 'ಘಟಪ್ರಭಾ', 'RBG': 'ರಾಯಬಾಗ', 'KDG': 'ಕುಡುಚಿ', 'IDY': 'ಇಂಡಿ ರೋಡ್',
    'SGL': 'ಸಾಂಗ್ಲಿ', 'SLH': 'ಸೇಡಂ', 'TDU': 'ತಾಂಡೂರು', 'GNT': 'ಗುಂತಕಲ್ ಜಂ.',
    # Major All-India hubs in Kannada
    'NDLS': 'ನವ ದೆಹಲಿ', 'DLI': 'ಹಳೆಯ ದೆಹಲಿ', 'NZM': 'ಹಜರತ್ ನಿಜಾಮುದ್ದೀನ್',
    'CSMT': 'ಮುಂಬೈ ಸಿಎಸ್‌ಎಂಟಿ', 'CSTM': 'ಮುಂಬೈ ಸಿಎಸ್‌ಎಂಟಿ', 'BCT': 'ಮುಂಬೈ ಸೆಂಟ್ರಲ್',
    'MMCT': 'ಮುಂಬೈ ಸೆಂಟ್ರಲ್', 'LTT': 'ಲೋಕಮಾನ್ಯ ತಿಲಕ್ ಟರ್ಮಿನಸ್', 'BDTS': 'ಬಾಂದ್ರಾ ಟರ್ಮಿನಸ್',
    'DR': 'ದಾದರ್', 'PUNE': 'ಪುಣೆ ಜಂ.', 'NGP': 'ನಾಗ್ಪುರ ಜಂ.',
    'MAS': 'ಚೆನ್ನೈ ಸೆಂಟ್ರಲ್', 'MS': 'ಚೆನ್ನೈ ಎಗ್ಮೋರ್', 'TBM': 'ತಾಂಬರಂ',
    'SC': 'ಸಿಕಂದರಾಬಾದ್ ಜಂ.', 'HYB': 'ಹೈದರಾಬಾದ್ ಡೆಕ್ಕನ್', 'KCG': 'ಕಾಚೇಗೂಡ',
    'BZA': 'ವಿಜಯವಾಡ ಜಂ.', 'VSKP': 'ವಿಶಾಖಪಟ್ಟಣಂ', 'TPTY': 'ತಿರುಪತಿ',
    'HWH': 'ಹೌರಾ ಜಂ.', 'SDAH': 'ಸಿಯಾಲ್ಡಾ', 'KOAA': 'ಕೋಲ್ಕತ್ತಾ',
    'ADI': 'ಅಹಮದಾಬಾದ್ ಜಂ.', 'BRC': 'ವಡೋದರಾ ಜಂ.', 'ST': 'ಸೂರತ್',
    'JP': 'ಜೈಪುರ ಜಂ.', 'JU': 'ಜೋಧ್‌ಪುರ ಜಂ.', 'UDZ': 'ಉದಯಪುರ',
    'LKO': 'ಲಖನೌ', 'CNB': 'ಕಾನ್ಪುರ ಸೆಂಟ್ರಲ್', 'PRYJ': 'ಪ್ರಯಾಗ್‌ರಾಜ್ ಜಂ.',
    'BSB': 'ವಾರಾಣಸಿ ಜಂ.', 'PNBE': 'ಪಾಟ್ನಾ ಜಂ.', 'GHY': 'ಗುವಾಹಟಿ',
    'BBS': 'ಭುವನೇಶ್ವರ', 'RNC': 'ರಾಂಚಿ', 'BPL': 'ಭೋಪಾಲ್ ಜಂ.',
    'INDB': 'ಇಂದೋರ್ ಜಂ.', 'CBE': 'ಕೊಯಮತ್ತೂರು ಜಂ.', 'MDU': 'ಮದುರೈ ಜಂ.',
    'TPJ': 'ತಿರುಚಿರಾಪಳ್ಳಿ ಜಂ.', 'SA': 'ಸೇಲಂ ಜಂ.', 'KPD': 'ಕಾಟ್ಪಾಡಿ ಜಂ.',
    'JTJ': 'ಜೋಲಾರ್‌ಪೇಟೆ ಜಂ.', 'ERS': 'ಎರ್ನಾಕುಲಂ ಜಂ.', 'TVC': 'ತಿರುವನಂತಪುರಂ ಸೆಂಟ್ರಲ್',
    'CLT': 'ಕೋಝಿಕೋಡ್', 'CAN': 'ಕಣ್ಣೂರು', 'KGQ': 'ಕಾಸರಗೋಡು', 'TCR': 'ತ್ರಿಶೂರ್',
    'MAO': 'ಮಡಗಾಂವ್ ಜಂ. (ಗೋವಾ)', 'VSG': 'ವಾಸ್ಕೋ ಡ ಗಾಮಾ', 'THVM': 'ತಿವಿಂ (ಗೋವಾ)',
    'KRN': 'ಕರ್ನೂಲು', 'GTL': 'ಗುಂತಕಲ್ ಜಂ.', 'WGL': 'ವರಂಗಲ್', 'KMT': 'ಖಮ್ಮಂ',
    'R': 'ರಾಯ್‌ಪುರ ಜಂ.', 'JHS': 'ಝಾನ್ಸಿ ಜಂ.', 'GWL': 'ಗ್ವಾಲಿಯರ್ ಜಂ.', 'AGC': 'ಆಗ್ರಾ ಕ್ಯಾಂಟ್',
    'CDG': 'ಚಂಡೀಗಢ', 'ASR': 'ಅಮೃತಸರ ಜಂ.', 'JAT': 'ಜಮ್ಮು ತಾವಿ', 'HW': 'ಹರಿದ್ವಾರ',
    'DDN': 'ಡೆಹ್ರಾಡೂನ್', 'SML': 'ಶಿಮ್ಲಾ', 'BKN': 'ಬಿಕನೇರ್', 'AII': 'ಅಜ್ಮೀರ್ ಜಂ.',
    'SUR': 'ಸೊಲ್ಲಾಪುರ', 'KLBG': 'ಕಲಬುರಗಿ ಜಂ.', 'KOP': 'ಕೊಲ್ಲಾಪುರ', 'SNSI': 'ಶಿರಡಿ',
    'AWB': 'ಔರಂಗಾಬಾದ್', 'NS': 'ನಾಸಿಕ್ ರೋಡ್', 'RMM': 'ರಾಮೇಶ್ವರಂ', 'CAPE': 'ಕನ್ಯಾಕುಮಾರಿ',
}

def fetch_json(name):
    url = f'https://raw.githubusercontent.com/datameet/railways/master/{name}'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode('utf-8', 'ignore'))

def simplify(coords, max_pts=28):
    if not coords:
        return []
    if len(coords) <= max_pts:
        return [[round(c[1], 3), round(c[0], 3)] for c in coords]
    step = (len(coords) - 1) / (max_pts - 1)
    out = []
    for i in range(max_pts):
        idx = min(len(coords) - 1, round(i * step))
        c = coords[idx]
        out.append([round(c[1], 3), round(c[0], 3)])
    return out

def main():
    print('Downloading stations.json...')
    st_raw = fetch_json('stations.json')
    stations = []
    seen = set()
    for f in st_raw.get('features', []):
        p = f.get('properties') or {}
        g = f.get('geometry') or {}
        coords = g.get('coordinates') or []
        code = (p.get('code') or '').strip().upper()
        name = (p.get('name') or '').strip()
        if not code or not name or len(coords) < 2 or code in seen:
            continue
        seen.add(code)
        lon, lat = round(float(coords[0]), 4), round(float(coords[1]), 4)
        state = (p.get('state') or '').strip()
        zone = (p.get('zone') or '').strip()
        kn = KN_MAP.get(code, '')
        stations.append([code, name, kn, lat, lon, state, zone])

    # Sort Karnataka stations first for fast instant local suggestions
    stations.sort(key=lambda s: (0 if 'karnataka' in s[5].lower() or s[6] == 'SWR' else 1, s[0]))
    (OUT / 'india_stations.json').write_text(
        json.dumps(stations, ensure_ascii=False, separators=(',', ':')), encoding='utf-8'
    )
    print(f'Saved {len(stations)} stations -> india_stations.json ({(OUT/"india_stations.json").stat().st_size/1024:.1f} KB)')

    print('Downloading trains.json...')
    tr_raw = fetch_json('trains.json')
    trains = []
    routes = {}
    for f in tr_raw.get('features', []):
        p = f.get('properties') or {}
        g = f.get('geometry') or {}
        num = str(p.get('number') or '').strip()
        name = (p.get('name') or '').strip()
        if not num or not name:
            continue
        fc = (p.get('from_station_code') or '').strip().upper()
        tc = (p.get('to_station_code') or '').strip().upper()
        dep = (p.get('departure') or '')[:5]
        arr = (p.get('arrival') or '')[:5]
        dist = p.get('distance') or 0
        dh = p.get('duration_h') or 0
        dm = p.get('duration_m') or 0
        ttype = (p.get('type') or '').strip()
        zone = (p.get('zone') or '').strip()
        ret = str(p.get('return_train') or '').strip()
        trains.append([num, name, fc, tc, dep, arr, dist, dh, dm, ttype, zone, ret])
        coords = g.get('coordinates') or []
        if coords:
            routes[num] = simplify(coords, 28)

    trains.sort(key=lambda t: t[0])
    (OUT / 'india_trains.json').write_text(
        json.dumps(trains, ensure_ascii=False, separators=(',', ':')), encoding='utf-8'
    )
    (OUT / 'india_routes.json').write_text(
        json.dumps(routes, ensure_ascii=False, separators=(',', ':')), encoding='utf-8'
    )
    print(f'Saved {len(trains)} trains -> india_trains.json ({(OUT/"india_trains.json").stat().st_size/1024:.1f} KB)')
    print(f'Saved {len(routes)} routes -> india_routes.json ({(OUT/"india_routes.json").stat().st_size/1024:.1f} KB)')

if __name__ == '__main__':
    main()
