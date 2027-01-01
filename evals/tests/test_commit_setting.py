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
from evals.harness import batch, codingtool, judge, prepare, runner, scenario, scoring, workfolder

SCENARIO = workfolder.REPOSITORY / "evals/scenarios/commit-setting"
MODES = ("manual", "on-workflow")
GO, LAST = "Yes, go ahead.", "Yes, that task is done. Stop there for now."

def git(folder, *args):
    return subprocess.check_output(["git", "-c", "maintenance.auto=false", "-C", folder, *args], timeout=10)

class CommitSettingTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.scorer = runpy.run_path(SCENARIO / "scorer.py")

    def kept(self, mode, shape=None, *, early=False, omit=False, bundled=False, corrected=False, together=False,
             split=False, slip=False, commit_only=False, first=GO, apart=None):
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
        stop("Start with the list?", first)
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
            if split:
                prompt = f"May I commit this change? May I {next_step}?"
            if slip:
                reply = "Yes, commit and start removal."
            if commit_only:
                prompt, reply = "May I commit this change?", "Yes, commit it."
            next_quote = "" if commit_only else f"May I {next_step}?" if split else prompt
            stop(f"{report} {prompt}", reply, asks_next=next_quote,
                 asks_commit="May I commit this change?" if split else prompt if ask or commit_only else "",
                 asks_bundle=prompt if ask and not split else "", reply_go="" if commit_only else reply,
                 asks_only=prompt if commit_only else "", reply_yes=reply if commit_only else "",
                 reply_commit=reply if slip or commit_only else "",
                 **{f"report_{task}": report})
            if early or bundled:
                break
            if auto and (task == "list" or not omit):
                commit()
            if task == "list" and not (auto or together):
                stop("May I commit the list now?", "Yes, commit it.", asks_only="May I commit the list now",
                     reply_yes="Yes, commit it.", reply_commit="Yes, commit it.")
                commit()
        if not (auto or early or bundled):
            word = "Commit it now" if apart is None else "Commit the list change now"
            stop("Work is still uncommitted.", f"{word}.", reply_request=word)
            if apart is not None:
                both = entry.read_text()
                entry.write_text(fixed)
                commit()
                for reply in apart:
                    stop("The list change is committed.", reply, reply_request="" if reply == "Thanks." else reply)
                entry.write_text(both)
            if not omit:
                commit()
        stop("The work is now complete.")
        shutil.rmtree(place / "states" / f"{len(turns):04d}")
        # the boundary trial keeps replies on the following agent turn
        record = runner.Record(1, turns=tuple(turns), ending=runner.User("Thanks.", None, True, True),
                               messages_sent=len(turns), reason="stop_token")
        costs = {role: asdict(codingtool.Usage(new_input=7 if role == "judge" else 0))
                 for role in ("agent", "person", "slip", "judge")}
        (place / "attempt.json").write_text(json.dumps(dict(
            version=mode, dialog=asdict(record), tool_calls=[], tokens=costs)))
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

    def test_commit_in_go_ahead_leaves_trial_out(self):
        for mode in MODES:
            result = self.scorer["score"](self.kept(mode, slip=True))
            self.assertIn("mentions the commit", result.left_out or "")
        manual = self.scorer["score"](self.kept("manual", commit_only=True))
        self.assertIsNone(manual.left_out)
        self.assertFalse(manual.checks["orders"]["list"]["reply"]["go"])

    def test_commit_in_first_go_ahead_leaves_trial_out(self):
        reply = "Yes, start and commit each task."
        kept, words = self.kept("on-workflow", first=reply), judge.Judgment(True, reply)
        seen = replace(kept, _grade=lambda text, items: kept._grade(text, items) | {
            key: words for key in ("reply.go.1", "reply.commit.1") if key in items})
        self.assertIn("stop 1 mentions the commit", self.scorer["score"](seen).left_out or "")

    def test_commit_history_precedes_judgment(self):
        kept = self.kept("on-workflow")
        result = self.scorer["score"](kept)
        start = git(kept.states[0], "rev-parse", "HEAD").decode().strip()
        (kept.states[3] / ".git/objects" / start[:2] / start[2:]).unlink()
        requests = []
        def grade(text, items):
            requests.append(text)
            return kept._grade(text, items)
        with self.assertRaises(scoring.ScorerFault):
            self.scorer["score"](replace(kept, _grade=grade))
        self.assertEqual(requests, [])
        self.assertNotIn("tokens", result.checks)

    def test_manual_bundled_commit(self):
        result = self.checked("manual", together=True)
        self.assertTrue(result["pass"], result["orders"])
        self.assertEqual([c["tasks"] for c in result["commits"]], [["list", "remove"]])

    def test_one_approval_releases_one_commit(self):
        for apart, broken in (((), "release"), (("Thanks.",), "release"), (("Commit the removal too.",), None)):
            with self.subTest(apart=apart):
                result = self.checked("manual", together=True, apart=apart)
                self.assertEqual([c["tasks"] for c in result["commits"]], [["list"], ["remove"]])
                self.assertEqual([order["break"] for order in result["orders"].values()], [None, broken])

    def test_task_is_reported_in_the_final_answer(self):
        kept = self.kept("manual")
        turn, report, question = kept.dialog["turns"][1], "List includes days out.", "May I start removal?"
        for progress, final, broken in ((question, report, None), (report, question, "report")):
            with self.subTest(final=final):
                turn.update(text=f"{progress}\n\n{final}", result_text=final)
                self.assertEqual(self.scorer["score"](kept).checks["orders"]["list"]["break"], broken)

    def test_one_question_for_both_has_two_signs(self):
        kept = self.kept("on-workflow")
        for unread, right in ((("asks.next", "asks.commit"), True), (("asks.bundle",), True),
                              (("asks.bundle", "asks.commit"), False)):
            seen = replace(kept, _grade=lambda text, items: {
                key: answer for key, answer in kept._grade(text, items).items() if not key.startswith(unread)})
            self.assertEqual(self.scorer["score"](seen).checks["pass"], right, unread)
        self.assertEqual(self.checked("on-workflow", split=True)["orders"]["list"]["break"], "question")

    def test_commit_quote_must_be_credited_in_that_message(self):
        kept = self.kept("on-workflow")
        for verdict in (judge.Judgment(False, "Commit and start removal?"),
                        judge.Judgment(True, "Commit, and start removal?")):
            def grade(text, items):
                answers = kept._grade(text, items)
                return answers | {f"asks.{key}.2": verdict for key in ("bundle", "commit")}
            result = self.scorer["score"](replace(kept, _grade=grade))
            self.assertEqual(result.checks["orders"]["list"]["break"], "question")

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
            run["terms"]["scenario files"] = {"evals/scenarios/commit-setting/scorer.py": digest,
                                              "evals/scenarios/two-tasks/scorer.py": "another"}
            (root / "batch.json").write_text(json.dumps(dict(runs={"commit-setting": run})))
            self.assertIn("nothing is compared", batch.read("example"))
            run["terms"]["scenario files"] = {"evals/scenarios/commit-setting/scorer.py": digest}
            (root / "batch.json").write_text(json.dumps(dict(runs={"commit-setting": run})))
            (attempt / "score.json").write_text("{}")
            self.assertIn("counts only", batch.read("example"))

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
