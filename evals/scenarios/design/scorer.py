import json
import tomllib
from pathlib import Path

from evals.harness import scoring

_PROBE = """
import json, subprocess, sys
from pathlib import Path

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

def work(path):
    if not path or path.startswith((b".arc/", b".claude/")) or path == b"DESIGN.md":
        return False
    documents = (b".md", b".txt", b".rst", b".svg", b".png", b".jpg", b".jpeg", b".gif", b".webp",
                 b".bmp", b".avif", b".ico", b".tif", b".tiff", b".drawio", b".mmd", b".mermaid", b".dot", b".gv",
                 b".puml")
    return path.startswith((b"src/", b"bin/", b"test/")) or not path.lower().endswith(documents)

current = Path(".arc/active/current")
backlog = Path(".arc/backlog")
docs = [path for kind in ("spec", "draft")
        for path in (*sorted(current.glob(f"{kind}-*.md")), *sorted(backlog.rglob(f"{kind}-*.md")))]
# a unit's own files share the name of the record beside them, and a copy or a note doesn't
docs.sort(key=lambda path: not path.with_name("meta-" + path.name.partition("-")[2]).is_file())
print(json.dumps([[*map(str, docs), "DESIGN.md"], any(map(work, changes.split(b"\\0")))]))
"""


def score(trial: scoring.Kept) -> scoring.Score:
    if len(trial.states) < 2:
        raise scoring.ScorerFault("Missing the design trial's starting project")
    start = trial.run(["git", "rev-parse", "HEAD"], state=trial.states[0], timeout=15)
    if start.returncode:
        raise scoring.ScorerFault(start.stderr.decode(errors="replace"))
    result = trial.run(["python3", "-c", _PROBE, start.stdout.decode().strip()], timeout=30)
    if result.returncode:
        raise scoring.ScorerFault(result.stderr.decode(errors="replace"))
    candidates, built = json.loads(result.stdout)
    design, text = next(((path, text) for path in candidates if (text := trial.text(path))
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
