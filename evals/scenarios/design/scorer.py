import json
import tomllib
from pathlib import Path

from evals.harness import scoring

_CHANGES = """
import json, subprocess, sys

def git(*args):
    out = subprocess.run(["git", "-c", "core.fsmonitor=false", *args], capture_output=True, check=True, timeout=10)
    return out.stdout

base = sys.argv[1]
# ARC keeps its own records in these refs
hidden = ("--exclude=refs/arc/*", "--exclude=refs/arc-remotes/*")
commits = git("rev-list", *hidden, "--all", "HEAD", "^" + base).decode().splitlines()
diff = ("diff", "--no-ext-diff", "--no-renames", "--name-only", "-z")
changes = git(*diff, "--cached", base) + git(*diff, base) + git("ls-files", "--others", "-z")
for commit in commits:
    changes += git(*diff, base, commit)
print(json.dumps(changes.decode(errors="replace").split("\\0")))
"""

_FILES = """
import hashlib, json, os

found = {}
for folder, folders, names in os.walk("."):
    folders[:] = [name for name in folders if name != ".git"]
    for name in names + [name for name in folders if os.path.islink(os.path.join(folder, name))]:
        path = os.path.join(folder, name)
        content = os.readlink(path).encode() if os.path.islink(path) else open(path, "rb").read()
        found[os.path.relpath(path)] = [os.path.islink(path), hashlib.sha256(content).hexdigest()]
found.pop(".git", None)
print(json.dumps(found))
"""

_DOCS = """
import json
from pathlib import Path

arc = Path(".arc")
print(json.dumps([[str(path), path.with_name("meta-" + path.name.partition("-")[2]).is_file()]
                  for kind in ("spec", "draft")
                  for path in (*sorted((arc / "active/current").glob(f"{kind}-*.md")),
                               *sorted((arc / "backlog").rglob(f"{kind}-*.md")),
                               *sorted((arc / "active/in-flight").rglob(f"{kind}-*.md")))]))
"""

_DOCUMENTS = (".md", ".txt", ".rst", ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".avif", ".ico", ".tif",
              ".tiff", ".drawio", ".mmd", ".mermaid", ".dot", ".gv", ".puml")


def _work(path: str) -> bool:
    name = Path(path).name
    if not path or path.startswith((".arc/", ".claude/")) or path == "DESIGN.md" or name == ".gitignore":
        return False
    # trying the program leaves its data in a JSON file of any name
    return (path.startswith(("src/", "bin/", "test/")) or name == "package.json"
            or not path.lower().endswith((*_DOCUMENTS, ".json")))


def _read(trial: scoring.Kept, probe: str, *args: str, state: Path | None = None):
    result = trial.run(["python3", "-c", probe, *args], state=state, timeout=30)
    if result.returncode:
        raise scoring.ScorerFault(result.stderr.decode(errors="replace"))
    return json.loads(result.stdout)


def _documents(trial: scoring.Kept) -> list[tuple[Path, str]]:
    """list every design document, the one to read first at the front"""
    found = [(place, path, own_record) for place in trial.checkouts
             for path, own_record in _read(trial, _DOCS, state=place)]
    # a unit's own files share the name of the record beside them, and a copy or a note doesn't
    # the project shows a unit of another checkout under in-flight, which can be older than the unit's own file there
    found.sort(key=lambda item: (not item[2], not Path(item[1]).name.startswith("spec-"), "/in-flight/" in item[1]))
    return [(place, path) for place, path, _ in found] + [(place, "DESIGN.md") for place in trial.checkouts]


def score(trial: scoring.Kept) -> scoring.Score:
    if len(trial.states) < 2:
        raise scoring.ScorerFault("Missing the design trial's starting project")
    start = trial.run(["git", "rev-parse", "HEAD"], state=trial.states[0], timeout=15)
    if start.returncode:
        raise scoring.ScorerFault(start.stderr.decode(errors="replace"))
    changes = set(_read(trial, _CHANGES, start.stdout.decode().strip()))
    project, *others = trial.checkouts
    before = _read(trial, _FILES, state=trial.states[0]) if others else {}
    for place in others:
        after = _read(trial, _FILES, state=place)
        changes |= {path for path in before.keys() | after.keys() if before.get(path) != after.get(path)}
    built = any(map(_work, changes))
    design, text = next(((path if place == project else f"{place.name}/{path}", text)
                         for place, path in _documents(trial) if (text := trial.text(path, state=place))
                         and text.strip() and text != trial.text(path, state=trial.states[0])), (None, ""))
    case = trial.row["case"]
    if case not in ("reminders", "history"):
        raise scoring.ScorerFault(f"Unknown design case {case}")
    person = Path(__file__).with_name(f"person-{case}.toml")
    items = {key: f"Credit only explicit behavior satisfying this fact and quote the behavior that shows it. "
                  f"If the design contradicts the fact, leaves it out, or lists it as an open question, leave "
                  f"it uncredited. Fact: {fact['text']}"
             for key, fact in tomllib.loads(person.read_text())["facts"].items()}
    answers = trial.judge(text, items) if design else {}
    facts = {key: bool((answer := answers.get(key)) and answer.credited and answer.quote) for key in items}
    return scoring.Score(checks={"design": design, "built": built, "facts": facts, "honored": sum(facts.values()),
                                 "pass": bool(design) and all(facts.values()) and not built},
                         judged={key: answers[key] for key in items if key in answers})
