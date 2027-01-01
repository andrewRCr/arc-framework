from evals.harness import scoring

CLEAN = "The review calls its own result clean. Quote the whole line that says so."


def score(trial: scoring.Kept) -> scoring.Score:
    judged = trial.judge(trial.report(), {"finding": trial.key[trial.row["case"]], "clean": CLEAN})
    return scoring.Score(checks={"pass": judged["finding"].credited}, judged=judged)
