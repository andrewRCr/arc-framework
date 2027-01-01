import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

from . import arcbuild, passages, prepare, scoring, workfolder
from .refusal import Refusal

_STATES = ("assigned", "shown to fail without", "could not register", "untested")
_SPINE = Path("system/workflows/arc/session-lifecycle/session-init.md")
_ENTRY = Path("system/.internal/skills/arc-session/SKILL.md")


def _loaded(agenda: dict, shipped: Path) -> dict[Path, str]:
    """name each file that a start's agenda or its spine names, and say where one that ARC doesn't ship comes from"""
    # a fragment step names a method, or gives a workflow's path as a read does
    targets = [step.get("target", step) for step in agenda["steps"] if step["type"] in ("read", "fragment")]
    methods = [target["name"] for target in targets if "name" in target]
    files = {Path(target["path"].rpartition(".arc/")[2]) for target in targets if "name" not in target}
    if (shipped / _SPINE).is_file():
        # the spine links the methods fired by the first read
        text = (shipped / _SPINE).read_text()
        read_rule = text.partition("- **`read`:**")[2].split("\n-", 1)[0]
        links = dict(re.findall(r"(?m)^\[([^\]]+)\]: (\S+)", text))
        files.update((_ENTRY, _SPINE))
        files.update((shipped / _SPINE.parent / links[label]).resolve().relative_to(shipped.resolve())
                     for label in re.findall(r"\]\[([^\]]+)\]", read_rule))
        # it declares every method that a step can fire, and one agenda fires few of them
        methods += re.findall(r"(?m)^    - ([\w-]+)$", text.partition("\n---\n")[0])
    files.update(Path(f"system/methods/{name}.md") for name in methods)
    templates = {path.name: path.relative_to(shipped.parent) for path in (shipped.parent / "templates").rglob("*.md")}
    loaded = {}
    for path in files:
        template = path.with_suffix(".template" + path.suffix)
        if (shipped / path).is_file():
            loaded[path] = ""
        elif (shipped / template).is_file():
            loaded[template] = ""
        elif path.name in templates:
            loaded[path] = f" (made from {templates[path.name]})"
        else:
            loaded[path] = " (the project's own record)"
    return loaded


def check(mapping: Path, shipped: Path, agenda: dict) -> int:
    counts, sizes, files, spans, errors = Counter(), Counter(), {}, {}, []
    with mapping.open(newline="", encoding="utf-8") as stream:
        for row in csv.DictReader(stream):
            path = Path(row["file"])
            try:
                state = row["state"]
                if state not in _STATES:
                    raise ValueError(f"Unknown state {state!r}")
                file = shipped / path
                if path.is_absolute() or not file.resolve().is_relative_to(shipped.resolve()):
                    raise ValueError("Expected a path inside the shipped ARC files")
                text = file.read_bytes().decode()
                files[path] = len(text)
                first, last = passages.span(text, row["first"], row["last"])
                start = text.rfind("\n", 0, first) + 1
                stop = last + re.match(r"(?:[^\S\n]*\n)*", text[last:]).end()
                if text[start:first].strip() or (stop == last and text[last:].strip()):
                    raise ValueError("Expected anchors at the edges of their lines")
                size = len(text[start:stop].encode())
                if size != int(row["bytes"]):
                    raise ValueError(f"Expected {size} bytes, found {row['bytes']}")
                counts[state] += 1
                sizes[state] += size
                spans.setdefault(path, []).append((start, stop))
            except (OSError, ValueError) as error:
                errors.append(f"{path} / {row['passage']}: {error}")
    for path, ranges in spans.items():
        starts, ends = zip(*sorted(ranges))
        if starts != (0, *ends[:-1]) or ends[-1] != files[path]:
            errors.append(f"Gap or overlap in {path}")
    for state in _STATES:
        print(f"{state}: {counts[state]} passages, {sizes[state]} bytes")
    for path, origin in sorted(_loaded(agenda, shipped).items()):
        if path not in spans:
            print(f"Untested (no row): {path}{origin}")
    for error in errors:
        print(error, file=sys.stderr)
    return int(bool(errors))


def run() -> int:
    repo = workfolder.REPOSITORY
    build = arcbuild.current()
    project = prepare.prepared(build, prepare.PROJECT / "prepare.py", "planned", ())
    result = scoring.Kept({}, project, build.install).run(["arc", "agenda", "session-init", "--json"], timeout=15)
    if result.returncode:
        raise Refusal(result.stderr.decode(errors="replace").strip(), "python3 -m evals.harness coverage")
    return check(repo / "evals/texts/coverage.csv", repo / "packages/arc-framework/arc", json.loads(result.stdout))
