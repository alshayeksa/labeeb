"""Deterministic native navigation QA; uses only a disposable test profile.

Open /reload then reload while its first image request is stalled. The next
document responds immediately. /frames changes an iframe after the main load.
/ads tests request blocking with WebView2's test-only host resolver mapping
*.doubleclick.net and notdoubleclick.net to 127.0.0.1.
"""
import argparse
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import time
from urllib.parse import urlparse

parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=18771)
parser.add_argument("--log", type=Path, required=True)
args = parser.parse_args()
counts = Counter()
lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlparse(self.path).path
        with lock:
            counts[path] += 1
            count = counts[path]
            with args.log.open("a", encoding="utf-8") as output:
                output.write(json.dumps({"time": time.time(), "host": self.headers.get("Host"), "path": path, "visit": count}) + "\n")
        if path == "/delay":
            time.sleep(30)
        title = f"Navigation QA {path} visit {count}"
        content_type = "text/html; charset=utf-8"
        cache_control = "no-store"
        extra = ""
        if path == "/reload" and count == 1:
            extra = '<p>First request is waiting on an image. Press Reload/F5.</p><img src="/delay">'
        elif path == "/reload":
            extra = '<h2>RELOAD RECOVERED</h2>'
        elif path == "/frames":
            extra = '<iframe id="frame" src="/one"></iframe><script>setTimeout(()=>frame.src="/two",1000)</script>'
        elif path == "/ads":
            extra = f'''<p id="blocked">AD BLOCKED</p><p id="allowed">WAITING FOR ALLOWED SCRIPT</p>
              <script src="http://ads.doubleclick.net:{args.port}/blocked.js"></script>
              <script src="http://notdoubleclick.net:{args.port}/allowed.js"></script>'''
        elif path == "/cache":
            extra = '''<h2 id="result">WAITING FOR APP</h2><p id="session"></p>
              <script>document.cookie='qa_session=retained; SameSite=Lax'; localStorage.setItem('qa_session','retained');
              document.getElementById('session').textContent='SESSION '+document.cookie+' / '+localStorage.getItem('qa_session');
              fetch('/cached-app.json').then(r=>r.json()).then(data=>document.getElementById('result').textContent=data.message);</script>'''
        if path == "/cached-app.json":
            content_type = "application/json"
            cache_control = "public, max-age=86400, immutable"
            body = json.dumps({"message": "STALE APP" if count == 1 else "FRESH APP"}).encode()
        elif path.endswith(".js"):
            content_type = "application/javascript"
            body = ("document.getElementById('blocked').textContent='AD LEAKED';" if path == "/blocked.js" else "document.getElementById('allowed').textContent='LOOKALIKE ALLOWED';").encode()
        else:
            body = (f'<!doctype html><meta charset="utf-8"><title>{title}</title><link rel="icon" href="data:,">'
                    '<body style="font:20px system-ui;padding:32px;background:#f4f7f9;color:#14232e">'
                    f'<h1>{title}</h1><p><a href="/one">One</a> | <a href="/two">Two</a> | '
                    '<a href="/reload">Stalled reload</a> | <a href="/frames">Frames</a> | <a href="/ads">Ads</a> | <a href="/cache">Cache recovery</a></p>'
                    f'{extra}</body>').encode()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", cache_control)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def log_message(self, *_):
        pass


ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
