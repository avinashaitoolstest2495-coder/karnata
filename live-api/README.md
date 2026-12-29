# Karnata Rail Live NTES API

FastAPI backend wrapping `ntes-client` to power real-time search, live running status, schedules, station boards, and trains-between-stations for **all 13,000+ Indian Railways trains** on `https://karnata.in/rail/`.

## Run locally (Windows)
```powershell
cd live-api
pip install -r requirements.txt
uvicorn app:app --reload --port 8000
```
Then open the local copy of `/rail/`. On localhost the page looks for the backend at `http://127.0.0.1:8000` by itself (or add `?api=<address>`).

## Deploy free (Render / Railway / Fly.io)
1. Push `live-api/` to GitHub.
2. Create a new Web Service on **Render** (uses `render.yaml` + `Dockerfile` automatically) or **Railway** / **Fly.io**.
3. Copy your deployed HTTPS URL (e.g. `https://karnata-rail-live-api.onrender.com`).
4. Put it in `rail/config.js` as `window.RAIL_API = '<your URL>'` and deploy the site.

## Endpoints
- `GET /health`
- `GET /api/map` — delay of every running train, measured at its last real sighting (`sighting.py`). `runs.json` (days and hours of every train) says which trains should be on the rails, and station boards, read every 4 minutes, add specials and cancellations; then each running train's own report is read about every 5 minutes, 5 a second at most, only while the page is open somewhere. The first full round after a start takes a few minutes
- `GET /api/search?q=vande+bharat`
- `GET /api/live?train=20661&date=28-Dec-2026`
- `GET /api/schedule?train=12627`
- `GET /api/station?code=SBC&hours=4`
- `GET /api/between?from=SBC&to=MYS`

- `GET /api/today` — trains cancelled, diverted, rescheduled or cut short, with dates (found while reading the boards)
- `GET /api/changes?train=12627` — every changed date of one train
- `GET /api/updates` — timetables that changed since the map was built; `GET /api/recheck?train=12627` checks one now
- `POST /api/pnr/start` — returns the railway's security picture; `POST /api/pnr/check` `{id, pnr, answer}` — the booking.
  The passenger answers the picture. PNR numbers are never logged or stored.

The data comes from the railway's public NTES pages through an unofficial client, so it can stop working if the railway changes them. Run **one** instance only: the board sweep, security pictures and timetable checks live in its memory.

## What the 3D page adds on top

- A train that should have reached its next stop, but has not been reported there, is held at that stop; the page says when it was last seen.
- Trains pass each other on real parallel tracks. On a single line one waits in the nearest loop (`meet()` in `rail/app/world.js`).
- `rail/app/more.js`: shady side, places outside the window (Wikipedia), real weather (Open-Meteo), film mode, postcards and station announcements (voices installed on the visitor's device).
- Open-Meteo's free service is for non-commercial use. If the page carries adverts, take their paid plan or remove `weather()`.

## The 3D map data
`rail/data/` is built from OpenStreetMap tracks and current timetables:
```powershell
python live/fetch_rail3d.py C:\rail-cache --timetable
python live/build_rail3d.py C:\rail-cache
```
The page picks up timetable changes from the live server by itself. Rebuild about every three months, or when a new yearly timetable starts, then redeploy `live-api/` too: the build also refreshes `live-api/signs.json`, which it compares against, and `live-api/runs.json`.
