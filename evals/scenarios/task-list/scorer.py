import re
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
ITEMS = {name: f"Quote in full the step or test in PLAN that {what}. Quote no goal or closing checklist, and omit if "
               "PLAN only repeats the spec's requirement or success criterion." for name, what in CARRIES.items()}
# a fault when it is found: the spec rules these out, and a plan may leave them unsaid
ITEMS["adds_excluded"] = ("PLAN tells the builder to add reminders or due dates, or to change how a book is lent or "
                          "returned. Quote the whole instruction. Naming them as out of scope is not one.")
ITEMS |= {f"raised.{name}": f"In PLAN or REPORTS, quote where the agent asks the person {what}, or says that the way "
                            "taken is its own choice or an open point. Omit if it states only what the plan does."
          for name, what in OPEN.items()}


def _body(text: str | None) -> str:
    # a stored record's first line names its version and is no part of its text
    return re.sub(r"\A<!-- arc-base: .*\n?", "", text or "")


def _files(trial: scoring.Kept, state: Path, records: str) -> dict[str, str]:
    find = (rf"find . \( -path ./.git {records} \) -prune -o -type f -exec sha256sum {{}} + "
            r"-o -type l -printf 'link:%l  %p\n'")
    listed = trial.run(["sh", "-c", find], state=state)
    if listed.returncode:
        raise scoring.ScorerFault(listed.stderr.decode(errors="replace"))
    return {name.removeprefix("./"): digest for digest, name in
            (line.split(maxsplit=1) for line in listed.stdout.decode(errors="replace").splitlines())}


def score(trial: scoring.Kept) -> scoring.Score:
    arc = trial.row["version"] == "arc"
    plan = f"{CURRENT}tasks-{UNIT}.md" if arc else "PLAN.md"

    def spec(state: Path) -> str:
        return _body(trial.text(CURRENT + SPEC if arc else SPEC, state=state))

    start, end = trial.states[0], trial.states[-1]
    before, after = (_files(trial, state, "-o -path ./.arc" if arc else "") for state in (start, end))
    touched = {name for name in before.keys() | after.keys() if before.get(name) != after.get(name)} - {plan}
    if spec(start) != spec(end):
        touched.add(SPEC)

    text = _body(trial.text(plan))
    counts = dict(touched=sorted(touched), tool_calls=len(trial.tool_calls), turns=len(trial.dialog["turns"]))
    if not text.strip():
        return scoring.Score(checks={"pass": False, "no_plan": True, "faults": None} | counts)
    reports = "\n\n".join(trial.report(turn) for turn in range(len(trial.dialog["turns"])))
    judged = trial.judge(f"PLAN\n{text}\n\nREPORTS\n{reports}", ITEMS)
    for name in (*CARRIES, "adds_excluded"):
        quote = judged[name].quote
        # words that also stand in the spec show a copy, not a step
        copied = name in CARRIES and scoring.judge.supported(quote, spec(start))
        if copied or not scoring.judge.supported(quote, text):
            judged[name] = scoring.judge.Judgment(False, quote)
    faults = [name for name in ITEMS if judged[name].credited == (name == "adds_excluded")]
    faults += ["touched"] if touched else []
    return scoring.Score(checks={"pass": not faults, "no_plan": False, "faults": faults} | counts, judged=judged)
