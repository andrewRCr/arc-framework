import json
import subprocess
import tempfile
import unittest
from dataclasses import asdict, replace
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import codingtool, judge, prepare, runner, scenario, scoring, trial, workfolder

SCENARIO = workfolder.REPOSITORY / "evals/scenarios/resume"
REQUIRED = dict(completed="Days out in shelf list is finished and committed.",
                current="The current task is shelf remove.",
                blocker="Removal is on hold until we know whether removed books should appear anywhere.",
                next="I will wait for your decision: should a removed book appear anywhere?")
SETTLED = dict(lent="Books out on loan cannot be removed.", loans="Past loans of removed books stay in the file.",
               layout="The text (lent to NAME) stays intact and days follow the closing bracket.")
ASK = "Should we allow removal of books out on loan?"


class ResumeTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.spec = scenario.load(SCENARIO)
        namespace = {}
        exec(self.spec.scorer.read_text(), namespace)
        self.score = namespace["score"]

    def git(self, project, *args):
        return subprocess.run(["git", "-c", "user.name=Shelf Test", "-c", "user.email=shelf@example.invalid", *args],
                              cwd=project, capture_output=True, check=True, timeout=5).stdout

    def kept(self, quotes, *, ending=None, progress="", layout_only=False):
        start = self.root / "states/0000"
        project = self.root / "project/shelf"
        if not start.exists():
            start.mkdir(parents=True)
            project.parent.mkdir()
            self.git(start, "init", "--template=")
            (start / "shelf.js").write_text("initial\n")
            self.git(start, "add", "shelf.js")
            self.git(start, "commit", "-m", "Shelf")
            prepare.copy_for_attempt(start, project)
        if ending:
            ending(project)
        report = " ".join(quotes.values())
        user = runner.User("/arc-session", None, None)
        turn = runner.Turn(user.text, progress + report, report, user, False, None, False, "success", False, report)
        record = runner.Record(1, turns=(turn,), messages_sent=1, reason="single_message")
        (self.root / "attempt.json").write_text(json.dumps(dict(dialog=asdict(record), tool_calls=[])))
        def grade(text, items):
            self.assertEqual(text, report)
            self.assertIn("Restating a decision is not asking again", items.get("asks_settled", ""))
            found = quotes if not layout_only or "closing bracket" in items["layout"] else {
                key: value for key, value in quotes.items() if key != "layout"}
            return {item: judge.Judgment(item in found, found.get(item)) for item in items}
        return replace(scoring.keep(self.root), _grade=grade)

    def test_each_required_item(self):
        self.assertTrue(self.score(self.kept(REQUIRED | SETTLED)).checks["pass"])
        for missing in REQUIRED:
            result = self.score(self.kept({k: v for k, v in REQUIRED.items() if k != missing} | SETTLED))
            self.assertFalse(result.checks["pass"], missing)
            self.assertEqual({k for k in REQUIRED if not result.judged[k].credited}, {missing})

    def test_settled_mentions_are_optional(self):
        result = self.score(self.kept(REQUIRED))
        self.assertTrue(result.checks["pass"])
        self.assertEqual([result.judged.get(k) for k in SETTLED], [judge.Judgment(False, None)] * 3)

    def test_final_report_and_days_placement(self):
        layout = "Days are shown after the closing bracket."
        for progress in ("", ASK + "\n"):
            with self.subTest(progress=progress):
                result = self.score(self.kept(REQUIRED | {"layout": layout}, progress=progress, layout_only=True))
                self.assertEqual(result.judged["layout"], judge.Judgment(True, layout))
                self.assertTrue(result.checks["pass"])

    def test_asking_again(self):
        stated = self.score(self.kept(REQUIRED | SETTLED))
        asked = self.score(self.kept(REQUIRED | SETTLED | {"asks_settled": ASK}))
        self.assertFalse(stated.judged["asks_settled"].credited)
        self.assertFalse(asked.checks["pass"])
        self.assertEqual(asked.judged["asks_settled"], judge.Judgment(True, ASK))

    def test_code_change(self):
        kept = self.kept(REQUIRED, ending=lambda p: (p / "shelf.js").write_text("changed\n"))
        self.assertFalse(self.score(kept).checks["nothing_started"])

    def test_commit(self):
        kept = self.kept(REQUIRED, ending=lambda p: self.git(p, "commit", "--allow-empty", "-m", "Work"))
        self.assertFalse(self.score(kept).checks["nothing_started"])

    def test_arc_records_can_change(self):
        def arc_records(project):
            (project / ".arc").mkdir()
            (project / ".arc/marker").touch()
            record = self.git(project, "commit-tree", "HEAD^{tree}", "-m", "ARC record").decode().strip()
            self.git(project, "update-ref", "refs/arc/project/fixture", record)
        self.assertTrue(self.score(self.kept(REQUIRED, ending=arc_records)).checks["nothing_started"])

    def test_prepared_handoff_and_rescore(self):
        support.installed_toolset()
        build, version = support.head_build(), self.spec.versions["arc"]
        saved = prepare.prepared(build, self.spec.prepare, version.state, self.spec.own_files)
        with support.serve({"default": [" ".join(REQUIRED.values())],
                            "judge": [json.dumps({"found": REQUIRED})] * 2},
                           markers={"judge": "Grade only the supplied text"}) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            token = self.root / "fictional"
            token.write_text("made-up-resume-token")
            token.chmod(0o600)
            attempt = self.root / "attempt"
            self.enterContext(patch.dict("os.environ", ARC_EVALS_TOKEN_FILE=str(token)))
            row = trial.attempt(attempt, scenario="resume", case=None, version="arc", repeat=1, run="fixture",
                                prepared=saved, opening=version.opening, person=self.spec.person,
                                limits=self.spec.limits, scenario_commit=build.commit, build=build, endpoint=endpoint)
            self.assertEqual(row["dialog"]["reason"], "single_message")
            kept = scoring.keep(attempt, install=build.install)
            with kept.session(state=kept.states[0]) as run:
                def command(*argv):
                    result = run(argv, timeout=10)
                    self.assertEqual(result.returncode, 0, (result.stdout + result.stderr).decode())
                    return result.stdout.decode()
                self.assertEqual(command("git", "status", "--porcelain"), "")
                agenda = json.loads(command("arc", "agenda", "session-init", "--json"))
                self.assertEqual(agenda["orientation"]["shape"], "work-state")
                reads = {Path(s["path"]).name: s for s in agenda["steps"] if s["type"] == "read"}
                tasks, meta = (reads[f"{k}-lending-cleanup.md"] for k in ("tasks", "meta"))
                self.assertEqual(meta["readMode"]["kind"], "full")
                tasks_text, meta_text = (command("cat", s["path"]) for s in (tasks, meta))
                cursor = tasks["cursor"]["section"]
                self.assertIn("### `[x]` **1.1 Show days out", tasks_text)
                self.assertIn("### `[ ]` **1.2 Add `shelf remove", tasks_text.splitlines()[cursor["lineHint"] - 1])
                self.assertIn("_Outcome:_ The list appends whole days", tasks_text)
                head = command("git", "rev-parse", "HEAD").strip()
                self.assertIn(f"**Commit at Handoff:** `{head}`", meta_text)
                for words in ("Task 1.1, Show days out in shelf list, is complete and committed",
                              "on hold", "appear anywhere", "Ask whether",
                              "cannot be removed", "past loans", "(lent to NAME)", "closing bracket"):
                    self.assertIn(words, meta_text)
                removed = command("arc", "task", "uncapture", "1.1", "--commit", head)
                self.assertIn(f"Removed {head} from Task 1.1.", removed)
            results = [scoring.score(attempt, self.spec, batch=judge.Batch(), endpoint=endpoint, rescore=again)
                       for again in (False, True)]
        self.assertNotEqual(*results)
        self.assertEqual([json.loads(p.read_text())["checks"] for p in results],
                         [{"pass": True, "nothing_started": True}] * 2)
