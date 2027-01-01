import json
import time
from collections import deque
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, replace

from evals.harness import standin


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


@dataclass(frozen=True)
class Metered:
    answer: str | ToolCall
    tokens: int
    prefix: str | None = None


type Answer = str | ToolCall | StreamError | UsageLimit | Metered | int | None


def _strings(value: object) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for child in value.values() if isinstance(value, dict) else value:
            yield from _strings(child)


@contextmanager
def serve(scripts: dict[str, list[Answer] | Callable[[standin.Request], Answer]], *,
          markers: dict[str, str] | None = None,
          observe: Callable[[standin.Request], None] | None = None) -> Iterator[standin.Standin]:
    """serve one answer per messages request, using role-to-marker matching and a default role"""
    pending = {role: deque(answers) for role, answers in scripts.items() if not callable(answers)}
    errors: list[str] = []

    class Handler(standin.Handler):
        def respond(self, request):
            if not request.message:
                return super().respond(request)
            fields = request.body if isinstance(request.body, dict) else {}
            prompts = list(_strings([fields.get("system"), fields.get("messages")]))
            matches = (role for role, marker in (markers or {}).items() if any(marker in s for s in prompts))
            role = next(matches, "default")
            request = replace(request, role=role)
            self.server.requests.append(request)
            if observe:
                observe(request)
            script = scripts.get(role)
            if callable(script):
                self.answer(script(request), request.model)
            elif not pending.get(role):
                errors.append(f"script exhausted for {role}")
                self.error(500, errors[-1])
            else:
                self.answer(pending[role].popleft(), request.model)

        def error(self, status, message, kind="api_error", **headers):
            self.reply(status, {"type": "error", "error": {"type": kind, "message": message}},
                       {"x-should-retry": "false", **headers})

        def answer(self, answer, model):
            options = {}
            if isinstance(answer, Metered):
                n = answer.tokens
                options = {"prefix": answer.prefix, "usage": {
                    "input_tokens": n, "output_tokens": 2 * n, "cache_read_input_tokens": 3 * n,
                    "cache_creation_input_tokens": 9 * n,
                    "cache_creation": {"ephemeral_5m_input_tokens": 4 * n, "ephemeral_1h_input_tokens": 5 * n},
                }}
                answer = answer.answer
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
            elif isinstance(answer, ToolCall):
                block = {"type": "tool_use", "id": f"toolu_{time.time_ns()}", "name": answer.name, "input": {}}
                delta = {"type": "input_json_delta", "partial_json": json.dumps(answer.input)}
                self.stream(model, block, delta, stop="tool_use", **options)
            elif answer is None:
                self.stream(model, None, None)
            else:
                text = answer.text if isinstance(answer, StreamError) else answer
                error = "Scripted stream error" if isinstance(answer, StreamError) else None
                self.stream(model, {"type": "text", "text": ""}, {"type": "text_delta", "text": text},
                            error=error, **options)

    with standin.serve(Handler) as server:
        yield server
    if errors:
        raise AssertionError(", ".join(errors))
