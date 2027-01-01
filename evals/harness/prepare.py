import fcntl
import hashlib
import json
import os
import re
import shlex
import shutil
import stat
import subprocess
import sys
import tempfile
from collections.abc import Iterable
from pathlib import Path

from . import sandbox, workfolder
from .arcbuild import Build
from .refusal import Refusal

PROJECT = workfolder.REPOSITORY / "evals/project"
_ARC = sandbox.HOME / ".local/lib/arc"
_INPUTS = Path("/run/evals/inputs")
_SHARED = _INPUTS.with_name("project")
_TRIAL = sandbox.HOME / "shelf"


def _key(commit: str, script: Path, state: str, files: list[Path]) -> str:
    digest = hashlib.sha256()

    def add(value: object) -> None:
        digest.update(os.fsencode(str(value)) + b"\0")

    for value in (commit, script, state, *files):
        add(value)
    for source in sorted({PROJECT, script, *files}):
        entries = [source, *sorted(source.rglob("*"))] if source.is_dir() else [source]
        for path in entries:
            if "__pycache__" in path.relative_to(source).parts:
                continue
            mode = path.lstat().st_mode
            add(path)
            add(mode)
            if stat.S_ISLNK(mode):
                add(path.readlink())
            elif stat.S_ISREG(mode):
                with path.open("rb") as stream:
                    add(hashlib.file_digest(stream, "sha256").hexdigest())
            elif not stat.S_ISDIR(mode):
                raise ValueError(f"Preparation input is neither a file nor a directory: {path}")
    return digest.hexdigest()


def prepared(build: Build | None, script: Path, state: str, own_files: Iterable[Path],
             *, text: tuple[str, Path] | None = None) -> Path:
    """cache a scenario's repository by build, state and inputs

    the script starts as <python> <script> <state> <folder> with folder as its cwd.
    folder is empty at the trial's path, and HOME starts fresh. ARC is on PATH if a build is supplied.
    own_files are read-only and keep their relative layout with the script.
    ARC_EVAL_PROJECT points to the read-only shared project and its preparing script.
    """
    script = script.resolve()
    inputs = {Path(path).resolve() for path in own_files}
    helper = Path(__file__).with_name("passages.py")
    if text:
        inputs.update((helper, text[1].resolve()))
    files = sorted(inputs)
    repair = f'"${{EDITOR:-vi}}" {shlex.quote(str(script))}'
    if build:
        cli = build.install / "node_modules/.bin/arc"
        if not cli.is_file() or not os.access(cli, os.X_OK):
            raise Refusal(f"Build {build.commit} has no executable ARC at {cli}",
                          f"python3 -m evals.harness build {shlex.quote(build.commit)}")
    commit = build.commit if build else ""
    base = Path(os.path.commonpath([script.parent, *files]))
    script_path = _INPUTS / script.relative_to(base)
    cache = workfolder.sub("prepared")
    try:
        key_state = repr((state, text)) if text else state
        key = _key(commit, script, key_state, files)
        entry = cache / key
        repository = entry / _TRIAL.name
        complete = entry / ".complete"
        with (cache / f"{key}.lock").open("a") as guard:
            fcntl.flock(guard, fcntl.LOCK_EX)
            if complete.is_file() and (repository / ".git/HEAD").is_file():
                return repository
            if entry.exists():
                shutil.rmtree(entry)
            repository.mkdir(parents=True)
            binds = [(PROJECT, _SHARED, False), (repository, _TRIAL, True)]
            if build:
                binds.append((build.install, _ARC, False))
            binds += [(path, _INPUTS / path.relative_to(base), False) for path in {script, *files}]
            env = {"ARC_EVAL_PROJECT": str(_SHARED), "PYTHONDONTWRITEBYTECODE": "1"}
            if text:
                record = entry / "text.json"
                record.touch()
                target = _INPUTS.with_name(record.name)
                binds.append((record, target, True))
                env.update(ARC_EVAL_TEXT_HELPER=str(_INPUTS / helper.relative_to(base)),
                           ARC_EVAL_TEXT=json.dumps([str(_INPUTS / text[1].resolve().relative_to(base)),
                                                     str(target), text[0]]),
                           GIT_AUTHOR_DATE="@946684800 +0000", GIT_COMMITTER_DATE="@946684800 +0000")
            with sandbox.offline([sys.executable, script_path, state, _TRIAL], binds=binds, cwd=_TRIAL,
                                 env=env, timeout=120) as process:
                out, err = process.communicate(timeout=125)
                if process.returncode:
                    output = (out + err).decode(errors="replace").rstrip()
                    with_build = f" with build {commit}" if build else ""
                    raise Refusal(f"{script.name} failed for {state!r}{with_build} "
                                  f"(exit {process.returncode}).\n{output}", repair)
            if not (repository / ".git/HEAD").is_file():
                raise Refusal(f"{script.name} did not leave a Git repository for {state!r}", repair)
            if text and not record.stat().st_size:
                raise ValueError("The preparation script did not apply the passage list")
            if _key(commit, script, key_state, files) != key:
                raise Refusal(f"Preparation inputs changed while {script.name} ran", repair)
            complete.touch()
            return repository
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        raise Refusal(f"Cannot prepare {state!r} with {script.name}: {error}", repair) from error


def copy_for_attempt(prepared: Path, folder: Path) -> None:
    """copy a prepared repository into a new or empty attempt folder"""
    folder.mkdir(exist_ok=True)
    if any(folder.iterdir()):
        raise FileExistsError(f"Attempt folder is not empty: {folder}")
    subprocess.run(["cp", "-aT", "--", prepared, folder], check=True, timeout=60)


def artifact(attempt: Path, filename: str) -> Path | None:
    """find a regular writer output with text in it, without following links out of the kept project"""
    projects = attempt / "project"
    if not projects.is_dir() or projects.is_symlink():
        return None
    [project] = projects.iterdir()
    path = project / filename
    if path.resolve() != path or not path.is_file():
        return None
    # a stored record's first line names its version, so a file with nothing else holds no document
    text = re.sub(r"\A<!-- arc-base: .*", "", path.read_text(encoding="utf-8", errors="replace"))
    return path if text.strip() else None


def reader(folder: Path, document: Path, template: Path) -> Path:
    """keep a fresh reader's repository beside its attempts"""
    target = folder / template.name
    if not target.exists():
        folder.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            pending = Path(tmp)
            with sandbox.offline(["git", "init", "--template=", "--initial-branch=main"],
                                 binds=[(pending, _TRIAL, True)], cwd=_TRIAL, timeout=10) as process:
                out, err = process.communicate(timeout=12)
                if process.returncode:
                    raise ValueError((out + err).decode(errors="replace"))
            shutil.copyfile(document, pending / "DOCUMENT.md")
            shutil.copyfile(template / "QUESTIONS.md", pending / "QUESTIONS.md")
            pending.rename(target)
    return target
