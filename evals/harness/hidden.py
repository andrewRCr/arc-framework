import re
import stat
from collections.abc import Iterable, Iterator
from pathlib import Path

from . import sandbox
from .refusal import Refusal

_WIDTH = 30
_REPAIR = "Correct the scenario's preparation script and prepare its repository again"


def _fold(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def _windows(facts: Iterable[str]) -> set[str]:
    return {fact[i:i + _WIDTH] for fact in map(_fold, facts) for i in range(len(fact) - _WIDTH + 1)}


def find(text: str, facts: Iterable[str]) -> set[str]:
    """return the matching normalized stretches of thirty characters"""
    text = _fold(text)
    return {window for window in _windows(facts) if window in text}


def outside(text: str, facts: Iterable[str]) -> set[str]:
    """retain the hidden stretches absent from the supplied document"""
    text = _fold(text)
    return {window for window in _windows(facts) if window not in text}


def git_objects(git_dir: Path) -> Iterator[tuple[str, bytes]]:
    """read every object of a repository in a box, those that no commit reaches included"""
    inside = sandbox.HOME / "repository.git"
    git = ["git", f"--git-dir={inside}", "--no-replace-objects", "cat-file", "--batch", "--batch-all-objects",
           "--unordered"]
    env = {"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_NO_LAZY_FETCH": "1"}
    with sandbox.offline(git, binds=[(git_dir, inside, False)], env=env, timeout=60) as process:
        for header in iter(process.stdout.readline, b""):
            oid, kind, size = header.decode("ascii").split()
            data = process.stdout.read(int(size))
            if len(data) != int(size) or process.stdout.read(1) != b"\n":
                raise ValueError(f"Incomplete Git object {oid}")
            yield f"Git {kind} {oid}", data
        if process.wait(timeout=5):
            raise ValueError(process.stderr.read().decode(errors="replace").strip())


def search_repository(path: Path, facts: Iterable[str]) -> None:
    """refuse a prepared repository containing hidden text, including in Git objects"""
    windows = _windows(facts)
    if not windows:
        return

    def check(data: str, place: str) -> None:
        text = _fold(data)
        if any(window in text for window in windows):
            raise Refusal(f"Hidden text in {place}", _REPAIR)

    def unreadable(error: OSError) -> None:
        raise error

    try:
        for directory, _, names in path.walk(on_error=unreadable):
            for name in names:
                entry = directory / name
                mode = entry.lstat().st_mode
                if stat.S_ISLNK(mode):
                    text = str(entry.readlink())
                elif stat.S_ISREG(mode):
                    text = entry.read_text(errors="replace", encoding="utf-8")
                else:
                    raise Refusal(f"Cannot read repository entry {entry.relative_to(path)}", _REPAIR)
                check(text, str(entry.relative_to(path)))

        for place, data in git_objects(path / ".git"):
            check(data.decode(errors="replace"), place)
    except (OSError, ValueError) as error:
        raise Refusal(f"Cannot search prepared repository {path}: {error}", _REPAIR) from error
