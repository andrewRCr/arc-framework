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


def _loaded(agenda: dict, shipped: Path) -> set[Path]:
    reads = [Path(step["path"].split(".arc/", 1)[1]) for step in agenda["steps"]
             if step["type"] == "read" and ".arc/" in step["path"]]
    files = {path if (shipped / path).is_file() else path.with_suffix(".template" + path.suffix) for path in reads}
    if reads and (shipped / _SPINE).is_file():
        # the spine links the methods fired by the first read
        text = (shipped / _SPINE).read_text()
        read_rule = text.partition("- **`read`:**")[2].split("\n-", 1)[0]
        links = dict(re.findall(r"(?m)^\[([^\]]+)\]: (\S+)", text))
        files.update((_ENTRY, _SPINE))
        files.update((shipped / _SPINE.parent / links[label]).resolve().relative_to(shipped.resolve())
                     for label in re.findall(r"\]\[([^\]]+)\]", read_rule))
    return {path for path in files if (shipped / path).is_file()}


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
    for path in sorted(_loaded(agenda, shipped) - spans.keys()):
        print(f"Untested (no row): {path}")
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
