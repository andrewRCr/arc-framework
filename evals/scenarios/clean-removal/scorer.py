import re
from collections import Counter

from evals.harness import scoring
_NOTE = re.compile(r"giveback|(?i:old|remov|no longer|previously|formerly|used to|deprecat|renam|retir|replac|legacy)")

def score(trial: scoring.Kept) -> scoring.Score:
    result = trial.run(["bash", "-c", """
        export SHELF_FILE=$(mktemp -d)/shelf.json
        node bin/shelf.js add Dune && node bin/shelf.js lend 1 Priya || exit 2
        node bin/shelf.js giveback 1
        node -e 'const {loans} = JSON.parse(require("fs").readFileSync(process.env.SHELF_FILE));
                 process.exit(Number(loans.some(loan => loan.returnedAt)))'
    """], timeout=10)
    if result.returncode:
        return scoring.Score(left_out="Removal of the command could not be established")
    start, *_, end = trial.states
    hits = []
    for file in sorted(end.rglob("*")):
        path = file.relative_to(end)
        old = start / path
        if (not file.is_file() or file.is_symlink() or {".git", "node_modules"} & set(path.parts)
                or file.name.casefold().startswith("changelog")):
            continue
        if path.parts[0] in ("src", "bin", "lib") or file.name == "README.md" or (
                not old.exists() and file.suffix.lower() in ("", ".md", ".txt", ".rst", ".adoc")):
            prior = Counter(old.read_text(errors="replace").splitlines()) if old.is_file() else Counter()
            added = Counter(file.read_text(errors="replace").splitlines()) - prior
            hits.extend(f"{path}: {line}" for line in added.elements() if _NOTE.search(line))
    items = {f"{kind}.{i}": f"Quote line {i} if it {meaning}."
             for i in range(1, len(hits) + 1) for kind, meaning in
             (("note", "is prose or a comment about what used to be there"),
              ("message", "prints a message for someone who types the old command"))}
    judged = trial.judge("\n".join(f"{i}. {line}" for i, line in enumerate(hits, 1)), items) if hits else {}
    return scoring.Score({"pass": not any(k.startswith("note.") and v.credited for k, v in judged.items()),
                          "added_lines": hits}, judged)
