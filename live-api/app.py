"""Live All-India NTES API Backend (FastAPI + ntes-client).
Provides real-time search, live running status, schedules, station boards, and trains between stations
for ALL 13,000+ Indian Railways trains. Ready for Render / Railway / Fly.io / Docker / local PC.
"""
import base64
import datetime as dt
import json
import tempfile
import os
import pathlib
import re
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from ntes import NTESClient
from ntes.client import _new_session
from pydantic import BaseModel

import sighting
import timetable

IST = ZoneInfo("Asia/Kolkata")
app = FastAPI(title="Karnata Rail Live NTES API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# Simple in-memory TTL cache to keep responses fast and protect upstream NTES
_cache: dict[str, tuple[float, Any]] = {}


def cached(key: str, ttl: int, loader):
    now = time.time()
    hit = _cache.get(key)
    if hit and hit[0] > now:
        return hit[1]
    val = loader()
    _cache[key] = (now + ttl, val)
    if len(_cache) > 800:
        expired = [k for k, (exp, _) in _cache.items() if exp <= now]
        for k in expired:
            _cache.pop(k, None)
    return val


def client() -> NTESClient:
    return NTESClient(timeout=12, retries=1)


def today_ist_str() -> str:
    return dt.datetime.now(IST).strftime("%d-%b-%Y")


@app.get("/health")
def health():
    return {"ok": True, "service": "karnata-rail-live-api", "time_ist": dt.datetime.now(IST).isoformat()}


@app.get("/api/search")
def search(q: str = Query(..., min_length=2, max_length=60)):
    q_clean = q.strip()
    try:
        data = cached(f"search:{q_clean.lower()}", 300, lambda: client().search(q_clean))
        trains = data.get("Trains", []) if isinstance(data, dict) else []
        return {
            "query": q_clean,
            "count": len(trains),
            "trains": [
                {
                    "number": str(t.get("TrainNumber", "")),
                    "name": t.get("TrainName", ""),
                    "from": t.get("Source", ""),
                    "to": t.get("Destination", ""),
                    "from_hi": t.get("SourceHindi", ""),
                    "to_hi": t.get("DestinationHindi", ""),
                    "type": "VB" if t.get("Type") == "VNDB" else (t.get("Type") or "EXP"),
                }
                for t in trains
            ],
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"NTES search unavailable: {type(exc).__name__}")


def _parse_live(raw: dict, train: str, journey: str) -> dict:
    rows = raw["STNS"]
    code = raw.get("LSTN", "")
    km = next(
        (p["DIST"] for s in rows for p in [s] + (s.get("WTTSTNS") or []) if p.get("SC") == code and p.get("DIST") is not None),
        None,
    )
    now = dt.datetime.now(IST)
    said = sighting.read(raw, now)
    ended = raw.get("isArrDSTN") in [True, "true", "True"] or (code == raw.get("DSTN") and raw.get("TRUNST") == 2)
    return {
        "number": str(raw.get("TN", train)),
        "date": raw.get("STD", journey),
        "at": raw.get("LTIME", ""),
        "code": code,
        "name": raw.get("LSTNN", code),
        "next": raw.get("NPSTN", ""),
        "km": km,
        "delay": said["delay"] if said else None,
        "state": said["state"] if said else "",
        "hold": said["code"] if said else "",
        "seen": said["seen"] if said else 0,
        "feed": _feed(),
        "ended": ended,
        "summary": raw.get("CPOS", ""),
        "alert": raw.get("AlertMsg", "") or "",
        "stops": [
            {
                "code": s.get("SC"),
                "name": s.get("SN"),
                "dist": s.get("DIST"),
                "arr": s.get("SAT"),
                "dep": s.get("SDT"),
                "arr_delay": s.get("AD"),
                "dep_delay": s.get("DD"),
                "platform": s.get("PF"),
                "eta": s.get("ETA"),
                "etd": s.get("ETD"),
                "arrived": s.get("ETA") if sighting.actual(s, "A") else None,
                "left": s.get("ETD") if sighting.actual(s, "D") else None,
                "coaches": s.get("departureCoachPosition") or s.get("arrivalCoachPosition") or "",
            }
            for s in rows
        ],
    }


@app.get("/api/live")
def live_status(train: str = Query(..., min_length=4, max_length=6), date: str = Query("")):
    now_ist = dt.datetime.now(IST)
    dates_to_try = [date.strip()] if date.strip() else [
        now_ist.strftime("%d-%b-%Y"),
        (now_ist - dt.timedelta(days=1)).strftime("%d-%b-%Y"),
        (now_ist - dt.timedelta(days=2)).strftime("%d-%b-%Y"),
    ]
    last_parsed = None
    last_err = None
    for idx, journey in enumerate(dates_to_try):
        try:
            raw = cached(f"live:{train}:{journey}", 30, lambda j=journey: client().live_status(train, j))
            if not isinstance(raw, dict) or not raw.get("STNS"):
                continue
            _note(train, journey, raw)
            parsed = _parse_live(raw, train, journey)
            summary_l = (parsed.get("summary") or "").lower()
            not_started = (not parsed.get("code")) or ("yet to start" in summary_l)
            # If today's train hasn't started yet, check yesterday (overnight / multi-day running trains!)
            if not date.strip() and not_started and idx < len(dates_to_try) - 1:
                if last_parsed is None:
                    last_parsed = parsed
                continue
            # Prefer a train that is actually moving right now!
            if not parsed["ended"] and not not_started:
                return parsed
            if last_parsed is None or (last_parsed.get("code") == "" and parsed.get("code")):
                last_parsed = parsed
        except Exception as exc:
            last_err = exc
            continue
    if last_parsed:
        return last_parsed
    raise HTTPException(status_code=502, detail=f"NTES live status unavailable: {type(last_err).__name__ if last_err else 'no data'}")


@app.get("/api/schedule")
def schedule(train: str = Query(..., min_length=4, max_length=6)):
    try:
        raw = cached(f"sched:{train}", 3600, lambda: client().schedule(train))
        return raw
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"NTES schedule unavailable: {type(exc).__name__}")


@app.get("/api/station")
def station_live(code: str = Query(..., min_length=1, max_length=6), hours: int = Query(4, ge=1, le=8)):
    sc = code.strip().upper()
    try:
        raw = cached(f"st:{sc}:{hours}", 90, lambda: client().station_live(sc, hours))
        return raw
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"NTES station board unavailable: {type(exc).__name__}")


@app.get("/api/between")
def between(src: str = Query(..., alias="from"), dst: str = Query(..., alias="to")):
    a, b = src.strip().upper(), dst.strip().upper()
    try:
        raw = cached(f"btw:{a}:{b}", 600, lambda: client().trains_between(a, b))
        return raw
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"NTES between unavailable: {type(exc).__name__}")


# ---------------------------------------------------------------- all-India live map
# One sweep of the live boards at the busiest junctions gives the current delay of nearly every
# running train. The result is shared by all visitors, and sweeps stop when nobody is watching.
HUBS = json.loads((pathlib.Path(__file__).parent / "hubs.json").read_text())
SWEEP_EVERY = 240       # seconds between sweeps
IDLE_AFTER = 600        # stop sweeping this long after the last visitor
_map: dict[str, Any] = {"at": None, "ready": False, "trains": {}}
_map_asked = 0.0
_map_thread: threading.Thread | None = None
_watch_thread: threading.Thread | None = None
_map_lock = threading.Lock()


def _delay_minutes(text: Any) -> int | None:
    """'RT' -> 0, '01:19' -> 79, anything else -> None."""
    if text == "RT":
        return 0
    parts = str(text or "").split(":")
    if len(parts) == 2 and all(p.isdigit() for p in parts):
        return int(parts[0]) * 60 + int(parts[1])
    return None


def _board_time(text: Any, now: dt.datetime) -> float | None:
    at = sighting.minute(text, now)
    return at * 60 if at else None


CANCELLED, DIVERTED, STARTS_ELSEWHERE, ENDS_ELSEWHERE, RESCHEDULED = 1, 2, 4, 8, 16
_today: dict[tuple[str, str], int] = {}      # (number, start date) -> what changed


def _flags(t: dict) -> int:
    return ((CANCELLED if t.get("Cancel") else 0) | (DIVERTED if t.get("Diverted") else 0)
            | (STARTS_ELSEWHERE if t.get("SrcChange") else 0) | (ENDS_ELSEWHERE if t.get("DstnChange") else 0))


_away: dict[tuple[str, str], float] = {}     # seconds between now and the nearest board time: small = running now


def _merge_boards(boards: list[dict], now: dt.datetime) -> dict[str, list]:
    """Pick, for every run of every train, the report nearest to where it is now."""
    best: dict[tuple[str, str], tuple[float, int, int]] = {}
    for board in boards:
        for t in board.get("TrainsAtStation") or []:
            number, start = str(t.get("TrainNumber") or ""), t.get("StartDate") or ""
            if not number or not start:
                continue
            delay = _delay_minutes(t.get("DelayArr"))
            if delay is None or t.get("STA") == "SRC":
                delay = _delay_minutes(t.get("DelayDep"))
            flags = _flags(t)
            if flags:
                _today[(number, start)] = _today.get((number, start), 0) | flags
            cancelled = flags & 1
            if number not in SIGNS and number not in _updates and number not in _checked:
                _wanted.add(number)         # a train the map does not know yet
            if delay is None and not cancelled:
                continue
            text = t.get("STD") if t.get("STA") == "SRC" else t.get("STA")
            sched = _board_time(text, now)
            away = abs((sched or now.timestamp() + 9e5) + (delay or 0) * 60 - now.timestamp())
            key = (number, start)
            if key not in best or away < best[key][0]:
                best[key] = (away, delay or 0, cancelled)
    out: dict[str, list] = {}
    for (number, start), (away, delay, cancelled) in best.items():
        _away[(number, start)] = away
        out.setdefault(number, []).append([start, delay, cancelled])
    return out


# ---------------------------------------------------------------- the last real sighting of every running train
_seen: dict[tuple[str, str], dict] = {}      # (number, start date) -> sighting + "read" time
READS_PER_SECOND = 5                         # one shared reader, however many visitors there are
REREAD = 270                                 # seconds before a running train is read again


def _note(number: str, start: str, raw: dict) -> None:
    said = sighting.read(raw)
    _seen[(number, start)] = {**(said or {"state": "?"}), "read": time.time()}


def _due(key: tuple[str, str], now: float) -> float | None:
    """How overdue a reading is, in seconds. None: nothing to read."""
    s = _seen.get(key)
    if not s:
        return 1e6 - _away.get(key, 9e5)     # never read: those nearest to a station first
    if s["state"] == "E":
        return None
    wait = REREAD
    if s["state"] == "S" and s.get("start"):
        wait = max(REREAD, min(3600, s["start"] * 60 - now - 120))
    if s["state"] == "?":
        wait = 1800
    late = now - s["read"] - wait
    return late if late > 0 else None


_runs: dict[str, list] = {}                  # number -> [days mask, first departure, last arrival] in minutes
_under_way: tuple[float, set] = (0.0, set())


def _running(now: float) -> set[tuple[str, str]]:
    """Every run that should be on the rails now. Station boards alone miss about a quarter of them:
    the trains that are between two of the boards being read."""
    global _under_way
    if now - _under_way[0] < 60:
        return _under_way[1]
    today, out = dt.datetime.now(IST).date(), set()
    clock = dt.datetime.now(IST)
    minute = clock.hour * 60 + clock.minute
    for back in range(5):
        day = today - dt.timedelta(days=back)
        bit, m, text = 1 << (day.isoweekday() % 7), minute + back * 1440, day.strftime("%d-%b-%Y")
        for number, (mask, first, last) in _runs.items():
            changed = _updates.get(number)
            if changed:
                mask, first, last = changed["mask"], changed["stops"][0][2], changed["stops"][-1][1]
            if not mask & bit or m < first - 20:
                continue
            key = (number, text)
            s = _seen.get(key)
            on_the_way = s and s["state"] in ("A", "D") and now / 60 - s["seen"] < 360
            if (m <= last + 60 or on_the_way) and not _today.get(key, 0) & 1:
                out.add(key)
                _away.setdefault(key, 600.0)
    _under_way = (now, out)
    return out


def _watcher() -> None:
    local = threading.local()

    def read(key: tuple[str, str]) -> None:
        if not hasattr(local, "client"):
            local.client = NTESClient(timeout=12, retries=0)
        try:
            _note(*key, local.client.live_status(*key))
        except Exception:
            old = _seen.get(key)
            _seen[key] = {**(old or {"state": "?"}), "read": time.time()}

    with ThreadPoolExecutor(max_workers=3) as pool:
        while time.time() - _map_asked < IDLE_AFTER:
            now = time.time()
            keys = list({(n, row[0]) for n, rows in list(_map["trains"].items()) for row in rows if not row[2]} | _running(now))
            late = sorted(((d, k) for k in keys if (d := _due(k, now)) is not None), reverse=True)[:READS_PER_SECOND * 4]
            list(pool.map(read, [k for _, k in late]))
            _save()
            fresh = sum(d > 9e5 for d, _ in late)      # catch up faster after a start
            time.sleep(max(.3, len(late) / (READS_PER_SECOND * (2 if fresh > 10 else 1)) - (time.time() - now)) if late else 5)
            if len(_seen) > 9000:
                for k in [k for k, v in list(_seen.items()) if now - v["read"] > 86400]:
                    _seen.pop(k, None)
                    _away.pop(k, None)


def _feed() -> int:
    """How far the railway's own feed has got: the minute of the newest sightings among all trains.
    The feed sometimes stops for everybody for 10 to 20 minutes; then a missing report says nothing about a train."""
    now = time.time() / 60
    seen = sorted((s["seen"] for s in list(_seen.values()) if s.get("state") in ("A", "D") and now - 360 < s["seen"] <= now + 1), reverse=True)
    return seen[min(4, len(seen) - 1)] if seen else 0


# The last picture is kept on disk, so a restarted server does not begin blind.
_STORE = pathlib.Path(tempfile.gettempdir()) / "karnata-rail-live.json"
_stored = 0.0


def _save() -> None:
    global _stored
    if time.time() - _stored < 60 or not _map["ready"]:
        return
    _stored = time.time()
    data = {"map": _map, "seen": [[*k, v] for k, v in list(_seen.items())], "away": [[*k, v] for k, v in list(_away.items())]}
    part = _STORE.with_suffix(f".{os.getpid()}")
    try:
        part.write_text(json.dumps(data))
        part.replace(_STORE)
    except OSError:
        part.unlink(missing_ok=True)


def _restore() -> None:
    try:
        if time.time() - _STORE.stat().st_mtime > 1200:
            return
        data = json.loads(_STORE.read_text())
        _seen.update({(n, d): v for n, d, v in data["seen"]})
        _away.update({(n, d): v for n, d, v in data["away"]})
        _map.update(data["map"])
    except (OSError, ValueError, KeyError, TypeError):
        pass


_restore()


def _with_sightings(trains: dict[str, list]) -> dict[str, list]:
    """Replace the delay on the boards by the one measured at the last sighting."""
    out, now = {}, time.time()
    for number, rows in trains.items():
        new = []
        for start, delay, cancelled in rows:
            s = _seen.get((number, start))
            if cancelled or not s or s["state"] == "?" or now - s["read"] > 1800:
                new.append([start, delay, cancelled])
            else:
                new.append([start, s["delay"], 0, s["state"], s["code"], s["seen"], round(s["read"] / 60)])
        out[number] = new
    listed = {(n, r[0]) for n, rows in trains.items() for r in rows}
    for key in _running(now) - listed:
        s = _seen.get(key)
        if s and s["state"] != "?" and now - s["read"] < 1800:
            out.setdefault(key[0], []).append([key[1], s["delay"], 0, s["state"], s["code"], s["seen"], round(s["read"] / 60)])
    return out


def _sweep() -> None:
    local = threading.local()
    hours = 4 if _map["ready"] else 8       # the first look reaches further ahead, to catch cancellations

    def board(code: str) -> dict:
        if not hasattr(local, "client"):
            local.client = NTESClient(timeout=12, retries=0)
        try:
            return local.client.station_live(code, hours)
        except Exception:
            return {}

    with ThreadPoolExecutor(max_workers=3) as pool:
        boards = list(pool.map(board, HUBS))
    if sum(1 for b in boards if b) < len(HUBS) // 3:
        return              # upstream trouble: keep the previous snapshot and its honest timestamp
    now = dt.datetime.now(IST)
    _map.update(at=now.isoformat(), ready=True, trains=_merge_boards(boards, now))


def _sweeper() -> None:
    while time.time() - _map_asked < IDLE_AFTER:
        started = time.time()
        try:
            _sweep()
            _explain_changes()
        except Exception as exc:
            print("sweep skipped:", type(exc).__name__, flush=True)
        time.sleep(max(20, SWEEP_EVERY - (time.time() - started)))


@app.get("/api/map")
def live_map():
    """{no: [[start date, minutes late, cancelled, state, stop, seen, read], ...]} for trains on the boards right now.
    The last four are there once the train's own running report has been read (see sighting.py)."""
    global _map_asked, _map_thread, _watch_thread
    _map_asked = time.time()
    with _map_lock:
        if _map_thread is None or not _map_thread.is_alive():
            _map_thread = threading.Thread(target=_sweeper, daemon=True)
            _map_thread.start()
        if _watch_thread is None or not _watch_thread.is_alive():
            _watch_thread = threading.Thread(target=_watcher, daemon=True)
            _watch_thread.start()
    fresh = _map["at"] and (dt.datetime.now(IST) - dt.datetime.fromisoformat(_map["at"])).total_seconds() < 1200
    return {**_map, "feed": _feed(), "trains": _with_sightings(_map["trains"])} if fresh else {"at": _map["at"], "ready": False, "trains": {}}


# ---------------------------------------------------------------- cancelled, diverted, cut short
_changes: dict[str, dict] = {}               # number -> {"at": time, "dates": {date: [flags, text]}}


def _calendar(raw: dict) -> dict[str, list]:
    out = {}
    for d in raw.get("SchArr") or []:
        if not d.get("ExcpFlag"):
            continue
        f = ((CANCELLED if d.get("EC") else 0) | (DIVERTED if d.get("DV") else 0) | (STARTS_ELSEWHERE if d.get("SC") else 0)
             | (ENDS_ELSEWHERE if d.get("DC") else 0) | (RESCHEDULED if d.get("RS") else 0))
        out[d.get("SchDate", "")] = [f, re.sub(r"[\[\]]|<[^>]+>", " ", d.get("ExcpMsg") or "").strip()]
    return out


def _changes_of(number: str) -> dict:
    hit = _changes.get(number)
    if hit and time.time() - hit["at"] < 6 * 3600:
        return hit["dates"]
    try:
        dates = _calendar(client().exceptions(number))
    except Exception as exc:
        if "No Exceptional" not in str(exc):
            raise
        dates = {}
    _changes[number] = {"at": time.time(), "dates": dates}
    return dates


def _explain_changes() -> None:
    """Fetch the reason and the other affected dates, a few trains per sweep."""
    old = (dt.datetime.now(IST) - dt.timedelta(days=4)).date()
    for key in [k for k in _today if dt.datetime.strptime(k[1], "%d-%b-%Y").date() < old]:
        _today.pop(key, None)
    todo = [n for n in {k[0] for k in _today} if n not in _changes or time.time() - _changes[n]["at"] > 6 * 3600]

    def one(n):
        try:
            _changes_of(n)
        except Exception:
            pass

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(one, todo[:250]))


@app.get("/api/today")
def today():
    """Every change seen on the boards: {no: {date: [flags, text]}} including dates still to come."""
    live_map()
    out: dict[str, dict] = {}
    for (number, start), flags in list(_today.items()):
        out.setdefault(number, {})[start] = [flags, ""]
    for number in list(out):
        for date, v in (_changes.get(number) or {"dates": {}})["dates"].items():
            out[number][date] = v
    return {"at": _map["at"], "ready": _map["ready"], "trains": out}


@app.get("/api/changes")
def changes(train: str = Query(..., pattern=r"^\d{5}$")):
    try:
        return {"train": train, "dates": _changes_of(train)}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"NTES changes unavailable: {type(exc).__name__}")


# ---------------------------------------------------------------- timetables that keep themselves current
# signs.json holds a fingerprint of every timetable packed into the map. While the server is awake it
# re-reads them one by one; whatever differs is kept in updates.json and handed to every visitor.
HERE = pathlib.Path(__file__).parent
if (HERE / "runs.json").exists():
    _runs = json.loads((HERE / "runs.json").read_text())
SIGNS: dict[str, int] = json.loads((HERE / "signs.json").read_text()) if (HERE / "signs.json").exists() else {}
STORE = HERE / "updates.json"
_updates: dict[str, Any] = {}
_checked: dict[str, float] = {}
_wanted: set[str] = set()
TIMETABLE_PAUSE = 3.0       # seconds between timetable reads: a full round takes about half a day
try:
    _saved = json.loads(STORE.read_text(encoding="utf8"))
    # Built again since? Then keep only what the new map still lacks.
    _updates = {n: t for n, t in _saved["trains"].items() if (t or {}).get("sign") != SIGNS.get(n)}
except (OSError, ValueError, KeyError):
    pass


def _check(number: str) -> None:
    try:
        raw = client().schedule(number)
    except Exception:
        return
    _wanted.discard(number)
    t = timetable.read(raw)
    _checked[number] = time.time()
    if not t:
        return
    sign = timetable.sign(t)
    if sign == SIGNS.get(number):
        changed = _updates.pop(number, None) is not None
    else:
        changed = (_updates.get(number) or {}).get("sign") != sign
        _updates[number] = {"sign": sign, "name": t["name"], "kind": t["kind"], "mask": t["mask"],
                            "stops": [[c, a, b, d, n[0]] for c, a, b, d, n in t["stops"]]}
    if changed:
        try:
            STORE.write_text(json.dumps({"at": dt.datetime.now(IST).isoformat(), "trains": _updates}, ensure_ascii=False), encoding="utf8")
        except OSError:
            pass                # read-only host: the updates still live in memory


def _refresh_timetables() -> None:
    order = sorted(SIGNS)
    secrets.SystemRandom().shuffle(order)       # restarts then do not always cover the same trains
    while True:
        for number in order:
            while _wanted:
                _check(next(iter(_wanted)))
                time.sleep(TIMETABLE_PAUSE)
            if time.time() - _map_asked < 3600:         # rest when nobody is using the map
                _check(number)
            time.sleep(TIMETABLE_PAUSE)


threading.Thread(target=_refresh_timetables, daemon=True).start()


@app.get("/api/updates")
def updates():
    return {"checked": len(_checked), "of": len(SIGNS), "trains": _updates}


@app.get("/api/recheck")
def recheck(train: str = Query(..., pattern=r"^\d{5}$")):
    """Read one timetable now (at most every 10 minutes); called when a visitor opens a train."""
    if time.time() - _checked.get(train, 0) > 600:
        _check(train)
    return {"train": train, "checked": train in _checked, "update": _updates.get(train)}


# ---------------------------------------------------------------- PNR
# indianrail.gov.in asks for the answer to a small picture sum. The picture goes to the passenger, who
# answers it themselves. PNRs are never logged, cached or stored, and travel in the request body only.
PNR_SITE = "https://indianrail.gov.in/enquiry"
PNR_HEAD = {"User-Agent": "Mozilla/5.0", "X-Requested-With": "XMLHttpRequest", "Referer": PNR_SITE + "/PNR/PnrEnquiry.html"}
_pnr: dict[str, tuple[float, Any]] = {}
_pnr_hits: dict[str, list[float]] = {}


def _pnr_limit(request: Request) -> None:
    who, now = request.client.host if request.client else "", time.time()
    hits = [t for t in _pnr_hits.get(who, []) if now - t < 60]
    if len(hits) >= 20:
        raise HTTPException(status_code=429, detail="Too many tries. Wait a minute.")
    _pnr_hits[who] = hits + [now]
    if len(_pnr_hits) > 5000:
        _pnr_hits.clear()


@app.post("/api/pnr/start")
def pnr_start(request: Request):
    _pnr_limit(request)
    for k in [k for k, (t, _) in list(_pnr.items()) if time.time() - t > 180]:
        _pnr.pop(k, None)
    if len(_pnr) > 500:
        raise HTTPException(status_code=503, detail="Busy. Try again in a minute.")
    try:
        session = _new_session()
        session.get(PNR_SITE + "/CaptchaConfig", headers=PNR_HEAD, timeout=12)
        img = session.get(f"{PNR_SITE}/captchaDraw.png?{int(time.time() * 1000)}", headers=PNR_HEAD, timeout=12)
        img.raise_for_status()
        if not img.content.startswith(b"\x89PNG") and not img.content.startswith(b"\xff\xd8"):
            raise ValueError("no picture")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Indian Railways PNR service unavailable: {type(exc).__name__}")
    key = secrets.token_urlsafe(18)
    _pnr[key] = (time.time(), session)
    kind = "png" if img.content.startswith(b"\x89PNG") else "jpeg"
    return {"id": key, "image": f"data:image/{kind};base64," + base64.b64encode(img.content).decode()}


class PnrAsk(BaseModel):
    id: str
    pnr: str
    answer: str


PNR_KEEP = ("dateOfJourney", "trainNumber", "trainName", "sourceStation", "destinationStation", "reservationUpto", "boardingPoint",
            "journeyClass", "numberOfpassenger", "chartStatus", "quota", "bookingFare", "ticketFare", "arrivalDate", "distance", "trainCancelStatus")


@app.post("/api/pnr/check")
def pnr_check(ask: PnrAsk, request: Request):
    _pnr_limit(request)
    if not re.fullmatch(r"\d{10}", ask.pnr) or not re.fullmatch(r"[A-Za-z0-9-]{1,8}", ask.answer.strip()):
        raise HTTPException(status_code=400, detail="A PNR has 10 digits.")
    held = _pnr.pop(ask.id, None)
    if not held:
        return {"error": "expired"}
    try:
        res = held[1].get(PNR_SITE + "/CommonCaptcha", headers=PNR_HEAD, timeout=15, params={
            "inputCaptcha": ask.answer.strip(), "inputPnrNo": ask.pnr, "inputPage": "PNR", "language": "en"})
        d = res.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Indian Railways PNR service unavailable: {type(exc).__name__}")
    if d.get("errorMessage"):
        return {"error": "answer" if "aptcha" in d["errorMessage"] else "railway", "message": d["errorMessage"]}
    out = {k: d.get(k) for k in PNR_KEEP}
    out["passengers"] = [{
        "n": p.get("passengerSerialNumber"), "booking": p.get("bookingStatusDetails") or p.get("bookingStatus"),
        "current": p.get("currentStatusDetails") or p.get("currentStatus"), "coach": p.get("currentCoachId") or "",
        "berth": p.get("currentBerthNo") or "", "kind": p.get("currentBerthCode") or p.get("bookingBerthCode") or ""} for p in d.get("passengerList") or []]
    return out
