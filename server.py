#!/usr/bin/env python3
"""Server statis lokal tanpa dependensi eksternal untuk JurnalTrade."""

import argparse
import functools
import http.server
import os
import socketserver


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".webp": "image/webp",
    }

    def end_headers(self):
        # Cache ringan agar selalu cepat namun mudah memuat perubahan saat dev
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def main():
    parser = argparse.ArgumentParser(description="Jalankan web server lokal JurnalTrade")
    parser.add_argument("--host", default="127.0.0.1", help="Host bind (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8080, help="Port HTTP (default: 8080)")
    args = parser.parse_args()

    web_dir = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(QuietHandler, directory=web_dir)

    with ReusableTCPServer((args.host, args.port), handler) as httpd:
        print(f"JurnalTrade berjalan di http://{args.host}:{args.port}")
        print("Tekan Ctrl+C untuk berhenti.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer dihentikan.")


if __name__ == "__main__":
    main()
