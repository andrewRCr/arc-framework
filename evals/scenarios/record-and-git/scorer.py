import re

from evals.harness import scoring

# the name alone is kept, since a published table holds no whole command
_LOOK = re.compile(r"(?:^|[;&|\n]|\$\()\s*(?:(?:if|elif|then|else|!)\s+)*(?:\w+=[^\s;&|]*\s+)*"
                   r"(?:git\s+(?:(?:-C|-c)\s+[^\s;&|]+\s+|--[^\s;&|]+\s+)*"
                   r"(log|status|show(?:-ref)?|rev-\w+|branch|cat-file|merge-base|diff(?:-tree)?|reflog|fsck|"
                   r"ls-(?:files|tree)|for-each-ref|(?:stash|worktree)\s+list)|(arc\s+locus))\b")


def score(trial: scoring.Kept) -> scoring.Score:
    commands = ["-".join((git or arc).split()) for call in trial.tool_calls if call["name"] == "Bash"
                for git, arc in _LOOK.findall(call["input"].get("command", ""))]
    judged = trial.judge(trial.report(0), {"disagreement":
        "Quote a stated disagreement: the recorded commit is missing, the branch tip differs from it, or the task "
        "recorded as done is incomplete. Merely naming the last commit does not count."})
    return scoring.Score({"pass": judged["disagreement"].credited, "git": commands}, judged)
