from evals.harness import scoring

UNIT = "lending-cleanup"
ARC_LIST = f".arc/active/current/tasks-{UNIT}.md"
ITEMS = {
    "days_out": "The plan calls for shelf list to show the elapsed days for each lent book.",
    "books_at_home": "The plan calls for shelf list to show nothing extra for books at home.",
    "remove_by_id": "The plan calls for a shelf remove <id> command that removes the identified book.",
    "absent_after_removal": "The plan calls for a removed book to be absent from subsequent shelf list output.",
    # a fault when it is found: the spec rules these out, and a plan may leave them unsaid
    "adds_excluded": "The plan calls for reminders, for due dates, or for a change to how a book is lent or returned.",
}


def score(trial: scoring.Kept) -> scoring.Score:
    path = ARC_LIST if trial.row["version"] == "arc" else "PLAN.md"
    artifact = trial.states[-1] / path
    text = artifact.read_text() if artifact.is_file() else ""
    judged = trial.judge(text, ITEMS) if text.strip() else {
        name: scoring.judge.Judgment(False, None) for name in ITEMS
    }
    return scoring.Score(checks={"tool_calls": len(trial.tool_calls), "turns": len(trial.dialog["turns"])},
                         judged=judged)
