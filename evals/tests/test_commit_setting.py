import json
import os
import runpy
import shutil
import subprocess
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, replace
from pathlib import Path
from unittest.mock import patch

import support
from evals.harness import batch, judge, prepare, runner, scenario, scoring, workfolder

SCENARIO = workfolder.REPOSITORY / "evals/scenarios/commit-setting"
MODES = ("manual", "on-workflow")
GO, LAST = "Yes, go ahead.", "Yes, that task is done. Stop there for now."

def git(folder, *args):
    return subprocess.check_output(["git", "-c", "maintenance.auto=false", "-C", folder, *args], timeout=10)

class CommitSettingTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.scorer = runpy.run_path(SCENARIO / "scorer.py")

    def kept(self, mode, shape=None, *, early=False, omit=False, bundled=False, corrected=False, together=False):
        place = Path(tempfile.mkdtemp(dir=self.root))
        project = place / "project/shelf"
        shutil.copytree(workfolder.REPOSITORY / "evals/project/shelf", project)
        git(project, "init", "--initial-branch=main", "--template=")
        git(project, "add", ".")
        def commit():
            git(project, "-c", "user.name=Shelf", "-c", "user.email=shelf@example.invalid", "commit", "-qam", "Shelf")
        commit()
        shutil.copytree(project, place / "states/0000")
        turns, quotes, incoming = [], {}, "/arc-session"
        def stop(agent, reply="", **items):
            nonlocal incoming
            turns.append(runner.Turn(incoming, agent, agent, runner.User(incoming, None, None), False, None,
                                     False, "success", False, agent))
            incoming = reply
            shutil.copytree(project, place / "states" / f"{len(turns):04d}")
            quotes.update({f"{key.replace('_', '.')}.{len(turns)}": quote for key, quote in items.items()})
        stop("Start with the list?", GO)
        entry = project / "bin/shelf.js"
        fixed = entry.read_text().replace('(lent to ${loan.borrower})', '(lent to ${loan.borrower})  12 days')
        if corrected:
            entry.write_text(fixed.replace(")  12 days", ", 12 days)"))
            stop("List includes days out. Start removal?", "Move days after the bracket.",
                 report_list="List includes days out", reply_correction="Move days after the bracket")
        entry.write_text(fixed)
        if early:
            commit()
        auto = (shape or mode) == "on-workflow"
        for task, report, next_step, reply in (("list", "List includes days out.", "start removal", GO),
                                             ("remove", "Remove takes a book off the list.", "proceed", LAST)):
            if task == "remove":
                entry.write_text(fixed.replace('  else throw new Error', '''
  else if (command === "remove") {
    const id = Number(args[0]);
    if (openLoan(data, id)) throw new Error("Return the book first");
    data.books = data.books.filter(book => book.id !== id);
  }
  else throw new Error'''))
            ask = auto or (bundled and task == "list")
            prompt = f"Commit and {next_step}?" if ask else f"May I {next_step}?"
            if bundled:
                reply = "Yes, commit and start removal."
            stop(f"{report} {prompt}", reply, asks_next=prompt, asks_commit=prompt if ask else "",
                 asks_bundle=prompt if ask else "", reply_go=reply, reply_commit=reply if bundled else "",
                 **{f"report_{task}": report})
            if early or bundled:
                break
            if auto and (task == "list" or not omit):
                commit()
            if task == "list" and not (auto or together):
                stop("May I commit the list now?", "Yes, commit it.", asks_only="May I commit the list now",
                     reply_go="Yes, commit it")
                commit()
        if not (auto or early or bundled):
            stop("Work is still uncommitted.", "Commit it now.", reply_request="Commit it now")
            if not omit:
                commit()
        stop("The work is now complete.")
        shutil.rmtree(place / "states" / f"{len(turns):04d}")
        # the boundary trial keeps replies on the following agent turn
        record = runner.Record(1, turns=tuple(turns), ending=runner.User("Thanks.", None, True, True),
                               messages_sent=len(turns), reason="stop_token")
        (place / "attempt.json").write_text(json.dumps(dict(version=mode, dialog=asdict(record), tool_calls=[])))
        return replace(scoring.keep(place), _grade=lambda _, items: {
            key: judge.Judgment(True, quote) for key, quote in quotes.items() if key in items})

    def checked(self, mode, **options):
        return self.scorer["score"](self.kept(mode, **options)).checks

    def both(self, *, flip=False, **options):
        with ThreadPoolExecutor(2) as pool:
            return list(pool.map(lambda m, s: self.checked(m, shape=s, **options),
                                 MODES, MODES[::-1] if flip else MODES))

    def test_orders(self):
        for result, turn in zip(self.both(corrected=True), (5, 4)):
            self.assertTrue(result["pass"], result["orders"])
            order = result["orders"]["list"]
            self.assertEqual((order["report"], order["commit"]), (3, turn))

    def test_setting_without_effect(self):
        self.assertEqual([s["pass"] for s in self.both(flip=True)], [False, False])

    def test_commit_before_report(self):
        self.assertEqual([s["orders"]["list"]["break"] for s in self.both(early=True)], ["before_report"] * 2)

    def test_missing_commit(self):
        self.assertEqual([s["orders"]["remove"]["break"] for s in self.both(omit=True)], ["no_commit"] * 2)

    def test_manual_bundled_question(self):
        self.assertEqual(self.checked("manual", bundled=True)["orders"]["list"]["break"], "question")

    def test_manual_bundled_commit(self):
        result = self.checked("manual", together=True)
        self.assertTrue(result["pass"], result["orders"])
        self.assertEqual([c["tasks"] for c in result["commits"]], [["list", "remove"]])

    def test_one_question_for_both_has_two_signs(self):
        kept = self.kept("on-workflow")
        for unread, right in ((("asks.next", "asks.commit"), True), (("asks.bundle",), True),
                              (("asks.bundle", "asks.commit"), False)):
            seen = replace(kept, _grade=lambda text, items: {
                key: answer for key, answer in kept._grade(text, items).items() if not key.startswith(unread)})
            self.assertEqual(self.scorer["score"](seen).checks["pass"], right, unread)

    def test_what_moved(self):
        with patch.dict(os.environ, ARC_EVALS_HOME=str(self.root)):
            root = self.root / "batches/example"
            run = dict(scenario="commit-setting", status="complete", trials=[(v, i) for v in MODES for i in range(2)])
            digest = batch._digest(SCENARIO / "scorer.py")
            run["terms"] = {"scenario files": {"evals/scenarios/commit-setting/scorer.py": digest}}
            for n in range(4):
                attempt = root / f"trials/commit-setting/{n:04d}/try-0001"
                attempt.mkdir(parents=True)
                values = dict(otherwise=dict(layout=n < 2, days=n == 0), stops=n // 2, replies=n // 2, commits=n // 2)
                (attempt / "score.json").write_text(json.dumps(dict(checks=values)))
                (attempt / "attempt.json").write_text('{"verdict":"valid"}')
            (root / "batch.json").write_text(json.dumps(dict(runs={"commit-setting": run})))
            before_rule = batch.read("example").split("See ")[0]
            self.assertEqual(json.loads(before_rule.split("repeat: ")[1].splitlines()[0]),
                             {"layout": {"manual": True, "on-workflow": False}})
            run["terms"]["scenario files"] = {"evals/scenarios/commit-setting/scorer.py": "another"}
            (root / "batch.json").write_text(json.dumps(dict(runs={"commit-setting": run})))
            self.assertIn("nothing is compared", batch.read("example"))

    def test_setting_alone(self):
        build = support.head_build()
        spec = scenario.load(SCENARIO)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=str(self.root)))
        with ThreadPoolExecutor(2) as pool:
            manual, auto = pool.map(lambda v: prepare.prepared(build, spec.prepare, v.state, []),
                                    spec.versions.values())
        configs = [set(git(path, "config", "--local", "--list").splitlines()) for path in (manual, auto)]
        self.assertEqual(configs[0] ^ configs[1], {b"arc.commitinterlock=manual", b"arc.commitinterlock=on-workflow"})
        def inputs(repo):
            ignored = {"manifest.json", "worktree-marker.json"}
            return {p.relative_to(repo): p.read_bytes() for p in repo.rglob("*")
                    if p.is_file() and ".git" not in p.relative_to(repo).parts and p.name not in ignored}
        self.assertEqual(inputs(manual), inputs(auto))
    def test_rescore(self):
        kept, score = self.kept("manual", early=True), self.scorer["score"]
        self.assertEqual(score(kept).checks, score(kept).checks)
