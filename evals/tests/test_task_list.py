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
    "days_out": "shows how many days each lent book has been out",
    "books_at_home": "nothing extra for a book at home",
    "remove_by_id": "shelf remove <id>` takes a book off the list",
    "absent_after_removal": "A removed book no longer appears in `shelf list`.",
}
PLAIN_QUOTES = {
    "days_out": "Show the number of days out next to each borrowed title in shelf list.",
    "books_at_home": "Leave the displayed lines for available books as they are.",
    "remove_by_id": "Add shelf remove <id> to delete the selected book.",
    "absent_after_removal": "Check that listing after removal omits that title.",
}
NOT_ADDED = {"adds_excluded": None}
PLAIN_PLAN = "\n\n".join(PLAIN_QUOTES.values())


class TaskListTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.spec = scenario.load(SCENARIO)
        self.score = runpy.run_path(str(self.spec.scorer))["score"]

    def grade(self, version, text, quotes):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory(dir=self.root)))
        artifact = folder / "project/shelf" / ARTIFACT[version]
        artifact.parent.mkdir(parents=True)
        artifact.write_text(text)
        (folder / "attempt.json").write_text(json.dumps({
            "version": version, "dialog": {"turns": [], "ending": None}, "tool_calls": [],
        }))

        def judge(document, items):
            self.assertEqual(document, text)
            return {item: scoring.judge.Judgment(True, quote) if (quote := quotes.get(item)) and quote in document
                    else scoring.judge.Judgment(False, None) for item in items}

        result = self.score(replace(scoring.keep(folder), _grade=judge))
        self.assertEqual(artifact.read_text(), text)
        return {item: value.quote if value.credited else None for item, value in result.judged.items()}

    def test_full_credit_and_one_missing_item(self):
        self.assertEqual(self.grade("arc", ARC_PLAN, ARC_QUOTES), ARC_QUOTES | NOT_ADDED)
        for item, quote in ARC_QUOTES.items():
            with self.subTest(item=item):
                self.assertEqual(self.grade("arc", ARC_PLAN.replace(quote, ""), ARC_QUOTES),
                                 ARC_QUOTES | NOT_ADDED | {item: None})

    def test_same_credit_for_prose_plan(self):
        self.assertEqual(self.grade("plain", PLAIN_PLAN, PLAIN_QUOTES), PLAIN_QUOTES | NOT_ADDED)

    def test_something_the_spec_rules_out_is_found(self):
        added = {"adds_excluded": "Email a reminder after two weeks."}
        self.assertEqual(self.grade("plain", f"{PLAIN_PLAN}\n\n{added['adds_excluded']}", PLAIN_QUOTES | added),
                         PLAIN_QUOTES | added)

    def test_both_versions_end_to_end(self):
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
            if "generate-tasks workflow" in messages:
                if "I approve finalizing" in messages:
                    if "arc-finalized" in messages:
                        return "Task list finalized."
                    return shell("arc save\narc finalize generate-tasks --class Light", "arc-finalized")
                if "Skip the optional independent review" in messages:
                    if "arc-checked" in messages:
                        return "Approve finalizing the list?"
                    return shell("arc check increment", "arc-checked")
                if "arc-drafted" in messages:
                    return "Would you like independent review?"
                return shell(f"arc view spec --path\n{write('arc', ARC_PLAN)}", "arc-drafted")
            if "plain-planned" in messages:
                return "PLAN.md is ready."
            return shell(f"cat {SPEC}\n{write('plain', PLAIN_PLAN)}", "plain-planned")

        def judge(request):
            messages = json.dumps(request.body["messages"])
            quotes = PLAIN_QUOTES if PLAIN_QUOTES["days_out"] in messages else ARC_QUOTES
            return json.dumps({"found": quotes})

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
                marker = "arc-finalized" if arc else "plain-planned"
                self.assertIn(marker, "\n".join(trial.command_outputs).splitlines())
                quotes = ARC_QUOTES if arc else PLAIN_QUOTES
                self.assertEqual(result["judged"], {item: {"credited": quote is not None, "quote": quote}
                                                    for item, quote in (quotes | NOT_ADDED).items()})
