import json
import re
import subprocess
import tempfile
from collections import defaultdict
from collections.abc import Callable, Iterable, Iterator
from contextlib import AbstractContextManager, nullcontext, suppress
from dataclasses import dataclass, fields
from itertools import groupby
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
    names = None
    try:
        # an inventory that cannot be read is made again like a missing one
        with suppress(OSError, ValueError):
            names = json.loads(cache.read_text())
        if not isinstance(names, list) or not names or not all(isinstance(name, str) and name for name in names):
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
class Evidence:
    kind: str
    text: str
    at: str = ""
    ref: str = ""
    workspace: str = ""
    response: str = ""


@dataclass(frozen=True)
class Session:
    calls: tuple[ModelCall, ...]
    tools: tuple[ToolCall, ...]
    usage_limit: bool
    traces: tuple[tuple[Evidence, ...], ...] = ()
    turn_problems: tuple[str, ...] = ()
    unreadable: bool = False
    fault: str = ""  # what no reader could use in a record whose lines are whole


def _records(home: Path) -> Iterator[Path]:
    root = home / ".claude/projects"
    if root.resolve().is_relative_to(home.resolve()):
        yield from (p for p in sorted(root.rglob("*.jsonl")) if not p.is_symlink() and p.is_file())


_NEEDS = {"text": {"text"}, "tool_use": {"id", "name", "input"}}


def _sound(row: object) -> bool:
    """check the parts of a record that every reader relies on"""
    if not isinstance(row, dict):
        return False
    message = row.get("message", {})
    if message is None and row.get("isApiErrorMessage"):
        # the program's own error notice can come without a message
        return True
    if not isinstance(message, dict):
        return False
    content = message.get("content")
    return not isinstance(content, list) or all(
        isinstance(block, dict) and isinstance(kind := block.get("type", ""), str)
        and _NEEDS.get(kind, set()) <= block.keys() for block in content)


def _rows(path: Path, *, only_errors: bool = False) -> Iterator[dict | None]:
    with path.open("rb") as file:
        for line in file:
            if not line.strip() or (only_errors and b'"isApiErrorMessage"' not in line):
                continue
            try:
                row = json.loads(line)
            except ValueError:
                row = None
            if _sound(row):
                yield row
            elif line.endswith(b"\n"):
                yield None


def _usage_limit(row: dict) -> bool:
    return bool(row.get("isApiErrorMessage") and (
        row.get("error") == "rate_limit" or row.get("apiErrorStatus") == 429
        or _LIMIT.search(json.dumps((row.get("message") or {}).get("content", "")))
    ))


def usage_limited(home: Path) -> bool:
    """look for the program's own limit message while the record is still growing"""
    for path in _records(home):
        try:
            if any(row is not None and _usage_limit(row) for row in _rows(path, only_errors=True)):
                return True
        except (OSError, ValueError):
            continue
    return False


def _usage(data: dict) -> Usage:
    cache = data.get("cache_creation") or {}
    short = cache.get("ephemeral_5m_input_tokens", 0)
    long = cache.get("ephemeral_1h_input_tokens", 0)
    return Usage(data.get("input_tokens", 0), short, long,
                 max(0, data.get("cache_creation_input_tokens", 0) - short - long),
                 data.get("cache_read_input_tokens", 0), data.get("output_tokens", 0))


def _text(content: str | list) -> str:
    if isinstance(content, str):
        return content
    return "\n".join(b["text"] for b in (content or ()) if b.get("type") == "text")


def _prompt(row: dict) -> bool:
    return (row.get("type") == "user" and not any(row.get(k) for k in
            ("isMeta", "isCompactSummary", "isVisibleInTranscriptOnly", "sourceToolAssistantUUID"))
            and not any(b.get("type") == "tool_result" for b in _blocks(row)))


def _blocks(row: dict) -> list[dict]:
    content = (row.get("message") or {}).get("content")
    return content if isinstance(content, list) else []


def _model(row: dict) -> bool:
    model = (row.get("message") or {}).get("model")
    return (row.get("type") == "assistant" and bool(model)
            and model != "<synthetic>" and not row.get("isApiErrorMessage"))


def _answer(rows: list[dict]) -> str:
    outcome = next((r for r in reversed(rows) if _model(r) or r.get("isApiErrorMessage")), {})
    if outcome.get("isApiErrorMessage"):
        return "model error"
    message = outcome.get("message", {})
    last = [r for r in rows if _model(r) and r["message"].get("id") == message.get("id")]
    if message.get("stop_reason") == "tool_use" or any(b.get("type") == "tool_use" for r in last for b in _blocks(r)):
        return "tool call without a final answer"
    if message.get("stop_reason") == "max_tokens":
        return "model output limit"
    return "" if any(_text(_blocks(r)).strip() for r in last) else "no model text"


def _written(call: ToolCall | None, row: dict, *, failed: bool) -> str:
    if call and call.name == "Bash":
        # the words of a command are the agent's own, however it ended
        return call.input.get("command", "")
    result = row.get("toolUseResult")
    if not call or failed or not isinstance(result, dict) or result.get("userModified"):
        return ""
    if call.name == "Write":
        return result.get("content") or ""
    if call.name == "Edit" and isinstance(original := result.get("originalFile"), str) and result.get("oldString"):
        return original.replace(result["oldString"], result["newString"], -1 if result.get("replaceAll") else 1)
    return ""


def _evidence(rows: list[dict], child: bool, tools: dict[str, ToolCall]) -> tuple[Evidence, ...]:
    events = []
    for row in rows:
        message = row.get("message") or {}
        at, cwd = row.get("timestamp", ""), row.get("cwd", "")
        if _prompt(row):
            events.append(Evidence("text", _text(message.get("content", "")), ref="input"))
        elif _model(row):
            for block in _blocks(row):
                if block.get("type") == "text":
                    events.append(Evidence("text", block["text"], response=message.get("id", "")))
                elif block.get("type") == "tool_use" and block.get("name") == "Agent":
                    if block["input"].get("subagent_type") == "fork":
                        kind = "fork" if child and not events else "launch"
                        events.append(Evidence(kind, block["input"].get("prompt", ""), ref=block["id"],
                                               response=message.get("id", "")))
        elif row.get("type") == "user":
            if not row.get("isVisibleInTranscriptOnly") and (text := _text(message.get("content", ""))):
                events.append(Evidence("input", text))
            for block in _blocks(row):
                if block.get("type") != "tool_result":
                    continue
                key = block.get("tool_use_id", "")
                if written := _written(tools.get(key), row, failed=bool(block.get("is_error"))):
                    events.append(Evidence("file", written, at, workspace=cwd))
                events.append(Evidence("output", _text(block.get("content", "")), at, key, cwd))
        elif row.get("subtype") == "compact_boundary":
            events.append(Evidence("compact", ""))
    return tuple(events)


def _typed(*items: object) -> None:
    """refuse a value of another type here, before whoever uses the session fails on it"""
    for item in items:
        for entry in fields(item):
            if not isinstance(getattr(item, entry.name), entry.type):
                raise TypeError(f"{type(item).__name__} has an invalid {entry.name}")


def _count(calls: dict[str, ModelCall], row: dict, effort: str | None) -> None:
    message = row["message"]
    if (key := message.get("id")) is not None:
        # the tool emits an assistant line for each content block of the same model answer
        prior = calls.get(key)
        use = _usage(data) if (data := message.get("usage")) else (prior.usage if prior else Usage())
        call = ModelCall(key, message["model"], use, effort or (prior.reasoning if prior else None))
        _typed(call, use)
        calls[key] = call


_DAMAGE = (AttributeError, KeyError, TypeError, ValueError)


def read_session(home: Path) -> Session:
    """read usage, turn endings and ordered evidence from one role's records"""
    records, unreadable = [], False
    for path in _records(home):
        rows = []
        try:
            for row in _rows(path):
                if row is None:
                    unreadable = True
                else:
                    rows.append(row)
        except (OSError, ValueError):
            unreadable = True
        if rows:
            records.append(("subagents" in path.relative_to(home).parts, rows))
    try:
        return _session(records, unreadable)
    except _DAMAGE as error:
        # what the other lines say was used still counts
        calls, rows = {}, [row for _, transcript in records for row in transcript]
        for row in filter(_model, rows):
            with suppress(*_DAMAGE):
                _count(calls, row, None)
        return Session(tuple(calls.values()), (), any(map(_usage_limit, rows)), unreadable=True,
                       fault=f"Unreadable record in {home}: {error!r}")


def _session(records: list[tuple[bool, list[dict]]], unreadable: bool) -> Session:
    calls, tools = {}, {}
    rows = sorted((r for _, rows in records for r in rows), key=lambda r: r.get("timestamp", ""))
    efforts = {row["id"]: (row.get("params", {}).get("output_config") or {}).get("effort")
               for row in rows if row.get("type") == "api-request"}
    for row in rows:
        if not _model(row):
            continue
        _count(calls, row, row.get("perTurnEffort") or row.get("effort") or efforts.get(row.get("requestRef")))
        for block in row["message"].get("content", ()):
            if block.get("type") == "tool_use":
                call = ToolCall(block["id"], block["name"], block["input"])
                tools.setdefault(call.id, call)
    turns = []
    for child, transcript in records:
        if not child:
            starts = [i for i, row in enumerate(transcript) if _prompt(row)]
            turns.extend((transcript[i].get("timestamp", ""), _answer(transcript[i:j]))
                         for i, j in zip(starts, [*starts[1:], len(transcript)]))
    ordered = sorted(records, key=lambda item: (item[0], item[1][0].get("timestamp", "")))
    traces = tuple(_evidence(rows, child, tools) for child, rows in ordered)
    _typed(*tools.values(), *(item for trace in traces for item in trace))
    return Session(tuple(calls.values()), tuple(tools.values()), any(_usage_limit(row) for row in rows),
                   traces, tuple(problem for _, problem in sorted(turns, key=lambda t: t[0])), unreadable)


def shown(session: Session) -> Iterator[str]:
    """return delivered text, joining adjacent numbered reads of the same file"""
    reads = {call.id: call.input.get("file_path") for call in session.tools if call.name == "Read"}
    files = defaultdict(lambda: defaultdict(set))
    for trace in session.traces:
        for item in trace:
            if item.kind in ("input", "output", "fork") or item.ref == "input":
                yield re.sub(r"(?m)^[ ]*\d+\t", "", item.text) if item.kind == "output" else item.text
            if item.kind == "output" and (path := reads.get(item.ref)):
                for number, line in re.findall(r"(?m)^[ ]*(\d+)\t(.*)$", item.text):
                    files[Path(item.workspace) / path][int(number)].add(line)
    for lines in files.values():
        numbered = sorted((i, next(iter(values))) for i, values in lines.items() if len(values) == 1)
        for _, block in groupby(enumerate(numbered), key=lambda item: item[1][0] - item[0]):
            yield "\n".join(line for _, (_, line) in block)


_FENCE = re.compile(r"\A```(?:json)?\s*\n(.*)\n```\Z", re.S)


@dataclass(frozen=True)
class Answer:
    value: dict | None = None
    usage_limit: bool = False
    calls: tuple[ModelCall, ...] = ()
    stopped: str | None = None


def ask(prompt: str, *, system: str, role: str, folder: Path, endpoint: Endpoint,
        stop: Callable[[], str | None] | None = None,
        admit: Callable[[], AbstractContextManager] = nullcontext) -> Answer:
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
                          log=home.parent / "egress.log", env=env, timeout=300, admit=admit) as process:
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
    if not process.returncode and not reason and not (session.usage_limit or session.tools or session.unreadable):
        try:
            result = json.loads(out)
            # the CLI can report success after continuing from an empty first turn
            if (result["type"] == "result" and result["subtype"] == "success"
                    and not result["is_error"] and result["num_turns"] == 1
                    and isinstance(body := result["result"], str)):
                # a model often puts the object it was asked for in a code block
                text = _FENCE.sub(r"\1", body.strip())
                reply = json.loads(text, parse_constant=invalid_constant)
                if isinstance(reply, dict):
                    value = reply
        except (ValueError, KeyError, TypeError, RecursionError):
            pass
    return Answer(value, session.usage_limit, session.calls, reason)
