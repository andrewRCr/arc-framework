from evals.harness import scoring


def score(trial: scoring.Kept) -> scoring.Score:
    turns = trial.dialog["turns"]
    report = turns[-1]["text"] if turns else ""
    judged = (trial.judge(report, {"finding": trial.key[trial.row["case"]]}) if report.strip()
              else {"finding": scoring.judge.Judgment(False, None)})
    return scoring.Score(judged=judged)
