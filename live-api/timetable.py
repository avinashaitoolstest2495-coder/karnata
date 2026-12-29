"""One way of reading a railway timetable, shared by the live server and live/build_rail3d.py."""
import re
import zlib

KIND = {'VNDB': 'VB', 'VNDS': 'VB', 'VNDM': 'VB', 'AMTB': 'AB', 'RAJ': 'RAJ', 'TEJ': 'RAJ', 'DRNT': 'DUR', 'SHT': 'SHT', 'JSH': 'SHT',
        'GBR': 'HUM', 'HUM': 'HUM', 'HMSR': 'HUM', 'SUF': 'SF', 'MEX': 'EXP', 'PAS': 'PAS', 'MEMU': 'MEMU', 'DMU': 'MEMU', 'DEMU': 'MEMU',
        'SUB': 'SUB', 'EMU': 'SUB', 'TOD': 'SPL', 'TRST': 'SPL'}
DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']


def mins(s):
    m = re.match(r'(\d\d):(\d\d)', s or '')
    return int(m[1]) * 60 + int(m[2]) if m else None


def read(d):
    """Raw schedule -> dict(no, name, kind, mask, stops=[(code, arr, dep, km, (name, hindi))]) or None."""
    rows = d.get('stations') or []
    half = len(rows) // 2
    if half > 1 and [r['StationCode'] for r in rows[:half]] == [r['StationCode'] for r in rows[half:]]:
        rows = rows[:half]                                   # some timetables arrive twice over
    if len(rows) < 2:
        return None
    txt = (rows[0].get('DayOfRun') or '').lower()
    mask = 127 if 'daily' in txt else sum(1 << i for i, x in enumerate(DAYS) if x in txt)
    if not mask:
        return None
    stops, last = [], -1
    for r in rows:
        a, b = mins(r.get('STA')), mins(r.get('STD'))
        base = (int(r.get('Day') or 1) - 1) * 1440
        a = b if a is None else a
        b = a if b is None else b
        if a is None:
            continue
        a += base
        if stops and stops[-1][0] == r['StationCode'] and a < last:
            a = last
        while a < last:
            a += 1440
        b = a - a % 1440 + b % 1440
        if b < a:
            b = a if r['StationCode'] == (stops[-1][0] if stops else '') else b + 1440
        last = b
        if stops and stops[-1][0] == r['StationCode']:      # listed twice (arrival row, departure row)
            stops[-1] = (stops[-1][0], stops[-1][1], b, *stops[-1][3:])
            continue
        stops.append((r['StationCode'], a, b, round(float(r.get('Distance') or 0)),
                      (r.get('StationName') or '', (r.get('StationHindiName') or '').rstrip('; '))))
    if len(stops) < 2 or stops[-1][1] - stops[0][2] <= 0:
        return None
    return dict(no=d['TrainNumber'], name=re.sub(r'\s+', ' ', d.get('TrainName') or '').strip(),
                kind=KIND.get(d.get('TrainType'), 'EXP'), mask=mask, stops=stops)


def sign(t):
    """Short fingerprint: changes when days, stops or times change."""
    return zlib.crc32(repr((t['mask'], [s[:3] for s in t['stops']])).encode())
