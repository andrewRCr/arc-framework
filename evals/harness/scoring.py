import json
import os
import sys
import tempfile
import tomllib
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field, replace
from itertools import count
from pathlib import Path
from types import ModuleType
from typing import Protocol

from . import codingtool, judge, launcher, prepare, sandbox, workfolder
from .refusal import Refusal


@dataclass(frozen=True)
class Result:
    returncode: int
    stdout: bytes
    stderr: bytes


@dataclass(frozen=True)
class Score:
    checks: dict[str, object] = field(default_factory=dict)
    judged: dict[str, judge.Judgment] = field(default_factory=dict)
    left_out: str | None = None  # why the mark leaves this trial out, which makes it missing


class ScorerFault(RuntimeError):
    """a scenario could not produce a score"""


class _Scenario(Protocol):
    scorer: Path
    key: Path | None


@dataclass(frozen=True)
class Kept:
    row: dict
    _project: Path
    _install: Path | None
    key: dict | None = None
    _grade: Callable | None = None

    @property
    def dialog(self) -> dict:
        return self.row["dialog"]

    def report(self, turn: int = -1) -> str:
        """return the final answer of an agent turn, without the progress messages before it"""
        turns = self.dialog["turns"]
        return (turns[turn].get("result_text") or "") if turns else ""

    @property
    def tool_calls(self) -> list[dict]:
        return self.row["tool_calls"]

    @property
    def command_outputs(self) -> Iterator[str]:
        session = codingtool.read_session(self._project.parent.parent / "agent/home")
        commands = {call["id"] for call in self.tool_calls if call["name"] == "Bash"}
        return (event.text for trace in session.traces for event in trace
                if event.kind == "output" and event.ref in commands)

    @property
    def states(self) -> tuple[Path, ...]:
        """return the starts of agent turns followed by the kept ending"""
        turns = (self._project.parent.parent / "states").glob("[0-9]*")
        return (*sorted(turns, key=lambda path: int(path.name)), self._project)

    @property
    def checkouts(self) -> tuple[Path, ...]:
        """return the project, then any other checkout of it that the agent made beside it"""
        project = self._project
        ours = f"gitdir: {sandbox.HOME / project.name}/.git/worktrees/"
        home = project.parent.parent / "agent/home"
        beside = (place for place in sorted(home.iterdir()) if place.is_dir() and not place.is_symlink()) \
            if home.is_dir() else ()
        return (project, *(place for place in beside if (self.text(".git", state=place) or "").startswith(ours)))

    def text(self, name: str, state: Path | None = None) -> str | None:
        """read a plain file inside a kept project, or None where a link leads or no such file is"""
        root = (self._project if state is None else state).resolve()
        path = root / name
        if path.resolve() != path or not path.is_relative_to(root) or not path.is_file():
            return None
        return path.read_text(encoding="utf-8", errors="replace")

    @contextmanager
    def session(self, state: Path | None = None) -> Iterator[Callable[..., Result]]:
        """run several commands against the same disposable project copy"""
        with tempfile.TemporaryDirectory(prefix="score-") as folder:
            project = Path(folder) / self._project.name
            prepare.copy_for_attempt(state if state is not None else self._project, project)
            workspace = sandbox.HOME / project.name
            binds = [(project, workspace, True)]
            if self._install is not None:
                binds.append((self._install, launcher.ARC, False))

            def run(argv: Sequence[sandbox.Arg], *, env: Mapping[str, str] | None = None,
                    stdin: str | bytes | None = None, timeout: float = 60) -> Result:
                with sandbox.offline(argv, binds=binds, cwd=workspace, env=env, timeout=timeout) as process:
                    out, err = process.communicate(stdin.encode() if isinstance(stdin, str) else stdin,
                                                   timeout=timeout + 2)
                return Result(process.returncode, out, err)

            yield run

    def run(self, argv: Sequence[sandbox.Arg], *, state: Path | None = None, env: Mapping[str, str] | None = None,
            stdin: str | bytes | None = None, timeout: float = 60) -> Result:
        with self.session(state) as run:
            return run(argv, env=env, stdin=stdin, timeout=timeout)

    def judge(self, text: str, items: Mapping[str, str], *,
              other: str | None = None) -> dict[str, judge.Judgment] | judge.WithOther:
        if self._grade is None:
            raise ScorerFault("Judging requires a scoring pass")
        return self._grade(text, items) if other is None else self._grade(text, items, other=other)


def keep(attempt: Path, *, install: Path | None = None) -> Kept:
    """retain the attempt's own project and read the harness row"""
    row = json.loads((attempt / "attempt.json").read_bytes())
    [project] = (attempt / "project").iterdir()
    if project.is_symlink() or not project.is_dir():
        raise ValueError(f"Attempt project is not a directory: {project}")
    if install is None and (commit := row.get("arc_commit")):
        install = workfolder.root() / "builds" / commit / "install"
    if install is not None and not install.is_dir():
        raise Refusal(f"Missing the attempt's ARC installation at {install}",
                      f'python3 -m evals.harness build "{row["arc_commit"]}"')
    return Kept(row, project, install)


def _save(attempt: Path, result: Score, rescore: bool) -> Path:
    payload = {**asdict(result), "judge_calls": [asdict(call) for call in judge.calls(attempt)]}
    with tempfile.NamedTemporaryFile(dir=attempt, mode="w", encoding="utf-8") as pending:
        pending.write(json.dumps(payload, indent=2, allow_nan=False) + "\n")
        pending.flush()
        for index in count(1):
            target = attempt / ("score.json" if index == 1 else f"score.{index}.json")
            try:
                os.link(pending.name, target)
            except FileExistsError:
                if rescore:
                    continue
            return target


def score(attempt: Path, scenario: _Scenario, *, batch: judge.Batch, rescore: bool = False,
          endpoint: codingtool.Endpoint = codingtool.DEFAULT_ENDPOINT, install: Path | None = None,
          stop: Callable[[], str | None] | None = None) -> Path | None:
    """score a valid kept attempt, returning its score path when complete"""
    target = attempt / "score.json"
    if target.exists() and not rescore:
        return target
    if batch.stopped or (stop and stop()):
        return None
    kept = keep(attempt, install=install)
    asked = False

    def once(text: str, items: Mapping[str, str], *,
             other: str | None = None) -> dict[str, judge.Judgment] | judge.WithOther:
        nonlocal asked
        if asked:
            raise ScorerFault("A scorer may request the judge only once")
        asked = True
        return judge.grade(text, items, folder=attempt, batch=batch, endpoint=endpoint, stop=stop, other=other)

    source = scenario.scorer
    module = ModuleType("scorer")
    module.__name__ = f"scorer_{id(module)}"
    module.__file__ = str(source)
    sys.modules[module.__name__] = module
    try:
        exec(compile(source.read_bytes(), str(source), "exec"), vars(module))
        key = tomllib.loads(scenario.key.read_text(encoding="utf-8")) if scenario.key else None
        result = module.score(replace(kept, key=key, _grade=once))
        if not isinstance(result, Score):
            raise TypeError("The scorer must return scoring.Score")
        return _save(attempt, result, rescore)
    except judge.Unscored:
        return None
    except Exception as error:
        raise ScorerFault(f"Scorer failed for {attempt}: {error}") from error
    finally:
        del sys.modules[module.__name__]
