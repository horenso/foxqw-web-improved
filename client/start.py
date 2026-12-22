"""Serve the built Fox client only on the local machine."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import os

class Site(SimpleHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path.startswith('/game/'):
            self.path = '/index.html'
        super().do_GET()

if __name__ == '__main__':
    os.chdir(Path(__file__).resolve().parent)
    with ThreadingHTTPServer(('127.0.0.1', 4173), Site) as server:
        print('Open http://127.0.0.1:4173/ in your browser. Ctrl+C stops the server.')
        server.serve_forever()
