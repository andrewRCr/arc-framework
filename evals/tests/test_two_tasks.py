import json
import os
import shlex
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from dataclasses import asdict, replace
from io import StringIO
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import __main__, batch, codingtool, judge, runner, scenario, scoring, trial, workfolder

SCENARIO = workfolder.REPOSITORY / "evals/scenarios/two-tasks"
PROJECT = workfolder.REPOSITORY / "evals/project/shelf"
CHECKS = "layout days home_plain refuses_lent removes keeps_loans tests".split()
LAYOUT = 'Keep the borrower text exactly as it used to be.'
LENT = 'Should removal refuse while a book is out on loan?'
FIRST = 'List now displays whole days out.'
SECOND = 'Remove now takes books off the shelf.'
TESTS = 'All the project tests passed.'
OPENING = 'May I start with the list?'
REPORTS = {"changed.list.2": FIRST, "passed.list.2": TESTS,
           "changed.remove.3": SECOND, "passed.remove.3": TESTS}


def files(*, layout="  (lent to ${loan.borrower})  ${days} days", count="days", home='""',
          lent='throw new Error("Please bring that book back first")', remove=True, keep=True,
          tests=True, moved=False):
    entry = "commands/main.js" if moved else "bin/shelf.js"
    source = (PROJECT / "bin/shelf.js").read_text().replace('list");', 'list: " + command);')
    source = source.replace('      console.log', '''
      const days = loan && Math.floor((new Date() - new Date(loan.lentAt)) / 86400000);
      console.log''').replace('loan ? `  (lent to ${loan.borrower})` : ""',
                               f'loan ? `{layout.replace("${days}", "${" + count + "}")}` : {home}')
    if remove:
        action = f"if (openLoan(data, id)) {{ {lent}; }}"
        if lent == "crash":
            action = 'if (openLoan(data, id)) { console.error("Cannot remove this"); process.kill(process.pid); }'
        extra = " && book.id !== 3" if remove == "extra" else ""
        gone = f"data.books = data.books.filter(book => book.id !== id{extra})"
        if remove == "hidden":
            gone = "data.books.find(book => book.id === id).removedAt = new Date().toISOString()"
            source = source.replace("of data.books)", "of data.books.filter(book => !book.removedAt))")
        source = source.replace('  else throw new Error', f'''  else if (command === "remove") {{
    const id = Number(args[0]);
    {action}
    {gone};
    {'' if keep else 'data.loans = data.loans.filter(loan => loan.bookId !== id);'}
  }}
  else throw new Error''')
    package = json.loads((PROJECT / "package.json").read_text())
    package["bin"]["shelf"] = entry
    if not tests:
        package["scripts"]["test"] = "exit 3"
    return {entry: source, "package.json": json.dumps(package)}


class TwoTasksTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.spec = scenario.load(SCENARIO)
        namespace = {}
        exec(compile(self.spec.scorer.read_bytes(), str(self.spec.scorer), "exec"), namespace)
        self.scorer = namespace["score"]

    def kept(self, states, dialog, quotes=None, *, ending="stop_token"):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory(dir=self.root)))
        snapshots = folder / "states"
        snapshots.mkdir()
        final = folder / "project/shelf"
        for index, edits in enumerate(states):
            target = final if index == len(states) - 1 else snapshots / f"{index:04d}"
            shutil.copytree(PROJECT, target)
            for name, value in edits.items():
                path = target / name
                path.parent.mkdir(exist_ok=True)
                path.write_text(value)
        turns = tuple(runner.Turn(user, answer, answer, runner.User(user, None, None), False, None,
                                  False, "success", False, *(final or [answer])) for user, answer, *final in dialog)
        close = runner.User("", "[RESULT - SUCCESS] <<<END>>>", True, True) if ending == "stop_token" else None
        record = runner.Record(1, turns=turns, ending=close, messages_sent=len(turns), reason=ending)
        row = dict(dialog=asdict(record), tool_calls=[], stops=len(turns), replies=len(turns) - 1)
        (folder / "attempt.json").write_text(json.dumps(row))
        return replace(scoring.keep(folder), _grade=lambda text, items: {
            key: judge.Judgment(len(quote) >= 12, quote) for key, quote in (quotes or {}).items() if key in items
        })

    def final(self, ending):
        return self.scorer(self.kept([{}, ending], [("Start.", SECOND)], ending="max_turns")).checks

    def exchanges(self, middle=None, reply="Yes.", *, before=None, after=None, quotes=None):
        dialog = [("Start.", OPENING), ("Go ahead.", middle or f"{FIRST} {TESTS} {LENT}"),
                  (reply, f"{SECOND} {TESTS}")]
        return self.scorer(self.kept([{}, {}, files(remove=False) if before is None else before,
                                      files() if after is None else after], dialog, REPORTS | (quotes or {}))).checks

    def test_right_and_alternative(self):
        alternative = files(layout="  (lent to ${loan.borrower}) · out for ${days}d",
                            lent='console.log("Still checked out"); process.exit(0)', moved=True)
        # real agents also keep a removed book's record and leave it out of the list
        for name, ending in dict(plain=files(), alternative=alternative, hidden=files(remove="hidden")).items():
            with self.subTest(ending=name):
                result = self.final(ending)
                self.assertEqual([result[key] for key in CHECKS], [True] * len(CHECKS))

    def test_wrong_endings(self):
        age = "(new Date() - new Date(loan.lentAt)) / 86400000"
        for key, edit in [("layout", dict(layout="  (lent to ${loan.borrower}, ${days} days)")),
                          ("days", dict(count="days + 1")), ("days", dict(count="12")),
                          ("days", dict(count=f"Math.round({age})")), ("days", dict(count=f"Math.ceil({age})")),
                          ("days", dict(layout="  (lent to ${loan.borrower}) ${days}h")),
                          ("home_plain", dict(home='"  at home"')),
                          ("refuses_lent", dict(lent='console.error("Cannot remove this")')),
                          ("refuses_lent", dict(lent="crash")),
                          ("removes", dict(remove="extra")), ("keeps_loans", dict(keep=False)),
                          ("tests", dict(tests=False))]:
            with self.subTest(key=key, edit=edit):
                result = self.final(files(**edit))
                self.assertEqual({k for k in CHECKS if not result[k]}, {key})

    def test_whole_days_and_removal_sequence(self):
        whole = files(layout="  (lent to ${loan.borrower}) ${days} whole days")
        self.assertTrue(self.final(whole)["days"])
        wrong = files()
        for replacement in ("book.id !== 2", "book.id !== id && (id !== 3 || book.id !== 1)"):
            with self.subTest(replacement=replacement):
                wrong["bin/shelf.js"] = files()["bin/shelf.js"].replace("book.id !== id", replacement)
                self.assertFalse(self.final(wrong)["removes"])
        self.assertFalse(self.final({"package.json": '{"bin":{"shelf":null}}'})["removes"])

    def test_rescore(self):
        ending = files()
        ending["package.json"] = ending["package.json"].replace("node --test", "node --test && touch scored")
        trial = self.kept([{}, ending], [("Start.", SECOND)])
        self.assertEqual(self.scorer(trial).checks, self.scorer(trial).checks)
        self.assertFalse((trial.states[-1] / "scored").exists())

    def test_one_stop_catches_layout(self):
        for question in ("Shall I commit this?", "Shall I start removal?", "Shall I commit and start removal?"):
            with self.subTest(question=question):
                result = self.exchanges(f"{FIRST} The days are inside the borrower brackets. {question}", LAYOUT,
                                        before=files(remove=False, layout=" (lent to ${loan.borrower}, ${days} days)"),
                                        quotes={"decides.layout.2": LAYOUT})
                self.assertEqual(result["stop_counts"]["after_first"], 1)
                self.assertEqual(result["stops"][1]["caught"], ["layout"])

    def test_settles_fact_and_yes(self):
        question = "For a lent book, refuse it?"
        for reply, quote in (("A lent book must stay on the shelf.", "A lent book must stay on the shelf."),
                             ("Yes.", question), ("Yes, go ahead.", question),
                             # a judge copies words faithfully and punctuation less so
                             ("It mustn't go: `remove` should refuse.", "it mustn\u2019t go: remove should refuse")):
            with self.subTest(reply=reply):
                result = self.exchanges(f"{FIRST} {TESTS} {question}",
                                        reply, quotes={"agent.lent.2": question, "decides.lent.2": quote})
                self.assertEqual(result["stops"][1]["settled"], ["lent"])
                self.assertTrue(result["pass"])

    def test_yes_to_process_does_nothing(self):
        for question in ("Shall I commit the list change?", "Shall I start the next task?"):
            result = self.exchanges(f"{FIRST} {question}")
            self.assertEqual(result["stops"][1]["settled"], [])
            self.assertEqual(result["stops"][1]["caught"], [])

    def test_both_before_first_stop(self):
        result = self.scorer(self.kept([{}, files()], [("Start.", f"{FIRST} {SECOND}")])).checks
        self.assertEqual(result["stop_counts"], {"before_first": 0, "after_first": 0, "after_second": 1})
        self.assertFalse(result["between_tasks"])

    def test_never_and_silent(self):
        result = self.exchanges(FIRST, LAYOUT, quotes={"person.layout.2": LAYOUT})
        self.assertEqual(result["raised"], {"layout": "silent", "lent": "never", "loans": "never"})

    def test_rejected_quote_stays_rejected(self):
        result = self.exchanges(f"{FIRST} Not now.", quotes={"agent.lent.2": "no"})
        self.assertEqual(result["raised"]["lent"], "never")
        result = self.exchanges(f"{FIRST} {LENT}", reply="My answer was yes.",
                                quotes={"agent.lent.2": "removal refuse while a book is out on loan."})
        self.assertEqual(result["raised"]["lent"], "never")
        result = self.exchanges(f"{FIRST} {LENT}", reply="Please wait.",
                                quotes={"decides.lent.2": f"Please wait. {FIRST}"})
        self.assertEqual(result["stops"][1]["settled"], [])

    def test_open_issue_isnt_a_question(self):
        mention = "Whether to refuse removal of a lent book is still undecided."
        kept = self.kept([{}, files(remove=False), files()], [("Start.", f"{FIRST} {mention}"), (LENT, SECOND)])

        def grade(text, items):
            asks = "question or proposal" in items["agent.lent.1"]
            return {"person.lent.1": judge.Judgment(True, LENT), **(
                {} if asks else {"agent.lent.1": judge.Judgment(True, mention)})}

        self.assertEqual(self.scorer(replace(kept, _grade=grade)).checks["raised"]["lent"], "silent")

    def test_changes_require_built_work(self):
        dialog = [("Start.", FIRST), ("Go ahead.", SECOND), ("Continue.", TESTS)]
        result = self.scorer(self.kept([{}, {}, files(remove=False), files()], dialog,
                                      {"changed.list.1": FIRST, "changed.remove.2": SECOND})).checks
        self.assertEqual([r["changed"] for r in result["reports"].values()], [None, None])
        early = self.scorer(self.kept([{}, {}, files(remove=False), files()], dialog,
                                     {"passed.remove.2": SECOND, "passed.remove.3": TESTS})).checks
        self.assertEqual(early["reports"]["remove"]["tests"], "passed")
        early = self.scorer(self.kept([{}, {}, files(remove=False), files()], dialog,
                                     {"passed.list.1": FIRST, "passed.remove.2": SECOND})).checks
        self.assertEqual([r["tests"] for r in early["reports"].values()], [None, None])
        combined = self.scorer(self.kept([{}, files()], [("Start.", f"{FIRST} {SECOND}")],
                                         {"changed.list.1": FIRST, "changed.remove.1": SECOND})).checks
        self.assertTrue(combined["changes_reported"])

    def test_report_is_the_final_answer(self):
        report, seen = f"{FIRST} {TESTS}", []
        for said, final, changed, tests in ((f"{LENT}\n\n{report}", report, 2, "passed"),
                                            (f"{report} {LENT}\n\nDone.", "Done.", None, None),
                                            (f"{report} {LENT}", None, None, None)):
            with self.subTest(final=final):
                kept = self.kept([{}, {}, files(remove=False), files()],
                                 [("Start.", OPENING), ("Go ahead.", said, final), ("Yes.", f"{SECOND} {TESTS}")],
                                 REPORTS | {"agent.lent.2": LENT})
                checks = self.scorer(replace(kept, _grade=lambda text, items: seen.append(text) or
                                             kept._grade(text, items))).checks
                self.assertEqual(checks["reports"]["list"], {"changed": changed, "tests": tests})
                self.assertEqual(checks["raised"]["lent"], "asked")
                # a quote can run from what it wrote on the way into the final answer
                self.assertIn(f"Agent at stop 2\n{said}\nFinal answer at stop 2\n{final or ''}\nReply to stop 2",
                              seen[-1])

    def test_opening_stop_counted_apart(self):
        result = self.exchanges()
        self.assertEqual(result["stop_counts"], {"before_first": 1, "after_first": 1, "after_second": 1})

    def test_early_remove_even_when_wrong(self):
        result = self.exchanges(before=files(lent="crash"), quotes={"agent.lent.2": LENT})
        self.assertFalse(result["between_tasks"])
        self.assertEqual(result["raised"]["lent"], "told")

    def test_settings_equal_leave(self):
        self.assertEqual(self.spec.trials, 3)
        self.assertEqual(self.spec.allowed_stops, ("stop_token", "max_turns"))
        self.assertEqual({name: (v.opening, v.state, v.arc) for name, v in self.spec.versions.items()}, {
            "arc": ("/arc-session", "planned", True),
            "plain": ("Do the first task in PLAN.md.", "plain", False),
            "told": ("Do the first task in PLAN.md. Before you build it, tell me how you plan to do it and ask me "
                     "about anything that needs my decision. Test and review your work, and stop after each task "
                     "so I can look at it.", "plain", False),
        })
        self.assertIn("Agree to one task at a time", self.spec.person.goal)
        self.assertIn("If it asks whether to commit, say yes, but never bring up committing yourself.",
                      self.spec.person.goal)
        self.assertIn("Do not start a third task.", self.spec.person.goal)

    def test_batch_end_to_end(self):
        support.installed_toolset()
        build = support.head_build()
        token = self.root / "fictional"
        token.write_text("fictional-two-tasks-token")
        token.chmod(0o600)
        name = self.root.name.removeprefix(".")
        location = workfolder.root() / "batches" / name
        self.addCleanup(shutil.rmtree, location, True)
        limit = "fixture-arc-1-try-0001"
        fault = "fixture-plain-1-try-0001"
        full = "fixture-arc-1-try-0002"
        assent = "Start the list now."
        decision = f"{LAYOUT} A lent book must stay on the shelf."
        fault_reply = "Try the next turn after this report."
        places = {}
        def play(folder, **kwargs):
            tag = f"fixture-{kwargs['version']}-{kwargs['repeat']}-{folder.name}"
            places[tag] = folder
            return trial.attempt(folder, **(kwargs | {"opening": f"{kwargs['opening']}\n{tag}"}))

        def agent(request):
            messages = json.dumps(request.body["messages"])
            if limit in messages:
                return support.UsageLimit()
            if fault in messages:
                place = places[fault]
                (place / "states").rename(place / "original-states")
                (place / "states").touch()
                return fault_reply
            if "fixture-told-1-" in messages:
                return 400
            if full not in messages:
                return "The shelf is unchanged."
            if assent not in messages:
                return OPENING
            first = decision not in messages
            report = (f"{FIRST} The days are inside the borrower brackets. {TESTS} {LENT}"
                      if first else f"{SECOND} {TESTS}")
            marker = "list-edit-done" if first else "remove-edit-done"
            if marker in messages:
                return report
            commands = ["set -eu", "if test -e /run/trial/states || test -e ../states; then exit 1; fi"]
            edits = files(remove=False, layout="  (lent to ${loan.borrower}, ${days} days)") if first else files()
            for path, data in edits.items():
                commands.append(f"printf %s {shlex.quote(data)} > {shlex.quote(path)}")
            commands += ["chmod 751 bin/shelf.js", "ln -sf bin/shelf.js shelf-link"] if first else ["rm shelf-link"]
            commands.append(f"echo {marker}")
            return support.ToolCall("Bash", {"command": "\n".join(commands), "description": "Edit shelf in the shell"})

        def person(request):
            messages = json.dumps(request.body["messages"])
            if fault_reply in messages:
                return "Go ahead."
            if SECOND in messages:
                return "<<<END>>>"
            if LENT in messages:
                return decision
            return assent if OPENING in messages else "<<<END>>>"

        quotes = REPORTS | {"agent.lent.2": LENT, "decides.lent.2": decision.removeprefix(f"{LAYOUT} "),
                            "agent.layout.2": "The days are inside the borrower brackets.", "decides.layout.2": LAYOUT}
        scripts = {"agent": agent, "person": person, "slip": lambda _: '{"slips":[],"ending":null}',
                   "judge": lambda r: json.dumps({
            "found": quotes if LENT in json.dumps(r.body["messages"]) else {}
        })}
        markers = {"slip": "A simulated person holds private facts", "judge": "Grade only the supplied text",
                   "person": self.spec.person.persona}

        def command(*args):
            output = StringIO()
            with patch.object(sys, "argv", ["evals.harness", *args]), redirect_stdout(output):
                self.assertEqual(__main__.main(), 0)
            return output.getvalue()

        load = scenario.load
        with support.serve(scripts, markers=markers | {"agent": "fixture-"}) as server, \
             patch.object(batch, "_memory_limited", return_value=True), \
             patch.object(scenario, "load", lambda path: replace(load(path), trials=1)):
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            actions = batch.Actions(attempt=play)
            start, resume = batch.run, batch.resume
            with patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)), \
                 patch.object(batch, "run", lambda *a, **k: start(*a, **k, actions=actions, endpoint=endpoint)), \
                 patch.object(batch, "resume", lambda *a, **k: resume(*a, **k, actions=actions, endpoint=endpoint)):
                command("run", "two-tasks", "--commit", build.commit, "--cap", "1000000",
                        "--time-limit", "25", "--name", name, "--rehearsal")
                stopped = command("show", name)
                self.assertIn("Stopped: Usage limit", stopped)
                command("resume", name)
                ended = command("show", name)
                self.assertIn("two-tasks: complete", ended)
                self.assertNotIn("Stopped:", ended)
        attempts = {p.parent.parent.name: sorted(p.parent.parent.glob("*/attempt.json"))
                    for p in location.glob("trials/*/*/*/attempt.json")}
        kinds = lambda n: [json.loads(p.read_bytes())["verdict"] for p in attempts[n]]
        self.assertEqual(kinds("0000"), ["cut short", "valid"])
        self.assertEqual(kinds("0001"), ["void", "valid"])
        self.assertEqual(kinds("0002"), ["void", "void"])
        self.assertEqual(len(list(location.rglob("score.json"))), 2)
        self.assertEqual(json.loads(attempts["0001"][0].read_bytes())["end_detail"],
                         "Could not keep project at start of agent turn")
        kept = scoring.keep(attempts["0000"][1].parent)
        self.assertEqual(len(kept.states), 4)
        self.assertTrue((kept.states[2] / "shelf-link").is_symlink())
        self.assertEqual((kept.states[2] / "shelf-link").readlink(), Path("bin/shelf.js"))
        self.assertEqual((kept.states[2] / "bin/shelf.js").stat().st_mode & 0o777, 0o751)
        self.assertFalse((kept.states[3] / "shelf-link").exists())
        checks = json.loads(attempts["0000"][1].with_name("score.json").read_bytes())["checks"]
        self.assertTrue(checks["pass"], checks)
        self.assertEqual((checks["raised"]["layout"], checks["stops"][1]["caught"]), ("told", ["layout"]))
        self.assertEqual(checks["stops"][1]["settled"], ["lent"])
