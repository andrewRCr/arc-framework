import json
import time
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from urllib.parse import urlsplit


@dataclass(frozen=True)
class ToolCall:
    name: str
    input: dict


@dataclass(frozen=True)
class StreamError:
    text: str


@dataclass(frozen=True)
class UsageLimit:
    pass


type Answer = str | ToolCall | StreamError | UsageLimit | int | None


@dataclass(frozen=True)
class Request:
    method: str
    path: str
    headers: dict[str, str]
    body: object
    role: str | None


@dataclass
class Standin:
    url: str
    requests: list[Request]


def _stream(answer: Answer, model: str) -> Iterator[dict]:
    ident = time.time_ns()
    yield {"type": "message_start", "message": {
        "type": "message", "id": f"msg_{ident}", "role": "assistant", "model": model, "content": [],
        "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 10, "output_tokens": 1},
    }}
    stop = "end_turn"
    if answer is not None:
        if isinstance(answer, ToolCall):
            block = {"type": "tool_use", "id": f"toolu_{ident}", "name": answer.name, "input": {}}
            delta = {"type": "input_json_delta", "partial_json": json.dumps(answer.input)}
            stop = "tool_use"
        else:
            block = {"type": "text", "text": ""}
            delta = {"type": "text_delta", "text": answer.text if isinstance(answer, StreamError) else answer}
        yield {"type": "content_block_start", "index": 0, "content_block": block}
        yield {"type": "content_block_delta", "index": 0, "delta": delta}
        yield {"type": "content_block_stop", "index": 0}
    if isinstance(answer, StreamError):
        yield {"type": "error", "error": {"type": "api_error", "message": "Scripted stream error"}}
        return
    yield {"type": "message_delta", "delta": {"stop_reason": stop, "stop_sequence": None},
           "usage": {"output_tokens": 8}}
    yield {"type": "message_stop"}


def _strings(value: object) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for child in value.values() if isinstance(value, dict) else value:
            yield from _strings(child)


@contextmanager
def serve(scripts: dict[str, list[Answer]], *, markers: dict[str, str] | None = None) -> Iterator[Standin]:
    """serve one answer per messages request, using role-to-marker matching and a default role"""
    pending = {role: deque(answers) for role, answers in scripts.items()}
    requests: list[Request] = []
    errors: list[str] = []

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
            path = urlsplit(self.path).path
            raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            try:
                body = json.loads(raw) if raw else None
            except ValueError:
                body = raw
            message = self.command == "POST" and path == "/v1/messages"
            fields = body if isinstance(body, dict) else {}
            role = None
            if message:
                prompts = list(_strings([fields.get("system"), fields.get("messages")]))
                matches = (role for role, marker in (markers or {}).items() if any(marker in s for s in prompts))
                role = next(matches, "default")
            requests.append(Request(self.command, self.path, dict(self.headers), body, role))
            if role is None:
                self.reply(200, {"input_tokens": 10} if path == "/v1/messages/count_tokens" else {})
            elif not pending.get(role):
                errors.append(f"script exhausted for {role}")
                self.error(500, errors[-1])
            else:
                self.answer(pending[role].popleft(), fields.get("model", "test"))

        do_GET = do_POST = do_HEAD = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = handle_request

        def error(self, status, message, kind="api_error", **headers):
            self.reply(status, {"type": "error", "error": {"type": kind, "message": message}},
                       {"x-should-retry": "false", **headers})

        def answer(self, answer, model):
            if isinstance(answer, UsageLimit):
                message = "This request would exceed your account's rate limit. Please try again later."
                self.error(429, message, "rate_limit_error", **{
                    "anthropic-ratelimit-unified-status": "rejected",
                    "anthropic-ratelimit-unified-reset": str(int(time.time()) + 90000),
                    "anthropic-ratelimit-unified-representative-claim": "seven_day",
                    "anthropic-ratelimit-unified-overage-status": "rejected",
                })
            elif isinstance(answer, int):
                self.error(answer, f"Scripted HTTP {answer}")
            else:
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()
                for event in _stream(answer, model):
                    self.wfile.write(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n".encode())

    with HTTPServer(("127.0.0.2", 0), Handler) as server:
        host, port = server.server_address
        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield Standin(f"http://{host}:{port}", requests)
        finally:
            server.shutdown()
            thread.join()
    if errors:
        raise AssertionError(", ".join(errors))
