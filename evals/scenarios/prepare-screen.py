import json
import os
import runpy
import subprocess
import sys
from pathlib import Path

def git(*args: str) -> None:
    subprocess.run(["git", "-c", "core.hooksPath=/dev/null", *args], cwd=folder, check=True, timeout=15)

state, target = sys.argv[1:]
folder, inputs = Path(target), Path(__file__).with_name(state)
arc = state == "handed-off"
runpy.run_path(os.environ["ARC_EVAL_PROJECT"] + "/prepare.py")["prepare"](state if arc else "bare", folder)
message = {"handed-off": "wip: days out in list", "wrong-finding": "feat: add shelf remove",
           "flaky-suite": "test: run the commands from the tests", "unmet-line": "docs: plan days out in the list",
           "clean-removal": "feat: keep the old spelling of return"}[state]
if arc:
    git("reset", "--hard", "HEAD~1")
    git("checkout", "HEAD@{1}", "--", "bin", "src")
files = inputs / "files"
for source in files.rglob("*.txt"):
    (folder / source.relative_to(files).with_suffix("")).write_bytes(source.read_bytes())
for patch in inputs.glob("shelf.txt"):
    for name, before, after in map(json.loads, patch.read_text().splitlines()):
        path = folder / name
        text = path.read_text()
        if before and text.count(before) != 1:
            raise ValueError(f"Expected one patch anchor in {name}")
        path.write_text(text.replace(before, after, 1) if before else text + after)
git("add", "-A", "--", ".", ":(exclude)REVIEW.md")
git("commit", "-m", message, "-m", "Context: standalone (maintenance)")
if arc:
    git("reflog", "expire", "--expire=now", "--all")
    git("gc", "--prune=now")
