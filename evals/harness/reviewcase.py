import hashlib
import os
import re
import shlex
import subprocess
import tempfile
import tomllib
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

from . import prepare, workfolder
from .refusal import Refusal

_ENV = dict(PATH=os.environ.get("PATH", os.defpath), GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
            GIT_NO_REPLACE_OBJECTS="1", GIT_NO_LAZY_FETCH="1", GIT_TERMINAL_PROMPT="0", GIT_OPTIONAL_LOCKS="0")


@dataclass(frozen=True)
class Case:
    file: Path
    commit: str
    base: str | None
    documents: dict
    pointers: dict[str, str]
    project: Path | None = None

    @property
    def target(self) -> str:
        if self.base:
            return f"the complete change from {self.base} to {self.commit}"
        return "the specification at plan/spec.md and its draft at plan/draft.md"


def _hex(value: str, lengths: tuple[int, ...]) -> str:
    if not isinstance(value, str) or len(value) not in lengths or not re.fullmatch("[a-f0-9]+", value):
        raise ValueError(f"Expected a full object ID or digest, found {value!r}")
    return value


def _path(value: str) -> bool:
    return bool(value and re.fullmatch(r"[\w./-]+", value) and not Path(value).is_absolute()
                and ".." not in value.split("/") and value != ".")


def load(path: Path, *, own_files: Iterable[Path] = ()) -> Case:
    """load immutable review coordinates from a case file"""
    try:
        data = tomllib.loads(path.read_text())
        if data.keys() == {"prepare"}:
            name = data["prepare"]
            if not re.fullmatch(r"[\w-]+\.py", name) or not (script := path.with_name(name)).is_file():
                raise ValueError("Expected a Python preparation script beside the case")
            project = prepare.prepared(None, script, path.stem, (*own_files, path.parent))
            base, head = _git(project, "rev-parse", "main", "HEAD").decode().splitlines()
            return Case(path, head, base, {}, {}, project)
        if data.keys() == {"base", "head"}:
            return Case(path, _hex(data["head"], (40, 64)), _hex(data["base"], (40, 64)), {}, {})
        commit = _hex(data.pop("commit"), (40, 64))
        pointers = data.pop("pointers", {})
        if (data.keys() != {"spec", "draft"} or len(pointers) > 8
                or any(not _path(p) or not isinstance(v, str) or len(v.splitlines()) != 1
                       for p, v in pointers.items())):
            raise ValueError("Invalid plan documents or pointers")
        for doc in data.values():
            if doc.keys() == {"commit", "path"} and _path(doc["path"]):
                _hex(doc["commit"], (40, 64))
            elif (doc.keys() == {"uid", "name", "sha256"}
                  and all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", doc[k]) for k in ("uid", "name"))):
                _hex(doc["sha256"], (64,))
            else:
                raise ValueError("Expected a saved document or a commit and path")
        return Case(path, commit, None, data, pointers)
    except (OSError, KeyError, AttributeError, TypeError, ValueError, subprocess.SubprocessError) as error:
        raise Refusal(f"Invalid review case {path}: {error}", f'${{EDITOR:-vi}} {shlex.quote(str(path))}') from error


def _git(repo: Path, *args: str, **io) -> bytes:
    io.setdefault("stdout", subprocess.PIPE)
    return subprocess.run(["git", "-c", "core.logAllRefUpdates=false", *args], cwd=repo,
                          env=_ENV, stderr=subprocess.PIPE, timeout=60, check=True, **io).stdout


def blob(repo: Path, commit: str, path: str) -> bytes:
    """read a named blob at a fixed commit without fetching it"""
    try:
        return _git(repo, "cat-file", "blob", f"{commit}:{path}")
    except subprocess.CalledProcessError as error:
        raise Refusal(f"Missing {path} at {commit}", f"git fetch --no-tags origin {commit}") from error


def _commit(repo: Path, oid: str) -> None:
    try:
        if _git(repo, "cat-file", "-t", oid) == b"commit\n":
            return
    except subprocess.CalledProcessError:
        pass
    raise Refusal(f"Missing case commit {oid}", f"git fetch --no-tags origin {oid}")


def _document(repo: Path, kind: str, doc: dict) -> bytes:
    if "commit" in doc:
        _commit(repo, doc["commit"])
        return blob(repo, doc["commit"], doc["path"])
    uid = doc["uid"]
    path = f"{kind}-{doc['name']}.md"
    names = [f"{prefix}work/{uid}" for prefix in ("", "history/")]
    for ref in [f"refs/{owner}/{name}" for owner in ("arc", "evals") for name in names]:
        try:
            commits = _git(repo, "--literal-pathspecs", "log", "--full-history", "--format=%H", ref, "--", path)
        except subprocess.CalledProcessError:
            continue
        for commit in commits.decode().splitlines():
            try:
                text = blob(repo, commit, path)
            except Refusal:
                continue
            if hashlib.sha256(text).hexdigest() == doc["sha256"]:
                return text
    # a fetch into refs/arc would change the records that ARC itself works from, also by a clone's own fetch rules
    raise Refusal(f"Saved version of {path} for {uid} with SHA-256 {doc['sha256']} is unavailable",
                  " || ".join(f"git fetch --no-tags --no-filter --refmap= origin refs/arc/{name}:refs/evals/{name}"
                              for name in names))


def prepared(case: Case) -> Path:
    """cache a repository with only the selected history and documents"""
    if case.project is not None:
        return case.project
    source = workfolder.REPOSITORY
    roots = [case.commit, *([case.base] if case.base else [])]
    for oid in roots:
        _commit(source, oid)
    documents = {kind: _document(source, kind, doc) for kind, doc in case.documents.items()}
    cache = workfolder.sub("prepared")
    key = hashlib.sha256(repr((source, case)).encode()).hexdigest()
    project = cache / f"review-{key}/project"
    if project.is_dir():
        return project
    try:
        if case.base:
            _git(source, "merge-base", "--is-ancestor", case.base, case.commit)
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            pending = Path(tmp) / "project"
            pending.mkdir()
            fmt = _git(source, "rev-parse", "--show-object-format").decode().strip()
            _git(pending, "init", "--template=", f"--object-format={fmt}", "--initial-branch=review")
            with tempfile.TemporaryFile(dir=tmp) as pack:
                _git(source, "pack-objects", "--stdout", "--revs", "--delta-base-offset", "--window=0",
                     input=(case.commit + "\n").encode(), stdout=pack)
                pack.seek(0)
                _git(pending, "index-pack", "--stdin", "--check-self-contained-and-connected", stdin=pack)
            _git(pending, "update-ref", "refs/heads/review", case.commit)
            if case.base:
                _git(pending, "update-ref", "refs/heads/main", case.base)
            _git(pending, "read-tree", "--reset", "-u", case.commit)
            if documents:
                (pending / "plan").mkdir(exist_ok=True)
                if (pending / "plan").is_symlink():
                    raise OSError("The plan directory is a symbolic link")
                for kind, text in documents.items():
                    with (pending / "plan" / f"{kind}.md").open("xb") as stream:
                        stream.write(text)
            try:
                Path(tmp).rename(project.parent)
            except OSError:
                if not project.is_dir():
                    raise
    except (OSError, subprocess.SubprocessError) as error:
        detail = error.stderr.decode(errors="replace").strip() if getattr(error, "stderr", None) else error
        repair = "git fetch --unshallow origin || git fetch --no-tags --no-filter origin " + " ".join(roots)
        raise Refusal(f"Cannot prepare {case.file.name} at {', '.join(roots)}: {detail}", repair) from error
    return project
