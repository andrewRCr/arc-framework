from __future__ import annotations

import os
import shutil
import stat
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO, Literal

from . import codingtool, hidden, runner

type Kind = Literal["valid", "void", "cut short"]
type Standing = Literal["owed", "counted", "missing"]

_CUT_SHORT = {
    runner.USAGE_LIMIT: "Usage limit",
    runner.CALLER_STOP: "Caller stopped the attempt",
    runner.KILLED: "Runner process was killed",
    runner.NO_ATTEMPT_ROW: "Attempt ended before its row was written",
}


@dataclass(frozen=True)
class Verdict:
    kind: Kind
    reasons: tuple[str, ...] = ()

    def with_reasons(self, *reasons: str) -> Verdict:
        """add void reasons from a separate check"""
        if not reasons or self.kind == "cut short":
            return self
        return Verdict("void", self.reasons + reasons)


def _turn_issues(record: runner.Record, sessions: Mapping[str, codingtool.Session]) -> Iterable[str]:
    agent, person = (sessions.get(role, codingtool.Session((), (), False)).turn_problems
                     for role in ("agent", "person"))
    for i, turn in enumerate(record.turns):
        problem = agent[i] if i < len(agent) else "no session record"
        if turn.step_limit:
            problem = "step limit"
        elif turn.timed_out:
            problem = "time limit"
        elif turn.result_error:
            problem = "model error"
        elif turn.crashed:
            problem = "model error" if problem == "model error" else "crash"
        elif not turn.result_kind and not problem:
            problem = "no recorded result"
        elif not (turn.result_text or "").strip() and not problem:
            # a scorer reads the final answer, and the progress messages must not stand in for it
            problem = "no recorded final answer"
        if problem:
            yield f"agent turn {i + 1}: {problem}"
    for i in range(len(record.turns), len(agent)):
        if agent[i]:
            yield f"agent turn {i + 1}: {agent[i]}"

    delivered = [t.user for t in record.turns if t.user.modeled]
    if record.ending and record.ending.modeled:
        delivered.append(record.ending)
    for i in range(max(len(delivered), len(person))):
        problem = person[i] if i < len(person) else "no session record"
        if i < len(delivered) and delivered[i].result_error:
            problem = "step limit" if problem.startswith("tool call") else "model error"
        if i >= len(delivered) and record.person_failures and problem in ("", "no model text"):
            problem = "time limit" if record.timed_out else "crash"
        if problem:
            yield f"person turn {i + 1}: {problem}"
    if record.person_failures and len(person) <= len(delivered):
        problem = "time limit" if record.timed_out else "crash"
        yield f"person turn {len(delivered) + 1}: {problem}"


def _exposures(session: codingtool.Session, facts: tuple[str, ...]) -> Iterable[str]:
    if not facts:
        return
    writes = [(trace, e) for trace in session.traces for e in trace if e.kind == "file"]
    forks = {}
    # a fork starts with a copy of its parent's launch call
    for trace in session.traces:
        earlier, files, context = set(), set(), set()
        by_answer = {}
        for item in trace:
            if item.kind == "text":
                if item.response and item.response not in by_answer:
                    by_answer[item.response] = context.copy()
                matches = hidden.find(item.text, facts)
                earlier.update(matches)
                context.update(matches)
            elif item.kind == "compact":
                context.clear()
            elif item.kind == "launch":
                # the fork inherits the request that produced the launch, before that response's text
                forks[item.ref] = by_answer.get(item.response, context).copy()
            elif item.kind == "fork":
                inherited = forks.get(item.ref, set()) | hidden.find(item.text, facts)
                earlier.update(inherited)
                context.update(inherited)
            elif item.kind == "file":
                files.update(hidden.find(item.text, facts))
            elif item.kind == "output":
                unknown = hidden.find(item.text, facts) - earlier - files
                if unknown and item.workspace and item.at:
                    for source, written in writes:
                        if (source is not trace and written.workspace == item.workspace
                                and written.at and written.at < item.at):
                            unknown.difference_update(hidden.find(written.text, unknown))
                if unknown:
                    yield f"Tool output {item.ref} showed hidden text"


def verdict(
    row: Mapping | None, record: runner.Record | None, *, sessions: Mapping[str, codingtool.Session],
    facts: Iterable[str], allowed_stops: Iterable[str], approved_tools: Iterable[str], token_files: Iterable[str] = (),
) -> Verdict:
    """classify the recorded attempt after collecting use and sweeping for the token

    pass None for a row that was never written and pass sweep's returned names as token_files.
    """
    token_reasons = tuple(f"The search for the trial token removed {name}" for name in token_files)
    early = runner.NO_ATTEMPT_ROW if row is None else row.get("ended_early")
    if early in _CUT_SHORT:
        return Verdict("cut short", (_CUT_SHORT[early], *token_reasons))

    reasons = list(token_reasons)
    if early == runner.TRIAL_TIMEOUT:
        reasons.append("A turn ran out of time (trial time limit)")
    if (record is None or record.problem or not record.trials or (record.trials == 1 and not record.turns)
            or early == runner.RUNNER_ERROR):
        reasons.append((record and record.problem) or "No usable runner record")
    if record is not None:
        if record.trials != 1:
            reasons.append(f"Runner record shows {record.trials} trials; expected one")
        if record.reason not in allowed_stops:
            reasons.append(f"Dialog ended for a disallowed reason ({record.reason})")
        if record.execution_failed:
            reasons.append(f"Runner recorded an execution failure ({record.status})")
        if record.reason == "stop_token" and record.ending is None:
            reasons.append("Runner recorded a stop token without an ending")
        reasons.extend(_turn_issues(record, sessions))

    approved = set(approved_tools)
    for role, session in sessions.items():
        if session.unreadable:
            reasons.append(f"Unreadable {role} session record")
        for call in session.tools:
            if role != "agent" or call.name.startswith("mcp__") or call.name not in approved:
                reasons.append(f"{role} called unapproved tool {call.name} ({call.id})")
        if role == "agent":
            reasons.extend(_exposures(session, tuple(facts)))
    return Verdict("valid").with_reasons(*dict.fromkeys(reasons))


def _contains(stream: BinaryIO, token: bytes) -> bool:
    tail = b""
    while chunk := stream.read(65536):
        data = tail + chunk
        if token in data:
            return True
        tail = data[-(len(token) - 1):] if len(token) > 1 else b""
    return False


def _holds_token(fd: int, name: str, mode: int, token: bytes) -> bool:
    if stat.S_ISLNK(mode):
        return token in os.fsencode(os.readlink(name, dir_fd=fd))
    if stat.S_ISREG(mode):
        with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd), "rb") as stream:
            return _contains(stream, token)
    return False


def _repository_holds(git_dir: Path, token: bytes) -> bool:
    try:
        return any(token in data for _, data in hidden.git_objects(git_dir))
    except (OSError, ValueError):
        # what Git cannot read cannot be shown to be clean
        return True


def sweep(folder: Path, token: bytes, *, found: Callable[[str], None] = lambda _: None) -> tuple[str, ...]:
    """delete token-bearing entries and return their redacted relative names

    Git compresses what it stores, so each repository's objects are read too, and one that holds the token is deleted.
    the caller must count the attempt's use before sweeping, since a session record may be deleted.
    """
    if not token:
        raise ValueError("The trial token must not be empty")

    def unreadable(error: OSError) -> None:
        raise error

    removed = []
    for directory, dirs, files, fd in os.fwalk(folder, topdown=False, onerror=unreadable, follow_symlinks=False):
        base = Path(directory).relative_to(folder)
        for name in (*dirs, *files):
            relative = os.fsencode(base / name)
            try:
                mode = os.stat(name, dir_fd=fd, follow_symlinks=False).st_mode
            except FileNotFoundError:
                # the caller may delete the attempt's row when it hears of an entry
                continue
            if token not in relative and not _holds_token(fd, name, mode, token):
                continue
            redacted = os.fsdecode(relative.replace(token, b"[redacted]"))
            try:
                found(redacted)
            finally:
                if stat.S_ISDIR(mode):
                    os.rmdir(name, dir_fd=fd)
                else:
                    os.unlink(name, dir_fd=fd)
            removed.append(redacted)
    repositories = [path for path, _, _ in folder.walk() if (path / "HEAD").is_file() and (path / "objects").is_dir()]
    for path in repositories:
        if path.exists() and _repository_holds(path, token):
            name = str(path.relative_to(folder))
            try:
                found(name)
            finally:
                shutil.rmtree(path)
            removed.append(name)
    return tuple(sorted(removed))


def standing(attempts: Iterable[Verdict], left_out: bool = False) -> Standing:
    """read the trial's standing from its verdicts in order"""
    if left_out:
        return "missing"
    voids = 0
    for attempt in attempts:
        if attempt.kind == "valid":
            return "counted"
        if attempt.kind == "void":
            voids += 1
            if voids == 2:
                return "missing"
    return "owed"


def counts_only(standings: Iterable[Standing]) -> bool:
    """say whether a version must report counts only"""
    return "missing" in standings
