import json
import re
import subprocess
import tempfile
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from . import standin, toolset, workfolder
from .refusal import Refusal

AGENT_TYPE = "claude-code"
PERMISSION_MODE = "acceptEdits"
MODELS = dict(agent="claude-opus-5-6", person="claude-sonnet-5-6",
              slip="claude-sonnet-5-6", judge="claude-sonnet-5-6")

SIGN_IN = "CLAUDE_CODE_OAUTH_TOKEN"
NO_TOOLS = ("--tools", "")
SESSION_ENV = ("CLAUDE_AGENT_SDK_VERSION", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SDK_READS_SESSION_STATE",
               "CLAUDE_CODE_AUTO_COMPACT_WINDOW", "ANTHROPIC_MODEL", "ANTHROPIC_BASE_URL", SIGN_IN)


@dataclass(frozen=True)
class Endpoint:
    base_url: str | None
    hosts: tuple[str, ...]


DEFAULT_ENDPOINT = Endpoint(None, ("api.anthropic.com:443", "platform.claude.com:443"))


def environment(endpoint: Endpoint) -> dict[str, str]:
    env = {
        "TELEMETRY_ENABLED": "false",
        "DISABLE_AUTOUPDATER": "1",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        "ENABLE_CLAUDEAI_MCP_SERVERS": "false",
        "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
    }
    if endpoint.base_url is not None:
        env["ANTHROPIC_BASE_URL"] = endpoint.base_url
    return env


APPROVED = frozenset("Bash Read Write Edit Glob Grep Skill Agent".split())
REMOVED = frozenset("CronCreate CronDelete CronList RemoteTrigger ScheduleWakeup SendMessage ListAgents".split())
RUNNER_REMOVED = frozenset("ToolSearch WebSearch WebFetch".split())
UNAPPROVED = frozenset(
    "EnterWorktree ExitWorktree Monitor NotebookEdit ReportFindings TaskStop Workflow DeferredToolPlaceholder".split()
)


def agent_settings() -> dict[str, list[str]]:
    """return the tool settings for the runner's coding agent"""
    return {"allowed_tools": sorted(APPROVED), "disallowed_tools": sorted(REMOVED)}


def offered(requests: Iterable[standin.Request]) -> set[str]:
    """read names from the model's tools array across a session's messages requests"""
    return {tool["name"] for request in requests if request.message and isinstance(request.body, dict)
            for tool in request.body.get("tools", [])}


def unclassified(names: Iterable[str]) -> set[str]:
    """return offered names that have no placement"""
    return set(names) - APPROVED - REMOVED - RUNNER_REMOVED - UNAPPROVED


def _probe(tools: toolset.Toolset, log: Path) -> set[str]:
    from . import sandbox

    argv = [tools.program, "-p", "Identify the available tool schemas", "--model", MODELS["agent"],
            "--permission-mode", PERMISSION_MODE, "--setting-sources", "project",
            "--allowedTools=" + ",".join(sorted(APPROVED)), "--disallowedTools=" + ",".join(sorted(RUNNER_REMOVED))]
    with standin.serve() as server:
        endpoint = Endpoint(server.url, (urlsplit(server.url).netloc,))
        with sandbox.filtered(argv, endpoint=endpoint, tools=tools, log=log, timeout=15, probe=True) as process:
            _, stderr = process.communicate(timeout=16)
            names = offered(server.requests)
            if process.returncode or not names:
                raise ValueError(stderr.decode(errors="replace").strip() or "No tool schemas received")
            return names


def unplaced_tools() -> set[str]:
    """probe each installed lock once and return any tools a batch still needs to place"""
    tools = toolset.check()
    folder = workfolder.sub("tools")
    cache = folder / f"offered-{tools.lock_digest}.json"
    try:
        if cache.exists():
            names = json.loads(cache.read_text())
            if not isinstance(names, list) or not names or not all(isinstance(name, str) and name for name in names):
                raise ValueError(f"Invalid tool inventory {cache}")
        else:
            with tempfile.TemporaryDirectory(dir=folder) as tmp:
                names = sorted(_probe(tools, Path(tmp) / "egress.log"))
                pending = Path(tmp) / cache.name
                pending.write_text(json.dumps(names) + "\n")
                pending.replace(cache)
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        raise Refusal(f"Cannot check the coding tool inventory: {error}", toolset.INSTALL) from error
    return unclassified(names)

_LIMIT = re.compile(r"hit your .{0,40}limit|usage limit|limit reached", re.I)


@dataclass(frozen=True)
class Usage:
    new_input: int = 0
    cache_write_5m: int = 0
    cache_write_1h: int = 0
    cache_write_other: int = 0
    cache_read: int = 0
    output: int = 0


@dataclass(frozen=True)
class ModelCall:
    id: str
    model: str
    usage: Usage
    reasoning: str | None


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    input: dict


@dataclass(frozen=True)
class Session:
    calls: tuple[ModelCall, ...]
    tools: tuple[ToolCall, ...]
    usage_limit: bool


def _rows(home: Path, *, only_errors: bool = False) -> Iterator[dict]:
    for path in sorted(home.glob(".claude/projects/**/*.jsonl")):
        with path.open("rb") as file:
            for line in file:
                if only_errors and b'"isApiErrorMessage"' not in line:
                    continue
                try:
                    row = json.loads(line)
                    if row.get("type") in ("api-request", "assistant") or row.get("isApiErrorMessage"):
                        yield row
                except ValueError:
                    if line.endswith(b"\n"):
                        raise


def _usage_limit(row: dict) -> bool:
    return bool(row.get("isApiErrorMessage") and (
        row.get("error") == "rate_limit" or row.get("apiErrorStatus") == 429
        or _LIMIT.search(json.dumps(row.get("message", {}).get("content", "")))
    ))


def usage_limited(home: Path) -> bool:
    """look for the program's own limit message while the record is still growing"""
    return any(_usage_limit(row) for row in _rows(home, only_errors=True))


def _usage(data: dict) -> Usage:
    cache = data.get("cache_creation") or {}
    short = cache.get("ephemeral_5m_input_tokens", 0)
    long = cache.get("ephemeral_1h_input_tokens", 0)
    return Usage(data.get("input_tokens", 0), short, long,
                 max(0, data.get("cache_creation_input_tokens", 0) - short - long),
                 data.get("cache_read_input_tokens", 0), data.get("output_tokens", 0))


def read_session(home: Path) -> Session:
    """read model and tool calls across one role's project and subagent records"""
    calls, tools = {}, {}
    rows = sorted(_rows(home), key=lambda row: row.get("timestamp", ""))
    efforts = {row["id"]: (row.get("params", {}).get("output_config") or {}).get("effort")
               for row in rows if row.get("type") == "api-request"}
    for row in rows:
        if row.get("type") != "assistant" or row.get("isApiErrorMessage"):
            continue
        message = row["message"]
        if model := message.get("model"):
            if use := message.get("usage"):
                effort = row.get("perTurnEffort") or row.get("effort") or efforts.get(row.get("requestRef"))
                key = message["id"]
                # the tool emits an assistant line for each content block of the same model answer
                prior = calls.get(key)
                calls[key] = ModelCall(key, model, _usage(use), effort or (prior.reasoning if prior else None))
        for block in message.get("content", ()):
            if block.get("type") == "tool_use":
                call = ToolCall(block["id"], block["name"], block["input"])
                tools.setdefault(call.id, call)
    return Session(tuple(calls.values()), tuple(tools.values()), any(_usage_limit(row) for row in rows))


_FENCE = re.compile(r"\A```(?:json)?\s*\n(.*)\n```\Z", re.S)


@dataclass(frozen=True)
class Answer:
    value: dict | None = None
    usage_limit: bool = False
    calls: tuple[ModelCall, ...] = ()
    stopped: str | None = None


def ask(prompt: str, *, system: str, role: str, folder: Path, endpoint: Endpoint,
        stop: Callable[[], str | None] | None = None) -> Answer:
    """ask for one JSON object using a fresh role home"""
    from . import sandbox

    if stop and (reason := stop()):
        return Answer(stopped=reason)

    tools = toolset.check()
    model = MODELS[role]
    home, tmp = folder / role / "home", folder / role / "tmp"
    for path in (home, tmp):
        path.mkdir(mode=0o700, parents=True)
    (tmp / "system.txt").write_text(system, encoding="utf-8")
    argv = [tools.program, "-p", "--model", model, *NO_TOOLS, "--max-turns", "1",
            "--setting-sources", "", "--system-prompt-file", "/tmp/system.txt", "--output-format", "json"]
    binds = [(home, sandbox.HOME, True), (tmp, "/tmp", True)]
    # the caller owns retries, including failures after a stream starts
    env = {"TMPDIR": "/tmp", "CLAUDE_CODE_MAX_RETRIES": "0", "CLAUDE_CODE_DISABLE_NONSTREAMING_FALLBACK": "1",
           "CLAUDE_CODE_NO_MODEL_FALLBACK": "1", "CLAUDE_CODE_DISABLE_REFUSAL_RETRY": "1"}
    data = prompt.encode()
    reason, out = None, b""
    with sandbox.filtered(argv, tools=tools, binds=binds, cwd="/tmp", endpoint=endpoint,
                          log=home.parent / "egress.log", env=env, timeout=300) as process:
        while True:
            try:
                out, _ = process.communicate(data, timeout=1)
                break
            except subprocess.TimeoutExpired:
                data = None
                reason = stop() if stop else None
                if reason or usage_limited(home):
                    process.kill()
                    break

    def invalid_constant(value: str) -> None:
        raise ValueError(f"Invalid JSON constant {value}")

    session = read_session(home)
    value = None
    if not process.returncode and not reason and not session.usage_limit:
        try:
            result = json.loads(out)
            # the CLI can report success after continuing from an empty first turn
            if (result["type"] == "result" and result["subtype"] == "success"
                    and not result["is_error"] and result["num_turns"] == 1):
                # a model often puts the object it was asked for in a code block
                text = _FENCE.sub(r"\1", result["result"].strip())
                reply = json.loads(text, parse_constant=invalid_constant)
                if isinstance(reply, dict):
                    value = reply
        except (ValueError, KeyError, TypeError, RecursionError):
            pass
    return Answer(value, session.usage_limit, session.calls, reason)
