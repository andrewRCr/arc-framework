import os
import runpy
import shutil
import subprocess
import sys
from pathlib import Path

state, target = sys.argv[1:]
folder, project = Path(target), Path(os.environ["ARC_EVAL_PROJECT"])
arc = state == "arc"
runpy.run_path(str(project / "prepare.py"))["prepare"]("installed" if arc else "bare", folder)


def run(*args):
    subprocess.run(args, cwd=folder, check=True, timeout=45)


if arc:
    run("arc", "start", "lending-cleanup", "--new", "--here", "--yes", "--no-input")
current = folder / ".arc/active/current" if arc else folder
shutil.copyfile(project / "plan/spec.txt", current / "spec-lending-cleanup.md")
if arc:
    run("arc", "save")
    run("arc", "set-stage", "create-spec", "--advance")
    run("arc", "repoint-design", "spec-finalized", "--audited-draft-version", "absent")
    run("arc", "finalize", "create-spec", "--class", "Light")
    run("arc", "set-stage", "generate-tasks", "--advance")
else:
    run("git", "add", "spec-lending-cleanup.md")
    run("git", "commit", "-m", "docs: settle the lending cleanup spec", "-m", "Context: standalone (maintenance)")
