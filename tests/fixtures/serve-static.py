"""Serve the generated frontend for Playwright on the loopback interface."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class StaticServer(ThreadingHTTPServer):
    # Chromium can open more than five connections at once for a cold studio load.
    request_queue_size = 64


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=".output/static/public")
    with StaticServer(("127.0.0.1", 3500), handler) as server:
        server.serve_forever()
