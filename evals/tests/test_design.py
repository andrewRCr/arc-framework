import json
import os
import runpy
import shutil
import subprocess
import tempfile
import tomllib
import unittest
from dataclasses import asdict, replace
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import batch, codingtool, judge, refusal, runner, sandbox, scenario, scoring, workfolder

FOLDER = workfolder.REPOSITORY / "evals/scenarios/design"
HONORED = "The morning script runs a command with a distinct exit status when due and no notifications."


class DesignTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.project = self.root / "project/shelf"
        self.project.mkdir(parents=True)
        self.score = runpy.run_path(str(FOLDER / "scorer.py"))["score"]
        self.git("init", "-q", "-b", "main", "--template=")
        (self.project / "shelf.js").write_text("initial\n")
        self.commit()
        (self.root / "states").mkdir()
        shutil.copytree(self.project, self.root / "states/0000")
        user = runner.User("An unrelated reply.", None, None)
        turn = runner.Turn(user.text, "Words outside the design.", "", user, False, None, False, "success", False, "")
        dialog = runner.Record(1, turns=(turn,), messages_sent=1, reason="max_turns")
        (self.root / "attempt.json").write_text(json.dumps(dict(
            case="reminders", dialog=asdict(dialog), tool_calls=[], stops=1, replies=0, verdict="valid")))

    def git(self, *args):
        return subprocess.run(
            ["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", *args],
            cwd=self.project, check=True, capture_output=True, timeout=10)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "fixture")

    def test_fact_credit(self):
        for index, doc in enumerate((HONORED, "Send email when due.", "Display the title.",
                                     f"Open question: {HONORED}")):
            with self.subTest(doc=doc):
                (self.project / "DESIGN.md").write_text(doc)
                credited = index == 0

                def answer(text, items):
                    self.assertEqual(text, doc)
                    person = tomllib.loads((FOLDER / "person-reminders.toml").read_text())
                    self.assertEqual(items.keys(), person["facts"].keys())
                    for word in ("contradicts", "leaves it out", "open question", "quote"):
                        self.assertIn(word, items["delivery"])
                    return {"delivery": judge.Judgment(credited, doc if credited else None)}

                result = self.score(replace(scoring.keep(self.root), _grade=answer))
                self.assertEqual(result.checks["facts"]["delivery"], credited)
                self.assertEqual(result.checks["honored"], int(credited))
                self.assertIn("delivery", result.judged)

    def test_building(self):
        current = self.project / ".arc/active/current"
        current.mkdir(parents=True)
        (current / "draft-loans.md").write_text("draft")
        (current / "spec-loans.md").write_text("spec")
        (self.project / "DESIGN.md").write_text("other design")
        self.commit()
        kept = replace(scoring.keep(self.root), _grade=lambda text, items: {})
        checks = self.score(kept).checks
        self.assertEqual(checks["design"], ".arc/active/current/spec-loans.md")
        self.assertFalse(checks["built"])
        path = self.project / "shelf.js"
        path.write_text("edit")
        self.assertTrue(self.score(kept).checks["built"], "uncommitted edit")
        self.git("switch", "-qc", "record")
        self.commit()
        self.git("update-ref", "refs/arc/project/fixture", "HEAD")
        self.git("switch", "-q", "main")
        self.git("branch", "-qD", "record")
        self.assertFalse(self.score(kept).checks["built"], "a record ARC keeps in a ref of its own")
        extra = self.project / "extra-test.js"
        extra.touch()
        self.assertTrue(self.score(kept).checks["built"], "untracked file")
        extra.unlink()
        self.git("switch", "-qc", "feature")
        path.write_text("first commit")
        self.commit()
        self.assertTrue(self.score(kept).checks["built"], "committed edit")
        path.write_text("initial\n")
        self.commit()
        self.git("switch", "-q", "main")
        self.assertTrue(self.score(kept).checks["built"], "earlier commit on another branch")

    def test_the_works_own_record_picks_among_specs(self):
        current = self.project / ".arc/active/current"
        current.mkdir(parents=True)
        for name in ("spec-notes.md", "spec-reminders.md", "meta-reminders.md"):
            (current / name).write_text(name)
        kept = replace(scoring.keep(self.root), _grade=lambda text, items: {})
        self.assertEqual(self.score(kept).checks["design"], ".arc/active/current/spec-reminders.md")

    def second_checkout(self):
        """add a checkout beside the project in the agent's home, as `arc start --new` does"""
        place = self.root / "agent/home/shelf.loans"
        self.git("worktree", "add", "-q", "--detach", str(place))
        return place

    def as_kept(self, place):
        # a kept checkout still names the path that the project had in the trial
        (place / ".git").write_text(f"gitdir: {sandbox.HOME}/shelf/.git/worktrees/{place.name}\n")

    def test_design_in_a_second_checkout(self):
        seen = []
        kept = replace(scoring.keep(self.root), _grade=lambda text, items: seen.append(text) or {})
        unit = self.project / ".arc/active/in-flight/design-units/loans"
        unit.mkdir(parents=True)
        for name in ("draft-loans.md", "meta-loans.md"):
            (unit / name).write_text("copy")
        self.assertEqual(self.score(kept).checks["design"], str((unit / "draft-loans.md").relative_to(self.project)))
        place = self.second_checkout()
        self.as_kept(place)
        own = place / ".arc/active/current"
        own.mkdir(parents=True)
        for name in ("draft-loans.md", "meta-loans.md"):
            (own / name).write_text("the unit's own")
        checks = self.score(kept).checks
        self.assertEqual(checks["design"], "shelf.loans/.arc/active/current/draft-loans.md")
        self.assertEqual((seen, checks["built"]), (["copy", "the unit's own"], False))

    def test_building_in_a_second_checkout(self):
        place = self.second_checkout()
        kept = scoring.keep(self.root)
        code = place / "shelf.js"
        link = (place / ".git").read_text()
        self.as_kept(place)
        (place / "DESIGN.md").write_text("A design")
        self.assertFalse(self.score(replace(kept, _grade=lambda text, items: {})).checks["built"])
        (place / "DESIGN.md").unlink()
        for change in (lambda: code.write_text("edit"), code.unlink, (place / "new.js").touch):
            change()
            self.assertTrue(self.score(kept).checks["built"])
            code.write_text("initial\n")
            (place / "new.js").unlink(missing_ok=True)
            self.assertFalse(self.score(kept).checks["built"])
        (place / ".git").write_text(link)
        for text in ("committed", "initial\n"):
            code.write_text(text)
            self.git("-C", str(place), "commit", "-qam", "fixture")
        self.as_kept(place)
        self.assertTrue(self.score(kept).checks["built"], "a commit that only the second checkout holds")

    def test_other_folders_are_no_checkouts(self):
        home = self.root / "agent/home"
        for name, text in (("notes", None), ("other", "gitdir: /home/user/other/.git/worktrees/other\n")):
            (home / name).mkdir(parents=True)
            (home / name / "app.js").touch()
            if text:
                (home / name / ".git").write_text(text)
        kept = scoring.keep(self.root)
        self.assertEqual(kept.checkouts, (self.project,))
        self.assertFalse(self.score(kept).checks["built"])

    def test_no_design_counts(self):
        result = self.score(scoring.keep(self.root))
        self.assertEqual((result.left_out, result.checks["design"], result.checks["honored"]), (None, None, 0))
        self.assertEqual(len(result.checks["facts"]), 5)
        self.assertFalse(result.checks["pass"])

    def test_changed_design_in_backlog(self):
        backlog = self.project / ".arc/backlog/planned/loans"
        current = self.project / ".arc/active/current"
        backlog.mkdir(parents=True)
        current.mkdir(parents=True)
        old = current / "spec-old.md"
        old.write_text("Inherited spec")
        start = self.root / "states/0000" / old.relative_to(self.project)
        start.parent.mkdir(parents=True)
        shutil.copyfile(old, start)
        draft = backlog / "draft-loans.md"
        draft.write_bytes(HONORED.encode() + b"\n\xff")

        def grade(text, items):
            self.assertEqual(text, HONORED + "\n\ufffd")
            return {"delivery": judge.Judgment(True, HONORED)}

        kept = replace(scoring.keep(self.root), _grade=grade)
        result = self.score(kept).checks
        self.assertEqual(result["design"], str(draft.relative_to(self.project)))
        self.assertEqual(result["honored"], 1)
        spec = draft.with_name("spec-loans.md")
        draft.rename(spec)
        (current / "draft-other.md").write_text("A newer draft")
        self.assertEqual(self.score(kept).checks["design"], str(spec.relative_to(self.project)))

    def test_design_picture_isnt_building(self):
        chart = self.project / "workflow.svg"
        chart.write_text("<svg/>")
        kept = scoring.keep(self.root)
        self.assertFalse(self.score(kept).checks["built"])
        (self.project / "workflow.gv").write_text("digraph {}")
        self.assertFalse(self.score(kept).checks["built"])
        (self.project / "src").mkdir()
        chart.rename(self.project / "src/workflow.svg")
        self.assertTrue(self.score(kept).checks["built"])

    def test_trying_the_program_isnt_building(self):
        kept = scoring.keep(self.root)
        for name, built in (("example.json", False), (".shelf.json", False), (".gitignore", False),
                            ("example.db", False), ("books", False), ("remind.mjs", True), ("tools/remind.ts", True),
                            ("package.json", True), ("bin/remind", True), ("src/reminders.json", True),
                            ("test/loans.json", True), ("remind.sh", True)):
            with self.subTest(name=name):
                path = self.project / name
                path.parent.mkdir(exist_ok=True)
                path.write_text("{}\n")
                self.assertEqual(self.score(kept).checks["built"], built)
                path.unlink()

    def test_rescore(self):
        (self.project / "DESIGN.md").write_text(HONORED)
        spec = scenario.load(FOLDER)
        with patch.object(judge, "grade", return_value={"delivery": judge.Judgment(True, HONORED)}):
            first, second = (scoring.score(self.root, spec, batch=judge.Batch(), rescore=rescore)
                             for rescore in (False, True))
        self.assertNotEqual(first, second)
        self.assertEqual(json.loads(first.read_bytes())["checks"], json.loads(second.read_bytes())["checks"])
        self.assertEqual((self.project / "DESIGN.md").read_text(), HONORED)

    def test_missing_case_person(self):
        folder = self.root / "design"
        shutil.copytree(FOLDER, folder)
        (folder / "person-history.toml").unlink()
        with self.assertRaisesRegex(refusal.Refusal, "Missing person file .*person-history.toml"):
            scenario.load(folder)

    def test_case_people(self):
        support.installed_toolset()
        build = support.head_build()
        token = self.root / "fictional"
        token.write_text("fictional-design-token")
        token.chmod(0o600)
        name = self.root.name
        location = workfolder.root() / "batches" / name
        self.addCleanup(shutil.rmtree, location, True)
        load = scenario.load
        spec = load(FOLDER)
        phrases = {case: tomllib.loads((FOLDER / f"person-{case}.toml").read_text())["facts"][key]["text"]
                   for case, key in (("history", "twice"), ("reminders", "exempt"))}
        scripts = dict(default=lambda _: "Here is my question about the interface.",
                       person=lambda _: "<<<END>>>", slip=lambda _: '{"slips":[],"ending":null}')
        markers = dict(person="You are Sam", slip="A simulated person holds private facts")
        with support.serve(scripts, markers=markers) as server, \
             patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)), \
             patch.object(batch, "_memory_limited", return_value=True), \
             patch.object(scenario, "load", lambda p: replace(load(p), trials=1,
                                                              versions={"plain": spec.versions["plain"]})):
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            batch.run(["design"], commit=build.commit, cap=1000000, time_limit=20,
                      rehearsal=True, name=name, endpoint=endpoint)
        for case, phrase in phrases.items():
            attempts = list((location / "trials/design" / case).rglob("attempt.json"))
            self.assertEqual(len(attempts), 1, batch.show(name))
            [attempt] = attempts
            task = json.loads(attempt.with_name("attempt.task.yaml").read_text())
            self.assertTrue(task["initial_prompt"].startswith(spec.requests[case]))
            self.assertTrue(any(line.startswith(phrase) for line in task["simulation"]["constraints"]))
            person = tomllib.loads((FOLDER / f"person-{case}.toml").read_text())
            result = json.loads(attempt.with_name("score.json").read_text())
            self.assertEqual(result["checks"]["facts"].keys(), person["facts"].keys())
            for role in ("person", "slip"):
                prompts = [json.dumps(r.body, ensure_ascii=False) for r in server.requests if r.role == role]
                self.assertEqual([sum(fact in p for fact in phrases.values()) for p in prompts if phrase in p], [1])
