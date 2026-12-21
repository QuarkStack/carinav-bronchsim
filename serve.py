#!/usr/bin/env python3
"""Static server for the bronchoscopy simulator.

Serves the folder this file sits in (the one holding index.html), so it does not
matter what the current directory is when you start it. Standard library only.

    py serve.py            # http://localhost:8000, opens the browser
    py serve.py 8080       # another port, if 8000 is taken
    py serve.py --no-open  # do not open a browser
"""

import http.server
import os
import socketserver
import sys
import threading
import webbrowser

DEFAULT_PORT = 8000
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        # No caching, so an edited file always reloads.
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_error(self, fmt, *args):
        pass  # the response line below already reports the failure

    def log_message(self, fmt, *args):
        # Quiet: the page, its code and data, and anything that failed.
        code = str(args[1]) if len(args) > 1 else ""
        quiet = code.startswith("2") and not (
            self.path == "/" or self.path.endswith((".html", ".js", ".mjs", ".json"))
        )
        if not quiet:
            sys.stderr.write("%s %s %s\n" % (code or "-", self.command, self.path))


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    args = sys.argv[1:]
    open_browser = "--no-open" not in args
    args = [a for a in args if not a.startswith("--")]

    port = DEFAULT_PORT
    if args:
        try:
            port = int(args[0])
        except ValueError:
            print("Usage: py serve.py [port] [--no-open]")
            return 2

    if not os.path.isfile(os.path.join(ROOT, "index.html")):
        print("index.html is not next to serve.py. Keep serve.py in the sim folder.")
        return 1

    try:
        httpd = Server(("127.0.0.1", port), Handler)
    except OSError as e:
        print("Could not listen on port %d: %s" % (port, e))
        print("Something else may already be using it. Try: py serve.py 8080")
        return 1

    print("Carinav bronchoscopy simulator")
    print("  serving: %s" % ROOT)
    print("  open:    http://localhost:%d" % port)
    print("  stop:    Ctrl+C, or close this window")
    if open_browser:
        # After the socket is listening, so the first request never races the server.
        threading.Timer(0.25, webbrowser.open, ["http://localhost:%d" % port]).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
