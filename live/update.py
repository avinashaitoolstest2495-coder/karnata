"""Fetch and cache public train running reports. No passenger or device data."""
import datetime as dt
from zoneinfo import ZoneInfo
import json,os,time,argparse,pathlib,urllib.request
from concurrent.futures import ThreadPoolExecutor
from ntes import NTESClient
IST=ZoneInfo('Asia/Kolkata')
ROUTES={'16575':('247',420,1000),'16515':('135',420,1390),'20661':('134567',345,720),'12079':('1234567',360,770),'12614':('1234567',915,1065),'16206':('1234567',360,805)}
ROOT=pathlib.Path(__file__).resolve().parent
OUT=pathlib.Path(os.getenv('REPORT_PATH',str(ROOT.parent/'rail'/'reports.json')))
def summarize(raw,number,journey,now):
    if str(raw.get('TN'))!=number or raw.get('STD')!=journey or not raw.get('STNS'):raise ValueError('wrong service')
    stamp=dt.datetime.strptime(raw['LTIME'],'%d-%b-%Y %H:%M').replace(tzinfo=IST)
    if stamp>now+dt.timedelta(minutes=2) or stamp.date().strftime('%d-%b-%Y')!=journey:raise ValueError('invalid timestamp')
    rows=raw['STNS']; station=raw.get('LSTN')
    if not station:raise ValueError('missing report')
    km=next((p['DIST'] for s in rows for p in [s]+(s.get('WTTSTNS') or []) if p.get('SC')==station and p.get('DIST') is not None),None)
    end=raw.get('isArrDSTN') in [True,'true','True'] or (station==raw.get('DSTN') and raw.get('TRUNST')==2)
    dist={s['SC']:s['DIST'] for s in rows}
    late=raw.get('LDEL')
    return dict(number=number,date=journey,at=stamp.isoformat(),checked=now.isoformat(),code=station,name=raw.get('LSTNN') or station,
      next=raw.get('NPSTN'),km=km,stops=dist,delay=int(late) if str(late).lstrip('-').isdigit() else None,
      ended=end,summary=raw.get('CPOS',''),alert=raw.get('AlertMsg','') or '')
def fetch(number,journey,now):
    try:
        raw=NTESClient(timeout=10,retries=1).live_status(number,journey)
        return summarize(raw,number,journey,now)
    except Exception as exc:
        print(number,type(exc).__name__,'No verified station update',flush=True)
def collect(force=False):
    now=dt.datetime.now(IST)
    try: old=json.loads(OUT.read_text())['reports']
    except (OSError,ValueError,KeyError):old={}
    jobs=[];reports={}
    for n,(days,start,end) in ROUTES.items():
        day=now.date()
        while str(day.isoweekday()) not in days: day-=dt.timedelta(days=1)
        journey=day.strftime('%d-%b-%Y')
        prev=old.get(n)
        if prev and prev.get('date')==journey: reports[n]=prev
        mins=now.hour*60+now.minute
        if not force and (day!=now.date() or mins<start or mins>end+120 or (prev and prev.get('date')==journey and prev.get('ended'))):continue
        jobs.append((n,journey,now))
    with ThreadPoolExecutor(max_workers=2) as pool:
        for report in pool.map(lambda j:fetch(*j),jobs):
            if report:
                n=report['number']
                if report['at']>=reports.get(n,{}).get('at',''):reports[n]=report
                print(n,report['at'],report['code'],report['delay'],flush=True)
    if jobs and not reports:raise RuntimeError('No reports. Existing cache unchanged.')
    if not jobs and OUT.exists():return
    data=json.dumps({'generated':now.isoformat(),'reports':reports},separators=(',',':')).encode()
    if os.getenv('RAIL_PUSH_URL'):
        url=os.environ['RAIL_PUSH_URL']
        if not url.startswith('https://'):raise ValueError('HTTPS required')
        req=urllib.request.Request(url,data=data,headers={'Content-Type':'application/json','Authorization':'Bearer '+os.environ['RAIL_PUSH_TOKEN']},method='POST')
        with urllib.request.urlopen(req,timeout=20) as res:
            if res.status!=204:raise RuntimeError('Update endpoint did not acknowledge write')
    OUT.parent.mkdir(parents=True,exist_ok=True)
    tmp=OUT.with_suffix('.tmp');tmp.write_bytes(data);tmp.replace(OUT)
if __name__=='__main__':
    cli=argparse.ArgumentParser();cli.add_argument('--loop',action='store_true');cli.add_argument('--all',action='store_true')
    args=cli.parse_args()
    while True:
        try:collect(args.all)
        except Exception as exc:
            if not args.loop:raise
            print('Update skipped',type(exc).__name__,flush=True)
        if not args.loop:break
        args.all=False;time.sleep(180)
