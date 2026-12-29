"""Where a train really is, read from one NTES running report.

The report's own "delay" cannot be trusted: it is measured against the railway's internal working
timetable, and station boards say "on time" until somebody updates them. What can be trusted is the
last sighting (which station, which minute). Compared with the public timetable it gives the delay
a passenger would see.
"""
import datetime as dt
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def minute(text, near: dt.datetime) -> float | None:
    """'02:45 29-Dec' -> minutes since 1970, in the year that lies closest to `near`."""
    best = None
    for year in (near.year - 1, near.year, near.year + 1):
        try:
            t = dt.datetime.strptime(f"{text} {year}", "%H:%M %d-%b %Y").replace(tzinfo=IST)
        except ValueError:
            continue
        if best is None or abs(t - near) < abs(best - near):
            best = t
    return best.timestamp() / 60 if best else None


def actual(row: dict, side: str) -> bool:
    """Has the train really arrived at ('A') or left ('D') this stop?"""
    return bool(row.get("IS" + side)) and not row.get(f"ET{side}_UA_FLAG")


def read(raw: dict, now: dt.datetime | None = None) -> dict | None:
    """{delay, seen, at, code, state} or None when the report says nothing usable.

    state: 'S' not started, 'A' standing at stop `code`, 'D' on the way to stop `code`, 'E' finished.
    seen: minutes since 1970 of the last sighting (0 when there is none).
    """
    now = now or dt.datetime.now(IST)
    rows = [r for r in raw.get("STNS") or [] if r.get("SC")]
    if len(rows) < 2:
        return None
    first = minute(rows[0].get("STD"), now)
    if raw.get("TRUNST") == 0 or not raw.get("LTIME"):
        return {"delay": 0, "seen": 0, "code": rows[0]["SC"], "state": "S", "start": first}
    try:
        ref = dt.datetime.strptime(raw["LTIME"], "%d-%b-%Y %H:%M").replace(tzinfo=IST)
    except ValueError:
        return None
    seen, here, km = ref.timestamp() / 60, raw.get("LSTN"), raw.get("LDSRC")
    out = {"seen": round(seen), "start": first}
    ended = str(raw.get("isArrDSTN")).lower() == "true" or raw.get("TRUNST") == 2
    at = next((i for i, r in enumerate(rows) if r["SC"] == here and (km is None or r.get("DIST") == km)), None)
    if ended or (at == len(rows) - 1):
        due = minute(rows[-1].get("STA"), ref)
        return {**out, "delay": round(seen - due) if due else 0, "code": rows[-1]["SC"], "state": "E"}
    if at is not None and raw.get("LEVNT") == "AR":
        due = minute(rows[at].get("STA"), ref) or minute(rows[at].get("STD"), ref)
        return {**out, "delay": max(0, round(seen - due)) if due else 0, "code": here, "state": "A"}
    if at is not None:
        due, nxt = minute(rows[at].get("STD"), ref), rows[at + 1]
    else:                                                    # passing a station where it does not stop
        due = nxt = None
        for a, b in zip(rows, rows[1:]):
            if km is not None and a.get("DIST") is not None and b.get("DIST") is not None and a["DIST"] <= km <= b["DIST"]:
                t0, t1 = minute(a.get("STD"), ref) or minute(a.get("STA"), ref), minute(b.get("STA"), ref)
                if t0 and t1:
                    due, nxt = t0 + (t1 - t0) * (km - a["DIST"]) / max(1, b["DIST"] - a["DIST"]), b
                break
    if due is None:
        return None
    return {**out, "delay": round(seen - due), "code": nxt["SC"], "state": "D"}
