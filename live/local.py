"""Local-only preview. The static site and status API share the same origin."""
import os,sys,time,threading,webbrowser
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import update
webroot=Path(__file__).resolve().parent.parent/'dist'
os.environ.pop('RAIL_PUSH_URL',None)
update.OUT=webroot/'reports.json'
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=webroot,**kwargs)
    def do_GET(self):
        if self.path.split('?')[0]=='/status': self.path='/reports.json'
        return super().do_GET()
def refresh():
    while True:
        try:update.collect()
        except Exception as exc:print('Refresh unavailable',type(exc).__name__,flush=True)
        time.sleep(180)
if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    threading.Thread(target=refresh,daemon=True).start()
    url='http://127.0.0.1:'+str(server.server_port)+'/'
    print('Karnata Rail Atlas',url,'Press Ctrl+C to stop.',flush=True)
    webbrowser.open(url)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
