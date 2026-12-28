import json
import subprocess
import tempfile
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from . import standin, toolset, workfolder
from .refusal import Refusal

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

    argv = [tools.program, "-p", "Identify the available tool schemas", "--model", "claude-opus-5-6",
            "--permission-mode", "acceptEdits", "--setting-sources", "project",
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
