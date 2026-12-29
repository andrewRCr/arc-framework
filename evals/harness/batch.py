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


def _terms(spec: scenario.Scenario, ref: str, *, rehearsal: bool, time_limit: float) -> dict:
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
    terms = {"commit": _git("rev-parse", "--verify", "--end-of-options", f"{ref}^{{commit}}"),
             "scenario files": files, "lock file": _digest(toolset.LOCK), "models": codingtool.MODELS.copy()}
    if spec.kind in ("gate", "comparison"):
        full = next(v for v in spec.versions.values() if v.text[0] == "keep")
        skip = {*spec.documents.values(), spec.scorer, spec.folder / "scenario.toml"}
        inputs = {str((repo / p).relative_to(spec.folder)) if (repo / p).is_relative_to(spec.folder) else p: digest
                  for p, digest in files.items() if repo / p not in skip}
        terms["gate basis"] = dict(files=inputs, scorer=_digest(spec.scorer), prepare=_digest(spec.prepare),
                                   opening=full.opening, state=full.state, arc=full.arc, solo=full.solo,
                                   limits=asdict(replace(spec.limits, seconds=min(spec.limits.seconds, time_limit))),
                                   stops=list(spec.allowed_stops), requests=spec.requests,
                                   mark=_digest(spec.documents["mark"]) if spec.documents["mark"] else None,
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


def _sum(calls) -> dict[str, int]:
    total = Counter(asdict(codingtool.Usage()))
    for call in calls:
        total.update(asdict(call.usage))
    return dict(total)


def _sessions(path: Path) -> dict[str, codingtool.Session]:
    return {role: codingtool.read_session(path / role / "home") for role in ("agent", "person")}


def _use(path: Path, saved: dict | None = None) -> dict:
    return {
        **(saved if saved is not None else {role: _sum(s.calls) for role, s in _sessions(path).items()}),
        "slip": _sum(call for place in _slip_places(path)
                     for call in codingtool.read_session(place / "slip/home").calls),
        "judge": _sum(judge.calls(path)),
    }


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
        score = _read(self.last() / "score.json", {}) if self.last() else {}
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


def _complete(run: dict, plans: list[Planned]) -> bool:
    final = (plan.final() for plan in plans if plan.run == run["selector"])
    return all(p.standing() == "missing" or (p.last() and (p.last() / "score.json").is_file()) for p in final)


def _cost(plan: Planned) -> dict:
    use = {}
    seconds = 0
    for path in plan.attempts():
        seconds += _read(path / "attempt.json", {}).get("seconds", 0)
        for role, tokens in _use(path, _read(path.with_suffix(".json"), {}).get("use")).items():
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
        key = run["selector"]
        run["difference"] = (f"{key} terms differ ({cause}).\n"
                             f"{_COMMAND} drop {self.root.name} {key} --reason 'Terms changed'\n"
                             f"{_COMMAND} run {key} --commit {shlex.quote(self.data['commit_ref'])}"
                             f" --cap {self.data['cap']} --time-limit {self.data['time_limit']}")
        self.save()
        return False

    def terms(self, run: dict, spec: scenario.Scenario) -> bool:
        try:
            terms = _terms(spec, self.data["commit_ref"], rehearsal=self.data["rehearsal"],
                           time_limit=self.data["time_limit"])
            different = [key for key, value in terms.items() if run["terms"][key] != value]
            if not different and run["terms"]["locked versions"] != _versions():
                different.append("locked versions")
            return not different or self.changed(run, ", ".join(different))
        except (Refusal, OSError, ValueError, subprocess.SubprocessError) as error:
            return self.changed(run, str(error))

    def prepare(self, selected: dict) -> None:
        if not selected:
            for key, run in self.data["runs"].items():
                if run["status"] != "open":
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
                if case and version.brief:
                    script = runpy.run_path(str(version.brief))
                    self.openings[key, name] = script["compose"](case, build, sandbox.HOME / path.name)
                    if inputs := script.get("sources"):
                        run["source"] = sorted(set(run["source"]) | set(inputs(case, build)))
                elif case:
                    self.openings[key, name] = version.opening.replace("{target}", case.target)
                if version.text:
                    text = _read(path.parent / "text.json")
                    self.text[key, name] = text["windows"]
                    run.setdefault("text", {})[name] = text["duplicates"]
                facts = tuple(fact.text for fact in spec.facts.values())
                if (path, facts) not in checked:
                    hidden.search_repository(path, facts)
                    checked.add((path, facts))
                self.prepared[key, name] = path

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

    def review(self, plan: Planned, path: Path) -> None:
        location = path / "attempt.json"
        spec, _ = self.specs[plan.run]
        ledger_path = path.with_suffix(".json")
        ledger = _read(ledger_path, {})
        row = _read(location) or ledger.get("row")
        token = sandbox._token()
        sessions = _sessions(path)
        with self.lock:
            self.watch()
            limited = path in self.limited or (row and row.get("ended_early") == runner.USAGE_LIMIT)
            if limited:
                self.stop(_USAGE, hold=True)
            if "use" not in ledger:
                ledger["use"] = {role: _sum(session.calls) for role, session in sessions.items()}
            ledger.setdefault("removed", [])
            encoded = json.dumps(row)
            secret = json.dumps(token.decode(errors="replace"))[1:-1]
            safe = encoded.replace(secret, "[redacted]")
            if safe != encoded:
                ledger["row"] = json.loads(safe)
            _write(ledger_path, ledger)

        def found(name: str) -> None:
            ledger["removed"].append(name)
            _write(ledger_path, ledger)

        record = trial.dialog(row) if row else None
        validity.sweep(path, token, found=found)
        facts = tuple(fact.text for fact in spec.facts.values())
        if plan.writer:
            document = self.input(plan) / "DOCUMENT.md"
            facts = hidden.outside(document.read_text(errors="replace"), facts)
        with self.lock:
            evidence = (row or {}) | {"ended_early": runner.USAGE_LIMIT} if limited else row
            verdict = validity.verdict(
                evidence, record, sessions=sessions, token_files=dict.fromkeys(ledger["removed"]),
                allowed_stops=spec.allowed_stops, approved_tools=codingtool.APPROVED,
                facts=facts)
            if not plan.writer and (text := spec.versions[plan.version].text):
                verdict = verdict.with_reasons(*passages.reasons(
                    text[0], self.text[plan.run, plan.version], codingtool.shown(sessions["agent"])))
            row = json.loads(safe) or self.identity(plan)
            row.update(rehearsal=self.data["rehearsal"], tokens=_use(path, ledger["use"]), verdict=None)
            if self.data["runs"][plan.run].get("readers"):
                row["session"] = "writer" if plan.follow and not plan.writer else "reader"
            if verdict.kind != "valid":
                self.decide(path, row, verdict)
                return
            _write(location, row)
            self.watch()
            if self.held or self.data["runs"][plan.run].get("difference"):
                return
            slip = path / f"slip-pass-{uuid4().hex}"
            slip.mkdir()
            self.live[path] = slip
        result = self.actions.slip(record, {} if plan.writer else spec.facts, folder=slip, endpoint=self.endpoint,
                                   stop=lambda: self.poll(path, slip=True))
        with self.lock:
            self.watch()
            self.live.pop(path, None)
            row["tokens"] = _use(path, ledger["use"])
            if result.usage_limit or path in self.limited:
                self.stop(_USAGE, hold=True)
                self.decide(path, row, validity.Verdict("cut short", (_USAGE,)))
            elif not result.stopped:
                verdict = verdict.with_reasons(*result.reasons)
                if verdict.kind == "valid" and row.get("session") == "writer":
                    row["has_artifact"] = prepare.artifact(path, plan.follow[1]) is not None
                self.decide(path, row, verdict)

    def identity(self, plan: Planned) -> dict:
        run = self.data["runs"][plan.run]
        return dict(scenario=run["scenario"], case=run["case"], version=plan.version,
                    repeat=plan.repeat, run=run["name"], scenario_commit=run["scenario_commit"])

    def play(self, plan: Planned, path: Path) -> None:
        spec, build = self.specs[plan.run]
        version = spec.versions[plan.follow[0] if plan.writer else plan.version]
        limits = replace(spec.limits, seconds=min(spec.limits.seconds, self.data["time_limit"]))
        case = self.data["runs"][plan.run]["case"] or ""
        opening = self.openings.get((plan.run, plan.version), version.opening)
        if not version.brief:
            opening = (opening.replace("{case}", case).replace("{request}", spec.requests.get(case, "{request}"))
                       if isinstance(opening, str) else [line.replace("{case}", case) for line in opening])
        prepared = self.input(plan)
        if plan.writer:
            facts = (fact.text for fact in spec.facts.values())
            hidden.search_repository(prepared, hidden.outside((prepared / "DOCUMENT.md").read_text(
                errors="replace"), facts))
        self.actions.attempt(
            path, **self.identity(plan), prepared=prepared, opening=opening,
            person=None if version.solo else spec.person, limits=limits, build=build if version.arc else None,
            endpoint=self.endpoint, stop=lambda: self.poll(path),
            **({"settings": (), "review_commit": build.commit} if spec.reviews else {}))
        with self.lock:
            self.watch()
            self.live.pop(path)
        self.review(plan, path)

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
                    if last.get("verdict") == "cut short":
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
        plans = [p for p in self.plans if p.run in self.specs]
        first = [p for p in plans if p.path.name == "0000"]
        selected = first if self.data["first_trial"] else plans
        try:
            for plan in (root.final() for root in selected):
                path = plan.last()
                if self.held or not path or _read(path / "attempt.json", {}).get("verdict"):
                    continue
                self.review(plan, path)
            queue = deque(p for p in (root.final() for root in selected) if p.standing() == "owed"
                          and (p.last() is None or _read(p.last() / "attempt.json", {}).get("verdict")))
            with ThreadPoolExecutor(max_workers=self.data["parallel"]) as threads:
                list(threads.map(self.worker, [queue] * self.data["parallel"]))
            if self.data["first_trial"] and first and all(p.final().standing() != "owed" for p in first):
                self.data["first_trial"] = False
                self.stop(_FIRST)
            for plan in (root.final() for root in plans):
                if self.held:
                    break
                path = plan.last()
                if plan.standing() != "counted" or (path / "score.json").exists():
                    continue
                run = self.data["runs"][plan.run]
                if run.get("difference") or not self.terms(run, self.specs[plan.run][0]):
                    continue
                try:
                    self.actions.score(path, self.specs[plan.run][0], batch=self.judge, endpoint=self.endpoint)
                finally:
                    location = path / "attempt.json"
                    _write(location, _read(location) | {"tokens": _use(path, _read(path.with_suffix(".json"))["use"])})
                    if self.judge.stopped:
                        cause = (_USAGE if self.judge.stopped == runner.USAGE_LIMIT
                                 else "Three judge calls without an answer")
                        self.stop(cause, hold=True)
        except Exception as error:
            self.stop(str(error), hold=True)
        for plan in plans:
            run = self.data["runs"][plan.run]
            if run.get("readers") and plan.last() and not run.get("difference"):
                sessions = dict(zip(("writer", "reader") if plan.follow else ("reader",),
                                    map(_cost, plan.stages())))
                total = {}
                for cost in sessions.values():
                    for role, tokens in cost["tokens"].items():
                        total.setdefault(role, Counter()).update(tokens)
                final = plan.final()
                score = _read(final.last() / "score.json") if final.last() else None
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
    with _locked(name) as root:
        if (root / "batch.json").exists():
            raise Refusal(f"Batch {name} already exists", f"{_COMMAND} resume {name}")
        data = dict(cap=cap, time_limit=time_limit, parallel=parallel, rehearsal=rehearsal, first_trial=first_trial,
                    commit_ref=commit, stop=None, cap_changes=[], runs={})
        batch = _Batch(root, data, actions, endpoint)
        selected = {}
        try:
            for selector in selectors:
                label, spec, cases = _select(selector)
                terms = _terms(spec, commit, rehearsal=rehearsal, time_limit=time_limit)
                terms["locked versions"] = _versions()
                versions = sorted(spec.versions, key=lambda item: not (spec.versions[item].arc
                                                                        or spec.versions[item].brief))
                rule = spec.documents["rule"] or spec.folder / "rule.md"
                if spec.kind == "comparison":
                    _, gate = _named_gate(spec.gate, name)
                    if gate.get("kind") == "gate" and (_different_gate_terms(gate, terms) or cases != [gate["case"]]):
                        raise Refusal(f"{label} terms differ from its gate {spec.gate}", command)
                for case in cases:
                    key = f"{label}/{case}" if case else label
                    selected[key] = spec
                    data["runs"][key] = dict(
                        name=f"{name}:{key}", selector=key, scenario=label, case=case,
                        scenario_commit=_git("rev-parse", "HEAD"), terms=terms, source=spec.source,
                        status="open", started=datetime.now(timezone.utc).isoformat(),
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
        batch.prepare({})
        batch.save()
        batch.execute()


def drop(name: str, run: str, *, reason: str) -> None:
    with _locked(name) as root:
        data = _load(root)
        row = data["runs"].get(run)
        if row is None or not reason.strip():
            raise Refusal("A recorded run and a reason are required", f"{_COMMAND} show {name}")
        if row["status"] == "complete" or _complete(row, _plans(root, data)):
            raise Refusal(f"Run {run} is complete", f"{_COMMAND} show {name}")
        row.update(status="dropped", reason=reason)
        _write(root / "batch.json", data)


def show(name: str) -> str:
    root = _path(name)
    data = _load(root)
    plans = _plans(root, data)
    lines = [f"{name}: {_spent(plans)} tokens / {data['cap']}"]
    if data["stop"]:
        lines.append(f"Stopped: {data['stop']}")
    if data["stop"] or any(row["status"] == "open" and not _complete(row, plans) for row in data["runs"].values()):
        lines.append(f"{_COMMAND} resume {name}")
    for key, row in data["runs"].items():
        status = row["status"]
        if status == "dropped":
            status = f"dropped, counts only ({row['reason']})"
        elif _complete(row, plans):
            status = "complete"
        lines.append(f"{key}: {status}")
        for version, duplicates in row.get("text", {}).items():
            lines.extend(f"{version} still has a cut line in {line}" for line in duplicates)
        if status == "open" and row.get("difference"):
            lines.append(row["difference"])
    return "\n".join(lines)


def _outcomes(plans: list[Planned], models: dict) -> tuple[dict, set, bool]:
    outcomes, levels, mixed = {}, set(), False
    for plan in plans:
        outcome = None
        if plan.standing() == "counted":
            attempt = plan.last()
            score = _read(attempt / "score.json", {})
            outcome = "right" if score.get("checks", {}).get("pass") is True else "wrong"
            row = _read(attempt / "attempt.json")
            levels.update(row.get("agent_reasoning", ()))
            mixed |= any(answer != models.get(role) for role, answers in row.get("models", {}).items()
                         for answer in answers)
        outcomes.setdefault(plan.version, []).append(outcome)
    return outcomes, levels, mixed or len(levels) > 1


def _named_gate(link: str, current: str) -> tuple[dict, dict]:
    name, _, selector = link.partition(":")
    if not scenario.name_ok(name) or name == current:
        return {}, {}
    saved = _read(_path(name) / "batch.json", {})
    return saved, saved.get("runs", {}).get(selector, {})


def _different_gate_terms(gate: dict, terms: dict) -> bool:
    return any(gate["terms"].get(k) != terms[k]
               for k in ("commit", "models", "lock file", "locked versions", "gate basis"))


def _passed_gate(root: Path, data: dict, run: dict, levels: set) -> bool:
    saved, gate = _named_gate(run["gate"], root.name)
    if (gate.get("kind") != "gate" or gate["status"] != "complete" or gate["completed"] >= run["started"]
            or gate["case"] != run["case"] or saved["rehearsal"] and not data["rehearsal"]
            or _different_gate_terms(gate, run["terms"])):
        return False
    previous = _path(run["gate"].partition(":")[0])
    plans = [p for p in _plans(previous, saved) if p.run == gate["selector"]]
    outcomes, gate_levels, mixed = _outcomes(plans, gate["terms"]["models"])
    return not mixed and gate_levels == levels and reading.gate(outcomes.get(gate["keep"], [])) == reading.PASSED


def _linked_read(run: dict, plans: list[Planned]) -> Iterator[str]:
    yield f"{run['selector']}: {run['status']}, {_spent(plans)} tokens"
    counts_only = {p.version for p in plans if p.final().standing() == "missing"}
    for plan in plans:
        final = plan.final()
        row = _read(plan.path / "result.json", {})
        costs = ", ".join(f"{role} {_tokens(cost)}" for role, cost in row.get("sessions", {}).items())
        standing = {"owed": "reader owed" if final.writer else "owed",
                    "counted": "counted" if row.get("score") is not None else "unscored",
                    "missing": "missing"}[final.standing()]
        yield f"  {plan.version} {plan.repeat}: {standing}" + (f" ({costs} tokens)" if costs else "")
        if run["status"] == "dropped" or plan.version in counts_only:
            yield "    counts only"
        elif score := row.get("score"):
            yield "    " + json.dumps(score.get("checks", {}), ensure_ascii=False)


def _kept_scores(plans: list[Planned]) -> dict:
    scores = {}
    for plan in plans:
        saved = _read(plan.last() / "score.json") if plan.standing() == "counted" else None
        scores.setdefault(plan.version, []).append(saved)
    return scores if scores and all(all(series) for series in scores.values()) else {}


def review_findings(name: str, selector: str, folder: Path, accepted: Path | None = None) -> str:
    """export a blind finding list or compare again with reader-confirmed findings"""
    root = _path(name)
    data = _load(root)
    run = data["runs"].get(selector, {})
    repair = f"{_COMMAND} read {shlex.quote(name)}"
    if run.get("status") != "complete":
        raise Refusal(f"No complete run for {selector}", repair)
    scorer = _select(selector)[1].scorer
    plans = [plan for plan in _plans(root, data) if plan.run == selector]
    if (run["terms"]["scenario files"].get(str(scorer.relative_to(workfolder.REPOSITORY))) != _digest(scorer)
            or not (scores := _kept_scores(plans)) or _outcomes(plans, run["terms"]["models"])[2]
            or not (findings := runpy.run_path(scorer).get("findings"))):
        raise Refusal(f"No comparable review scores for {selector}", repair)
    try:
        return json.dumps(findings(scores, folder, accepted))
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
        folder = workfolder.REPOSITORY / "evals/scenarios" / run["scenario"]
        if run["status"] == "complete" and (folder / "scenario.toml").is_file():
            scorer = scenario.load(folder).scorer
            hooks = runpy.run_path(scorer)
            summary = hooks.get("summary")
            compare = summary or hooks.get("moved")
            if compare and run["terms"]["scenario files"].get(
                    str(scorer.relative_to(workfolder.REPOSITORY))) != _digest(scorer):
                lines.append(f"{key}: {scorer.name} has changed since this run, so nothing is compared")
            elif compare:
                own = [p for p in plans if p.run == key]
                scores = _kept_scores(own)
                if summary:
                    if scores and not _outcomes(own, run["terms"]["models"])[2]:
                        lines.append(f"{key} ({_spent(own)} tokens), comparison shows brief minus line")
                        lines.extend(f"  {label} {json.dumps(row)}" for label, row in summary(scores).items())
                    else:
                        lines.append(f"{key}: counts only")
                elif scores:
                    lines.append(f"{key} changes in every repeat: {json.dumps(compare(scores))}")
        if run.get("readers"):
            lines.extend(_linked_read(run, [p for p in plans if p.run == key]))
        elif not kind:
            rule = run.get("rule", f"evals/scenarios/{run['scenario']}/rule.md")
            lines.append(f"{key}: See {rule}" if summary else f"{key} has no table reading. See {rule}")
        elif run["status"] == "complete":
            own = [p for p in plans if p.run == key]
            models = run["terms"]["models"]
            outcomes, levels, mixed = _outcomes(own, models)
            result = reading.COUNTS
            if not mixed:
                if kind == "screen":
                    result = reading.screen(next(iter(outcomes.values())))
                elif kind == "gate":
                    result = reading.gate(outcomes[run["keep"]])
                elif _passed_gate(root, data, run, levels):
                    full = run["keep"]
                    result = reading.comparison(outcomes[full], next(v for k, v in outcomes.items() if k != full))
            model = ", ".join([models["agent"], *sorted(levels)])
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
    return "\n".join(lines)
