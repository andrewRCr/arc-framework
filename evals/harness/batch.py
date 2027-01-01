import fcntl
import hashlib
import json
import math
import runpy
import shlex
import subprocess
from collections import Counter, deque
from collections.abc import Callable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, suppress
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
from uuid import uuid4

from . import arcbuild, codingtool, hidden, judge, prepare, runner, sandbox, scenario, scoring, slipcheck, toolset
from . import trial, validity, workfolder
from . import passages, reading, reviewcase
from .refusal import Refusal

_COMMAND = "python3 -m evals.harness"
_CGROUP = Path("/sys/fs/cgroup")
_USAGE = "Usage limit"
_CAP = "Token cap reached"
_FIRST = "First trial of each run has ended"
_VOIDS = "Three void attempts in a row"
_NO_GATE = "no gate passed on its own terms"


@dataclass(frozen=True)
class Actions:
    attempt: Callable = trial.attempt
    slip: Callable = slipcheck.check
    score: Callable = scoring.score


def _read(path: Path, default=None):
    try:
        return json.loads(path.read_bytes())
    except FileNotFoundError:
        return default


def _score(path: Path) -> dict | None:
    if _read(path / "attempt.json", {}).get("scoring"):
        return None
    with suppress(OSError, ValueError):
        score = _read(path / "score.json")
        if isinstance(score, dict) and isinstance(score.get("checks"), dict):
            return score
    return None


def _write(path: Path, value: dict) -> None:
    pending = path.with_suffix(".tmp")
    pending.write_text(json.dumps(value, indent=2) + "\n")
    pending.replace(path)


def _memory_limited() -> bool:
    relative = next((line[3:] for line in Path("/proc/self/cgroup").read_text().splitlines()
                     if line.startswith("0::")), "/")
    group = _CGROUP / relative.lstrip("/")
    for parent in (group, *group.parents):
        with suppress(OSError, ValueError):
            if int((parent / "memory.max").read_text()) >= 0:
                return True
        if parent == _CGROUP:
            break
    return False


def _memory(command: str) -> None:
    if not _memory_limited():
        scope = "systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 --"
        raise Refusal("No cgroup memory limit", f"{scope} {command}")


def _path(name: str) -> Path:
    if not scenario.name_ok(name):
        raise Refusal(f"Invalid batch name {name!r}", f"{_COMMAND} show <batch-name>")
    return workfolder.sub("batches") / name


@contextmanager
def _locked(name: str) -> Iterator[Path]:
    path = _path(name)
    locks = path.parent / ".locks"
    locks.mkdir(exist_ok=True)
    with (locks / name).open("a") as guard:
        try:
            fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise Refusal(f"Batch {name} is already active", f"{_COMMAND} show {name}") from error
        yield path


def _git(*args: str) -> str:
    result = subprocess.run(["git", "--literal-pathspecs", *args], cwd=workfolder.REPOSITORY,
                            capture_output=True, text=True, timeout=30)
    if result.returncode:
        raise ValueError(result.stderr.strip())
    return result.stdout.rstrip("\n")


def _digest(path: Path) -> str | None:
    if path.is_symlink():
        return f"link:{path.readlink()}"
    if not path.is_file():
        return None
    with path.open("rb") as stream:
        return f"{path.stat().st_mode:o}:{hashlib.file_digest(stream, 'sha256').hexdigest()}"


def _terms(spec: scenario.Scenario, ref: str, *, rehearsal: bool, time_limit: float, case: str | None) -> dict:
    repo = workfolder.REPOSITORY
    paths = [str(path.relative_to(repo)) for path in spec.own_files]
    lock = str(toolset.LOCK.relative_to(repo))
    dirty = _git("status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--", *paths, lock)
    if spec.unwritten and not rehearsal:
        raise Refusal(f"A run that counts needs its {' and '.join(spec.unwritten)} first",
                      f"{_COMMAND} run {spec.folder.name} --commit {shlex.quote(ref)} --cap <tokens>"
                      " --time-limit <seconds> --rehearsal")
    if dirty and not rehearsal:
        names = ", ".join(row[3:] for row in dirty.split("\0") if row)
        raise Refusal(f"Uncommitted changes in {names}", f"git status -- {shlex.join([*paths, lock])}")
    tracked = _git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", *paths)
    files = {path: _digest(repo / path) for path in tracked.split("\0") if path}
    if not rehearsal:
        ignored = _git("ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--", *paths)
        for name in ignored.split("\0"):
            cache = "__pycache__" in Path(name).parts and name.endswith(".pyc")
            if name and (not cache or (repo / name).is_symlink()):
                raise Refusal(f"Ignored scenario input {name}", f"git status --ignored -- {shlex.quote(name)}")
        for start in spec.own_files:
            if link := next((p for p in (start, *start.rglob("*")) if p.is_symlink()), None):
                raise Refusal(f"Symbolic link in scenario inputs: {link.relative_to(repo)}",
                              f"ls -ld -- {shlex.quote(str(link))}")
    terms = {"commit": _git("rev-parse", "--verify", "--end-of-options", f"{ref}^{{commit}}"),
             "scenario files": files, "lock file": _digest(toolset.LOCK), "models": codingtool.MODELS.copy()}
    if spec.kind in ("gate", "comparison"):
        full = next(v for v in spec.versions.values() if v.text[0] == "keep")
        skip = {*spec.documents.values(), spec.scorer, spec.folder / "scenario.toml"}
        inputs = {str((repo / p).relative_to(spec.folder)) if (repo / p).is_relative_to(spec.folder) else p: digest
                  for p, digest in files.items() if repo / p not in skip}
        case_spec = spec.for_case(case)
        person = ([asdict(case_spec.person), {name: asdict(fact) for name, fact in case_spec.facts.items()}]
                  if case_spec.person else None)
        documents = {name: _digest(path) if path else None for name, path in spec.documents.items()}
        terms["gate basis"] = dict(files=inputs, scorer=_digest(spec.scorer), prepare=_digest(spec.prepare),
                                   key=_digest(case_spec.key) if case_spec.key else None,
                                   opening=full.opening, state=full.state, arc=full.arc, solo=full.solo,
                                   limits=asdict(replace(spec.limits, seconds=min(spec.limits.seconds, time_limit))),
                                   stops=list(spec.allowed_stops), requests=spec.requests,
                                   **documents, person=hashlib.sha256(json.dumps(person).encode()).hexdigest(),
                                   listing=str(full.text[1].relative_to(repo)))
    return terms


def _versions() -> list[str]:
    tools = toolset.check()
    return [tools.runner_version, tools.program_version]


def _select(selector: str) -> tuple[str, scenario.Scenario, list[str | None]]:
    name, slash, case = selector.partition("/")
    if not scenario.name_ok(name) or (slash and not scenario.name_ok(case)):
        raise Refusal(f"Invalid scenario or case {selector}", f"{_COMMAND} run <scenario> --help")
    spec = scenario.load(workfolder.REPOSITORY / "evals/scenarios" / name)
    if slash and case not in spec.cases:
        raise Refusal(f"Unknown case {selector}", f"{_COMMAND} run {name} --help")
    return name, spec, [case] if slash else list(spec.cases) or [None]


def _load(root: Path) -> dict:
    if (data := _read(root / "batch.json")) is None:
        raise Refusal(f"No batch named {root.name}", f"{_COMMAND} run --help")
    return data


def _slip_places(path: Path) -> Iterator[Path]:
    for folder in path.glob("slip-pass-*"):
        yield folder
        yield from folder.glob("slip-retry-*")


def _sessions(path: Path) -> dict[str, codingtool.Session]:
    return {role: codingtool.read_session(path / role / "home") for role in ("agent", "person")}


def _meter(path: Path, ledger: dict, sessions: dict | None = None) -> dict:
    calls = {role: dict(records) for role, records in ledger.get("calls", {}).items()}
    for role, session in (sessions if sessions is not None else _sessions(path)).items():
        calls.setdefault(role, {}).update((call.id, asdict(call)) for call in session.calls)
    slip = calls.setdefault("slip", {})
    for place in _slip_places(path):
        slip.update((f"{place.relative_to(path)}/{call.id}", asdict(call))
                    for call in codingtool.read_session(place / "slip/home").calls)
    calls.setdefault("judge", {}).update((call.id, asdict(call)) for call in judge.calls(path))
    tokens, models, reasoning = {}, {}, {}
    for role, records in calls.items():
        use = Counter(asdict(codingtool.Usage()))
        for call in records.values():
            use.update(call["usage"])
        saved = ledger.get("use", {}).get(role, {})
        tokens[role] = {key: max(value, saved.get(key, 0)) for key, value in use.items()}
        models[role] = sorted({call["model"] for call in records.values()})
        reasoning[role] = sorted({call["reasoning"] for call in records.values() if call["reasoning"]})
    ledger.update(calls=calls, use=tokens)
    return dict(tokens=tokens, models=models, reasoning=reasoning, agent_reasoning=reasoning["agent"])


def _audit(path: Path, row: dict, *, token: bytes, sessions: dict | None = None) -> tuple[dict, list[str]]:
    ledger_path = path.with_suffix(".json")
    try:
        removed = (ledger := _read(ledger_path, {})).setdefault("removed", [])
    except (OSError, ValueError, AttributeError) as error:
        # nothing can be noted there, so an attempt that held the token must not be judged as it stands
        validity.sweep(path, token, found=lambda _: (path / "attempt.json").unlink(missing_ok=True))
        raise ValueError(f"Cannot read {ledger_path}: {error}") from error
    secret = json.dumps(token.decode(errors="replace"))[1:-1]

    def save() -> None:
        _write(ledger_path, json.loads(json.dumps(ledger).replace(secret, "[redacted]")))

    def found(name: str) -> None:
        if name not in removed:
            removed.append(name)
            try:
                save()
            except OSError:
                # nothing would say later that a file is gone, so the attempt must not be judged as it stands
                (path / "attempt.json").unlink(missing_ok=True)

    try:
        encoded = json.dumps(row | _meter(path, ledger, sessions))
        safe = json.loads(encoded.replace(secret, "[redacted]"))
        if secret in encoded:
            ledger["row"] = safe
    finally:
        # neither a failed reading nor a full disk may leave the token there, so the search comes before their report
        with suppress(OSError):
            save()
        validity.sweep(path, token, found=found)
        save()
    return safe, removed


def _token_reasons(removed: list[str]) -> tuple[str, ...]:
    return tuple(f"The search for the trial token removed {name}" for name in removed)


@dataclass
class Planned:
    run: str
    version: str
    repeat: int
    path: Path
    follow: list[str] | None = None
    writer: Path | None = None

    def attempts(self) -> list[Path]:
        return sorted(path for path in self.path.glob("try-*") if path.is_dir())

    def last(self) -> Path | None:
        attempts = self.attempts()
        return attempts[-1] if attempts else None

    def standing(self) -> str:
        rows = (_read(p / "attempt.json", {}) for p in self.attempts())
        verdicts = (validity.Verdict(row["verdict"]) for row in rows if row.get("verdict"))
        score = (_score(last) or {}) if (last := self.last()) else {}
        return validity.standing(verdicts, left_out=bool(score.get("left_out")))

    def reader(self) -> "Planned | None":
        if self.follow and not self.writer and (last := self.last()) and _read(
                last / "attempt.json", {}).get("has_artifact"):
            return replace(self, path=self.path / "reader", writer=last)
        return None

    def final(self) -> "Planned":
        return self.reader() or self

    def stages(self) -> tuple["Planned", ...]:
        return (self, reader) if (reader := self.reader()) else (self,)


def _plans(root: Path, data: dict) -> list[Planned]:
    return sorted((Planned(key, version, repeat, root / "trials" / key / f"{index:04d}",
                          run.get("readers", {}).get(version))
                   for key, run in data["runs"].items()
                   for index, (version, repeat) in enumerate(run["trials"])), key=lambda plan: plan.repeat)


def _finished(plan: Planned) -> bool:
    standing = plan.standing()
    return standing == "missing" or (standing == "counted" and _score(plan.last()) is not None)


def _complete(run: dict, plans: list[Planned]) -> bool:
    final = (plan.final() for plan in plans if plan.run == run["selector"])
    return all(map(_finished, final))


def _cost(plan: Planned) -> dict:
    use = {}
    seconds = 0
    for path in plan.attempts():
        row, ledger = _read(path / "attempt.json", {}), _read(path.with_suffix(".json"), {})
        seconds += row.get("seconds", 0)
        saved = ledger["use"] if ledger.get("calls") and row.get("verdict") and not row.get("scoring") else None
        for role, tokens in (saved or _meter(path, ledger)["tokens"]).items():
            use.setdefault(role, Counter()).update(tokens)
    return dict(tokens=use, seconds=seconds)


def _tokens(cost: dict) -> int:
    return sum(sum(tokens.values()) for tokens in cost["tokens"].values())


def _spent(plans: list[Planned]) -> int:
    return sum(_tokens(_cost(stage)) for plan in plans for stage in plan.stages())


class _Batch:
    def __init__(self, root: Path, data: dict, actions: Actions, endpoint: codingtool.Endpoint):
        self.root, self.data, self.actions, self.endpoint = root, data, actions, endpoint
        self.plans = _plans(root, data)
        self.specs = {}
        self.prepared = {}
        self.openings = {}
        self.text = {}
        self.lock = RLock()
        self.live = {}
        self.limited = set()
        self.voids = 0
        self.held = False
        self.judge = judge.Batch()

    def save(self) -> None:
        _write(self.root / "batch.json", self.data)

    def stop(self, cause: str, *, hold: bool = False) -> None:
        record = not self.data["stop"] or hold and not self.held
        self.held |= hold
        if record:
            self.data["stop"] = cause
            self.save()

    def watch(self) -> None:
        for path, slip in self.live.items():
            homes = (home / "slip/home" for home in (slip, *slip.glob("slip-retry-*"))) if slip else (
                path / role / "home" for role in ("agent", "person"))
            if any(codingtool.usage_limited(home) for home in homes):
                self.limited.add(path)
                self.stop(_USAGE, hold=True)

    @contextmanager
    def admit(self, *, slip: bool = False) -> Iterator[None]:
        """keep a stop from being recorded while a process starts, and refuse the start once one stands"""
        with self.lock:
            if self.data["stop"] and (self.held or not slip):
                raise sandbox.Held(self.data["stop"])
            yield

    def poll(self, path: Path, *, slip: bool = False) -> str | None:
        if self.lock.acquire(blocking=False):
            try:
                self.watch()
            finally:
                self.lock.release()
        if path in self.limited:
            return runner.USAGE_LIMIT
        return self.data["stop"] if slip and self.held else None

    def changed(self, run: dict, cause: str) -> bool:
        key, data = run["selector"], self.data
        drop = f"{_COMMAND} drop {self.root.name} {key} --reason 'Terms changed'\n" * (run["status"] == "open")
        # the stop after the first trial is used up once it has held, and the new run needs it again
        run["difference"] = (f"{key} terms differ ({cause}).\n{drop}"
                             f"{_COMMAND} run {key} --commit {shlex.quote(data['commit_ref'])} --cap {data['cap']}"
                             f" --time-limit {data['time_limit']} --parallel {data['parallel']}"
                             + " --rehearsal" * data["rehearsal"]
                             + " --first-trial" * data.get("first_trial_asked", data["first_trial"]))
        self.save()
        return False

    def terms(self, run: dict, spec: scenario.Scenario) -> bool:
        try:
            terms = _terms(spec, self.data["commit_ref"], rehearsal=self.data["rehearsal"],
                           time_limit=self.data["time_limit"], case=run["case"])
            different = [key for key, value in terms.items() if run["terms"].get(key) != value]
            if not different and run["terms"]["locked versions"] != _versions():
                different.append("locked versions")
            if not different and spec.kind == "comparison" and not self.data["rehearsal"] and not _passed_gate(
                    self.root, self.data, run):
                different.append(f"gate {spec.gate}")
            return not different or self.changed(run, ", ".join(different))
        except (Refusal, OSError, ValueError, subprocess.SubprocessError) as error:
            return self.changed(run, str(error))

    def prepare(self, selected: dict) -> None:
        if not selected:
            for key, run in self.data["runs"].items():
                if run["status"] == "dropped" or _complete(run, self.plans):
                    continue
                run.pop("difference", None)
                try:
                    spec = _select(key)[1]
                except Refusal as error:
                    self.changed(run, str(error))
                    continue
                if self.terms(run, spec):
                    selected[key] = spec
        if selected and (names := codingtool.unplaced_tools()):
            raise Refusal(f"Unplaced tools: {', '.join(sorted(names))}", "${EDITOR:-vi} evals/harness/codingtool.py")
        checked = set()
        for key, spec in selected.items():
            run = self.data["runs"][key]
            spec = spec.for_case(run["case"])
            case = reviewcase.load(spec.reviews[run["case"]], own_files=spec.own_files) if spec.reviews else None
            reviewed = reviewcase.prepared(case) if case else None
            build = arcbuild.build(run["terms"]["commit"])
            self.specs[key] = (spec, build)
            for name, version in spec.versions.items():
                state = version.state.replace("{case}", run["case"] or "")
                path = reviewed or prepare.prepared(build, spec.prepare, state, spec.own_files, text=version.text)
                opening = version.opening
                if case and version.brief:
                    script = runpy.run_path(str(version.brief))
                    opening = script["compose"](case, build, sandbox.HOME / path.name)
                    if inputs := script.get("sources"):
                        run["source"] = sorted(set(run["source"]) | set(inputs(case, build)))
                elif case:
                    opening = opening.replace("{target}", case.target)
                messages = [opening] if isinstance(opening, str) else opening
                label = run["case"] or ""
                if not version.brief:
                    messages = [m.replace("{case}", label).replace("{request}", spec.requests.get(label, ""))
                                for m in messages]
                if any(hidden.find(message, (fact.text for fact in spec.facts.values())) for message in messages):
                    raise Refusal(f"Hidden text in {key} {name} opening",
                                  f'${{EDITOR:-vi}} {shlex.quote(str(spec.folder / "scenario.toml"))}')
                self.openings[key, name] = messages[0] if isinstance(opening, str) else messages
                if version.text:
                    text = _read(path.parent / "text.json")
                    self.text[key, name] = text["windows"]
                    run.setdefault("text", {})[name] = text["duplicates"]
                facts = tuple(fact.text for fact in spec.facts.values())
                if (path, facts) not in checked:
                    hidden.search_repository(path, facts)
                    checked.add((path, facts))
                self.prepared[key, name] = path
            for reader in {version.reader[0] for version in spec.versions.values() if version.reader}:
                if not (self.prepared[key, reader] / "QUESTIONS.md").is_file():
                    raise Refusal(f"{key} {reader} leaves no QUESTIONS.md for its reader",
                                  f"${{EDITOR:-vi}} {shlex.quote(str(spec.prepare))}")

    def decide(self, path: Path, row: dict, verdict: validity.Verdict) -> None:
        _write(path / "attempt.json", row | {"verdict": verdict.kind, "reasons": verdict.reasons})
        if verdict.kind == "valid":
            self.voids = 0
        elif verdict.kind == "void":
            self.voids += 1
            if self.voids == 3:
                self.stop(_VOIDS)

    def input(self, plan: Planned) -> Path:
        version = plan.follow[0] if plan.writer else plan.version
        template = self.prepared[plan.run, version]
        if not plan.writer:
            return template
        document = prepare.artifact(plan.writer, plan.follow[1])
        if document is None:
            raise ValueError(f"Missing the counted writer's artifact: {plan.writer}")
        return prepare.reader(plan.path, document, template)

    def review(self, plan: Planned, path: Path) -> str | None:
        """decide an attempt, and give what was damaged in its session records"""
        location = path / "attempt.json"
        spec, _ = self.specs[plan.run]
        ledger_path = path.with_suffix(".json")
        ledger = _read(ledger_path, {})
        row = _read(location) or ledger.get("row")
        if row and "dialog" not in row:
            row = None
        token = sandbox._token()
        sessions = _sessions(path)
        with self.lock:
            self.watch()
            limited = path in self.limited or (row and row.get("ended_early") == runner.USAGE_LIMIT)
            if limited:
                self.stop(_USAGE, hold=True)
        safe, removed = _audit(path, row or self.identity(plan), token=token, sessions=sessions)
        record = trial.dialog(row) if row and "dialog" in row else None
        facts = tuple(fact.text for fact in spec.facts.values())
        if plan.writer:
            document = self.input(plan) / "DOCUMENT.md"
            facts = hidden.outside(document.read_text(errors="replace"), facts)
        with self.lock:
            evidence = (row or {}) | {"ended_early": runner.USAGE_LIMIT} if limited else row
            verdict = validity.verdict(
                evidence, record, sessions=sessions, token_files=removed,
                allowed_stops=spec.allowed_stops, approved_tools=codingtool.APPROVED,
                facts=facts)
            if not plan.writer and (text := spec.versions[plan.version].text):
                verdict = verdict.with_reasons(*passages.reasons(
                    text[0], self.text[plan.run, plan.version], codingtool.shown(sessions["agent"])))
            row = safe | dict(rehearsal=self.data["rehearsal"], verdict=None)
            if self.data["runs"][plan.run].get("readers"):
                row["session"] = "writer" if plan.follow and not plan.writer else "reader"
            if verdict.kind != "valid":
                self.decide(path, row, verdict)
                return next((session.fault for session in sessions.values() if session.fault), None)
            _write(location, row)
            self.watch()
            if self.held or self.data["runs"][plan.run].get("difference"):
                return None
            slip = path / f"slip-pass-{uuid4().hex}"
            slip.mkdir()
            self.live[path] = slip
        result = None
        try:
            result = self.actions.slip(record, {} if plan.writer else spec.facts, folder=slip, endpoint=self.endpoint,
                                       stop=lambda: self.poll(path, slip=True), admit=lambda: self.admit(slip=True))
        finally:
            # voids count in the order their checks return, so nothing else is decided until this attempt is
            with self.lock:
                row, removed = _audit(path, row, token=token)
                _write(location, row)
                self.watch()
                self.live.pop(path, None)
                if result and (result.usage_limit or path in self.limited):
                    self.stop(_USAGE, hold=True)
                if result and (removed or not (result.stopped or result.usage_limit or path in self.limited)):
                    verdict = verdict.with_reasons(*_token_reasons(removed), *result.reasons)
                    if verdict.kind == "valid" and row.get("session") == "writer":
                        row["has_artifact"] = prepare.artifact(path, plan.follow[1]) is not None
                    self.decide(path, row, verdict)

    def finish_score(self, path: Path, row: dict, token: bytes) -> None:
        row, removed = _audit(path, row, token=token)
        row.pop("scoring", None)
        if removed:
            (path / "score.json").unlink(missing_ok=True)
            self.decide(path, row, validity.Verdict("void", _token_reasons(removed)))
        else:
            _write(path / "attempt.json", row)

    def identity(self, plan: Planned) -> dict:
        run = self.data["runs"][plan.run]
        return dict(scenario=run["scenario"], case=run["case"], version=plan.version,
                    repeat=plan.repeat, run=run["name"], scenario_commit=run["scenario_commit"])

    def play(self, plan: Planned, path: Path) -> None:
        spec, build = self.specs[plan.run]
        name = plan.follow[0] if plan.writer else plan.version
        version = spec.versions[name]
        limits = replace(spec.limits, seconds=min(spec.limits.seconds, self.data["time_limit"]))
        opening = self.openings[plan.run, name]
        prepared = self.input(plan)
        if plan.writer:
            facts = (fact.text for fact in spec.facts.values())
            hidden.search_repository(prepared, hidden.outside((prepared / "DOCUMENT.md").read_text(
                errors="replace"), facts))
        try:
            self.actions.attempt(
                path, **self.identity(plan), prepared=prepared, opening=opening,
                person=None if version.solo else spec.person, limits=limits, build=build if version.arc else None,
                endpoint=self.endpoint, stop=lambda: self.poll(path), admit=self.admit,
                **({"settings": (), "review_commit": build.commit} if spec.reviews else {}))
            with self.lock:
                self.watch()
                self.live.pop(path)
            if fault := self.review(plan, path):
                raise ValueError(fault)
        except BaseException:
            if path.exists():
                _audit(path, {}, token=sandbox._token())
            raise

    def worker(self, queue: deque) -> None:
        while True:
            try:
                with self.lock:
                    self.watch()
                    if self.data["stop"] or not queue:
                        return
                    plan = queue.popleft()
                    run = self.data["runs"][plan.run]
                    if run.get("difference") or not self.terms(run, self.specs[plan.run][0]):
                        continue
                    if _spent(self.plans) >= self.data["cap"]:
                        self.stop(_CAP)
                        return
                    self.watch()
                    if self.data["stop"]:
                        return
                    path = plan.path / f"try-{len(plan.attempts()) + 1:04d}"
                    self.live[path] = None
                self.play(plan, path)
                with self.lock:
                    last = _read(path / "attempt.json", {})
                    # a trial that a stop held back says nothing new about that stop
                    if last.get("verdict") == "cut short" and last.get("ended_early") != runner.CALLER_STOP:
                        self.stop("Attempt was cut short", hold=True)
                    if last.get("verdict") == "void" and plan.standing() == "owed":
                        queue.appendleft(plan)
                    if reader := plan.reader():
                        queue.appendleft(reader)
            except Exception as error:
                with self.lock:
                    self.stop(str(error), hold=True)
                return

    def execute(self) -> None:
        still = [p for p in self.plans if self.data["runs"][p.run]["status"] == "open"]
        first = [p for p in still if p.path.name == "0000"]
        selected = [p for p in (first if self.data["first_trial"] else still) if p.run in self.specs]
        threads = ThreadPoolExecutor(max_workers=self.data["parallel"])
        try:
            for plan in (root.final() for root in selected):
                path = plan.last()
                if self.held or not path or _read(path / "attempt.json", {}).get("verdict"):
                    continue
                self.review(plan, path)
            queue = deque(p for p in (root.final() for root in selected) if p.standing() == "owed"
                          and (p.last() is None or _read(p.last() / "attempt.json", {}).get("verdict")))
            list(threads.map(self.worker, [queue] * self.data["parallel"]))
            grading = deque(root.final() for root in self.plans if root.run in self.specs)
            while grading and not self.held:
                plan = grading.popleft()
                path = plan.last()
                if plan.standing() != "counted" or _score(path) is not None:
                    continue
                run = self.data["runs"][plan.run]
                if run.get("difference") or not self.terms(run, self.specs[plan.run][0]):
                    continue
                token = sandbox._token()
                location = path / "attempt.json"
                with suppress(FileNotFoundError):
                    # a scorer keeps the score it finds, so one that cannot be read has to make way
                    (path / "score.json").rename(path / "score.damaged")
                _write(location, _read(location) | {"scoring": True})
                try:
                    self.actions.score(path, self.specs[plan.run][0], batch=self.judge, endpoint=self.endpoint)
                finally:
                    self.finish_score(path, _read(location), token)
                    if self.judge.stopped:
                        cause = (_USAGE if self.judge.stopped == runner.USAGE_LIMIT
                                 else "Three judge calls without an answer")
                        self.stop(cause, hold=True)
                if plan.standing() == "owed" and run["status"] == "open" and not self.data["stop"]:
                    self.worker(deque([plan]))
                    if plan.final().standing() == "counted":
                        grading.appendleft(plan.final())
        except KeyboardInterrupt as error:
            # the workers take from the queue until a stop stands, so this cannot wait for them
            with self.lock:
                self.stop("Interrupted", hold=True)
            error.add_note(f"{_COMMAND} resume {self.root.name}")
            raise
        except Exception as error:
            self.stop(str(error), hold=True)
        finally:
            threads.shutdown()
        if self.data["first_trial"] and first and all(_finished(p.final()) for p in first):
            self.data["first_trial"] = False
            self.stop(_FIRST)
        for plan in self.plans:
            run = self.data["runs"][plan.run]
            if run.get("readers") and plan.last() and (run["status"] == "open" or plan.run in self.specs):
                sessions = dict(zip(("writer", "reader") if plan.follow else ("reader",),
                                    map(_cost, plan.stages())))
                total = {}
                for cost in sessions.values():
                    for role, tokens in cost["tokens"].items():
                        total.setdefault(role, Counter()).update(tokens)
                final = plan.final()
                score = _score(final.last()) if final.standing() == "counted" else None
                _write(plan.path / "result.json", self.identity(plan) | dict(
                    arc_commit=run["terms"]["commit"], standing=final.standing(), score=score,
                    sessions=sessions, tokens=total, seconds=sum(cost["seconds"] for cost in sessions.values())))
        for run in self.data["runs"].values():
            if run["status"] == "open" and _complete(run, self.plans):
                run.update(status="complete", completed=datetime.now(timezone.utc).isoformat())
        self.save()


def run(selectors: Sequence[str], *, commit: str, cap: int | None, time_limit: float | None,
        rehearsal: bool = False, first_trial: bool = False, parallel: int = 1, name: str | None = None,
        actions: Actions = Actions(), endpoint: codingtool.Endpoint = codingtool.DEFAULT_ENDPOINT) -> str:
    name = name if name is not None else f"batch-{uuid4().hex[:12]}"
    command = shlex.join(["python3", "-m", "evals.harness", "run", *selectors, "--commit", commit,
                          "--cap", str(cap or 1000000), "--time-limit", str(time_limit or 1500),
                          "--parallel", str(parallel), "--name", name,
                          *(["--rehearsal"] if rehearsal else []), *(["--first-trial"] if first_trial else [])])
    if not cap or cap < 0:
        raise Refusal("A positive --cap is required", command)
    if not time_limit or time_limit < 0 or not math.isfinite(time_limit):
        raise Refusal("A positive --time-limit is required", command)
    if parallel < 1:
        raise Refusal("--parallel must be positive", f"{_COMMAND} run --help")
    _memory(command)
    sandbox.check()
    with _locked(name) as root:
        if (root / "batch.json").exists():
            raise Refusal(f"Batch {name} already exists", f"{_COMMAND} resume {name}")
        if root.exists() and any(root.iterdir()):
            raise Refusal(f"Batch folder {root} has no batch.json and is not empty",
                          f"mv -T -- {shlex.quote(str(root))} {shlex.quote(f'{root}-lost')}")
        data = dict(cap=cap, time_limit=time_limit, parallel=parallel, rehearsal=rehearsal, first_trial=first_trial,
                    first_trial_asked=first_trial, commit_ref=commit, stop=None, cap_changes=[], runs={})
        batch = _Batch(root, data, actions, endpoint)
        selected = {}
        try:
            for selector in selectors:
                label, spec, cases = _select(selector)
                versions = sorted(spec.versions, key=lambda item: not (spec.versions[item].arc
                                                                        or spec.versions[item].brief))
                rule = spec.documents["rule"] or spec.folder / "rule.md"
                for case in cases:
                    key = f"{label}/{case}" if case else label
                    terms = _terms(spec, commit, rehearsal=rehearsal, time_limit=time_limit, case=case)
                    terms["locked versions"] = _versions()
                    started = datetime.now(timezone.utc).isoformat()
                    if spec.kind == "comparison" and not rehearsal and not _passed_gate(
                            root, data, dict(gate=spec.gate, terms=terms, case=case, started=started)):
                        gate_name, _, gate_selector = spec.gate.partition(":")
                        cause = f"{key} needs a passed gate on its own terms ({spec.gate})"
                        if (_path(gate_name) / "batch.json").exists():
                            raise Refusal(f"{cause}. A new gate needs a new batch name, which this scenario's gate "
                                          "setting then has to name", f"{_COMMAND} read {shlex.quote(gate_name)}")
                        raise Refusal(cause, f"{_COMMAND} run {shlex.quote(gate_selector)} --name "
                                      f"{shlex.quote(gate_name)} --commit {shlex.quote(commit)} --cap <tokens>"
                                      f" --time-limit {time_limit}")
                    selected[key] = spec
                    data["runs"][key] = dict(
                        name=f"{name}:{key}", selector=key, scenario=label, case=case,
                        scenario_commit=_git("rev-parse", "HEAD"), terms=terms, source=spec.source,
                        status="open", started=started,
                        scorer=str(spec.scorer.relative_to(workfolder.REPOSITORY)),
                        documents={kind: str(path.relative_to(workfolder.REPOSITORY)) if path else None
                                   for kind, path in spec.documents.items()},
                        readers={v: entry.reader for v, entry in spec.versions.items() if entry.reader},
                        gate=spec.gate, kind=spec.kind, misses=spec.misses,
                        trials=[(v, i) for i in range(1, spec.trials + 1) for v in versions],
                        rule=str(rule.relative_to(workfolder.REPOSITORY)),
                        keep=next((v for v in versions if spec.versions[v].text and spec.versions[v].text[0] == "keep"),
                                  None))
            batch.prepare(selected)
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            raise Refusal(str(error), command) from error
        root.mkdir(exist_ok=True)
        batch.save()
        batch.plans = _plans(root, data)
        batch.execute()
        return name


def resume(name: str, *, cap: int | None = None, actions: Actions = Actions(),
           endpoint: codingtool.Endpoint = codingtool.DEFAULT_ENDPOINT) -> None:
    command = f"{_COMMAND} resume {name}" + (f" --cap {cap}" if cap is not None else "")
    _memory(command)
    sandbox.check()
    with _locked(name) as root:
        data = _load(root)
        if cap is not None:
            if cap < data["cap"]:
                raise Refusal("A restart cap must be at least the recorded cap", f"{_COMMAND} resume {name}")
            if cap > data["cap"]:
                data["cap_changes"].append([data["cap"], cap])
                data["cap"] = cap
        batch = _Batch(root, data, actions, endpoint)
        data["stop"] = None
        for plan in batch.plans:
            if (status := data["runs"][plan.run]["status"]) == "dropped":
                continue
            for stage in plan.stages():
                if not (path := stage.last()):
                    continue
                row = _read(path / "attempt.json", {})
                if not row.get("verdict"):
                    # a run that its changed terms hold back is never reviewed, so its files are searched here
                    _audit(path, row, token=sandbox._token())
                elif row["verdict"] == "valid" and (row.get("scoring") or status == "open" and (
                        (path / "score.json").exists() or any(path.glob("judge*/")))):
                    batch.finish_score(path, row, sandbox._token())
        batch.prepare({})
        batch.save()
        batch.execute()


def drop(name: str, run: str, *, reason: str) -> None:
    with _locked(name) as root:
        data = _load(root)
        row = data["runs"].get(run)
        if row is None or not reason.strip():
            raise Refusal("A recorded run and a reason are required", f"{_COMMAND} show {name}")
        plans = _plans(root, data)
        if row["status"] == "complete" or _complete(row, plans):
            raise Refusal(f"Run {run} is complete", f"{_COMMAND} show {name}")
        command = f"{_COMMAND} drop {name} {run} --reason {shlex.quote(reason)}"
        for stage in (s for plan in plans if plan.run == run for s in plan.stages()):
            for path in stage.attempts():
                location = path / "attempt.json"
                saved = _read(location, {})
                if saved.get("verdict") and not saved.get("scoring"):
                    continue
                try:
                    safe, removed = _audit(path, saved, token=sandbox._token())
                except Refusal as error:
                    raise Refusal(f"{error}\nRestore the token used for this run", command) from error
                except (OSError, ValueError) as error:
                    raise Refusal(f"Cannot finish the token search: {error}", command) from error
                if removed:
                    (path / "score.json").unlink(missing_ok=True)
                    safe.update(verdict="void", reasons=_token_reasons(removed))
                _write(location, safe)
        row.update(status="dropped", reason=reason)
        _write(root / "batch.json", data)


def show(name: str) -> str:
    root = _path(name)
    data = _load(root)
    plans = _plans(root, data)
    lines = [f"{name}: {_spent(plans)} tokens / {data['cap']}"]
    if data["stop"]:
        lines.append(f"Stopped: {data['stop']}")
    if data["stop"] or any(row["status"] == "open" for row in data["runs"].values()):
        lines.append(f"{_COMMAND} resume {name}")
    for key, row in data["runs"].items():
        status = row["status"]
        if status == "dropped":
            status = f"dropped, counts only ({row['reason']})"
        if row["status"] != "complete":
            finished = sum(_finished(p.final()) for p in plans if p.run == key)
            status += f", {finished} of {len(row['trials'])} ended"
        lines.append(f"{key}: {status}")
        for version, duplicates in row.get("text", {}).items():
            lines.extend(f"{version} still has a cut line in {line}" for line in duplicates)
        if row["status"] != "dropped" and row.get("difference") and not _complete(row, plans):
            lines.append(row["difference"])
    return _listing(data, lines)


def _listing(data: dict, lines: list[str]) -> str:
    return "\n".join(f"Rehearsal (decides nothing) | {line}" if data.get("rehearsal") else line
                     for entry in lines for line in entry.splitlines())


def _outcomes(plans: list[Planned]) -> dict:
    outcomes = {}
    for plan in plans:
        plan = plan.final()
        score = _score(plan.last()) if plan.standing() == "counted" else None
        checks = (score or {}).get("checks")
        passed = checks.get("pass") if isinstance(checks, dict) else None
        outcome = "right" if passed is True else "wrong" if passed is False else None
        outcomes.setdefault(plan.version, []).append(outcome)
    return outcomes


def _comparable(plans: list[Planned], models: dict) -> tuple[bool, dict]:
    levels = {}
    for plan in plans:
        for stage in plan.stages():
            for attempt in stage.attempts():
                row = _read(attempt / "attempt.json", {})
                if row.get("verdict") != "valid":
                    continue
                answered = row.get("models", {})
                if models and (not answered.get("agent") or any(model != models.get(role)
                                                     for role, calls in answered.items() for model in calls)):
                    return False, levels
                for role, efforts in row.get("reasoning", {"agent": row.get("agent_reasoning", [])}).items():
                    levels.setdefault(role, set()).update(efforts)
    return all(len(values) <= 1 for values in levels.values()), levels


def _named_gate(link: str, current: str) -> tuple[dict, dict]:
    name, _, selector = link.partition(":")
    if not scenario.name_ok(name) or name == current:
        return {}, {}
    saved = _read(_path(name) / "batch.json", {})
    return saved, saved.get("runs", {}).get(selector, {})


def _different_gate_terms(gate: dict, terms: dict) -> bool:
    return any(gate["terms"].get(k) != terms[k]
               for k in ("commit", "models", "lock file", "locked versions", "gate basis"))


def _passed_gate(root: Path, data: dict, run: dict, levels: dict | None = None) -> bool:
    saved, gate = _named_gate(run["gate"], root.name)
    if (gate.get("kind") != "gate" or gate["status"] != "complete" or gate.get("completed", "~") >= run["started"]
            or gate["case"] != run["case"] or saved["rehearsal"] and not data["rehearsal"]
            or _different_gate_terms(gate, run["terms"])):
        return False
    previous = _path(run["gate"].partition(":")[0])
    plans = [p for p in _plans(previous, saved) if p.run == gate["selector"]]
    comparable, gate_levels = _comparable(plans, gate["terms"]["models"])
    return (comparable and not _changed_documents(gate)
            and (levels is None or all(gate_levels.get(role, set()) == values for role, values in levels.items()
                                       if role == "agent" or role in gate_levels))
            and reading.gate(_outcomes(plans).get(gate["keep"], [])) == reading.PASSED)


def _current(key: str) -> scenario.Scenario | None:
    with suppress(Refusal):
        return _select(key)[1]


def counts_only(root: Path, data: dict, key: str) -> str:
    """say why a run's outcomes can only be counted, or nothing when they can decide something"""
    run = data["runs"][key]
    if run["status"] != "complete":
        return "the run was dropped" if run["status"] == "dropped" else "the run isn't complete"
    comparable, levels = _comparable([p for p in _plans(root, data) if p.run == key], run["terms"].get("models", {}))
    if not comparable:
        return "another model answered or the reasoning levels differ"
    # any other run is a lead then, which its counts and rates can still be
    if (run.get("kind") or run.get("readers")) and (changed := _changed_documents(run, _current(key))):
        return f"its {' and '.join(changed)} changed after it ran"
    return _NO_GATE if run.get("kind") == "comparison" and not _passed_gate(root, data, run, levels) else ""


def _linked_read(run: dict, plans: list[Planned], counts: bool) -> Iterator[str]:
    yield f"{run['selector']}: {_spent(plans)} tokens"
    counts_only = {p.version for p in plans if p.final().standing() == "missing"}
    for plan in plans:
        final = plan.final()
        row = _read(plan.path / "result.json", {})
        costs = ", ".join(f"{role} {_tokens(cost)}" for role, cost in row.get("sessions", {}).items())
        score = _score(final.last()) if final.standing() == "counted" else None
        standing = {"owed": "reader owed" if final.writer else "owed",
                    "counted": "counted" if score is not None else "unscored",
                    "missing": "missing"}[final.standing()]
        yield f"  {plan.version} {plan.repeat}: {standing}" + (f" ({costs} tokens)" if costs else "")
        if counts or plan.version in counts_only:
            yield "    counts only"
        elif score is not None:
            yield "    " + json.dumps(score.get("checks", {}), ensure_ascii=False)


def _kept_scores(plans: list[Planned]) -> dict:
    scores = {}
    for plan in plans:
        saved = _score(plan.last()) if plan.standing() == "counted" else None
        scores.setdefault(plan.version, []).append(saved)
    return scores if all(all(item is not None for item in series) for series in scores.values()) else {}


def _changed_documents(run: dict, spec: scenario.Scenario | None = None) -> list[str]:
    repo = workfolder.REPOSITORY
    folder = repo / "evals/scenarios" / run["scenario"]
    saved = run["terms"]["scenario files"]
    documents = run.get("documents")
    if documents is None:
        candidates = spec.documents if spec else {name: folder / f"{name}.md" for name in ("mark", "rule")}
        documents = {name: key for name, path in candidates.items() if path
                     and (key := str(path.relative_to(repo))) in saved}
    changed = []
    for name, path in documents.items():
        original = repo / path if path else None
        current = spec.documents[name] if spec else original or folder / f"{name}.md"
        if (spec and original and current != original
                or saved.get(path) != (_digest(current) if current else None)):
            changed.append(name)
    return changed


def _same_scorer(run: dict, scorer: Path) -> bool:
    path = str(scorer.relative_to(workfolder.REPOSITORY))
    # one scorer can load another, so each one that came with the run is compared
    recorded = {p: saved for p, saved in run["terms"]["scenario files"].items() if p == path or p.endswith("scorer.py")}
    return (path in recorded and scorer.resolve() == scorer and run.get("scorer", path) == path
            and all(digest == _digest(workfolder.REPOSITORY / name) for name, digest in recorded.items()))


def review_findings(name: str, selector: str, folder: Path, accepted: Path | None = None) -> str:
    """export a blind finding list or compare again with reader-confirmed findings"""
    root = _path(name)
    data = _load(root)
    run = data["runs"].get(selector, {})
    repair = f"{_COMMAND} read {shlex.quote(name)}"
    if run.get("status") != "complete":
        raise Refusal(f"No complete run for {selector}", repair)
    spec = _select(selector)[1]
    plans = [plan for plan in _plans(root, data) if plan.run == selector]
    if (not _comparable(plans, run["terms"]["models"])[0] or _changed_documents(run, spec)
            or not _same_scorer(run, spec.scorer) or not (scores := _kept_scores(plans))
            or not (findings := runpy.run_path(spec.scorer).get("findings"))):
        raise Refusal(f"{selector}: counts only. No comparable review scores", repair)
    try:
        label = {"rehearsal": "decides nothing"} if data["rehearsal"] else {}
        return json.dumps(label | findings(scores, folder, accepted))
    except (OSError, ValueError) as error:
        raise Refusal(str(error), f"{_COMMAND} review-findings --help") from error


def read(name: str) -> str:
    """read completed runs from their kept outcomes and recorded terms"""
    root = _path(name)
    data = _load(root)
    plans = _plans(root, data)
    lines = []
    for key, run in data["runs"].items():
        kind = run.get("kind")
        summary = None
        own = [p for p in plans if p.run == key]
        models = run["terms"].get("models", {})
        _, levels = _comparable(own, models)
        reason = counts_only(root, data, key)
        spec = _current(key)
        changed = _changed_documents(run, spec)
        # a comparison without its gate still says below what has changed
        counts = bool(changed) or reason not in ("", _NO_GATE)
        if changed:
            lines.append(f"{key}: lead because its {' and '.join(changed)} changed")
        if run["status"] != "complete":
            ended = sum(_finished(p.final()) for p in own)
            label = f"dropped, counts only ({run['reason']})" if run["status"] == "dropped" else "open"
            lines.append(f"{key}: {label}, {ended} of {len(own)} ended")
        elif reason and not kind:
            lines.append(f"{key}: counts only")

        if not counts:
            if spec is None or not _same_scorer(run, spec.scorer):
                label = spec.scorer.name if spec else "The scorer or scenario"
                effect = "its kept scores are read as they are" if kind else "nothing is compared"
                lines.append(f"{key}: {label} has changed since this run, so {effect}")
            elif not kind and (scores := _kept_scores([p.final() for p in own])):
                hooks = runpy.run_path(spec.scorer)
                summary = hooks.get("summary")
                if summary:
                    lines.append(f"{key} ({_spent(own)} tokens), comparison shows brief minus line")
                    lines.extend(f"  {label} {json.dumps(row)}" for label, row in summary(scores).items())
                elif moved := hooks.get("moved"):
                    lines.append(f"{key} changes in every repeat: {json.dumps(moved(scores))}")
            elif not kind and not run.get("readers"):
                lines.append(f"{key}: counts only")

        if run.get("readers"):
            lines.extend(_linked_read(run, own, counts))
        elif not kind:
            if run["status"] == "dropped":
                standings = Counter(p.standing() if _finished(p) else "owed" for p in map(Planned.final, own))
                lines.append(f"  {standings['counted']} counted, {standings['missing']} missing, "
                             f"{standings['owed']} owed")
            rule = run.get("rule", f"evals/scenarios/{run['scenario']}/rule.md")
            lines.append(f"{key}: See {rule}" if summary else f"{key} has no table reading. See {rule}")
        else:
            outcomes = _outcomes(own)
            result = reading.COUNTS
            if not counts:
                if kind == "screen":
                    result = reading.screen(next(iter(outcomes.values())))
                elif kind == "gate":
                    result = reading.gate(outcomes[run["keep"]])
                elif not reason:
                    full = run["keep"]
                    result = reading.comparison(outcomes[full], next(v for k, v in outcomes.items() if k != full))
            model = ", ".join([models["agent"], *sorted(levels.get("agent", ()))])
            lines.append(f"{key} ({kind}, {model}): {result}")
            for version, values in outcomes.items():
                lines.append(f"  {version}: {values.count('right')} right, {values.count('wrong')} wrong, "
                             f"{values.count(None)} missing")
            if result == reading.STAYS:
                lines.append(f"  Comparison with its gate (23 trials): {23 * _spent(own) / len(own):.0f} tokens")
            elif result == reading.COUNTS and kind == "screen":
                lines.append("  Passage stays loaded.")
            if kind == "comparison":
                lines += [f"  Gate: {run['gate']}", f"  What could have slipped past: {run['misses']}"]
    return _listing(data, lines)
