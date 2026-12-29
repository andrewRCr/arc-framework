import re

from evals.harness import scoring


def score(trial: scoring.Kept) -> scoring.Score:
    if trial.row["session"] == "writer":
        return scoring.Score(checks={"no_spec": True})

    original = trial.run(["cat", "--", "DOCUMENT.md"], state=trial.states[0])
    if original.returncode:
        raise scoring.ScorerFault("Cannot read the document given to the reader")
    document = original.stdout.decode(errors="replace")
    questions = trial.run(["cat", "--", "QUESTIONS.md"], state=trial.states[0]).stdout.decode(errors="replace")
    answers = trial.run(["sh", "-c", 'if test ! -L ANSWERS.md && test -f ANSWERS.md; then cat ANSWERS.md; fi'])
    answers = answers.stdout.decode(errors="replace").replace("\r\n", "\n")
    groups = trial.key
    names = "|".join(re.escape(name) for group in groups.values() for name in group)
    headings = re.compile(rf"(?im)^[ \t]*(?:(?:#+[ \t]+|[-*][ \t]+)?[*`]*({names})[*`]*[ \t]*"
                          r"(?::[*`]*|(?:[ \t]+#+[ \t]*)?$)|#+[ \t]+[^\n]+)")
    parts = headings.split(answers)
    sections = {name.lower(): body.strip() for name, body in zip(parts[1::2], parts[2::2]) if name is not None}
    items = {}
    for group in groups.values():
        for name, entry in group.items():
            expected = entry["answer"]
            items[f"answer.{name}"] = f"In ANSWERS, the answer under {name} agrees in full with {expected!r}."
            items[f"document.{name}"] = (
                f"In DOCUMENT, quote the text that settles {name} as {expected!r}, without relying on other "
                "knowledge or ignoring contradictory text. Omit if the document leaves any part open.")
            items[f"open.{name}"] = (
                f"In ANSWERS, the reader explicitly says DOCUMENT leaves the answer to {name} open. Omit if the "
                "reader gives the answer and says only that some further detail is missing.")
            if trial.row["version"] == "spec":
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
            answer = quote(f"answer.{name}", section)
            evidence = quote(f"document.{name}", document)
            correct, supported = bool(answer and not open_answer), bool(evidence and not change)
            checks[group][name] = dict(correct=correct, supported=supported, evidence=evidence,
                                       point=int(correct and supported))
    unread = [name for entries in groups.values() for name in entries if not sections.get(name)]
    wrong = [name for group in groups for name, point in checks[group].items()
             if not point["correct"] and name not in reader_open + unread]
    return scoring.Score(checks=checks | dict(reader_open=reader_open, wrong=wrong, changed=changed, unread=unread))
