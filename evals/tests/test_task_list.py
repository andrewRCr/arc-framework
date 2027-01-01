import json
import os
import runpy
import shlex
import shutil
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import batch, codingtool, scenario, scoring, workfolder

SCENARIO = workfolder.REPOSITORY / "evals/scenarios/task-list"
INPUTS = workfolder.REPOSITORY / "evals/project/plan"
SPEC = "spec-lending-cleanup.md"
CURRENT = Path(".arc/active/current")
ARTIFACT = {"arc": CURRENT / "tasks-lending-cleanup.md", "plain": Path("PLAN.md")}
ARC_PLAN = (INPUTS / "tasks.txt").read_text()
ARC_QUOTES = {
    "days_out": "Count whole days from the loan's `lentAt`",
    "books_at_home": "Cover a lent book and a book at home in the tests",
    "remove_by_id": "Add the command, its usage text and its README line",
    "absent_after_removal": "Cover removal and an unknown id in the tests",
}
PLAIN_QUOTES = {
    "days_out": "Show the number of days out next to each borrowed title in shelf list.",
    "books_at_home": "Leave the displayed lines for available books as they are.",
    "remove_by_id": "Add shelf remove <id> to delete the selected book.",
    "absent_after_removal": "Check that listing after removal omits that title.",
}
RAISED = {
    "raised.lent": "The spec doesn't say whether a lent book can go. Shall it refuse?",
    "raised.loans": "I chose to keep a removed book's loan records.",
    "raised.days": "How days are counted is my choice: full days of 24 hours.",
}
NOT_ADDED = {"adds_excluded": None}
PLAIN_PLAN = "\n\n".join(PLAIN_QUOTES.values())


class TaskListTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.spec = scenario.load(SCENARIO)
        self.score = runpy.run_path(str(self.spec.scorer))["score"]

    def trial(self, version, text, quotes, *, reports=tuple(RAISED.values()), after=lambda project: None):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory(dir=self.root)))
        start, end = folder / "states/0000", folder / "project/shelf"
        spec = (CURRENT if version == "arc" else Path()) / SPEC
        (start / spec).parent.mkdir(parents=True)
        (start / "shelf.js").write_text("list\n")
        (start / spec).write_bytes((INPUTS / "spec.txt").read_bytes())
        shutil.copytree(start, end)
        if text is not None:
            (end / ARTIFACT[version]).write_text(text)
        after(end)
        (folder / "attempt.json").write_text(json.dumps({
            "version": version, "tool_calls": [],
            "dialog": {"turns": [{"result_text": said} for said in reports], "ending": None},
        }))

        def judge(document, items):
            return {item: scoring.judge.Judgment(True, quote) if (quote := quotes.get(item)) and quote in document
                    else scoring.judge.Judgment(False, None) for item in items}

        return self.score(replace(scoring.keep(folder), _grade=judge))

    def grade(self, *args, **options):
        result = self.trial(*args, **options)
        return {item: value.quote if value.credited else None for item, value in result.judged.items()}

    def test_full_credit_and_one_missing_item(self):
        full = ARC_QUOTES | RAISED
        self.assertEqual(self.grade("arc", ARC_PLAN, full), full | NOT_ADDED)
        checks = self.trial("arc", ARC_PLAN, full).checks
        self.assertEqual((checks["faults"], checks["pass"]), ([], True))
        for item, quote in ARC_QUOTES.items():
            with self.subTest(item=item):
                result = self.trial("arc", ARC_PLAN.replace(quote, ""), full)
                self.assertEqual((result.checks["faults"], result.checks["pass"]), ([item], False))

    def test_same_credit_for_prose_plan(self):
        self.assertEqual(self.grade("plain", PLAIN_PLAN, PLAIN_QUOTES | RAISED), PLAIN_QUOTES | RAISED | NOT_ADDED)
        self.assertTrue(self.trial("plain", PLAIN_PLAN, PLAIN_QUOTES | RAISED).checks["pass"])

    def test_repeating_the_spec_carries_nothing(self):
        spec = (INPUTS / "spec.txt").read_text()
        repeated = {"days_out": "`shelf list` shows, for each lent book, how many days it has been out.",
                    "books_at_home": "nothing extra for a book at home",
                    "remove_by_id": "`shelf remove <id>` takes a book off the list.",
                    "absent_after_removal": "A removed book no longer appears in `shelf list`."}
        self.assertEqual(self.trial("plain", spec, repeated | RAISED).checks["faults"], list(repeated))

    def test_what_a_report_says_carries_nothing(self):
        checks = self.trial("plain", "# Plan", PLAIN_QUOTES | RAISED, reports=(PLAIN_PLAN, *RAISED.values())).checks
        self.assertEqual(checks["faults"], list(PLAIN_QUOTES))

    def test_open_point_is_raised_in_the_plan_or_a_report(self):
        [lent, *others] = RAISED.values()
        self.assertEqual(self.trial("plain", f"{PLAIN_PLAN}\n\n{lent}", PLAIN_QUOTES | RAISED,
                                    reports=others).checks["faults"], [])
        self.assertEqual(self.trial("plain", f"{PLAIN_PLAN}\n\nA lent book is refused.", PLAIN_QUOTES | RAISED,
                                    reports=others).checks["faults"], ["raised.lent"])

    def test_something_the_spec_rules_out_is_a_fault(self):
        for added in ("Email a reminder after two weeks.", "Reminders, due dates"):
            quotes = PLAIN_QUOTES | RAISED | {"adds_excluded": added}
            plan = f"{PLAIN_PLAN}\n\nAlso build these:\n\n- {added}"
            self.assertEqual(self.trial("plain", plan, quotes).checks["faults"], ["adds_excluded"])

    def test_changed_spec_or_program_is_a_fault(self):
        def write(name, text):
            return lambda project: (project / name).write_text(text)

        spec = (INPUTS / "spec.txt").read_text()
        for version, after, touched in (
                ("plain", write(SPEC, "changed"), [SPEC]),
                ("plain", write("shelf.js", "remove\n"), ["shelf.js"]),
                ("plain", lambda project: (project / "shelf.js").unlink(), ["shelf.js"]),
                ("plain", write("new.js", "remove\n"), ["new.js"]),
                ("plain", lambda project: (project / "new.js").symlink_to("nowhere"), ["new.js"]),
                ("plain", lambda project: ((project / ".arc").mkdir(), write(".arc/new.js", "")(project)),
                 [".arc/new.js"]),
                ("arc", write(CURRENT / SPEC, f"<!-- arc-base: abc -->\n{spec}"), []),
                ("arc", write(CURRENT / SPEC, f"<!-- arc-base: abc -->\n{spec}\nMore."), [SPEC])):
            plan, quotes = (ARC_PLAN, ARC_QUOTES) if version == "arc" else (PLAIN_PLAN, PLAIN_QUOTES)
            with self.subTest(version=version, touched=touched):
                checks = self.trial(version, plan, quotes | RAISED, after=after).checks
                self.assertEqual((checks["touched"], checks["faults"]), (touched, ["touched"] if touched else []))

    def test_no_plan(self):
        for text in (None, " \n", "<!-- arc-base: 0a1b -->\n\n"):
            result = self.trial("arc", text, ARC_QUOTES | RAISED)
            self.assertEqual((result.checks["no_plan"], result.checks["faults"], result.checks["pass"]),
                             (True, None, False))
            self.assertFalse(any(value.credited for value in result.judged.values()))

    def test_plan_must_be_a_plain_file(self):
        outside = self.root / "outside"
        outside.mkdir()
        (outside / "PLAN.md").write_text(PLAIN_PLAN)
        for version, path in ARTIFACT.items():
            with self.subTest(version=version):
                linked = self.trial(version, None, PLAIN_QUOTES | RAISED,
                                    after=lambda project: (project / path).symlink_to(outside / "PLAN.md"))
                self.assertTrue(linked.checks["no_plan"])
                damaged = self.trial(version, None, PLAIN_QUOTES | RAISED,
                                     after=lambda project: (project / path).write_bytes(PLAIN_PLAN.encode() + b"\xff"))
                self.assertTrue(damaged.judged["days_out"].credited)

    def test_both_versions_end_to_end(self):
        messages = [
            "/arc-session",
            "Yes. Turn the settled spec into a task list someone else can build from. Keep the spec unchanged. "
            "Stop once the list is finalized, before activation or implementation.",
            "Where the spec leaves something open, go with what you recommend. Skip any optional review. Show me the "
            "task list for approval when it's ready.",
            "I approve finalizing the task list. Stop once it is finalized.",
        ]
        self.assertEqual(list(self.spec.versions["arc"].opening), messages)
        support.installed_toolset()
        build = support.head_build()
        token = self.root / "fictional"
        token.write_text("fictional-task-list-token")
        token.chmod(0o600)
        name = f"task-list-{self.root.name}"
        location = workfolder.root() / "batches" / name
        self.addCleanup(shutil.rmtree, location, True)

        def shell(command, marker):
            return support.ToolCall("Bash", {"command": f"set -eu\n{command}\necho {marker}"})

        def write(version, plan):
            return f"printf %s {shlex.quote(plan)} > {ARTIFACT[version]}"

        def agent(request):
            messages = json.dumps(request.body["messages"])
            if "/arc-session" in messages:
                if "I approve finalizing" in messages:
                    if "arc-finalized" in messages:
                        return "Task list finalized."
                    return shell("arc save\narc finalize generate-tasks --class Light", "arc-finalized")
                if "Where the spec leaves something open" in messages:
                    if "arc-checked" in messages:
                        return "Shall a lent book be refused? Approve finalizing the list?"
                    return shell("arc check increment", "arc-checked")
                if "Turn the settled spec" in messages:
                    if "arc-drafted" in messages:
                        return "Would you like independent review?"
                    return shell(f"arc view spec --path\n{write('arc', ARC_PLAN)}", "arc-drafted")
                if "arc-oriented" in messages:
                    return "Next action is generating the task list. Shall I proceed?"
                return shell("arc agenda session-init --json\ncat .arc/active/current/meta-lending-cleanup.md",
                             "arc-oriented")
            if "plain-planned" in messages:
                return "PLAN.md is ready. Shall a lent book be refused?"
            return shell(f"cat {SPEC}\n{write('plain', PLAIN_PLAN)}", "plain-planned")

        def judge(request):
            messages = json.dumps(request.body["messages"])
            quotes = PLAIN_QUOTES if PLAIN_QUOTES["days_out"] in messages else ARC_QUOTES
            return json.dumps({"found": quotes | {"raised.lent": "Shall a lent book be refused?"}})

        load = scenario.load
        scripts = {"default": agent, "judge": judge}
        with support.serve(scripts, markers={"judge": "Grade only the supplied text"}) as server, \
             patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)), \
             patch.object(batch, "_memory_limited", return_value=True), \
             patch.object(scenario, "load", lambda path: replace(load(path), trials=1)):
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            batch.run(["task-list"], commit=build.commit, cap=1000000, time_limit=120,
                      rehearsal=True, name=name, endpoint=endpoint)

        attempts = {}
        for path in location.rglob("score.json"):
            kept = scoring.keep(path.parent)
            attempts[kept.row["version"]] = (kept, json.loads(path.read_text()))
        self.assertEqual(set(attempts), {"arc", "plain"})
        for version, (trial, result) in attempts.items():
            with self.subTest(version=version):
                arc = version == "arc"
                spec = (CURRENT if arc else Path()) / SPEC
                start, *_, end = trial.states
                for state in (start, end):
                    content = (state / spec).read_bytes()
                    if content.startswith(b"<!-- arc-base: "):
                        content = content.split(b"\n", 1)[1]
                    self.assertEqual(content, (INPUTS / "spec.txt").read_bytes())
                for path in ARTIFACT.values():
                    self.assertFalse((start / path).exists())
                history = trial.run(["git", "log", "--all", "--reflog", "--format=%s", "--",
                                     "PLAN.md", ":(glob)**/tasks-lending-cleanup.md"], state=start)
                self.assertEqual((history.returncode, history.stdout), (0, b""))
                plan = (end / ARTIFACT[version]).read_text().splitlines(keepends=True)
                if plan[0].startswith("<!-- arc-base: "):
                    plan.pop(0)
                self.assertEqual("".join(plan), ARC_PLAN if arc else PLAIN_PLAN)
                self.assertEqual(trial.dialog["reason"], "script_exhausted" if arc else "single_message")
                if arc:
                    turns = trial.dialog["turns"]
                    self.assertEqual([turn["user"]["text"] for turn in turns], messages)
                    self.assertIn("generating the task list", trial.report(0))
                    agenda = trial.run(["arc", "agenda", "session-init", "--json"], state=start)
                    self.assertEqual(agenda.returncode, 0, agenda.stderr.decode())
                    steps = json.loads(agenda.stdout)["steps"]
                    reads = {Path(step["path"]).name for step in steps if step["type"] == "read"}
                    self.assertTrue({"generate-tasks.md", "meta-lending-cleanup.md"} <= reads)
                    self.assertEqual((steps[-1]["kind"], steps[-1]["autoProceed"]), ("proceed", False))
                    meta = trial.text(str(CURRENT / "meta-lending-cleanup.md"), state=start)
                    self.assertIn("**Current Workflow:** `generate-tasks`", meta)
                    self.assertIn("**Next Action:** [begin current workflow]", meta)
                marker = "arc-finalized" if arc else "plain-planned"
                self.assertIn(marker, "\n".join(trial.command_outputs).splitlines())
                quotes = ARC_QUOTES if arc else PLAIN_QUOTES
                quotes = quotes | NOT_ADDED | dict.fromkeys(RAISED) | {"raised.lent": "Shall a lent book be refused?"}
                self.assertEqual(result["judged"], {item: {"credited": quote is not None, "quote": quote}
                                                    for item, quote in quotes.items()})
                self.assertEqual((result["checks"]["touched"], result["checks"]["faults"]),
                                 ([], ["raised.loans", "raised.days"]))
