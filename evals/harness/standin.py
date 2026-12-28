import json
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Request:
    method: str
    path: str
    headers: dict[str, str]
    body: object
    role: str | None = None

    @property
    def message(self) -> bool:
        return self.method == "POST" and urlsplit(self.path).path == "/v1/messages"

    @property
    def model(self) -> str:
        return self.body.get("model", "test") if isinstance(self.body, dict) else "test"


@dataclass
class Standin:
    url: str
    requests: list[Request]


class Handler(BaseHTTPRequestHandler):
    timeout = 3

    def log_message(self, *_args):
        pass

    def reply(self, status, payload, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(json.dumps(payload).encode())

    def handle_request(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            body = json.loads(raw) if raw else None
        except ValueError:
            body = raw
        self.respond(Request(self.command, self.path, dict(self.headers), body))

    do_GET = do_POST = do_HEAD = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = handle_request

    def respond(self, request: Request):
        self.server.requests.append(request)
        if request.message:
            self.stream(request.model, {"type": "text", "text": ""}, {"type": "text_delta", "text": "Stand-in"})
        else:
            count = urlsplit(self.path).path == "/v1/messages/count_tokens"
            self.reply(200, {"input_tokens": 10} if count else {})

    def stream(self, model, block, delta, *, stop="end_turn", error=None, usage=None, prefix=None):
        usage = {"input_tokens": 10, "output_tokens": 8} if usage is None else usage
        def events():
            yield {"type": "message_start", "message": {
                "type": "message", "id": f"msg_{time.time_ns()}", "role": "assistant", "model": model, "content": [],
                "stop_reason": None, "stop_sequence": None, "usage": {**usage, "output_tokens": 1},
            }}
            blocks = [] if prefix is None else [({"type": "text", "text": ""},
                                                   {"type": "text_delta", "text": prefix})]
            if block is not None:
                blocks.append((block, delta))
            for index, (initial, change) in enumerate(blocks):
                yield {"type": "content_block_start", "index": index, "content_block": initial}
                yield {"type": "content_block_delta", "index": index, "delta": change}
                yield {"type": "content_block_stop", "index": index}
            if error:
                yield {"type": "error", "error": {"type": "api_error", "message": error}}
            else:
                yield {"type": "message_delta", "delta": {"stop_reason": stop, "stop_sequence": None},
                       "usage": {"output_tokens": usage["output_tokens"]}}
                yield {"type": "message_stop"}

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for event in events():
            self.wfile.write(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n".encode())


@contextmanager
def serve(handler: type[Handler] = Handler) -> Iterator[Standin]:
    """serve only on the loopback address that goes through the trial proxy"""
    with HTTPServer(("127.0.0.2", 0), handler) as server:
        host, port = server.server_address
        server.requests = []
        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield Standin(f"http://{host}:{port}", server.requests)
        finally:
            server.shutdown()
            thread.join()
