"""translate between an attempt and the pinned runner"""

import json
import math
import re
import signal
import subprocess
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

from . import codingtool, launcher, sandbox, toolset
from .refusal import Refusal

_CHECK_ONE = True
_OUT = "run"
_PROGRESS = "progress.jsonl"
_STOP_TOKEN = "<<<END>>>"
_EXIT_STATUS = "runner-exit"
_REFUSED = "runner-refused"
USAGE_LIMIT = "usage_limit"
CALLER_STOP = "caller_stop"
KILLED = "killed"
TRIAL_TIMEOUT = "trial_timeout"
RUNNER_ERROR = "runner_error"
NO_ATTEMPT_ROW = "no_attempt_row"

# FinalStatus.is_execution_fact in the pinned runner, which we run without grading
_EXECUTION_FAILURES = frozenset({"ERROR", "BUILD_FAILED", "TIMEOUT", "TOKEN_BUDGET_EXCEEDED", "COST_BUDGET_EXCEEDED"})

# the CLI rejects ungraded dialogs, but the batch API supports them
_DRIVE = """
import argparse, asyncio
from pathlib import Path
from types import SimpleNamespace

from coder_eval.orchestration.batch import run_batch
from coder_eval.orchestration.config import BatchRunConfig
from coder_eval.orchestration.experiment import DEFAULT_EXPERIMENT_PATH, load_experiment, resolve_all_tasks

parser = argparse.ArgumentParser()
parser.add_argument("tasks", nargs="+", type=Path)
parser.add_argument("--experiment", type=Path, required=True)
parser.add_argument("--run-dir", type=Path, required=True)
parser.add_argument("--workspace-dir", type=Path, required=True)
parser.add_argument("--check-one", action="store_true")
args = parser.parse_args()
config = BatchRunConfig(run_dir=args.run_dir, workspace_dir=args.workspace_dir, grade=False)
try:
    experiment = load_experiment(args.experiment)
    baseline = load_experiment(DEFAULT_EXPERIMENT_PATH) if DEFAULT_EXPERIMENT_PATH.exists() else experiment
    resolved, skipped = resolve_all_tasks(args.tasks, experiment, baseline, config, args.experiment)
    if args.check_one and len(resolved) != 1:
        raise ValueError(f"Exactly one trial is required; resolved {len(resolved)}")
    with (args.run_dir.parent / "progress.jsonl").open("w", buffering=1) as progress:
        def report(event):
            if event.kind in ("agent_start", "agent_end"):
                progress.write(event.model_dump_json() + "\\n")
        asyncio.run(run_batch(resolved, config, skipped_tasks=skipped,
                              stream_callback_factory=lambda _: SimpleNamespace(on_event=report)))
except ValueError as error:
    (args.run_dir.parent / "runner-refused").write_text(str(error))
    parser.exit(64, str(error) + "\\n")
"""

# bubblewrap's shell-style status loses the distinction between exit(137) and SIGKILL
_SUPERVISE = """
import subprocess, sys
from pathlib import Path
status = subprocess.run(sys.argv[3:], timeout=float(sys.argv[2])).returncode
path = Path(sys.argv[1])
pending = path.with_suffix(".tmp")
pending.write_text(str(status))
pending.replace(path)
raise SystemExit(status if status >= 0 else 1)
"""

_UTTERANCES = """
import json, sys
from coder_eval.simulation.utterance import extract_utterance
json.dump([extract_utterance(text) for text in json.load(sys.stdin)], sys.stdout)
"""


@dataclass(frozen=True)
class Person:
    persona: str
    goal: str
    facts: tuple[str, ...]
    rules: tuple[str, ...]
    turn_limit: int


@dataclass(frozen=True)
class Limits:
    seconds: float = 1500
    turn_seconds: int = 480
    steps: int = 200


@dataclass(frozen=True)
class User:
    text: str
    raw: str | None
    requested_stop: bool | None
    modeled: bool = False

    @property
    def result_error(self) -> bool:
        if not self.modeled:
            return False
        result = next((line for line in (self.raw or "").splitlines() if line.startswith("[RESULT - ")), "")
        return result.startswith("[RESULT - ERROR]")


@dataclass(frozen=True)
class Turn:
    prompt: str
    text: str
    raw: str
    user: User
    crashed: bool
    crash_reason: str | None
    step_limit: bool
    result_kind: str | None
    result_error: bool | None
    result_text: str | None

    @property
    def timed_out(self) -> bool:
        return self.crashed and (self.crash_reason or "").startswith("Agent turn timed out after ")


@dataclass(frozen=True)
class Record:
    trials: int
    count_reason: str | None = None
    turns: tuple[Turn, ...] = ()
    ending: User | None = None
    messages_sent: int = 0
    reason: str | None = None
    status: str | None = None
    person_failures: int = 0
    problem: str | None = None

    @property
    def timed_out(self) -> bool:
        return self.status == "TIMEOUT"

    @property
    def execution_failed(self) -> bool:
        return self.status in _EXECUTION_FAILURES


@dataclass(frozen=True)
class Execution:
    seconds: float
    ended_early: str | None
    end_detail: str | None = None


def write_task(folder: Path, opening: str | Sequence[str] | None, *, person: Person | None = None,
               limits: Limits = Limits(), settings: Sequence[str] = ("project",), name: str = "attempt",
               rows: Sequence[str] = (), person_trials: int = 1) -> Path:
    """write JSON, a subset of the task file's YAML format"""
    # tiny deadlines are enforced by the sandbox driver; the runner requires at least 30 seconds
    task = {
        "task_id": name, "description": name, "working_directory_prefix": False,
        "agent": {"type": codingtool.AGENT_TYPE, "model": codingtool.MODELS["agent"],
                  "permission_mode": codingtool.PERMISSION_MODE,
                  "setting_sources": list(settings), **codingtool.agent_settings()},
        "sandbox": {"driver": "tempdir", "python": None},
        "run_limits": {"max_turns": limits.steps, "task_timeout": max(30, math.ceil(limits.seconds)),
                       "turn_timeout": limits.turn_seconds, "max_turn_retries": 0},
        "success_criteria": [],
    }
    if person is not None:
        if opening is not None and not isinstance(opening, str):
            raise ValueError("A simulated person requires a single opening message")
        task["simulation"] = {
            "enabled": True, "model": codingtool.MODELS["person"], "persona": person.persona, "goal": person.goal,
            "constraints": [*person.facts, *person.rules], "max_turns": person.turn_limit,
            "stop_token": _STOP_TOKEN, "n_trials": person_trials,
        }
    if opening is None or isinstance(opening, str):
        task["initial_prompt"] = opening
    else:
        task["simulation"] = {"enabled": True, "turns": list(opening)}
    if rows:
        task["dataset"] = {"rows": [{"id": row} for row in rows]}
    path = folder / f"{name}.task.yaml"
    # YAML treats escaped surrogate pairs as separate characters and folds literal line breaks
    encoded = re.sub(r"[\x7f-\x9f\u2028\u2029\ud800-\udfff\ufffe\uffff]",
                     lambda match: json.dumps(match[0])[1:-1], json.dumps(task, ensure_ascii=False))
    path.write_text(encoded + "\n", encoding="utf-8")
    return path


def write_experiment(folder: Path, *, name: str = "experiment", variants: Sequence[str] = ("version",),
                     repeats: int = 1) -> Path:
    path = folder / f"{name}.yaml"
    path.write_text(json.dumps({"experiment_id": name, "description": name, "defaults": {"repeats": repeats},
                                "variants": [{"variant_id": variant} for variant in variants]}) + "\n")
    return path


def command(box: launcher.Trial, tasks: Sequence[Path], experiment: Path) -> list[sandbox.Arg]:
    return [launcher.TOOLS / "bin/python", "-Ic", _DRIVE,
            *(launcher.TRIAL / path.relative_to(box.folder) for path in tasks),
            "--experiment", launcher.TRIAL / experiment.relative_to(box.folder),
            "--run-dir", launcher.TRIAL / _OUT, "--workspace-dir", box.workspace,
            *(["--check-one"] if _CHECK_ONE else [])]


def run(box: launcher.Trial, tasks: Sequence[Path], experiment: Path, *, tools: toolset.Toolset,
        endpoint: codingtool.Endpoint, seconds: float, stop: Callable[[], str | None] | None = None,
        hold_back: Callable[[], str | None] | None = None) -> Execution:
    """run until the end, a limit or a reason from stop. a reason from hold_back counts only before the start."""
    argv = [launcher.TOOLS / "bin/python", "-Ic", _SUPERVISE, launcher.TRIAL / _EXIT_STATUS, str(seconds + 4),
            *command(box, tasks, experiment)]
    started = time.monotonic()
    detail = (stop() if stop else None) or (hold_back() if hold_back else None)
    reason = None
    if detail:
        return Execution(time.monotonic() - started, USAGE_LIMIT if detail == USAGE_LIMIT else CALLER_STOP, detail)
    status_file, refusal_file = (box.folder / name for name in (_EXIT_STATUS, _REFUSED))
    status_file.unlink(missing_ok=True)
    refusal_file.unlink(missing_ok=True)
    with sandbox.filtered(argv, trial=box, tools=tools, endpoint=endpoint, log=box.folder / "egress.log",
                          env=toolset.RUNNER_ENV, timeout=seconds + 5) as process:
        while True:
            remaining = seconds - (time.monotonic() - started)
            try:
                out, err = process.communicate(timeout=max(0, min(1, remaining)))
                break
            except subprocess.TimeoutExpired:
                detail = stop() if stop else None
                if detail:
                    reason = USAGE_LIMIT if detail == USAGE_LIMIT else CALLER_STOP
                elif time.monotonic() - started >= seconds:
                    reason = TRIAL_TIMEOUT
                if reason:
                    process.kill()
                    out, err = process.communicate(timeout=2)
                    break
        finished = time.monotonic()
    (box.folder / "runner.log").write_bytes(out + err)
    if not reason and refusal_file.is_file():
        repair = 'python3 -m unittest discover evals/tests -p test_runner.py'
        raise Refusal(refusal_file.read_text(), repair)
    if not reason and process.returncode:
        status = int(status_file.read_text()) if status_file.is_file() else None
        signaled = (status < 0 if status is not None else
                    process.returncode < 0 or process.returncode - 128 in signal.valid_signals())
        reason = KILLED if signaled else RUNNER_ERROR
        detail = f"runner process exited with status {process.returncode if status is None else status}"
    if reason in (None, RUNNER_ERROR) and (box.folder / "snapshot-fault").exists():
        return Execution(finished - started, RUNNER_ERROR, "Could not keep project at start of agent turn")
    return Execution(finished - started, reason, detail)


def record_files(folder: Path) -> list[Path]:
    out = folder / _OUT
    found = []
    for base, dirs, files in out.walk():
        if len(base.relative_to(out).parts) >= 3 and base.name.isdecimal() and "task.json" in files:
            found.append(base / "task.json")
            dirs.clear()
        elif "artifacts" in dirs:
            dirs.remove("artifacts")
    return sorted(found)


def _user(turn: dict) -> User:
    # the simulated person is prepended; SDK tool results also travel as user messages
    messages = turn["messages"]
    message = messages[0] if messages and messages[0]["role"] == "user" else {}
    return User(message.get("text", turn["user_input"]), message.get("raw_text"), message.get("stop_requested"),
                message.get("model") is not None)


def _turns(agent: list[dict], tools: toolset.Toolset) -> tuple[Turn, ...]:
    if not agent:
        return ()
    raw = [turn["agent_output"] for turn in agent]
    decoded = subprocess.run([tools.python, "-Ic", _UTTERANCES], input=json.dumps(raw), text=True,
                             capture_output=True, check=True, timeout=5, env=toolset.RUNNER_ENV)
    turns = []
    for turn, text in zip(agent, json.loads(decoded.stdout), strict=True):
        result = turn["result_summary"] or {}
        step_limit = turn["max_turns_exhausted"] or result.get("subtype") == "error_max_turns"
        turns.append(Turn(turn["user_input"], text, turn["agent_output"], _user(turn),
                          turn["crashed"], turn["crash_reason"], step_limit,
                          result.get("subtype"), result.get("is_error"), result.get("result")))
    return tuple(turns)


def _partial(folder: Path, tools: toolset.Toolset) -> tuple[int, tuple[Turn, ...]]:
    # finalized task records may never be written if the boundary has to kill the runner
    path = folder / _PROGRESS
    if not path.is_file():
        return 0, ()
    with path.open("rb") as stream:
        events = [json.loads(line) for line in stream if line.endswith(b"\n")]
    return (sum(e["kind"] == "agent_start" for e in events),
            _turns([e for e in events if e["kind"] == "agent_end"], tools))


def _wrong_count(count: int) -> str:
    return f"Runner record shows {count} trials; expected one"


def read(folder: Path, tools: toolset.Toolset) -> Record:
    paths = record_files(folder)
    count = len(paths)
    try:
        if count == 0:
            sent, turns = _partial(folder, tools)
            return Record(0, _wrong_count(0), turns=turns, messages_sent=sent)
        if count != 1:
            return Record(count, _wrong_count(count))
        summary = folder / _OUT / "run.json"
        if summary.is_file():
            reported = json.loads(summary.read_bytes())
            for count in (reported["tasks_run"], len(reported["task_results"])):
                if count != 1:
                    return Record(count, _wrong_count(count))
        data = json.loads(paths[0].read_bytes())
        sim = data["simulation"]
        if sim and sim["n_trials"] != 1:
            return Record(sim["n_trials"], _wrong_count(sim["n_trials"]))
        agent, ending = [], None
        for turn in data["iterations"]:
            if turn["record_kind"] == "standalone_user":
                ending = _user(turn)
            else:
                agent.append(turn)
        turns = _turns(agent, tools)
        reason = sim["stop_reason"] if sim else ("single_message" if turns else None)
        counts = (data.get("iteration_count", len(turns)), (sim or {}).get("total_turns", len(turns)))
        problem = ("Runner turn count disagrees with recorded turns" if any(n != len(turns) for n in counts) else None)
        return Record(1, turns=turns, ending=ending, messages_sent=len(turns), reason=reason,
                      status=data["final_status"], person_failures=sim["simulator_failures"] if sim else 0,
                      problem=problem)
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        return Record(count, _wrong_count(count) if count != 1 else None,
                      problem=f"Could not read runner record: {type(error).__name__}")
