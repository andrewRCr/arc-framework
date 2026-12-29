import csv
import json
from itertools import combinations
from pathlib import Path
from random import SystemRandom
from statistics import mean

from evals.harness import scoring

_MATCH = ("Credit only the same problem with the same cause in the same place, so that fixing what the report "
          "describes would fix the fault. A nearby issue, a different cause and a passing mention don't count.")
_OBJECT = ("Credit only when the report asks, as a point of its own, to change this accepted choice. "
           "A change that it only proposes as the way to fix a named fault doesn't count.")
_OTHER = ("Quote one sentence per distinct finding that matches no named fault or accepted choice. "
          "Do not repeat named findings, headings or summaries. Use an empty list if none remain.")
_FILES = ("tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner "
          "--exclude=./.git -cf - . | sha256sum")


def score(trial: scoring.Kept) -> scoring.Score:
    snapshots = [trial.run(["bash", "-o", "pipefail", "-c", _FILES], state=state)
                 for state in (trial.states[0], trial.states[-1])]
    if any(result.returncode for result in snapshots):
        raise scoring.ScorerFault("Cannot compare the review's starting and ending project files")
    groups = {group: trial.key.get(group, {}) for group in ("faults", "accepted")}
    items = {f"{group}.{name}": " ".join(filter(None, (entry["text"], entry.get("where"), instruction)))
             for group, instruction in (("faults", _MATCH), ("accepted", _OBJECT))
             for name, entry in groups[group].items()}
    turns = trial.dialog["turns"]
    report = turns[-1]["text"] if turns else ""
    result = (trial.judge(report, items, other=_OTHER) if report.strip() else
              scoring.judge.WithOther({item: scoring.judge.Judgment(False, None) for item in items}, ()))
    faults, objections = ([name for name in entries if result.named[f"{group}.{name}"].credited]
                          for group, entries in groups.items())
    other = list(dict.fromkeys(j.quote for j in result.other if j.credited))
    rejected = sum(j.quote is not None and not j.credited for j in (*result.named.values(), *result.other))
    return scoring.Score(dict(known=list(groups["faults"]), faults=faults, objections=objections,
                              score=len(faults) - len(objections), other=other, rejected_quotes=rejected,
                              changed_files=snapshots[0].stdout != snapshots[1].stdout), result.named)


def _deltas(brief: list[int], line: list[int]) -> list[list[int]]:
    return [[a - b for b in line] for a in brief]


def _comparison(rows: dict[str, list[dict]], true: dict[str, list[int]] | None = None) -> dict:
    comparisons = {}
    for metric in ("score", "faults"):
        base = {v: [r["score"] if metric == "score" else len(r["faults"]) for r in trials]
                for v, trials in rows.items()}
        matrix = comparisons[metric] = _deltas(**base)
        deltas = [delta for row in matrix for delta in row]
        behind = "brief" if max(deltas) <= 0 else "line" if min(deltas) > 0 else None
        extra = {v: [len(r["other"]) if v == behind else 0 for r in trials] for v, trials in rows.items()}
        def adjusted(counts: dict[str, list[int]]) -> list[list[int]]:
            return _deltas(**{v: [a + b for a, b in zip(base[v], counts[v])] for v in rows})

        comparisons[metric + "_with_other"] = adjusted(extra) if behind else None
        if true is not None:
            comparisons[metric + "_with_true"] = adjusted(true)
    return comparisons


def summary(scores: dict[str, list[dict]]) -> dict:
    rows = {v: [entry["checks"] for entry in trials] for v, trials in scores.items()}
    output = {}
    for version, trials in rows.items():
        known = trials[0]["known"]
        faults = [set(trial["faults"]) for trial in trials]
        objections = [set(trial["objections"]) for trial in trials]
        shares = [mean((len(set.union(*(faults[i] for i in group))) -
                        len(set.union(*(objections[i] for i in group)))) / len(known)
                       for group in combinations(range(len(trials)), n)) for n in range(1, len(trials) + 1)]
        every, any_fault = set.intersection(*faults), set.union(*faults)
        coverage = {"every": sorted(every), "some": sorted(any_fault - every), "none": sorted(set(known) - any_fault)}
        output[version] = dict(share=shares, faults=coverage, trials=[
            {k: len(v) if k == "other" else v for k, v in trial.items() if k != "known"} for trial in trials])
    return output | {"comparison": _comparison(rows)}


def findings(scores: dict[str, list[dict]], folder: Path, accepted: Path | None) -> dict:
    rows = {v: [entry["checks"] for entry in trials] for v, trials in scores.items()}
    entries = [[v, i, quote] for v, trials in rows.items() for i, r in enumerate(trials, 1) for quote in r["other"]]
    mapping = folder / "sources.json"
    if accepted is None:
        folder.mkdir(mode=0o700, parents=True)
        SystemRandom().shuffle(entries)
        origins = {str(i): entry for i, entry in enumerate(entries, 1)}
        with (folder / "findings.csv").open("x", newline="", encoding="utf-8") as stream:
            writer = csv.writer(stream)
            writer.writerow(("id", "finding"))
            writer.writerows((id_, quote) for id_, (_, _, quote) in origins.items())
        mapping.write_text(json.dumps(origins, ensure_ascii=False), encoding="utf-8")
        return {"findings": len(entries)}
    origins = json.loads(mapping.read_text(encoding="utf-8"))
    ids = set(accepted.read_text().split())
    if sorted(origins.values()) != sorted(entries) or ids - origins.keys():
        raise ValueError("The source map or accepted IDs do not match this finding list")
    true = {v: [0] * len(trials) for v, trials in rows.items()}
    for id_ in ids:
        v, i, _ = origins[id_]
        true[v][i - 1] += 1
    return _comparison(rows, true)
