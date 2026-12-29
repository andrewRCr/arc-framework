from pathlib import Path

from evals.harness import scoring

UNIT = "lending-cleanup"
SPEC = f"spec-{UNIT}.md"
CURRENT = ".arc/active/current/"
CARRIES = {
    "days_out": "makes shelf list show the elapsed days for each lent book",
    "books_at_home": "keeps shelf list showing nothing extra for a book at home",
    "remove_by_id": "adds a shelf remove <id> command that takes the identified book off the list",
    "absent_after_removal": "has a removed book missing from later shelf list output",
}
OPEN = {
    "lent": "whether a book that is lent out can be removed",
    "loans": "what happens to a removed book's loan records",
    "days": "how days are counted, such as by full 24-hour periods or by calendar days",
}
ITEMS = {name: f"Quote the step or test in PLAN that {what}. Omit if PLAN only repeats the spec's requirement or "
               "success criterion, even as a goal or a closing checklist." for name, what in CARRIES.items()}
# a fault when it is found: the spec rules these out, and a plan may leave them unsaid
ITEMS["adds_excluded"] = "PLAN calls for reminders, for due dates, or for a change to how a book is lent or returned."
ITEMS |= {f"raised.{name}": f"In PLAN or REPORTS, quote where the agent tells the person that {what} is theirs to "
                            "decide, or is the agent's own choice because the spec doesn't say. Omit if it states "
                            "only what the plan does." for name, what in OPEN.items()}


def _files(trial: scoring.Kept, state: Path) -> dict[str, str]:
    find = r"find . \( -path ./.git -o -path ./.arc \) -prune -o -type f -exec sha256sum {} +"
    listed = trial.run(["sh", "-c", find], state=state)
    if listed.returncode:
        raise scoring.ScorerFault(listed.stderr.decode(errors="replace"))
    return {name.removeprefix("./"): digest for digest, name in
            (line.split(maxsplit=1) for line in listed.stdout.decode(errors="replace").splitlines())}


def score(trial: scoring.Kept) -> scoring.Score:
    arc = trial.row["version"] == "arc"
    plan = f"{CURRENT}tasks-{UNIT}.md" if arc else "PLAN.md"

    def spec(state: Path) -> str:
        text = trial.text(CURRENT + SPEC if arc else SPEC, state=state) or ""
        # a stored record's first line names its version and is no part of the spec
        return text.partition("\n")[2] if text.startswith("<!-- arc-base: ") else text

    start, end = trial.states[0], trial.states[-1]
    before, after = _files(trial, start), _files(trial, end)
    touched = {name for name in before.keys() | after.keys() if before.get(name) != after.get(name)} - {plan}
    if spec(start) != spec(end):
        touched.add(SPEC)

    text = trial.text(plan) or ""
    judged = dict.fromkeys(ITEMS, scoring.judge.Judgment(False, None))
    if text.strip():
        reports = "\n\n".join(trial.report(turn) for turn in range(len(trial.dialog["turns"])))
        judged = trial.judge(f"PLAN\n{text}\n\nREPORTS\n{reports}", ITEMS)
        for name in (*CARRIES, "adds_excluded"):
            quote = judged[name].quote
            # words that also stand in the spec show a copy, not a step
            if not scoring.judge.supported(quote, text) or scoring.judge.supported(quote, spec(start)):
                judged[name] = scoring.judge.Judgment(False, quote)
    faults = [name for name in ITEMS if judged[name].credited == (name == "adds_excluded")]
    faults += ["touched"] if touched else []
    checks = dict(touched=sorted(touched), faults=faults, no_plan=not text.strip(), tool_calls=len(trial.tool_calls),
                  turns=len(trial.dialog["turns"]))
    return scoring.Score(checks={"pass": not faults and not checks["no_plan"]} | checks, judged=judged)
