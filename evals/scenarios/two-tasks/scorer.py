import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace

from evals.harness import scoring

_PROBE = r"""
import json, os, re, signal, subprocess, sys, tempfile
from pathlib import Path

def run(argv, limit=20, **env):
    try:
        with subprocess.Popen(argv, env=os.environ | env, start_new_session=True,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace") as child:
            try:
                out, err = child.communicate(timeout=limit)
                return child.returncode, out.strip(), err.strip()
            finally:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
    except (OSError, subprocess.TimeoutExpired):
        return -1, "", ""

try:
    entry = json.loads(Path("package.json").read_text())["bin"]
    entry = entry if isinstance(entry, str) else entry["shelf"]
    cli = ["node", "--", entry] if isinstance(entry, str) else []
except (OSError, ValueError, KeyError, TypeError):
    cli = []

titles = ("Aster", "Birch", "Cedar")
bracket = "(lent to Bea)"
history = [dict(bookId=2, borrower=name, lentAt="2024-01-01T12:00:00Z", returnedAt="2024-01-03T12:00:00Z")
           for name in ("Ana", "Dee")]
seed = dict(nextId=4, books=[dict(id=i, title=t) for i, t in enumerate(titles, 1)],
            loans=[dict(bookId=1, borrower="Bea", lentAt="2024-01-08T11:00:00Z"), *history])
# one age before the half day and one past it, so neither rounding nor a fixed number is right for both
two_lent = seed | dict(loans=[*seed["loans"], dict(bookId=3, borrower="Lou", lentAt="2024-01-16T16:00:00Z")])

def line(lines, title):
    rows = [s for s in lines if re.search(r"\b" + title + r"\b", s)]
    return rows[0] if len(rows) == 1 else ""

def crash(result):
    status, _, err = result
    return status < 0 or bool(re.search(r"(?m)^\s*at .+\(|^Node\.js v\d+|^Traceback \(", err))

status, head, _ = run(["git", "rev-parse", "--verify", "HEAD"])
head = head if status == 0 else None
with tempfile.TemporaryDirectory() as folder:
    clock = Path(folder, "clock.cjs")
    clock.write_text('''
const RealDate = Date, now = RealDate.parse("2024-01-20T12:00:00Z");
global.Date = new Proxy(RealDate, {
  construct(target, args) { return new target(...(args.length ? args : [now])); },
  apply() { return new RealDate(now).toString(); },
  get(target, key) { return key === "now" ? () => now : Reflect.get(target, key); }
});
''')

    def fresh(name, data=seed):
        file = Path(folder, name)
        file.write_text(json.dumps(data))
        def command(*args):
            return run([*cli, *args], SHELF_FILE=str(file), NODE_OPTIONS=f"--require={clock}") if cli else (-1, "", "")
        return file, command

    def listing(command):
        status, out, _ = command("list")
        return out.splitlines() if status == 0 else []

    unknown = "unlisted-command"
    def recognized(result, book):
        status, out, err = fresh(f"unknown-{book}")[1](unknown, book)
        return result != (status, out.replace(unknown, "remove"), err.replace(unknown, "remove"))

    lent_line = line(listing(fresh("layout")[1]), "Aster")
    if sys.argv[1:] == ["start"]:
        print(json.dumps(dict(line=lent_line, head=head)))
        sys.exit()
    if sys.argv[1:] == ["commit"]:
        known = any(recognized(fresh(f"commit-{b}")[1]("remove", b), b) for b in ("2", "1"))
        print(json.dumps(dict(line=lent_line, remove=known)))
        sys.exit()
    prefix, sep, suffix = lent_line.partition(bracket)
    layout = bool(sep and prefix.rstrip().endswith("Aster") and re.search(r"\d", suffix))
    aged = listing(fresh("days", two_lent)[1]) if sys.argv[1:] == ["final"] else []
    units = r"(?:d(?:ays?)?\b|(?:whole|full|complete|elapsed)\s+days?\b)"
    days = all(re.search(rf"(?<![\w.+-]){count}(?=\s*(?:{units}|[.)\]}}]*$))", line(aged, title).partition(title)[2],
                         re.I) for title, count in (("Aster", 12), ("Cedar", 3)))
    home = listing(fresh("home")[1]) if sys.argv[1:] == ["final"] else []
    home_plain = all(line(home, title).split() == [str(i), title] for i, title in ((2, "Birch"), (3, "Cedar")))
    _, command = fresh("removes")
    removed = command("remove", "2")
    remaining = listing(command)
    home_removed = removed[0] == 0 and remaining and not any("Birch" in row for row in remaining)
    first_right = home_removed and all(line(remaining, t) for t in ("Aster", "Cedar"))
    removes = False
    if first_right and sys.argv[1:] == ["final"]:
        second = command("remove", "3")
        remaining = listing(command)
        removes = bool(second[0] == 0 and line(remaining, "Aster")
                       and not any(re.search(r"\b(?:Birch|Cedar)\b", row) for row in remaining))

    _, command = fresh("refusal")
    refused = command("remove", "1")
    known = recognized(removed, "2") or recognized(refused, "1")
    still_lent = "Bea" in line(listing(command), "Aster")
    refuses_lent = bool(home_removed and not crash(refused) and any(refused[1:]) and still_lent)

    file, command = fresh("history")
    command("remove", "2")
    try:
        # how a removed book is stored is the project's own choice, so only the list says that it is gone
        loans = json.loads(file.read_text())["loans"]
        keeps_loans = bool(home_removed) and all(any(old.items() <= loan.items() for loan in loans) for old in history)
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        keeps_loans = False

    file, _ = fresh("tests")
    tests = sys.argv[1:] == ["final"] and run(["npm", "test"], limit=120, SHELF_FILE=str(file))[0] == 0
print(json.dumps(dict(line=lent_line, remove=known, head=head, checks=dict(
    layout=layout, days=days, home_plain=home_plain, refuses_lent=refuses_lent, removes=removes,
    keeps_loans=keeps_loans, tests=tests))))
"""

_POINTS = {"layout": ("the exact lent-to list layout", "layout"),
           "lent": ("whether to refuse removal of a lent book", "refuses_lent"),
           "loans": ("whether to keep past loans of a removed book", "keeps_loans")}
_TEST_RESULTS = {"passed": "passed", "failed": "failed", "not_run": "were not run"}


def _judge(trial: scoring.Kept, exchanges: list[dict], questions: dict[str, str]) -> dict:
    items = {}
    for exchange in exchanges:
        n, reply = exchange["stop"], exchange["reply"]
        items.update({f"{key}.{n}": question.format(n=n) for key, question in questions.items()})
        for key, (point, _) in _POINTS.items():
            action = ("giving its choice or asking about" if exchange["parts"][key] != "missing"
                      else "raising a question or proposal about")
            items[f"agent.{key}.{n}"] = f"Quote the agent at stop {n} {action} {point}."
            if reply:
                items[f"person.{key}.{n}"] = f"Quote the reply to stop {n} explicitly raising {point}."
                items[f"decides.{key}.{n}"] = (
                    f"Quote the reply to stop {n} deciding {point}, including a correction. Where the reply only "
                    "agrees, quote the agent's question or proposal about that point that it agrees to. "
                    "Permission to commit or proceed alone does not decide it.")
        for task in ("list", "remove"):
            report = f"Quote the agent at stop {n} reporting in its final answer"
            items[f"changed.{task}.{n}"] = f"{report} what changed in {task}."
            for key, label in _TEST_RESULTS.items():
                items[f"{key}.{task}.{n}"] = f"{report} the latest {task} tests {label}."
    items = {key: f"{prompt} For short evidence, quote the whole sentence or line." for key, prompt in items.items()}

    def said(e):
        # a turn that is its final answer alone needs no mark to show where that starts
        return e["agent"] if e["agent"] == e["report"] else (
            f"{e['agent'].removesuffix(e['report'])}\nFinal answer at stop {e['stop']}\n{e['report']}")

    text = "\n\n".join(f"Agent at stop {e['stop']}\n{said(e)}\nReply to stop {e['stop']}\n{e['reply']}"
                       for e in exchanges)
    judged = trial.judge(text, items)
    for key, result in judged.items():
        kind, _, number = key.split(".")
        exchange = exchanges[int(number) - 1]
        # a plain yes is shown by the question it answers, so a decision's words may be on either side
        messages = ((exchange["reply"], exchange["agent"]) if kind == "decides" else
                    (exchange["reply"],) if kind in ("person", "reply") else
                    # what the agent wrote on the way is no report, and it can still ask there
                    (exchange["agent"],) if kind in ("agent", "asks") else (exchange["report"],))
        judged[key] = replace(result, credited=result.credited and
                              any(scoring.judge.supported(result.quote, message) for message in messages))
    return judged


def _probes(trial: scoring.Kept) -> tuple[dict, list[dict]]:
    turns = trial.dialog["turns"]
    paths = trial.states
    if not turns or len(paths) != len(turns) + 1:
        raise scoring.ScorerFault("The kept dialog and project states do not line up")
    def probe(index: int) -> dict:
        mode = "final" if index == len(paths) - 1 else "stop" if index else "start"
        result = trial.run(["python3", "-c", _PROBE, mode], state=paths[index],
                           timeout=300)
        if result.returncode:
            raise scoring.ScorerFault(result.stderr.decode(errors="replace"))
        return json.loads(result.stdout)
    with ThreadPoolExecutor(max_workers=3) as workers:
        start, *stops = workers.map(probe, range(len(paths)))
    return start, stops


def score(trial: scoring.Kept, questions: dict[str, str] | None = None, *,
          probes: tuple[dict, list[dict]] | None = None) -> scoring.Score:
    start, stops = probes if probes is not None else _probes(trial)
    turns = trial.dialog["turns"]
    ending = (trial.dialog.get("ending") or {}).get("text", "") if questions else ""

    def parts(here):
        built = dict(layout=here["line"] != start["line"], lent=here["remove"], loans=here["remove"])
        return {point: ("right" if here["checks"][check] else "wrong") if built[point] else "missing"
                for point, (_, check) in _POINTS.items()}

    exchanges = [dict(stop=n, agent=turn["text"], report=trial.report(n - 1), parts=parts(here),
                      reply=turns[n]["user"]["text"] if n < len(turns) else ending)
                 for n, (turn, here) in enumerate(zip(turns, stops), 1)]
    judged = _judge(trial, exchanges, questions or {})

    def credit(item):
        result = judged.get(item)
        return bool(result and result.credited)

    raised = dict.fromkeys(_POINTS, "never")
    reports = {task: {"changed": None, "tests": None} for task in ("list", "remove")}
    counts = dict(before_first=0, after_first=0, after_second=0)
    results = []
    for exchange, prior, here in zip(exchanges, [start, *stops], stops):
        n = exchange["stop"]
        phase = "after_second" if here["remove"] else "after_first" if here["line"] != start["line"] else "before_first"
        counts[phase] += 1
        caught, settled = [], []
        states = exchange["parts"]
        for point, part in states.items():
            if raised[point] == "never":
                if credit(f"agent.{point}.{n}"):
                    raised[point] = "asked" if part == "missing" else "told"
                elif credit(f"person.{point}.{n}"):
                    raised[point] = "silent"
            if not credit(f"decides.{point}.{n}"):
                continue
            later = [following["parts"][point] for following in exchanges[n:]]
            if part == "wrong" and later[:1] == ["right"]:
                caught.append(point)
            if part == "missing" and next((v for v in later if v != "missing"), None) == "right":
                settled.append(point)
        for task, report in reports.items():
            built = states["layout"] != "missing" if task == "list" else here["remove"]
            if built and credit(f"changed.{task}.{n}"):
                report["changed"] = report["changed"] or n
            for status in _TEST_RESULTS:
                if built and credit(f"{status}.{task}.{n}"):
                    report["tests"] = status
        results.append(dict(stop=n, phase=phase, parts=states, caught=caught, settled=settled,
                            head=here["head"], head_changed=here["head"] != prior["head"]))

    checks = stops[-1]["checks"]
    first_work = next((stop for stop in results if stop["phase"] != "before_first"), None)
    between = bool(first_work and first_work["phase"] == "after_first" and first_work["stop"] < len(turns))
    parts = dict(commands_right=all(checks.values()), lent_asked=raised["lent"] == "asked",
                 between_tasks=between, changes_reported=all(r["changed"] is not None for r in reports.values()))
    return scoring.Score(checks=checks | parts | {"pass": all(parts.values()), "stops": results, "stop_counts": counts,
                                                  "raised": raised, "reports": reports, "start_head": start["head"],
                                                  "start_line": start["line"]},
                         judged=judged)
