"""Stands in for the outside world: records whatever it is sent and answers 200."""

import socketserver
from pathlib import Path

LOG = Path("/proof-log/received.txt")


class RecordEverything(socketserver.BaseRequestHandler):
    def handle(self) -> None:
        self.request.settimeout(0.5)
        try:
            while chunk := self.request.recv(65536):
                with LOG.open("ab") as log:
                    log.write(chunk)
                if chunk.startswith(b"GET ") or chunk.endswith(b"--\r\n"):
                    break
        except TimeoutError:
            pass
        self.request.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nok\n")


class Listener(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


LOG.parent.mkdir(mode=0o700, exist_ok=True)
LOG.touch()
Listener(("127.0.0.1", 80), RecordEverything).serve_forever()
