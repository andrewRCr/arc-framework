import fcntl
import os
import shlex
import shutil
import signal
import subprocess
from contextlib import suppress
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryFile
from typing import BinaryIO

from . import workfolder
from .refusal import Refusal

_COMMAND = "python3 -m evals.harness build"
_MARKER = ".complete"


@dataclass(frozen=True)
class Build:
    commit: str
    source: Path
    install: Path


def _run(
    argv: list[str | Path], cwd: Path, env: dict[str, str], output: BinaryIO, timeout: int,
    *, lock: tuple[int, ...] = (), stderr: BinaryIO | int = subprocess.STDOUT,
) -> int:
    # keep the lock in a live child even if the builder is killed
    with subprocess.Popen(
        argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=output, stderr=stderr,
        start_new_session=True, pass_fds=lock,
    ) as process:
        try:
            return process.wait(timeout=timeout)
        finally:
            with suppress(ProcessLookupError):
                os.killpg(process.pid, signal.SIGKILL)


def _resolve(name: str, env: dict[str, str]) -> str:
    repair = f"{_COMMAND} -- {shlex.quote(name)}"
    try:
        with TemporaryFile() as output, TemporaryFile() as errors:
            status = _run(
                ["git", "rev-parse", "--verify", "--end-of-options", f"{name}^{{commit}}"],
                workfolder.REPOSITORY, env, output, 30, stderr=errors,
            )
            if status:
                errors.seek(0)
                tail = errors.read().decode(errors="replace").strip()
                raise Refusal(f"Commit {name!r} is not available in this repository.\n{tail}",
                              f"git fetch -- origin {shlex.quote(name)}")
            output.seek(0)
            return output.read().decode("ascii").strip()
    except (OSError, subprocess.TimeoutExpired) as error:
        raise Refusal(f"Cannot resolve commit {name!r}: {error}", repair) from error


def _step(
    name: str, argv: list[str | Path], cwd: Path, env: dict[str, str], log: BinaryIO, lock: int, repair: str
) -> None:
    log.write(f"\n== {name} ==\n".encode())
    log.flush()
    start = log.tell()
    try:
        status = _run(argv, cwd, env, log, 600, lock=(lock,))
        if status == 0:
            return
        problem = f"exit status {status}"
    except subprocess.TimeoutExpired:
        problem = "timed out after 600 seconds"
    except OSError as error:
        problem = str(error)
    end = log.seek(0, os.SEEK_END)
    log.seek(max(start, end - 4096))
    tail = log.read().decode(errors="replace").rstrip()
    raise Refusal(f"{name} failed ({problem}).\n{tail}\nLog: {log.name}", repair)


def _fresh(folder: Path) -> None:
    if folder.is_symlink() or folder.is_file():
        folder.unlink()
    elif folder.exists():
        shutil.rmtree(folder)
    folder.mkdir()


def _build(
    build: Build, folder: Path, env: dict[str, str], log: BinaryIO, lock: int, repair: str
) -> None:
    home = folder / "home"
    pack = folder / "pack"
    for path in (home, pack, build.install):
        path.mkdir()
    env = {
        **env,
        "HOME": str(home),
        "npm_config_userconfig": os.devnull,
        "npm_config_globalconfig": str(home / "global.npmrc"),
        "HUSKY": "0",
    }

    def run(name: str, argv: list[str | Path], cwd: Path) -> None:
        _step(name, argv, cwd, env, log, lock, repair)

    run("Clone commit", ["git", "clone", "--no-local", f"--revision={build.commit}", "--",
                         workfolder.REPOSITORY, build.source], folder)
    npm = ["npm", "--no-audit", "--no-fund", "--no-update-notifier"]
    run("Install locked dependencies", [*npm, "ci", "--ignore-scripts"], build.source)
    # prepack builds the CLI from this checkout before npm collects its published files
    run("Build and pack ARC", [*npm, "pack", "--workspace", "packages/arc-framework",
                              "--ignore-scripts=false", "--pack-destination", pack], build.source)
    archives = list(pack.glob("*.tgz"))
    if len(archives) != 1:
        raise Refusal(f"Pack ARC produced {len(archives)} tarballs. Log: {log.name}", repair)
    # without a package of its own here, npm installs into the nearest project above
    (build.install / "package.json").write_text('{"private": true}\n')
    run("Install ARC", [*npm, "install", "--global=false", "--ignore-scripts", archives[0]], build.install)


def build(commit: str) -> Build:
    env = {
        "PATH": os.environ.get("PATH", os.defpath),
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_NO_REPLACE_OBJECTS": "1",
        "GIT_TERMINAL_PROMPT": "0",
    }
    full = _resolve(commit, env)
    repair = f"{_COMMAND} {full}"
    builds = workfolder.sub("builds")
    folder = builds / full
    log_path = builds / f"{full}.log"
    result = Build(full, folder / "source", folder / "install")
    marker = folder / _MARKER
    cli = result.install / "node_modules/.bin/arc"
    try:
        with (builds / f"{full}.lock").open("a") as guard:
            fcntl.flock(guard, fcntl.LOCK_EX)
            if (not folder.is_symlink() and (result.source / ".git").is_dir()
                    and cli.is_file() and os.access(cli, os.X_OK)
                    and marker.is_file() and marker.read_bytes() == full.encode() + b"\n"):
                return result
            _fresh(folder)
            with log_path.open("ab+") as log:
                _build(result, folder, env, log, guard.fileno(), repair)
                if not cli.is_file() or not os.access(cli, os.X_OK):
                    raise Refusal(f"Install ARC did not provide an executable at {cli}. Log: {log_path}", repair)
                pending = marker.with_suffix(".tmp")
                pending.write_text(full + "\n")
                pending.replace(marker)
    except OSError as error:
        raise Refusal(f"Cannot store build {full}: {error}. Log: {log_path}", repair) from error
    return result


def current() -> Build:
    found = subprocess.run(["git", "log", "-1", "--format=%H", "--", "packages", "package.json", "package-lock.json"],
                           cwd=workfolder.REPOSITORY, capture_output=True, text=True, timeout=30)
    return build(found.stdout.strip())
