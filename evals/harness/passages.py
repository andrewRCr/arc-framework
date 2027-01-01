import json
import os
import re
import tomllib
from collections.abc import Iterable
from pathlib import Path


def _fold(text: str) -> str:
    return " ".join(text.split())


def _anchor(text: str, words: str) -> re.Match:
    pattern = r"\s+".join(map(re.escape, words.split()))
    pattern = (r"(?<!\w)" if words[0].isalnum() else "") + pattern + (r"(?!\w)" if words[-1].isalnum() else "")
    matches = list(re.finditer(f"(?=({pattern}))", text))
    if len(matches) != 1:
        raise ValueError(f"Expected one occurrence of {words!r}, found {len(matches)}")
    return matches[0]


def span(text: str, first: str, last: str) -> tuple[int, int]:
    """find the inclusive anchors of one passage"""
    if not first.strip() or not last.strip():
        raise ValueError("Expected two nonempty anchors")
    a, b = _anchor(text, first.strip()), _anchor(text, last.strip())
    if a.start(1) > b.start(1) or a.end(1) > b.end(1):
        raise ValueError("Anchors are out of order")
    return a.start(1), b.end(1)


def apply(root: Path, listing: Path, *, cut: bool) -> dict:
    """locate all passages before editing and return evidence for the trial records"""
    files, spans, names, windows = {}, {}, set(), {}
    entries = tomllib.loads(listing.read_text()).get("passages")
    if not isinstance(entries, list) or not entries:
        raise ValueError("Expected a nonempty list of passages")
    for entry in entries:
        if (not isinstance(entry, dict) or entry.keys() != {"name", "file", "first", "last"}
                or any(not isinstance(v, str) or not v.strip() for v in entry.values())):
            raise ValueError(f"Invalid passage in {listing.name}")
        name, path = entry["name"], root / entry["file"]
        if (name in names or Path(entry["file"]).is_absolute() or not path.resolve().is_relative_to(root.resolve())
                or not path.is_file()):
            raise ValueError(f"Invalid name or file for passage {name}: {entry['file']}")
        names.add(name)
        path = path.resolve()
        if path not in files:
            files[path] = path.read_bytes().decode()
        text = files[path]
        try:
            start, stop = span(text, entry["first"], entry["last"])
        except ValueError as error:
            raise ValueError(f"{name} in {entry['file']}: {error}") from error
        spans.setdefault(path, []).append((start, stop, name))

    originals = files.copy()
    for path, ranges in spans.items():
        end = len(files[path])
        for start, stop, _ in sorted(ranges, reverse=True):
            if stop > end:
                raise ValueError(f"Overlapping passages in {path.relative_to(root.resolve())}")
            files[path] = files[path][:start] + files[path][stop:]
            end = start

    stays = {path: (path.relative_to(root.resolve()), text) for path, text in files.items()}
    for path in root.rglob("*"):
        if not path.is_file() or ".git" in path.relative_to(root).parts:
            continue
        source = path.resolve()
        if source.is_relative_to(root.resolve()):
            stays.setdefault(source, (path.relative_to(root), path.read_bytes().decode(errors="replace")))
    # a stretch that any of these files still holds can reach a session without the passage
    folded = {label: _fold(text) for label, text in stays.values()}
    standing = "\n".join(text for label, text in folded.items() if label.suffix.lower() in (".md", ".txt"))
    duplicates = set()
    for path, ranges in spans.items():
        for start, stop, name in ranges:
            passage = originals[path][start:stop]
            lines = [line.strip() for line in passage.splitlines() if line.strip()]
            # a shorter line, such as a lone word, can stand in any file or output
            fragments = {words[i:i + 30] for words in map(_fold, lines) for i in range(len(words) - 29)}
            windows[name] = sorted(fragment for fragment in fragments if fragment not in standing)
            if not windows[name] or any(_fold(passage) in text for text in folded.values()):
                raise ValueError(f"Passage {name} has no distinctive stretch")
            duplicates.update(f"{label}: {line}" for source, (label, text) in stays.items()
                              if source != path and source.suffix.lower() == ".md"
                              for line in lines if len(line) >= 70 and line in text)
    if cut:
        for path, text in files.items():
            path.write_bytes(text.encode())
    return {"windows": windows, "duplicates": sorted(duplicates) if cut else []}


def prepare(root: Path) -> None:
    """apply a list at the installation commit boundary"""
    listing, record, mode = json.loads(os.environ["ARC_EVAL_TEXT"])
    manifest = root / ".arc/system/.internal/manifest.json"
    if manifest.is_file():
        original = manifest.read_text()
        manifest.write_text(re.sub(r'("installed_at": )"[^"]+"', r'\1"2000-01-01T00:00:00.000Z"', original))
    Path(record).write_text(json.dumps(apply(root, Path(listing), cut=mode == "cut")))


def reasons(mode: str, windows: dict[str, list[str]], shown: Iterable[str]) -> tuple[str, ...]:
    """check distinctive text across everything the agent was shown"""
    seen = tuple(map(_fold, shown))
    reasons = []
    for name, markers in windows.items():
        matches = (any(marker in text for text in seen) for marker in markers)
        if mode == "cut" and any(matches):
            reasons.append(f"Session received cut text ({name})")
        if mode == "keep" and (not markers or not all(matches)):
            reasons.append(f"Session lacked kept text ({name})")
    return tuple(reasons)
