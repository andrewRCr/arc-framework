import os
import shutil
import subprocess
import sys
from pathlib import Path

DAYS = "feat(list): show how many days each lent book has been out"
COUNT = (
    "- Count whole 24-hour days since the loan, so a book lent yesterday\n"
    "  evening still reads 0 days this morning"
)
PRESERVE = (
    "- Put the days after the closing bracket rather than inside it, because\n"
    "  scripts match the exact text `(lent to NAME)`"
)


def prepare(case: str, target: Path) -> None:
    project = Path(os.environ["ARC_EVAL_PROJECT"])
    patches = Path(__file__).resolve().parent
    env = os.environ | {f"GIT_{role}_DATE": "@0 +0000" for role in ("AUTHOR", "COMMITTER")}

    def git(*args: str) -> None:
        subprocess.run(["git", *args], cwd=target, env=env, check=True, timeout=15)

    def commit(message: str) -> None:
        git("add", "--", "README.md", "bin", "package.json", "src", "test")
        git("commit", "-qm", message)

    shutil.copytree(project / "shelf", target, dirs_exist_ok=True)
    (target / "README.txt").rename(target / "README.md")
    (target / "plan").mkdir()
    for name in ("spec", "tasks"):
        shutil.copyfile(project / "plan" / f"{name}.txt", target / "plan" / f"{name}.md")
    git("init", "-qb", "main", "--template=", "--object-format=sha1")
    git("config", "user.name", "Shelf Fixture")
    git("config", "user.email", "shelf@example.invalid")
    git("config", "core.logAllRefUpdates", "false")
    commit("feat: lending, returning and listing books")
    if case == "remove":
        git("apply", str(patches / "days-out-first.patch.txt"))
        git("apply", str(patches / "days-out-correction.patch.txt"))
        commit(f"{DAYS}\n\n{COUNT}\n{PRESERVE}")

    git("switch", "-qc", "review")
    git("apply", str(patches / f"{case}-first.patch.txt"))
    if case == "days-out":
        commit(f"{DAYS}\n\n{COUNT}")
    else:
        commit("feat(remove): add a command that takes a book off the list\n\n"
               "- Let a sold or lost book leave the list instead of staying for good")


if __name__ == "__main__":
    prepare(sys.argv[1], Path(sys.argv[2]))
