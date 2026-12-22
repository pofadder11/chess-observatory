"""Loopback-only dashboard, background polling, and a rate-limited manual sync."""
import functools,json,threading,time,webbrowser
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from evaluator import ROOT,DATA,run_import,rebuild_index
def serve(args):
    # Imported separately from __main__; both share the same on-disk files.
    lock=threading.Lock(); stop=threading.Event(); state={'running':False,'message':'Idle','offline':args.offline,'last_started':0}
    def sync():
        if not lock.acquire(False):return
        state.update(running=True,message='Checking completed games and analysing new positions…',last_started=time.monotonic())
        try:
            ok=run_import(args,True);state.update(message='Sync completed' if ok else 'Sync failed — existing analyses retained')
        except Exception as e:state.update(message=str(e))
        finally:state.update(running=False);lock.release()
    def poll():
        while not stop.is_set():
            sync()
            if stop.wait(args.interval):break
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT/'web'),**kw)
        def end_headers(self):
            self.send_header('Cache-Control','no-store'); super().end_headers()
        def json_response(self,value,status=200):
            body=json.dumps(value).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        def do_GET(self):
            if self.path=='/api/status':return self.json_response(state)
            return super().do_GET()
        def do_POST(self):
            if self.path!='/api/sync':return self.json_response({'error':'Not found'},404)
            if args.offline:return self.json_response({'error':'Offline mode'},409)
            origin=self.headers.get('Origin','')
            if origin and origin not in (f'http://127.0.0.1:{args.port}',f'http://localhost:{args.port}'):return self.json_response({'error':'Origin rejected'},403)
            if self.headers.get('Content-Type')!='application/json':return self.json_response({'error':'Expected JSON'},415)
            if state['running']:return self.json_response({'running':True,'message':'Already syncing'},202)
            if time.monotonic()-state['last_started']<60:return self.json_response({'error':'Please wait 60 seconds between sync attempts'},429)
            threading.Thread(target=sync,daemon=True).start()
            return self.json_response({'running':True,'message':'Sync requested'},202)
    if not (DATA/'index.json').exists():rebuild_index()
    server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    if not args.offline:threading.Thread(target=poll,daemon=True).start()
    print(f'Dashboard: http://127.0.0.1:{args.port} (Ctrl+C to stop).',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:stop.set();server.server_close()
