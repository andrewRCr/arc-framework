import fcntl
import hashlib
import os
import re
import shutil
import signal
import subprocess
import sys
from contextlib import suppress
from dataclasses import dataclass
from importlib.metadata import distributions
from pathlib import Path

from . import workfolder
from .refusal import Refusal

LOCK = Path(__file__).resolve().parents[1] / "requirements.lock"
INSTALL = "python3 -m evals.harness install"
# Coder Eval loads .env with override=True
RUNNER_ENV = {"TELEMETRY_ENABLED": "false", "PYTHON_DOTENV_DISABLED": "1"}
_MARKER = ".lock-digest"


@dataclass(frozen=True)
class Toolset:
    python: Path
    folder: Path
    program: Path
    proxy: Path
    runner_version: str
    program_version: str
    lock_digest: str


def _name(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _inspect(folder: Path, lock: bytes, digest: str) -> Toolset:
    sites = list(folder.glob("lib/python*/site-packages"))
    if len(sites) != 1:
        raise Refusal("Expected one site-packages folder in the tool environment", INSTALL)
    site = sites[0]
    versions = {}
    for dist in distributions(path=[str(site)]):
        name = _name(dist.metadata.get("Name", ""))
        if not name or name in versions:
            raise Refusal(f"Invalid or duplicate package metadata for {name or dist}", INSTALL)
        versions[name] = dist.version
    pins = set()
    for row in lock.decode().splitlines():
        if not row.strip() or row.startswith("#"):
            continue
        name, version = row.split()[0].split("==")
        name = _name(name)
        pins.add(name)
        if name not in versions:
            raise Refusal(f"Tool environment is missing {name}", INSTALL)
        if versions[name] != version:
            raise Refusal(f"{name} is {versions[name]}, expected {version}", INSTALL)
    if extra := versions.keys() - pins - {"pip"}:
        raise Refusal(f"Tool environment has unexpected package {', '.join(sorted(extra))}", INSTALL)

    python = folder / "bin/python"
    program = site / "claude_agent_sdk/_bundled/claude"
    proxy = site / "coder_eval/egress_proxy.py"
    for path in (python, program):
        if not path.is_file() or not os.access(path, os.X_OK):
            raise Refusal(f"Missing or non-executable file {path}", INSTALL)
    if not proxy.is_file():
        raise Refusal(f"Missing proxy {proxy}", INSTALL)
    # an update of the system can put another Python behind the link, and that one doesn't look in this folder
    found = python.resolve().name
    if found.startswith("python3.") and found != site.parent.name:
        raise Refusal(f"The tools are installed for {site.parent.name}, and {python} is {found} now", INSTALL)
    version_file = program.with_suffix(".version")
    version = version_file.read_text().split()
    if not version:
        raise Refusal(f"Missing coding tool version in {version_file}", INSTALL)
    return Toolset(python, folder, program, proxy, versions["coder-eval"], version[0], digest)


def check() -> Toolset:
    folder = workfolder.root() / "tools/venv"
    try:
        if folder.resolve().is_relative_to(workfolder.REPOSITORY):
            raise Refusal(f"Tool environment {folder} points inside the repository", INSTALL)
        lock = LOCK.read_bytes()
        digest = hashlib.sha256(lock).hexdigest()
        marker = folder / _MARKER
        if not marker.is_file() or marker.read_text() != digest:
            raise Refusal("Tool installation is incomplete or was made with a different lock", INSTALL)
        return _inspect(folder, lock, digest)
    except (OSError, ValueError, KeyError) as error:
        raise Refusal(f"Cannot verify the tool installation: {error}", INSTALL) from error


def _run(guard_fd: int, *argv: str | Path) -> None:
    # the child retains the install lock if its parent is interrupted
    with subprocess.Popen(argv, start_new_session=True, pass_fds=(guard_fd,)) as process:
        try:
            status = process.wait(timeout=300)
        except BaseException:
            with suppress(ProcessLookupError):
                os.killpg(process.pid, signal.SIGKILL)
            raise
        if status:
            raise Refusal(f"{argv[2]} exited with status {status}", INSTALL)


def install() -> None:
    tools = workfolder.sub("tools")
    folder = tools / "venv"
    try:
        with (tools / ".install.lock").open("a") as guard:
            fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
            try:
                check()
                return
            except Refusal:
                pass
            lock = LOCK.read_bytes()
            digest = hashlib.sha256(lock).hexdigest()
            if folder.is_symlink():
                folder.unlink()
            elif folder.exists():
                (folder / _MARKER).unlink(missing_ok=True)
                shutil.rmtree(folder)
            _run(guard.fileno(), sys.executable, "-Im", "venv", folder)
            snapshot = folder / "requirements.lock"
            snapshot.write_bytes(lock)
            _run(guard.fileno(), folder / "bin/python", "-Im", "pip", "--isolated", "--disable-pip-version-check",
                 "install", "--no-input", "--no-cache-dir", "--require-hashes", "--only-binary", ":all:",
                 "-r", snapshot)
            _inspect(folder, lock, digest)
            # publish only once pip and the installed metadata agree with the lock
            pending = folder / f"{_MARKER}.tmp"
            pending.write_text(digest)
            pending.replace(folder / _MARKER)
    except (OSError, ValueError, KeyError, subprocess.TimeoutExpired) as error:
        raise Refusal(f"Cannot install the tool set: {error}", INSTALL) from error
