# Tiny local web server for BlockParty. Browsers won't run the game's
# JavaScript modules from a file:// page, so it has to come from a server.
# Run from anywhere:  python3 serve.py   then open http://localhost:8650/
import http.server, socketserver, sys, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8650
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')   # always the latest files
        super().end_headers()
    def log_message(self, *a): pass
socketserver.ThreadingTCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(('', PORT), H) as s:
    print(f'http://localhost:{PORT}/')
    s.serve_forever()
