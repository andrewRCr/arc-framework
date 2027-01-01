import re
import shlex
import tomllib
from contextlib import suppress
from dataclasses import dataclass, field, replace
from pathlib import Path

from . import runner, slipcheck, workfolder
from .refusal import Refusal


@dataclass(frozen=True)
class Version:
    opening: str | list[str]
    state: str
    arc: bool
    text: tuple[str, Path] | None = None
    solo: bool = False
    reader: tuple[str, ...] | None = None
    brief: Path | None = None


@dataclass(frozen=True)
class Scenario:
    folder: Path
    source: tuple[str, ...]
    own_files: tuple[Path, ...]
    cases: tuple[str, ...]
    versions: dict[str, Version]
    trials: int
    limits: runner.Limits
    allowed_stops: tuple[str, ...]
    prepare: Path | None
    scorer: Path
    person: runner.Person | None
    facts: dict[str, slipcheck.Fact]
    key: Path | None
    gate: str | None
    unwritten: tuple[str, ...]  # of the mark and the rule, which a rehearsal may come before
    kind: str | None
    misses: str | None
    documents: dict[str, Path | None]
    people: dict[str, tuple[runner.Person, dict[str, slipcheck.Fact]]] = field(default_factory=dict)
    requests: dict[str, str] = field(default_factory=dict)
    reviews: dict[str, Path] = field(default_factory=dict)
    keys: dict[str, Path] = field(default_factory=dict)

    def for_case(self, case: str | None) -> "Scenario":
        """resolve case inputs before any trial preparation or review"""
        person, facts = self.people.get(case, (self.person, self.facts))
        return replace(self, person=person, facts=facts, key=self.keys.get(case, self.key))


def name_ok(name: str) -> bool:
    return re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", name) is not None


def _field(table: dict, name: str, kind: type):
    if name not in table:
        raise ValueError(f"Missing setting {name} (remaining settings: {', '.join(table)})")
    value = table.pop(name)
    if type(value) is not kind or (kind is str and not value.strip()) or (kind is int and value < 1):
        raise ValueError(f"Invalid setting {name}")
    return value


def _strings(table: dict, name: str) -> tuple[str, ...]:
    values = _field(table, name, list)
    if any(not isinstance(value, str) or not value.strip() for value in values):
        raise ValueError(f"Invalid setting {name}")
    return tuple(values)


def _done(table: dict) -> None:
    if table:
        raise ValueError(f"Unknown setting {next(iter(table))}")


def _person(path: Path) -> tuple[runner.Person, dict[str, slipcheck.Fact]]:
    data = tomllib.loads(path.read_text())
    facts = {}
    for name, item in _field(data, "facts", dict).items():
        if not isinstance(item, dict):
            raise ValueError(f"{path.name}: Invalid fact {name}")
        facts[name] = slipcheck.Fact(_field(item, "text", str), _field(item, "trigger", str))
        _done(item)
    person = runner.Person(_field(data, "persona", str), _field(data, "goal", str),
                           tuple(f"{fact.text} Say it when: {fact.trigger}" for fact in facts.values()),
                           _strings(data, "rules"), _field(data, "turn_limit", int))
    _done(data)
    return person, facts


def load(folder: Path) -> Scenario:
    """read one scenario and its files without a registry"""
    folder = folder.absolute()
    path = folder / "scenario.toml"
    repository = workfolder.REPOSITORY
    local = repository if folder.is_relative_to(repository) else folder

    def relative(name: str) -> Path:
        entry = repository / name
        if Path(name).is_absolute() or not entry.resolve().is_relative_to(repository):
            raise ValueError(f"Expected a repository-relative path for {name}")
        return entry

    try:
        settings = tomllib.loads(path.read_text())

        def file(name: str, default: str, optional: bool = False) -> Path | None:
            specified = name in settings
            entry = relative(_field(settings, name, str)) if specified else folder / default
            if not entry.is_file():
                if optional and not specified:
                    return None
                raise ValueError(f"Missing {name} file {entry}")
            if not entry.resolve().is_relative_to(repository if specified else local):
                raise ValueError(f"{name} file is outside its repository: {entry}")
            return entry

        review = _field(settings, "review", str) if "review" in settings else None
        script = None if review else file("prepare", "prepare.py")
        scorer = file("scorer", "scorer.py")
        key_pattern = _field(settings, "key", str) if "{case}" in settings.get("key", "") else None
        key = None if key_pattern else file("key", "key.toml", True)
        fixed = {name: file(name, f"{name}.md", True) for name in ("mark", "rule")}
        own = {folder, script, scorer, key, *fixed.values(),
               *map(relative, _strings(settings, "own_files"))}
        harness = repository / "evals/harness"
        if harness.is_dir():
            own.add(harness)
        source = _strings(settings, "source")
        cases = _strings(settings, "cases") if "cases" in settings else ()
        if any(not name_ok(case) for case in cases) or len(set(cases)) != len(cases):
            raise ValueError("Invalid setting cases")

        def case_paths(pattern: str | None, label: str) -> dict[str, Path]:
            if pattern and (not cases or "{case}" not in pattern):
                raise ValueError(f"{label} needs cases and a {{case}} path")
            paths = {}
            for case in cases if pattern else ():
                name = pattern.replace("{case}", case)
                sibling = label != "review" and Path(pattern).parent == Path(".")
                entry = folder / name if sibling else relative(name)
                if not entry.is_file() or not entry.resolve().is_relative_to(local if sibling else repository):
                    raise ValueError(f"Missing {label} file {entry}")
                paths[case] = entry
                own.add(entry)
            return paths

        reviews, keys = case_paths(review, "review"), case_paths(key_pattern, "key")
        for entry in reviews.values():
            # a case can name the script beside it that prepares its repository. a broken one is refused when it runs
            with suppress(ValueError):
                if (case := tomllib.loads(entry.read_text())).keys() == {"prepare"}:
                    own.add(entry.with_name(case["prepare"]))
        people, person, facts = {}, None, {}
        if "{case}" in settings.get("person", ""):
            people = {case: _person(entry) for case, entry in
                      case_paths(_field(settings, "person", str), "person").items()}
        elif entry := file("person", "person.toml", True):
            person, facts = _person(entry)
            own.add(entry)
        requests = _field(settings, "requests", dict) if "requests" in settings else {}
        if requests and (requests.keys() != set(cases) or not all(isinstance(x, str) and x.strip()
                                                                  for x in requests.values())):
            raise ValueError("Expected a request for every case")
        versions = {}
        for name, item in _field(settings, "versions", dict).items():
            if not name_ok(name) or not isinstance(item, dict):
                raise ValueError(f"Invalid version {name}")
            solo = _field(item, "solo", bool) if "solo" in item else False
            brief = None
            if review and "brief" in item:
                brief = relative(_field(item, "brief", str))
                if not brief.is_file():
                    raise ValueError(f"Missing brief script {brief}")
                own.add(brief)
                opening = ""
            elif "opening_file" in item:
                message = relative(_field(item, "opening_file", str))
                own.add(message)
                opening = message.read_text()
            else:
                opening = (_field(item, "opening", str) if isinstance(item.get("opening"), str)
                           else list(_strings(item, "opening")))
            if not brief and (not opening or ((person or people) and not solo
                                             and not isinstance(opening, str))):
                raise ValueError(f"Invalid opening for {name}")
            messages = [opening] if isinstance(opening, str) else opening
            if not requests and any("{request}" in message for message in messages):
                raise ValueError(f"No case request for {name} opening")
            text = None
            for mode in ("cut", "keep"):
                if mode not in item:
                    continue
                listing = relative(_field(item, mode, str))
                if (text or not listing.is_file() or listing.suffix != ".toml"
                        or not listing.is_relative_to(repository / "evals/texts")):
                    raise ValueError(f"Invalid {mode} passage list for {name}")
                text = mode, listing
                own.add(listing)
            reader = _strings(item, "reader") if "reader" in item else None
            if reader is not None and (len(reader) != 2 or (artifact := Path(reader[1])).is_absolute()
                                       or ".." in artifact.parts or not artifact.parts):
                raise ValueError(f"Reader for {name} needs a version and a project-relative file")
            state = _field(item, "state", str) if "state" in item or not review else "review"
            arc = _field(item, "arc", bool) if "arc" in item or not review else False
            versions[name] = Version(opening, state, arc, text, solo, reader, brief)
            _done(item)
        if not versions:
            raise ValueError("Empty setting versions")
        if review and (person or people or len(versions) > 2 or sum(bool(v.brief) for v in versions.values()) != 1
                       or any(v.arc or v.reader or v.text or not isinstance(v.opening, str)
                              or len(v.opening.splitlines()) > 1 for v in versions.values())):
            raise ValueError("A review needs a brief, optionally a one-line opening, and no ARC or person")
        for name, version in versions.items():
            if version.reader and (not (target := versions.get(version.reader[0]))
                                   or target.arc or not target.solo or target.reader or target.text):
                raise ValueError(f"Reader for {name} must name a plain solo version")
        trials = _field(settings, "trials", int)
        limits = runner.Limits(*(_field(settings, field, int) for field in ("seconds", "turn_seconds", "steps")))
        if limits.turn_seconds < 10:
            raise ValueError("turn_seconds must be at least 10")
        allowed = _strings(settings, "allowed_stops")
        possible = [({"stop_token", "max_turns"} if (person or people) and not version.solo
                           else {"single_message" if isinstance(version.opening, str) else "script_exhausted"})
                     for version in versions.values()]
        if set(allowed) - set().union(*possible) or any(not stops.intersection(allowed)
                                                                 for stops in possible):
            raise ValueError("allowed_stops must match possible endings and cover every version")
        gate = _field(settings, "gate", str) if "gate" in settings else None
        kind = _field(settings, "kind", str) if "kind" in settings else None
        misses = _field(settings, "misses", str) if kind == "comparison" else None
        texts = {version.text for version in versions.values()}
        if kind in ("screen", "gate") and (len(versions) != 1 or trials != 3
                or kind == "gate" and (None in texts or next(iter(texts))[0] != "keep")):
            raise ValueError(f"A {kind} needs one version and three trials" + (" with keep" if kind == "gate" else ""))
        if kind == "screen" and any(v.text and v.text[0] == "keep" or v.arc and not v.text
                                    for v in versions.values()):
            raise ValueError("A screen needs a plain version or ARC with a cut, and cannot keep text")
        if kind == "comparison" and (len(versions) != 2 or trials != 10 or not gate or None in texts
                or {mode for mode, _ in texts} != {"cut", "keep"} or len({path for _, path in texts}) != 1
                or len({(repr(v.opening), v.state, v.arc, v.solo) for v in versions.values()}) != 1):
            raise ValueError("A comparison needs a gate and ten trials each of keep and cut on otherwise equal terms")
        if texts - {None} and (project := repository / "evals/project").is_dir():
            own.add(project)
        if kind not in (None, "screen", "gate", "comparison"):
            raise ValueError(f"Unknown kind {kind}")
        _done(settings)
        paths = sorted(path for path in own - {None} if not any(parent in own for parent in path.parents))
        return Scenario(folder, source, tuple(paths), cases, versions, trials, limits, allowed, script, scorer,
                        person, facts, key, gate, tuple(name for name, path in fixed.items() if not path),
                        kind, misses, fixed, people, requests, reviews, keys)
    except (OSError, TypeError, ValueError) as error:
        raise Refusal(f"{path}: {error}", f'"${{EDITOR:-vi}}" {shlex.quote(str(path))}') from error
