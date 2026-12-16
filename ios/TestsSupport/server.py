"""Deterministic loopback-only pages for native WebKit integration/UI tests."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import time

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/disconnect':
            self.close_connection = True
            self.connection.close()
            return
        if self.path == '/delayed':
            time.sleep(4)
        second = self.path.startswith('/second')
        title = 'Second page' if second else 'A calmer place to browse'
        html = f'''<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Labeeb test page</title>
<style>body{{margin:0;background:#f6f3ed;color:#203a35;font:18px -apple-system}}main{{padding:36px 24px}}small{{letter-spacing:3px;color:#54796b}}h1{{font:44px Georgia;letter-spacing:-1px;line-height:1.1}}p{{line-height:1.8}}.card{{border-radius:24px;background:#e0e9df;padding:24px;margin:28px 0}}a{{color:#086d57}}</style></head>
<body><main><small>LABEEB JOURNAL</small><h1>{title}</h1><p>Room for your ideas. A thoughtful reading experience, made for your phone.</p>
<div class="card"><h2>مساحة للقراءة</h2><p dir="rtl">تصفح واضح ومريح. اقرأ ما تحب، وانتقل بين الصفحات بسهولة.</p></div><a href="/second">Continue reading</a>
<p>{'A small moment to explore. ' * 100}</p></main></body></html>'''.encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(html)))
        self.end_headers()
        try:
            self.wfile.write(html)
        except BrokenPipeError:
            pass

ThreadingHTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
