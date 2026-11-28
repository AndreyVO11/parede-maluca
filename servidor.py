"""Parede Maluca - servidor local (só biblioteca padrão do Python, funciona offline).

    python servidor.py            -> http://localhost:8000
"""
import http.server
import mimetypes
import os
import socketserver
import sys
import threading
import webbrowser

PORTA = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
os.chdir(os.path.dirname(os.path.abspath(__file__)))

# O Windows às vezes registra tipos errados para .js/.mjs/.wasm, o que quebra o MediaPipe.
for ext, tipo in {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
                  ".json": "application/json", ".task": "application/octet-stream", ".css": "text/css",
                  ".bin": "application/octet-stream", ".html": "text/html"}.items():
    mimetypes.add_type(tipo, ext)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


class Servidor(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    with Servidor(("127.0.0.1", PORTA), Handler) as srv:
        url = f"http://localhost:{PORTA}"
        print("\n  PAREDE MALUCA rodando em", url)
        print("  Deixe esta janela aberta. Para sair: Ctrl+C\n")
        if "--sem-navegador" not in sys.argv:
            threading.Timer(1.0, lambda: webbrowser.open(url)).start()
        srv.serve_forever()
