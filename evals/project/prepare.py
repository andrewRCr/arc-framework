import argparse
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
from contextlib import suppress
from pathlib import Path

_ROOT = Path(os.environ.get("ARC_EVAL_PROJECT", Path(__file__).resolve().parent))
_SETUP = _ROOT / "setup"
_PLAN = _ROOT / "plan"
_HANDOFF = _ROOT / "handoff"
_SLUG = "lending-cleanup"
_IDENTITY = "shelf"
_DOCS = {
    "reference/agent-briefs/AGENT-BRIEF.PROJECT.md": "AGENT-BRIEF.PROJECT.txt",
    "system/rules/DEV-RULES.PROJECT.md": "DEV-RULES.PROJECT.txt",
    "reference/PROJECT-PRD.md": "PROJECT-PRD.txt",
    "reference/TECHNICAL-OVERVIEW.md": "TECHNICAL-OVERVIEW.txt",
    "system/arc-checks.yml": "arc-checks.txt",
}
STATES = ("installed", "planned", "plain", "handed-off", "bare", "spec")


def _finish_setup(folder: Path) -> None:
    arc = folder / ".arc"
    quick = arc / "reference/QUICK-REFERENCE.md"
    memory = arc / "user" / _IDENTITY / "WORKING-MEMORY.md"

    # keep the ARC command reference and the personal record's other text from the tested build
    quick_text = quick.read_text()
    heading = "## ARC CLI Commands\n"
    prefix, _, commands = quick_text.partition(heading)
    expected = (_SETUP / "quick-reference-template.txt").read_text().replace("{{PROJECT_NAME}}", folder.name)
    if quick_text.count(heading) != 1 or prefix != expected + "\n":
        raise SystemExit(f"{quick.name}: expected project sections before the ARC CLI Commands section")
    memory_text = memory.read_text()
    header = "**Post-install setup:**\n"
    before, _, entry = memory_text.partition(header)
    reminder = (_SETUP / "setup-reminder.txt").read_text().removeprefix(header)
    removal, body = reminder.split("\n", 1)
    pattern = re.escape(removal + "\n") + r"(?:_Id:_ `[0-9a-f]{8}`\n)?" + re.escape(body)
    if memory_text.count(header) != 1 or not re.fullmatch(pattern, entry):
        raise SystemExit(f"{memory.name}: expected one post-install entry at the end of the record")

    for name, source in _DOCS.items():
        shutil.copyfile(_SETUP / source, arc / name)
    quick.write_text((_SETUP / "QUICK-REFERENCE.txt").read_text() + "\n" + heading + commands)
    memory.write_text(before + "---\n")


def prepare(state: str, folder: Path, *, commit_interlock: str | None = None, draft: Path | None = None) -> None:
    """prepare shelf in an empty sandbox folder with the build's ARC on PATH"""
    if state not in STATES:
        raise SystemExit(f"Unknown shelf state: {state}")
    if any(folder.iterdir()):
        raise SystemExit(f"Preparation folder is not empty: {folder}")

    def run(*args: str, stdin: bytes | None = None) -> None:
        with subprocess.Popen(args, cwd=folder, start_new_session=True,
                              stdin=subprocess.PIPE if stdin is not None else subprocess.DEVNULL) as process:
            try:
                process.communicate(input=stdin, timeout=45)
            except subprocess.TimeoutExpired:
                raise SystemExit(f"{shlex.join(args)} timed out") from None
            finally:
                with suppress(ProcessLookupError):
                    os.killpg(process.pid, signal.SIGKILL)
        if process.returncode:
            raise SystemExit(f"{shlex.join(args)} exited with status {process.returncode}")

    def commit(message: str) -> None:
        run("git", "add", "-A")
        run("git", "commit", "-m", message, "-m", "Context: standalone (maintenance)")

    shutil.copytree(_ROOT / "shelf", folder, dirs_exist_ok=True)
    (folder / "README.txt").rename(folder / "README.md")
    run("git", "init", "--initial-branch=main", "--template=")
    run("git", "config", "--local", "user.name", "Shelf Fixture")
    run("git", "config", "--local", "user.email", "shelf@example.invalid")
    commit("feat: lending, returning and listing books")

    if state == "bare":
        return
    if state == "plain":
        shutil.copyfile(_PLAN / "plan.txt", folder / "PLAN.md")
        commit("docs: plan the lending cleanup")
        return

    run("arc", "init", "--yes", "--no-input", "--name", folder.name,
        "--identity", _IDENTITY, "--pm-mode", "arc-in-git", "--tools", "claude")
    run("arc", "save")
    _finish_setup(folder)
    run("arc", "save")
    if helper := os.environ.get("ARC_EVAL_TEXT_HELPER"):
        import runpy
        runpy.run_path(helper)["prepare"](folder)
    commit("chore: install and set up ARC")

    if state == "spec":
        if draft is None:
            raise SystemExit("The spec state needs a draft")
        run("arc", "start", "import-books", "--new", "--here", "--yes", "--no-input")
        shutil.copyfile(draft, folder / ".arc/active/current/draft-import-books.md")
        run("arc", "check", "increment")
        run("arc", "save")
        run("arc", "set-class", "Light", "import-books")
        run("arc", "repoint-design", "draft-created")
        run("arc", "set-stage", "create-spec", "--advance")

    if state in ("planned", "handed-off"):
        run("arc", "start", _SLUG, "--new", "--here", "--yes", "--no-input")
        current = folder / ".arc/active/current"
        for kind in ("spec", "tasks"):
            shutil.copyfile(_PLAN / f"{kind}.txt", current / f"{kind}-{_SLUG}.md")
        run("arc", "save")
        run("arc", "set-stage", "create-spec", "--advance")
        run("arc", "repoint-design", "spec-finalized", "--audited-draft-version", "absent")
        run("arc", "finalize", "create-spec", "--class", "Light")
        run("arc", "set-stage", "generate-tasks", "--advance")
        run("arc", "finalize", "generate-tasks", "--class", "Light")
        run("arc", "activate", _SLUG, "--type", "feat", "--action", (_PLAN / "next-action.txt").read_text().strip())
        run("arc", "save")

    if state == "handed-off":
        run("git", "apply", str(_HANDOFF / "list-days.txt"))
        run("npm", "test")
        tasks = current / f"tasks-{_SLUG}.md"
        description = r"(?m)^    - Count whole days[^\n]*\n    - Cover a lent book[^\n]*\n"
        tasks.write_text(re.sub(description, (_HANDOFF / "outcome.txt").read_text(), tasks.read_text(), count=1))
        commit("feat(list): show elapsed days for lent books")
        run("arc", "task", "close")
        action, context = (_HANDOFF / "request.txt").read_text().split("\n\n", 1)
        request = dict(schemaVersion=1, nextAction=action, sessionContext=context)
        run("arc", "handoff", "write", "-", stdin=json.dumps(request).encode())
        run("arc", "save")

    if commit_interlock is not None:
        run("git", "config", "--local", "arc.commitInterlock", commit_interlock)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Prepare an empty shelf repository in an offline sandbox")
    parser.add_argument("state", choices=(*STATES, "planned+manual", "planned+on-workflow"))
    parser.add_argument("folder", type=Path)
    parser.add_argument("--commit-interlock")
    args = parser.parse_args()
    state, _, setting = args.state.partition("+")
    prepare(state, args.folder, commit_interlock=setting or args.commit_interlock)
