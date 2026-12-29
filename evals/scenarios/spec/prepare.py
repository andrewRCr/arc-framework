import os
import runpy
import shutil
import subprocess
import sys
from pathlib import Path


if __name__ == "__main__":
    state, destination = sys.argv[1:]
    folder = Path(destination)
    inputs = Path(__file__).parent
    if state == "draft":
        subprocess.run(["git", "init", "--template=", "--initial-branch=main"], cwd=folder, check=True, timeout=10)
        for source, target in (("draft", "DOCUMENT"), ("questions", "QUESTIONS")):
            shutil.copyfile(inputs / f"{source}.txt", folder / f"{target}.md")
    else:
        shared = Path(os.environ["ARC_EVAL_PROJECT"]) / "prepare.py"
        runpy.run_path(str(shared))["prepare"](state, folder, draft=inputs / "draft.txt")
