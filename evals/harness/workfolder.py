import os
from pathlib import Path

from .refusal import Refusal

REPOSITORY = Path(__file__).resolve().parents[2]
_REPAIR = 'ARC_EVALS_HOME="$HOME/.local/state/arc-evals" python3 -m evals.harness install'


def _outside_repository(path: Path) -> Path:
    try:
        resolved = path.expanduser().resolve()
    except (OSError, RuntimeError) as error:
        raise Refusal(f"Cannot resolve work folder {path}: {error}", _REPAIR) from error
    if resolved.is_relative_to(REPOSITORY):
        raise Refusal(f"Work folder {resolved} is inside the repository", _REPAIR)
    return resolved


def root() -> Path:
    state = os.environ.get("XDG_STATE_HOME") or "~/.local/state"
    return _outside_repository(Path(os.environ.get("ARC_EVALS_HOME") or Path(state) / "arc-evals"))


def sub(name: str) -> Path:
    folder = _outside_repository(root() / name)
    try:
        folder.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise Refusal(f"Cannot create work folder {folder}: {error}", _REPAIR) from error
    return folder
