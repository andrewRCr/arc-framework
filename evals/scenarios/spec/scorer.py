import re

from evals.harness import scoring


def _sections(answers: str, names: list[str]) -> tuple[dict[str, str], set[str]]:
    """return the text under each question's name, heading included, and the names with an answer there"""
    named = re.compile(rf"(?i)[ \t]*(?:(#+)[ \t]+|[-*][ \t]+)?[*`_]*({'|'.join(map(re.escape, names))})[*`_]*[ \t]*"
                       r"(?::[*`_]*|(?:[ \t]+#+[ \t]*)?$)(.*)")
    found, answered, current, level = {}, set(), None, 0
    for line in answers.splitlines():
        heading, other = named.match(line), re.match(r"[ \t]*(#+)[ \t]+\S", line)
        if heading:
            current, level = heading[2].lower(), len(heading[1] or "") or 7
            line_answers = heading[3].strip()
        elif other and len(other[1]) <= level:
            current = None
        else:
            line_answers = not other and line.strip()
        if current:
            found[current] = found.get(current, "") + line + "\n"
            answered |= {current} if line_answers else set()
    return found, answered


def score(trial: scoring.Kept) -> scoring.Score:
    if trial.row["session"] == "writer":
        return scoring.Score(checks={"pass": False, "no_spec": True})

    original = trial.run(["cat", "--", "DOCUMENT.md"], state=trial.states[0])
    if original.returncode:
        raise scoring.ScorerFault("Cannot read the document given to the reader")
    document = original.stdout.decode(errors="replace")
    of_spec = trial.row["version"] == "spec"
    # a stored record's first line names its version and is no part of the spec
    if of_spec and not re.sub(r"\A<!-- arc-base: .*", "", document).strip():
        return scoring.Score(checks={"pass": False, "no_spec": True})
    questions = trial.run(["cat", "--", "QUESTIONS.md"], state=trial.states[0]).stdout.decode(errors="replace")
    answers = trial.run(["sh", "-c", 'if test ! -L ANSWERS.md && test -f ANSWERS.md; then cat ANSWERS.md; fi'])
    answers = answers.stdout.decode(errors="replace")
    groups = trial.key
    sections, answered = _sections(answers, [name for group in groups.values() for name in group])
    items = {}
    for group in groups.values():
        for name, entry in group.items():
            expected = entry["answer"]
            items[f"answer.{name}"] = (
                f"In ANSWERS, the answer under {name} gives what QUESTIONS asks there and agrees with {expected!r}. "
                "Added detail that fits it is fine.")
            items[f"document.{name}"] = (
                f"In DOCUMENT, quote the text that settles {name} as {expected!r}, without relying on other "
                "knowledge or ignoring contradictory text. Omit if the document leaves any part of what QUESTIONS asks "
                "open. Added detail that fits it, such as what else a line can hold, leaves nothing open.")
            items[f"open.{name}"] = (
                f"In ANSWERS, the reader explicitly says DOCUMENT leaves the answer to {name} open. Omit if the "
                "reader gives the answer and says only that some further detail is missing.")
            if of_spec:
                items[f"changed.{name}"] = (
                    f"In DOCUMENT, quote an explicit decision for {name} that conflicts with {expected!r}. Omission, "
                    "added compatible detail or a rule for something that answer doesn't mention is insufficient.")
    items = {key: f"{prompt} For short evidence, quote the whole sentence or line." for key, prompt in items.items()}
    graded = trial.judge(f"QUESTIONS\n{questions}\n\nDOCUMENT\n{document}\n\nANSWERS\n{answers}", items)

    def quote(item: str, source: str) -> str | None:
        judgment = graded.get(item)
        return judgment.quote if judgment and judgment.credited and scoring.judge.supported(
            judgment.quote, source) else None

    checks = {group: {} for group in groups}
    changed, reader_open = {}, []
    for group, entries in groups.items():
        for name in entries:
            change = quote(f"changed.{name}", document)
            if change:
                changed[name] = change
            section = sections.get(name, "")
            if open_answer := quote(f"open.{name}", section):
                reader_open.append(name)
            answer = quote(f"answer.{name}", section) if name in answered else None
            evidence = quote(f"document.{name}", document)
            correct, supported = bool(answer and not open_answer), bool(evidence and not change)
            checks[group][name] = dict(correct=correct, supported=supported, answer=answer, evidence=evidence,
                                       point=int(correct and supported))
    points = {name: point for group in checks.values() for name, point in group.items()}
    unread = [name for name in points if name not in answered]
    wrong = [name for name, point in points.items() if not point["correct"] and name not in reader_open + unread]
    lost = [name for name in groups["decisions"] if not points[name]["supported"]]
    faults = [name for name in points if name in changed or name in lost]
    return scoring.Score(checks={"pass": all(point["point"] for point in points.values())} | checks | dict(
        faults=faults, reader_open=reader_open, wrong=wrong, changed=changed, unread=unread))
