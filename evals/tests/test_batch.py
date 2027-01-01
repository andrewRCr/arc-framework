import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import contextmanager
from dataclasses import asdict
from multiprocessing import get_context
from pathlib import Path
from threading import Event, main_thread
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import arcbuild, batch, codingtool, passages, prepare, refusal, reviewcase, runner, sandbox
from evals.harness import scenario, slipcheck, toolset, validity, workfolder

FACT = "The west shelf cannot hold more than twenty books all at once."
SETTINGS = """source = ["packages"]
own_files = []
trials = 3
seconds = 20
turn_seconds = 10
steps = 20
allowed_stops = ["single_message"]
[versions.plain]
opening = "Describe the shelf."
state = "plain"
arc = false
"""
ARC = """
[versions.arc]
opening = "Describe the shelf using ARC."
state = "arc"
arc = true
"""


class BatchTests(unittest.TestCase):
    def setUp(self):
        if self._testMethodName in (
                "test_real_usage_limit_and_resume", "test_stop_holds_back_a_trial_in_preparation",
                "test_stop_holds_back_a_trial_behind_its_proxy"):
            self.installed = support.installed_toolset()
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.home = self.root / "work"
        self.location = self.home / "batches/example"
        self.lock = self.repo / "evals/requirements.lock"
        self.default = self.make("shelf")
        self.lock.write_bytes(toolset.LOCK.read_bytes())
        self.prepared = self.root / "shelf"
        self.prepared.mkdir()
        self.git("init", "-q", str(self.prepared))
        self.git("init", "-q")
        self.save()
        token = self.root / "fictional"
        token.write_text("fictional-batch-token")
        token.chmod(0o600)
        for manager in (
            patch.dict(os.environ, ARC_EVALS_HOME=str(self.home), ARC_EVALS_TOKEN_FILE=str(token)),
            patch.object(workfolder, "REPOSITORY", self.repo), patch.object(toolset, "LOCK", self.lock),
            patch.object(arcbuild, "build", side_effect=lambda name: arcbuild.Build(
                self.git("rev-parse", name), self.repo, self.root)),
            patch.object(prepare, "prepared", return_value=self.prepared),
            patch.object(toolset, "check", return_value=toolset.Toolset(
                Path(sys.executable), self.root, self.root, self.root, "runner", "program", "lock")),
            patch.object(codingtool, "unplaced_tools", return_value=set()),
            patch.object(batch, "_memory_limited", return_value=True),
        ):
            self.enterContext(manager)
        self.turns, self.slips, self.scores = [], [], []
        self.actions = batch.Actions(self.attempt, self.slip, self.score)

    def git(self, *args):
        return subprocess.run(
            ["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", *args],
            cwd=self.repo, check=True, text=True, capture_output=True, timeout=10,
        ).stdout.strip()

    def save(self):
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")
        return self.git("rev-parse", "HEAD")

    def make(self, name, settings=SETTINGS):
        folder = self.repo / "evals/scenarios" / name
        folder.mkdir(parents=True, exist_ok=True)
        for filename in ("mark.md", "rule.md", "prepare.py"):
            (folder / filename).touch()
        (folder / "scorer.py").write_text("from evals.harness import scoring\n"
                                          "def score(trial):\n    return scoring.Score(checks={}, judged={})\n")
        (folder / "scenario.toml").write_text(settings)
        return folder

    def start(self, *selectors, **kwargs):
        options = dict(commit="HEAD", cap=1000, time_limit=20, name="example", actions=self.actions)
        return batch.run(selectors or ("shelf",), **(options | kwargs))

    def resume(self, **kwargs):
        return batch.resume("example", **(dict(actions=self.actions) | kwargs))

    def state(self):
        return json.loads((self.location / "batch.json").read_bytes())

    def records(self):
        return [json.loads(path.read_bytes()) for path in sorted(self.location.rglob("attempt.json"))]

    def kinds(self):
        return [row.get("verdict") for row in self.records()]

    def write_use(self, folder, role, use=1, limit=False, model=None, effort=None):
        record = folder / role / "home/.claude/projects/shelf/dialog.jsonl"
        record.parent.mkdir(parents=True, exist_ok=True)
        # the pin writes one assistant line per block, as in the session tests
        row = dict(type="assistant", effort=effort, message=dict(
            id=folder.name + role, model=model or codingtool.MODELS[role],
            content=[dict(type="text", text="A shelf.")], usage=dict(input_tokens=use)))
        rows = [dict(type="user", message=dict(content="Opening.")), row]
        if limit:
            rows.append(dict(isApiErrorMessage=True, error="rate_limit"))
        record.write_text("".join(json.dumps(item) + "\n" for item in rows))

    def attempt(self, folder, *, scenario, case, version, repeat, run, scenario_commit, stop, **kwargs):
        self.turns.append((scenario, case, version, repeat))
        outcome = kwargs.pop("outcome", "valid")
        folder.mkdir(parents=True)
        self.write_use(folder, "agent", limit=outcome == "limit")
        user = runner.User("Opening.", None, None)
        turn = runner.Turn(user.text, "A shelf.", "", user, False, None, False, "success", False, "A shelf.")
        dialog = runner.Record(1, turns=(turn,), reason="wrong" if outcome == "void" else "single_message")
        # the row and nested dialog follow trial.attempt; sessions supply usage and the validity evidence
        row = dict(scenario=scenario, case=case, version=version, repeat=repeat, run=run,
                   scenario_commit=scenario_commit, dialog=asdict(dialog), ended_early=stop())
        (folder / "attempt.json").write_text(json.dumps(row))
        return row

    def slip(self, record, facts, *, folder, **kwargs):
        self.slips.append(folder)
        return slipcheck.SlipResult()

    def score(self, folder, scenario, **kwargs):
        self.scores.append(folder)
        score = folder / "score.json"
        score.write_text('{"checks":{"pass":true}}')
        return score

    def script(self, *outcomes):
        sequence = iter(outcomes)
        self.actions = batch.Actions(lambda folder, **kw: self.attempt(
            folder, **kw, outcome=next(sequence, "valid")), self.actions.slip, self.actions.score)

    def test_cap_at_admission(self):
        self.start(cap=1)
        self.assertEqual(len(self.turns), 1)
        self.assertIn("token cap", batch.show("example").lower())
        self.resume(cap=3)
        self.assertEqual(len(self.turns), 3)
        self.assertEqual(self.state()["cap_changes"], [[1, 3]])

    def test_void_and_interrupted_use(self):
        self.script("void", "limit")
        self.start(cap=2)
        self.resume()
        self.assertEqual(self.kinds(), ["void", "cut short"])
        self.assertEqual(len(self.turns), 2)

    def test_limits_required(self):
        for values, expected in ((dict(cap=None), "--cap"), (dict(time_limit=None), "--time-limit")):
            with self.subTest(values=values), self.assertRaisesRegex(refusal.Refusal, expected):
                self.start(**values)
        with patch.object(batch, "_memory_limited", return_value=False):
            with self.assertRaisesRegex(refusal.Refusal, "systemd-run --user --scope -p MemoryMax=.*MemorySwapMax=0"):
                self.start()
        self.assertEqual(self.turns, [])

    def test_folder_discovery(self):
        loaded = scenario.load(self.default)
        self.assertEqual(loaded.scorer, self.default / "scorer.py")
        self.start()
        self.assertEqual({row["scenario"] for row in self.records()}, {"shelf"})
        self.assertIn("evals/scenarios/shelf/rule.md", batch.read("example"))

    def test_settings_refuse_typos_and_omissions(self):
        for old, new, field in (("steps = 20\n", "", "steps"), ("turn_seconds", "turn_second", "turn_second"),
                                ("arc = false", "arc = false\narcc = false", "arcc")):
            with self.subTest(field=field):
                self.make("shelf", SETTINGS.replace(old, new))
                with self.assertRaisesRegex(refusal.Refusal, field):
                    scenario.load(self.default)

    def test_clean_counting_and_dirty_rehearsal(self):
        for index, (file, staged) in enumerate(((self.default / "rule.md", False), (self.lock, True),
                                                (self.default / "extra.txt", False))):
            with self.subTest(file=file):
                file.write_text("# change")
                if staged:
                    self.git("add", str(file))
                with self.assertRaisesRegex(refusal.Refusal, file.name):
                    self.start(name=f"counting-{index}")
                turn_count = len(self.turns)
                self.start(name="example", rehearsal=True)
                self.assertGreater(len(self.turns), turn_count)
                self.assertTrue(all(row["rehearsal"] for row in self.records()))
                self.location.rename(self.location.with_name(f"rehearsal-{index}"))
                self.git("reset", "-q", "HEAD")
                self.git("checkout", "--", ".")
                if file.name == "extra.txt":
                    file.unlink()

    def test_only_a_rehearsal_comes_before_the_mark(self):
        (self.default / "mark.md").unlink()
        self.save()
        with self.assertRaisesRegex(refusal.Refusal, "needs its mark"):
            self.start()
        self.assertEqual(self.turns, [])
        self.start(rehearsal=True)
        self.assertEqual(len(self.turns), 3)

    def test_first_trial_can_resume(self):
        self.start(first_trial=True)
        run_name = self.records()[0]["run"]
        self.assertEqual(len(self.turns), 1)
        self.assertIn("first trial", batch.show("example").lower())
        self.resume()
        self.assertEqual(len(self.turns), 3)
        self.assertEqual({row["run"] for row in self.records()}, {run_name})

    def test_first_trial_stop_waits_for_its_score(self):
        def limited(folder, spec, **kwargs):
            kwargs["batch"]._stopped = runner.USAGE_LIMIT

        self.start(first_trial=True, actions=batch.Actions(self.attempt, self.slip, limited))
        self.assertIn("usage limit", batch.show("example").lower())
        self.resume()
        self.assertEqual((len(self.turns), len(self.scores)), (1, 1))
        self.assertIn("first trial", batch.show("example").lower())
        self.resume()
        self.assertEqual((len(self.turns), len(self.scores)), (3, 3))

    def test_arc_first_even_if_listed_second(self):
        self.make("shelf", SETTINGS + ARC)
        self.save()
        self.start(first_trial=True)
        self.assertEqual([row["version"] for row in self.records()], ["arc"])
        self.resume()
        self.assertEqual([turn[2:] for turn in self.turns], [(v, i) for i in (1, 2, 3) for v in ("arc", "plain")])

    def test_case_runs_are_independent(self):
        self.make("shelf", 'cases = ["red", "blue"]\n' + SETTINGS)
        self.save()
        self.start("shelf", first_trial=True)
        rows = self.records()
        self.assertEqual({row["case"] for row in rows}, {"red", "blue"})
        self.assertEqual(len({row["run"] for row in rows}), 2)
        batch.drop("example", "shelf/red", reason="Withdraw red")
        self.resume()
        self.assertEqual([row["case"] for row in self.records()].count("red"), 1)
        self.assertEqual([row["case"] for row in self.records()].count("blue"), 3)

    def test_real_usage_limit_and_resume(self):
        self.make("shelf", SETTINGS.replace("trials = 3", "trials = 1"))
        self.save()
        scripts = {"default": [support.UsageLimit(), "A shelf."]}
        with patch.object(toolset, "check", return_value=self.installed), support.serve(scripts) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            started = time.monotonic()
            # leave the real supervisor running even if the SDK returns the limit immediately
            held = runner._SUPERVISE.replace("raise SystemExit", "import signal\nsignal.pause()\nraise SystemExit")
            with patch.object(runner, "_SUPERVISE", held):
                self.start(actions=batch.Actions(), endpoint=endpoint, time_limit=8)
            self.assertLess(time.monotonic() - started, 6)
            self.assertEqual(self.kinds(), ["cut short"])
            self.assertEqual(sum(r.message for r in server.requests), 1)
            self.resume(actions=batch.Actions(), endpoint=endpoint)
        self.assertEqual(self.kinds(), ["cut short", "valid"])
        self.assertEqual(sum(r.message for r in server.requests), 2)

    def test_limit_holds_calls(self):
        self.script("valid", "limit")
        self.start()
        self.assertEqual(len(self.turns), 2)
        self.assertEqual(len(self.slips), 1)
        self.assertEqual(self.scores, [])
        self.resume()
        self.assertEqual(len(self.scores), 3)

    def test_cut_short_does_not_use_retry(self):
        self.script("void", "limit", "valid")
        self.start()
        self.resume()
        self.assertEqual(self.kinds()[:3], ["void", "cut short", "valid"])
        self.assertEqual(self.records()[2]["repeat"], 1)

    def saved(self, name, key):
        """an event for the first save of a file of this name with a value under this key"""
        seen, write = Event(), batch._write

        def published(path, value):
            write(path, value)
            if path.match(name) and value.get(key):
                seen.set()

        self.enterContext(patch.object(batch, "_write", side_effect=published))
        return seen

    def parallel_voids(self):
        entered, stopped = Event(), self.saved("batch.json", "stop")
        completed = []

        def play(folder, **kw):
            if kw["repeat"] == 1:
                entered.set()
                self.assertTrue(stopped.wait(5), "the later attempts must decide while the first is running")
                completed.append(kw["stop"]())
                return self.attempt(folder, **kw)
            self.assertTrue(entered.wait(5))
            return self.attempt(folder, **kw, outcome="void")

        self.start(parallel=2, actions=batch.Actions(play, self.slip, self.score))
        return completed

    def test_three_voids_stop_in_decision_order(self):
        self.parallel_voids()
        self.assertEqual(self.kinds().count("void"), 3)
        self.assertIn("three void", batch.show("example").lower())

    def test_valid_between_voids_resets(self):
        self.script("void", "void", "valid", "void", "void")
        self.start()
        self.assertEqual(len(self.turns), 5)
        self.assertNotIn("three void", batch.show("example").lower())

    def test_running_trials_finish(self):
        self.assertEqual(self.parallel_voids(), [None])
        self.assertIn("valid", self.kinds())

    def test_voids_count_in_the_order_their_checks_return(self):
        later = self.saved("0002/try-0001/attempt.json", "verdict")
        ended, third = Event(), Event()
        sweep = validity.sweep

        def slip(record, facts, *, folder, **kw):
            trial, attempt = folder.parent.parent.name, folder.parent.name
            if trial == "0001":
                self.assertTrue(ended.wait(5), "the first trial must be void twice before this check returns")
                third.set()
            elif trial == "0002":
                self.assertTrue(third.wait(5))
            elif attempt == "try-0002":
                ended.set()
            return slipcheck.SlipResult(("Person slipped",) if trial in ("0000", "0001") else ())

        def slow(folder, token, **kw):
            if folder.match("0001/try-0001") and third.is_set():
                later.wait(1)
            return sweep(folder, token, **kw)

        with patch.object(validity, "sweep", slow):
            self.start(parallel=2, actions=batch.Actions(self.attempt, slip, self.score))
        self.assertEqual(self.state()["stop"], "Three void attempts in a row")

    def test_interrupt_starts_nothing_more(self):
        stopped = self.saved("batch.json", "stop")
        handler = signal.signal(signal.SIGINT, signal.default_int_handler)
        self.addCleanup(signal.signal, signal.SIGINT, handler)

        def play(folder, **kw):
            if not self.turns:
                signal.pthread_kill(main_thread().ident, signal.SIGINT)
                stopped.wait(2)
            return self.attempt(folder, **kw)

        with self.assertRaises(KeyboardInterrupt):
            self.start(actions=batch.Actions(play, self.slip, self.score))
        self.assertEqual((len(self.turns), self.slips, self.state()["stop"]), (1, [], "Interrupted"))
        self.resume()
        self.assertEqual((len(self.turns), self.kinds()), (3, ["valid"] * 3))

    def test_interrupted_scoring_goes_on_by_name(self):
        def interrupted(folder, spec, **kw):
            (folder / "spill").write_text("fictional-batch-token")
            raise KeyboardInterrupt

        with self.assertRaises(KeyboardInterrupt):
            self.start(actions=batch.Actions(self.attempt, self.slip, interrupted))
        self.assertEqual((self.state()["stop"], list(self.location.rglob("spill"))), ("Interrupted", []))
        self.resume()
        self.assertEqual(self.state()["runs"]["shelf"]["status"], "complete")

    def test_stop_holds_back_a_trial_in_preparation(self):
        copy = prepare.copy_for_attempt

        def slow(prepared, folder):
            copy(prepared, folder)
            self.wait_for_the_stop(folder)

        self.holds_back(patch.object(prepare, "copy_for_attempt", slow))

    def test_stop_holds_back_a_trial_behind_its_proxy(self):
        proxy = sandbox._proxy

        @contextmanager
        def slow(bwrap, tools, endpoint, log, *args):
            with proxy(bwrap, tools, endpoint, log, *args) as process:
                self.wait_for_the_stop(log)
                yield process

        self.holds_back(patch.object(sandbox, "_proxy", slow))

    def wait_for_the_stop(self, path):
        if path.is_relative_to(self.location / "trials/shelf/0001/try-0001"):
            self.assertTrue(self.stopped.wait(10), "the first trial must meet the limit before this one starts")

    def holds_back(self, slowed):
        self.stopped = self.saved("batch.json", "stop")
        scripts = {"default": [support.UsageLimit(), "A shelf."]}
        with patch.object(toolset, "check", return_value=self.installed), slowed, support.serve(scripts) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            self.start(actions=batch.Actions(), endpoint=endpoint, parallel=2)
            self.assertEqual((self.state()["stop"], self.kinds()), ("Usage limit", ["cut short"] * 2))
            self.assertEqual(sum(r.message for r in server.requests), 1)
            self.resume()
        self.assertEqual(self.kinds(), ["cut short", "valid"] * 2 + ["valid"])

    def test_held_back_trial_leaves_the_stop_as_it_is(self):
        self.make("shelf", SETTINGS.replace("trials = 3", "trials = 4"))
        self.save()
        scored, stopped = Event(), self.saved("batch.json", "stop")

        def play(folder, **kw):
            if kw["repeat"] != 2:
                row = self.attempt(folder, **kw, outcome="valid" if kw["repeat"] == 1 else "void")
                scored.set()
                return row
            self.assertTrue(scored.wait(5) and stopped.wait(5), "the other trials must stop the batch first")
            with self.assertRaises(sandbox.Held) as held, kw["admit"]():
                self.fail("a stopped batch let a trial start")
            # the row of a trial that the runner didn't start, as trial.attempt writes it
            row = self.attempt(folder, **kw) | dict(ended_early=runner.CALLER_STOP, end_detail=str(held.exception))
            (folder / "attempt.json").write_text(json.dumps(row))

        self.start(parallel=2, actions=batch.Actions(play, self.slip, self.score))
        self.assertEqual((self.kinds()[:2], self.state()["stop"]),
                         (["valid", "cut short"], "Three void attempts in a row"))
        self.assertEqual(self.records()[1]["end_detail"], "Three void attempts in a row")
        self.assertEqual(len(self.scores), 1)
        self.resume()
        self.assertEqual(self.kinds()[:3], ["valid", "cut short", "valid"])

    def test_stop_waits_for_a_start_under_way(self):
        starting, stopped, between = Event(), self.saved("batch.json", "stop"), []

        def play(folder, **kw):
            if kw["repeat"] == 1:
                with kw["admit"]():
                    starting.set()
                    # a failed assertion here would only end up as the batch's own stop
                    between.append(stopped.wait(0.5))
                return self.attempt(folder, **kw)
            self.assertTrue(starting.wait(5), "the first trial must be starting")
            return self.attempt(folder, **kw, outcome="limit")

        self.start(parallel=2, actions=batch.Actions(play, self.slip, self.score))
        self.assertEqual((between, self.state()["stop"]), ([False], "Usage limit"))

    def test_reply_check_starts_only_while_nothing_holds_the_batch(self):
        for hold in (False, True):
            with self.subTest(hold=hold):
                seen = []

                def slip(record, facts, *, folder, **kw):
                    running.stop("A reason", hold=hold)
                    try:
                        with kw["admit"]():
                            seen.append("started")
                    except sandbox.Held as held:
                        seen.append(str(held))
                        return slipcheck.SlipResult(stopped=str(held))
                    return slipcheck.SlipResult()

                def play(folder, **kw):
                    nonlocal running
                    running = kw["admit"].__self__
                    return self.attempt(folder, **kw)

                running = None
                self.start(name=f"hold-{hold}".lower(), actions=batch.Actions(play, slip, self.score))
                self.assertEqual(seen, ["A reason" if hold else "started"])

    def test_resume_resets_voids(self):
        self.script("void", "void", "void")
        self.start()
        self.script("void", "valid")
        self.resume()
        self.assertEqual(self.kinds().count("valid"), 1)
        self.assertEqual(self.kinds().count("void"), 4)

    def test_valid_unscored_is_scored_without_replay(self):
        def no_answer(folder, scenario, *, batch, **kw):
            for _ in range(2):
                batch._returned(codingtool.Answer(), {})
        self.actions = batch.Actions(self.attempt, self.slip, no_answer)
        self.start()
        self.assertIn("judge", batch.show("example").lower())
        self.assertEqual(self.state()["runs"]["shelf"]["status"], "open")
        self.assertIn("resume example", batch.show("example"))
        self.assertEqual(self.kinds(), ["valid"] * 3)
        self.actions = batch.Actions(self.attempt, self.slip, self.score)
        self.resume()
        self.assertEqual(len(self.turns), 3)
        self.assertEqual(len(self.scores), 3)

    def test_undecided_uses_slip(self):
        with patch.object(validity, "sweep", side_effect=OSError("token sweep cannot read folder")):
            self.start()
        self.assertIn("token sweep cannot read folder", batch.show("example"))
        self.assertEqual(self.kinds(), [None])
        self.assertIn("1 tokens", batch.show("example"))
        self.resume()
        self.assertEqual(len(self.turns), 3)
        self.assertEqual(len(self.slips), 3)

    def test_never_reached_run_is_owed(self):
        self.make("other", 'gate = "reading:full"\n' + SETTINGS)
        commit = self.save()
        self.start("shelf", "other", cap=1)
        row = self.state()["runs"]["other"]
        self.assertEqual((row["name"], row["terms"]["commit"], row["gate"]), ("example:other", commit, "reading:full"))
        self.assertEqual(row["trials"], [["plain", i] for i in (1, 2, 3)])
        self.assertTrue(row["started"])
        self.resume(cap=100)
        self.assertEqual({row["scenario"] for row in self.records()}, {"shelf", "other"})

    def test_start_refuses_a_folder_that_holds_anything(self):
        self.start(rehearsal=True)
        (self.location / "batch.json").unlink()
        taken = self.location.with_name("taken")
        taken.mkdir()
        (taken / ".kept").touch()
        turns = self.turns[:]
        for folder in (self.location, taken):
            with self.subTest(folder=folder.name), self.assertRaisesRegex(refusal.Refusal, str(folder)):
                self.start(name=folder.name)
        self.assertEqual(self.turns, turns)
        self.location.with_name("empty").mkdir()
        self.start(name="empty")
        self.assertEqual(len(self.turns), len(turns) + 3)

    def test_new_start_makes_new_runs(self):
        self.start()
        self.start(name="another")
        first = self.records()[0]["run"]
        [second, *_] = self.location.with_name("another").rglob("attempt.json")
        self.assertNotEqual(json.loads(second.read_text())["run"], first)

    def test_changed_terms_name_both_steps(self):
        for index, file in enumerate((self.default / "rule.md", self.lock, self.repo / "new-commit")):
            with self.subTest(file=file):
                name = f"terms-{index}"
                self.start(name=name, first_trial=True)
                file.write_text("changed")
                self.save()
                before = self.turns[:]
                with patch.object(codingtool, "unplaced_tools", side_effect=AssertionError("changed terms")):
                    batch.resume(name, actions=self.actions)
                shown = batch.show(name)
                self.assertEqual(self.turns, before)
                self.assertIn("drop " + name, shown)
                self.assertIn("run shelf", shown)
                self.assertIn(("scenario files", "lock file", "commit")[index], shown)

    def test_changed_terms_start_again_as_before(self):
        for index, options in enumerate((dict(rehearsal=True, first_trial=True, parallel=2), {})):
            with self.subTest(options=options):
                self.start(name=f"options-{index}", **options)
                folder = self.location.with_name(f"options-{index}")
                data = json.loads((folder / "batch.json").read_text())
                data["runs"]["shelf"]["status"] = "open"
                (folder / "batch.json").write_text(json.dumps(data))
                next(folder.rglob("score.json")).unlink()
                (self.default / "rule.md").write_text(f"changed {index}")
                self.save()
                batch.resume(f"options-{index}", actions=self.actions)
                [again] = [line for line in batch.show(f"options-{index}").splitlines() if " run shelf " in line]
                self.assertIn(f"--parallel {options.get('parallel', 1)}", again)
                self.assertEqual(["--rehearsal" in again, "--first-trial" in again], [bool(options)] * 2)

    def test_shared_case_script_is_one_of_the_terms(self):
        shared = self.repo / "evals/shared"
        shared.mkdir()
        (shared / "red.toml").write_text('prepare = "red.py"\n')
        script = shared / "red.py"
        script.touch()
        (self.repo / "evals/brief.py").touch()
        settings = SETTINGS[:SETTINGS.index("[versions.")] + '[versions.brief]\nbrief = "evals/brief.py"\n'
        cases = 'cases = ["red"]\nreview = "evals/shared/{case}.toml"\n'
        folder = self.make("shelf", cases + settings)
        self.save()
        script.write_text("# changed")
        with self.assertRaisesRegex(refusal.Refusal, "Uncommitted changes in evals/shared/red.py"):
            self.start()
        self.make("shelf", cases + settings.replace("own_files = []", 'own_files = ["evals/shared"]'))
        self.assertIn(shared, scenario.load(folder).own_files)
        self.assertNotIn(script, scenario.load(folder).own_files)

    def test_broken_case_stops_only_its_own_run(self):
        shared = self.repo / "evals/shared"
        shared.mkdir()
        (shared / "red.toml").write_text('prepare = "red.py"\n')
        (shared / "red.py").touch()
        (shared / "blue.toml").write_text('prepare = "blue.py\n')
        settings = SETTINGS[:SETTINGS.index("[versions.")] + '[versions.brief]\nbrief = "evals/brief.py"\n'
        (self.repo / "evals/brief.py").touch()
        spec = scenario.load(self.make(
            "shelf", 'cases = ["blue", "red"]\nreview = "evals/shared/{case}.toml"\n' + settings))
        self.assertIn(shared / "red.py", spec.own_files)
        with self.assertRaisesRegex(refusal.Refusal, "Invalid review case .*blue.toml"):
            reviewcase.load(spec.reviews["blue"])

    def test_completion_requires_scores_or_missing(self):
        self.script("void", "void")
        self.start()
        self.assertEqual(self.state()["runs"]["shelf"]["status"], "complete")
        self.assertEqual(self.kinds(), ["void", "void", "valid", "valid"])
        with self.assertRaisesRegex(refusal.Refusal, "complete"):
            batch.drop("example", "shelf", reason="Already finished")

    def test_left_out_trial_is_missing(self):
        def score(folder, scenario, **kwargs):
            self.scores.append(folder)
            (folder / "score.json").write_text(json.dumps({"checks": {}, "left_out": "The failure never showed" if
                                                           len(self.scores) == 1 else None}))
        self.actions = batch.Actions(self.attempt, self.slip, score)
        self.start()
        standings = [plan.standing() for plan in batch._plans(self.location, self.state())]
        self.assertEqual(standings, ["missing", "counted", "counted"])
        self.assertEqual(self.state()["runs"]["shelf"]["status"], "complete")
        self.resume()
        self.assertEqual((len(self.turns), len(self.scores)), (3, 3))

    def test_unreadable_score_is_graded_again(self):
        self.start()
        before = self.state()["runs"]["shelf"]
        target = self.location / "trials/shelf/0001/try-0001/score.json"
        for status, content in (("complete", "{"), ("open", '{"checks":')):
            with self.subTest(status=status):
                target.write_text(content)
                data = self.state()
                data["runs"]["shelf"]["status"] = status
                (self.location / "batch.json").write_text(json.dumps(data))
                self.turns, self.slips, self.scores = [], [], []
                self.resume()
                self.assertEqual((self.turns, self.slips, self.scores), ([], [], [target.parent]))
                self.assertEqual(json.loads(target.read_text()), {"checks": {"pass": True}})
                self.assertEqual(self.state()["runs"]["shelf"]["status"], "complete")
                if status == "complete":
                    self.assertEqual(self.state()["runs"]["shelf"], before)

    def test_ended_run_starts_no_trial(self):
        def leaves_token(folder, spec, **kw):
            (folder / "late").write_text("fictional-batch-token")
            return self.score(folder, spec, **kw)

        self.start()
        target = self.location / "trials/shelf/0001/try-0001/score.json"
        target.write_text("{")
        self.resume(actions=batch.Actions(self.attempt, self.slip, leaves_token))
        self.assertEqual((len(self.turns), self.kinds()), (3, ["valid", "void", "valid"]))
        self.assertEqual(self.state()["runs"]["shelf"]["status"], "complete")
        self.start(name="other", cap=1)
        batch.drop("other", "shelf", reason="Withdraw")
        next(self.location.with_name("other").rglob("score.json")).write_text("{")
        scores = self.scores[:]
        batch.resume("other", cap=100, actions=self.actions)
        self.assertEqual((len(self.turns), self.scores), (4, scores))

    def test_changed_terms_keep_a_complete_run_from_its_scorer(self):
        self.start()
        next(self.location.rglob("score.json")).write_text("{")
        (self.default / "rule.md").write_text("Changed")
        self.save()
        self.resume()
        self.assertEqual(len(self.scores), 3)
        shown = batch.show("example")
        self.assertIn("shelf terms differ (commit, scenario files)", shown)
        self.assertNotIn("drop example", shown)

    def test_complete_batch_past_its_cap_is_not_stopped(self):
        self.start(cap=3)
        self.assertEqual(len(self.turns), 3)
        self.assertNotIn("Stopped", batch.show("example"))
        self.assertNotIn("resume", batch.show("example"))

    def test_unscored_trial_names_the_way_on(self):
        self.actions = batch.Actions(self.attempt, self.slip, lambda *args, **kwargs: None)
        self.start()
        self.assertNotIn("Stopped", batch.show("example"))
        self.assertIn("resume example", batch.show("example"))

    def test_drop_before_any_trial(self):
        self.make("other")
        self.save()
        self.start("shelf", "other", cap=1)
        with self.assertRaisesRegex(refusal.Refusal, "reason"):
            batch.drop("example", "other", reason=" ")
        batch.drop("example", "other", reason="Withdraw it")
        self.resume(cap=10)
        self.assertEqual({row["scenario"] for row in self.records()}, {"shelf"})
        self.assertIn("Withdraw it", batch.show("example"))

    def test_dropped_valid_is_not_scored(self):
        self.script("valid", "limit")
        self.start()
        batch.drop("example", "shelf", reason="Withdraw it")
        self.resume()
        self.assertEqual(self.scores, [])
        self.assertIn("counts only", batch.show("example"))

    def test_stop_names_resume_command(self):
        self.start(cap=1)
        shown = batch.show("example")
        self.assertIn("token cap", shown.lower())
        self.assertIn("python3 -m evals.harness resume example", shown)

    def test_unplaced_tool_holds_batch(self):
        with patch.object(codingtool, "unplaced_tools", return_value={"Unplaced"}):
            with self.assertRaisesRegex(refusal.Refusal, "Unplaced"):
                self.start()
        self.assertEqual(self.turns, [])

    def test_prepared_hidden_fact_refuses_entire_batch(self):
        other = self.make("other", SETTINGS + "solo=true\n")
        (other / "person.toml").write_text(f'persona="Person"\ngoal="Agree"\nrules=[]\nturn_limit=2\n'
                                         f'[facts.cap]\ntext="{FACT}"\ntrigger="Ask about capacity."\n')
        (self.prepared / "clue").write_text(FACT)
        self.save()
        with self.assertRaisesRegex(refusal.Refusal, "Hidden text"):
            self.start("shelf", "other")
        self.assertEqual(self.turns, [])

    def test_crash_between_attempt_and_slip(self):
        def kill(folder, **kw):
            self.attempt(folder, **kw)
            os._exit(17)

        actions = batch.Actions(kill, self.slip, self.score)
        child = get_context("fork").Process(target=self.start, kwargs={"actions": actions})
        child.start()
        child.join(5)
        if child.is_alive():
            child.kill()
            child.join(2)
        self.assertEqual(child.exitcode, 17)
        self.resume()
        self.assertEqual(len(self.records()), 3)
        self.assertEqual(len(self.turns), 2)
        self.assertEqual(len(self.slips), 3)

    def test_second_process_refused(self):
        def play(folder, **kw):
            outcome = subprocess.run(
                [sys.executable, "-m", "evals.harness", "drop", "example", "shelf", "--reason", "second"],
                capture_output=True, text=True, timeout=5,
            )
            if outcome.returncode != 2 or "already active" not in outcome.stderr:
                raise AssertionError(outcome.stderr)
            return self.attempt(folder, **kw)
        self.start(actions=batch.Actions(play, self.slip, self.score))
        self.assertEqual(len(self.turns), 3, batch.show("example"))

    def test_slip_and_judge_calls_count_for_cap(self):
        def slip(record, facts, *, folder, **kw):
            self.write_use(folder, "slip", use=2)
            return slipcheck.SlipResult()
        def score(folder, scenario, **kw):
            self.write_use(folder, "judge", use=4)
            return self.score(folder, scenario, **kw)
        self.actions = batch.Actions(self.attempt, slip, score)
        self.start(cap=3)
        self.assertEqual(len(self.turns), 1)
        self.assertEqual(len(self.scores), 1)
        self.resume(cap=7)
        self.assertEqual(len(self.turns), 1)

    def text_fixture(self):
        line = "Check the ledger against the stored record before reporting this interruption."
        (self.prepared / "rules.md").write_text(
            f"Keep this line.\n{line}\nKeep this line.\nThen name both of them in the report.\nKeep this line.\n")
        (self.prepared / "other.md").write_text("Set the total against the stored record before reporting the week.\n")
        listing = self.repo / "evals/texts/passage.toml"
        listing.parent.mkdir(exist_ok=True)
        listing.write_text('[[passages]]\nname="ledger"\nfile="rules.md"\n'
                           'first="Check the ledger"\nlast="Then name both of them in the report."\n')
        return listing, line

    def test_exact_passage_and_refusals(self):
        listing, _ = self.text_fixture()
        path = self.prepared / "rules.md"
        original = path.read_bytes().replace(b"\n", b"\r\n")
        path.write_bytes(original)
        passages.apply(self.prepared, listing, cut=True)
        self.assertEqual(path.read_bytes(), b"Keep this line.\r\n\r\nKeep this line.\r\n")
        for content, reason in ((b"Missing\n", "0"), (original * 2, "2")):
            path.write_bytes(content)
            with self.assertRaisesRegex(ValueError, reason):
                passages.apply(self.prepared, listing, cut=True)
            self.assertEqual(path.read_bytes(), content)

    def test_duplicate_line_is_reported(self):
        listing, line = self.text_fixture()
        (self.prepared / "extra.md").write_text(f"> {line}\n")
        record = passages.apply(self.prepared, listing, cut=True)
        self.make("shelf", SETTINGS + 'cut = "evals/texts/passage.toml"\n')
        self.save()
        self.prepared.with_name("text.json").write_text(json.dumps(record))
        self.start()
        self.assertIn(f"extra.md: {line}", batch.show("example"))
        self.assertEqual(len(self.scores), 3)

    def test_short_line_is_no_sign_of_a_passage(self):
        listing, line = self.text_fixture()
        path = self.prepared / "rules.md"
        path.write_text(path.read_text().replace(line, f"{line}\n    return"))
        windows = passages.apply(self.prepared, listing, cut=False)["windows"]
        self.assertEqual(passages.reasons("cut", windows, ["1\t    return"]), ())
        self.assertEqual(passages.reasons("cut", windows, [f"2\t{line}"]), ("Session received cut text (ledger)",))

    def test_version_retry(self):
        listing, line = self.text_fixture()
        self.prepared.with_name("text.json").write_text(json.dumps(passages.apply(self.prepared, listing, cut=False)))
        for mode in ("keep", "cut"):
            self.make("shelf", SETTINGS + f'{mode} = "evals/texts/passage.toml"\n')

            def play(folder, **kw):
                self.attempt(folder, **kw)
                correct = kw["repeat"] == 3 or kw["repeat"] == 1 and folder.name.endswith("2")
                chunks = ["1\tKeep this line.", "9\t" + (self.prepared / "other.md").read_text()]
                if mode == "keep" and correct:
                    chunks = [f"2\t{line}", "3\tKeep this line.\n4\tThen name both of them in the report."]
                path, = (folder / "agent/home").rglob("*.jsonl")
                saved = path.read_text().splitlines(keepends=True)
                if not correct and mode == "cut":
                    chunks = ["4\tThen name both of them in the report."]
                    path = path.with_suffix("") / "subagents" / "agent-read.jsonl"
                    path.parent.mkdir(parents=True)
                    saved = []
                # the coding tool records a tool-use block followed by the user tool result
                reads = []
                for i, chunk in enumerate(chunks):
                    key = f"read-{i}"
                    call = dict(type="tool_use", id=key, name="Read", input=dict(file_path="/shelf/rules.md"))
                    result = dict(type="tool_result", tool_use_id=key, content=chunk)
                    reads += [dict(type="assistant", message=dict(model="fixture", content=[call])),
                              dict(type="user", message=dict(content=[result]))]
                path.write_text("".join(saved[:1] + [json.dumps(item) + "\n" for item in reads] + saved[1:]))

            self.start(name=mode, rehearsal=True, actions=batch.Actions(play, self.slip, self.score))
            rows = [json.loads(path.read_bytes()) for path in sorted(
                self.location.with_name(mode).rglob("attempt.json"))]
            self.assertEqual([row["verdict"] for row in rows], ["void", "valid", "void", "void", "valid"])
            self.assertIn("kept text" if mode == "keep" else "cut text", rows[0]["reasons"][0])
            self.assertIn("complete", batch.show(mode))

    def test_screen_price_without_starting(self):
        self.make("shelf", 'kind="screen"\n' + SETTINGS)
        self.save()
        outcomes = iter((False, None, True))

        def score(folder, spec, **kw):
            result = next(outcomes)
            (folder / "score.json").write_text(json.dumps(dict(checks={"pass": result}, left_out=result is None)))

        self.start(actions=batch.Actions(self.attempt, self.slip, score))
        result = batch.read("example")
        self.assertIn("stays loaded", result)
        self.assertIn("23 tokens", result)
        self.assertEqual((len(self.turns), len(list(self.location.parent.glob("*/batch.json")))), (3, 1))

    def compared(self, gate="", comparison=""):
        """make a gate and its comparison, each with more settings"""
        self.text_fixture()
        self.prepared.with_name("text.json").write_text('{"windows": {}, "duplicates": []}')
        kept = 'keep="evals/texts/passage.toml"\n'
        self.make("full", 'kind="gate"\n' + gate + SETTINGS + kept)
        self.make("shelf", 'kind="comparison"\ngate="earlier:full"\nmisses="A later session may differ."\n'
                  + comparison + SETTINGS.replace("trials = 3", "trials = 10") + kept
                  + SETTINGS[SETTINGS.index("[versions."):].replace("versions.plain", "versions.cut")
                  + kept.replace("keep", "cut"))
        return self.save()

    def test_comparison_uses_its_gate_only(self):
        commit = self.compared()

        def score(folder, spec, **kw):
            (folder / "score.json").write_text(json.dumps(dict(checks={"pass": True},
                left_out=folder.is_relative_to(self.location) and folder.parent.name == "0018")))

        actions = batch.Actions(self.attempt, self.slip, score)
        with self.assertRaisesRegex(refusal.Refusal, "run full"):
            self.start("shelf", name="absent", actions=actions)
        self.start("shelf", name="absent", actions=actions, rehearsal=True)
        self.assertIn("counts only", batch.read("absent"))
        self.start("full", name="earlier", actions=actions)
        (self.default / "rule.md").write_text("Different rule")
        self.save()
        with self.assertRaisesRegex(refusal.Refusal, "passed gate on its own terms .*new batch name"):
            self.start("shelf", name="unequal", actions=actions, commit=commit)
        self.git("reset", "--hard", "HEAD^")
        self.start("shelf", actions=actions)
        self.assertIn("earlier:full", batch.read("example"))
        self.assertIn("counts only", batch.read("example"))
        last = next(self.location.rglob("0018/try-0001/score.json"))
        last.write_text('{"checks":{"pass":true}}')
        self.assertIn("candidate to cut", batch.read("example"))
        gate = self.location.with_name("earlier")
        original = (gate / "batch.json").read_text()
        data = json.loads(original)
        data["runs"]["full"]["terms"]["models"]["agent"] = "another"
        (gate / "batch.json").write_text(json.dumps(data))
        self.assertIn("counts only", batch.read("example"))
        (gate / "batch.json").write_text(original)
        for saved in gate.rglob("score.json"):
            saved.write_text('{"checks":{"pass":false}}')
        self.assertIn("counts only", batch.read("example"))

    def test_gate_on_another_key_does_not_count(self):
        for name in ("full", "shelf"):
            for key in ("one", "two"):
                folder = self.repo / "evals/scenarios" / name
                folder.mkdir(exist_ok=True)
                (folder / f"{key}.toml").write_text(f'answer = "{key}"\n')
        self.compared('key="evals/scenarios/full/one.toml"\n', 'key="evals/scenarios/shelf/two.toml"\n')
        self.start("full", name="earlier")
        turns = self.turns[:]
        with self.assertRaisesRegex(refusal.Refusal, "passed gate on its own terms"):
            self.start("shelf")
        self.assertEqual(self.turns, turns)

    def test_reason_a_run_can_only_be_counted(self):
        self.compared()
        levels = []

        def score(folder, spec, **kw):
            self.write_use(folder, "judge", effort=levels[len(self.scores) % len(levels)])
            self.score(folder, spec, **kw)
            if folder.parent.name == "0018":
                (folder / "score.json").write_text('{"checks":{"pass":true},"left_out":"Excluded by the mark"}')

        def reason(name, *efforts, **options):
            levels[:] = efforts
            root = self.location.with_name(name)
            if efforts:
                self.start("full" if name == "earlier" else "shelf", name=name, actions=batch.Actions(
                    self.attempt, self.slip, score), **options)
            data = json.loads((root / "batch.json").read_text())
            return batch.counts_only(root, data, next(iter(data["runs"])))

        self.assertEqual(reason("earlier", "medium"), "")
        # a missing trial limits its own version alone
        self.assertEqual(reason("same", "medium"), "")
        self.assertEqual(reason("higher", "high"), "no gate passed on its own terms")
        self.assertIn("): counts only", batch.read("higher"))
        self.assertEqual(reason("mixed", "medium", "high"),
                         "another model answered or the reasoning levels differ")
        self.assertEqual(reason("short", "medium", cap=1), "the run isn't complete")
        batch.drop("short", "shelf", reason="Enough")
        self.assertEqual(reason("short"), "the run was dropped")
        (self.default / "rule.md").write_text("Changed")
        self.assertEqual(reason("same"), "its rule changed after it ran")
        self.assertIn("): counts only", batch.read("same"))

    def test_comparison_without_its_gate_still_says_what_changed(self):
        self.compared()
        self.start("shelf", rehearsal=True)
        (self.default / "scorer.py").write_text("# changed")
        result = batch.read("example")
        self.assertIn("scorer.py has changed since this run, so its kept scores are read as they are", result)
        self.assertIn("): counts only", result)

    def test_scorer_of_another_name_is_compared(self):
        shared = self.repo / "evals/shared/audit.py"
        shared.parent.mkdir()
        shared.write_text("def moved(scores): return {'total': 3}\n")
        self.make("shelf", 'scorer = "evals/shared/audit.py"\n' + SETTINGS)
        self.save()
        self.start()
        self.assertIn('shelf changes in every repeat: {"total": 3}', batch.read("example"))
        shared.write_text("raise AssertionError('Changed scorer ran')")
        self.assertIn("audit.py has changed since this run", batch.read("example"))

    def linked(self, *outcomes, output=True):
        self.make("shelf", SETTINGS + "solo=true\n" + ARC + 'reader=["plain", "spec.md"]\n')
        (self.prepared / "QUESTIONS.md").write_text("What must be built?")
        self.documents = []
        planned = iter(outcomes)

        def play(folder, **kw):
            self.attempt(folder, **kw, outcome=next(planned, "valid"))
            if kw["build"]:
                if output is not False:
                    project = folder / "project/shelf"
                    project.mkdir(parents=True)
                    build = kw["build"].commit
                    text = output if isinstance(output, str) else f"{build}:{kw['repeat']}:{folder.name}"
                    (project / "spec.md").write_text(text)
            elif (document := kw["prepared"] / "DOCUMENT.md").exists():
                self.documents.append(document.read_text())
                self.write_use(folder, "agent", use=2)

        self.actions = batch.Actions(play, self.slip, self.score)
        return self.save()

    def test_linked_retries(self):
        commit = self.linked("void", "valid", "void", "valid")
        self.start(first_trial=True)
        self.assertEqual(self.kinds().count("void"), 2)
        self.assertEqual(self.kinds().count("valid"), 2)
        self.assertEqual(self.documents, [f"{commit}:1:try-0002"] * 2)
        self.assertIn("first trial", batch.show("example").lower())
        self.assertEqual(len(self.scores), 1)

    def test_linked_resume(self):
        self.linked()
        self.start(cap=1, first_trial=True)
        self.assertIn("token cap", batch.show("example").lower())
        self.assertEqual(self.scores, [])
        self.resume(cap=10)
        self.assertEqual(self.kinds(), ["valid", "valid"])
        self.assertEqual(len(self.documents), 1)
        self.assertIn("first trial", batch.show("example").lower())

    def test_linked_no_spec(self):
        self.linked("valid", "valid", "void", "void", output=False)
        self.start()
        self.assertEqual(self.kinds().count("void"), 2)
        self.assertEqual(self.documents, [])
        self.assertEqual(len(self.scores), 5)
        self.assertIn("arc 2: missing", batch.read("example"))

    def test_blank_spec_gets_no_reader(self):
        for index, text in enumerate(("", " \n\t\n", "<!-- arc-base: 0a1b -->\n\n")):
            with self.subTest(text=text):
                (self.repo / f"round-{index}").touch()
                self.linked(output=text)
                self.start(name=f"blank-{index}", rehearsal=True)
                self.assertEqual(self.documents, [])
                self.assertIn("shelf: complete", batch.show(f"blank-{index}"))

    def test_reader_without_its_questions_is_refused(self):
        self.linked()
        (self.prepared / "QUESTIONS.md").unlink()
        with self.assertRaisesRegex(refusal.Refusal, "shelf.*QUESTIONS.md"):
            self.start()
        self.assertEqual(self.turns, [])

    def test_linked_uses_own_writer(self):
        first = self.linked()
        self.start()
        (self.repo / "new-commit").touch()
        second = self.save()
        self.start(name="other")
        self.assertEqual(self.documents, [f"{commit}:{repeat}:try-0001"
                                         for commit in (first, second) for repeat in (1, 2, 3)])
        rooms = list(self.location.parent.glob("*/trials/shelf/*/reader/shelf"))
        self.assertEqual([{p.name for p in room.iterdir()} for room in rooms],
                         [{".git", "DOCUMENT.md", "QUESTIONS.md"}] * 6)

    def test_linked_costs(self):
        self.linked()
        self.start(first_trial=True)
        rows = list(self.location.rglob("result.json"))
        self.assertEqual(len(rows), 1)
        result = json.loads(rows[0].read_text())
        self.assertEqual({role: use["tokens"]["agent"]["new_input"]
                          for role, use in result["sessions"].items()}, {"writer": 1, "reader": 2})
        self.assertEqual(result["tokens"]["agent"]["new_input"], 3)
        self.assertIn("3 tokens", batch.show("example"))
        self.assertIn("writer 1, reader 2", batch.read("example"))

    def test_linked_costs_follow_a_second_grading(self):
        self.linked()
        self.start()
        path = next(self.location.rglob("reader/try-0001/score.json")).parent
        (path / "score.json").write_text("{")

        def score(folder, spec, **kw):
            self.write_use(folder, "judge", use=5)
            return self.score(folder, spec, **kw)

        self.resume(actions=batch.Actions(self.attempt, self.slip, score))
        result = json.loads((path.parents[1] / "result.json").read_text())
        self.assertEqual((result["tokens"]["judge"]["new_input"], result["score"]), (5, {"checks": {"pass": True}}))
        self.assertEqual((len(self.turns), self.state()["runs"]["shelf"]["status"]), (9, "complete"))

    def test_linked_cap_counts_reader(self):
        self.linked()
        self.start(cap=3)
        self.assertEqual(len(self.turns), 2)
        self.assertIn("3 tokens / 3", batch.show("example"))
        batch.drop("example", "shelf", reason="Enough")
        self.resume(cap=100)
        self.assertEqual(len(self.turns), 2)
        self.assertIn("counts only", batch.read("example"))

    def test_linked_voids_count_across_sessions(self):
        self.linked("valid", "void", "void", "void")
        self.start()
        self.assertEqual(self.kinds().count("void"), 3)
        self.assertIn("three void", batch.show("example").lower())
        self.assertEqual(self.scores, [])

    def test_mixed_models_even_when_left_out(self):
        self.make("shelf", 'kind="screen"\n' + SETTINGS)
        self.save()

        def score(folder, spec, **kw):
            excluded = folder.parent.name == "0002"
            self.write_use(folder, "judge", model="other-judge" if excluded else None)
            (folder / "score.json").write_text(json.dumps(
                dict(checks={"pass": False}, left_out="Excluded by the mark" if excluded else None)))

        self.start(actions=batch.Actions(self.attempt, self.slip, score))
        self.assertIn("counts only", batch.read("example"))
        self.assertEqual(self.records()[-1]["models"]["judge"], ["other-judge"])

    def test_unusable_score_is_missing(self):
        self.make("shelf", 'kind="screen"\n' + SETTINGS)
        self.save()

        self.start()
        target = next(self.location.rglob("score.json"))
        target.unlink()
        self.assertIn("2 right, 0 wrong, 1 missing", batch.read("example"))
        for saved in (b"{", b'{"checks":{"pass":1}}'):
            target.write_bytes(saved)
            self.assertIn("2 right, 0 wrong, 1 missing", batch.read("example"))

    def test_changed_mark_or_rule_is_a_lead(self):
        self.make("shelf", 'kind="screen"\n' + SETTINGS)
        self.save()

        self.start()
        for name in ("mark.md", "rule.md"):
            document = self.default / name
            document.write_text("Changed terms")
            result = batch.read("example")
            self.assertIn("lead", result)
            self.assertNotIn("candidate to cut", result)
            document.write_text("")

    def test_drop_sweeps_undecided(self):
        with patch.object(validity, "sweep", side_effect=OSError("Interrupted sweep")):
            self.start()
        location = next(self.location.rglob("attempt.json")).parent
        spill = location / "spill"
        spill.write_text("fictional-batch-token")
        with (patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=""),
              self.assertRaisesRegex(refusal.Refusal, "drop example shelf")):
            batch.drop("example", "shelf", reason="Withdraw")
        self.assertTrue(spill.exists())
        batch.drop("example", "shelf", reason="Withdraw")
        self.assertFalse(spill.exists())
        self.assertIn("1 tokens", batch.show("example"))

    def test_resume_searches_a_run_that_its_terms_hold_back(self):
        with patch.object(validity, "sweep", side_effect=OSError("Interrupted sweep")):
            self.start()
        spill = next(self.location.rglob("attempt.json")).with_name("spill")
        spill.write_text("fictional-batch-token")
        (self.default / "rule.md").write_text("Changed")
        self.resume()
        self.assertEqual((len(self.turns), spill.exists()), (1, False))

    def test_odd_record_does_not_stop_the_token_search(self):
        with patch.object(validity, "sweep", side_effect=OSError("Interrupted sweep")):
            self.start()
        location = next(self.location.rglob("attempt.json")).parent
        with next(location.rglob("*.jsonl")).open("a") as stream:
            stream.write('{"type":"assistant","message":{"id":"odd","model":"fixture","content":[null]}}\n')
        (location / "spill").write_text("fictional-batch-token")
        batch.drop("example", "shelf", reason="Withdraw")
        self.assertFalse((location / "spill").exists())

    def spill(self, folder, damage=""):
        """leave the token in a started attempt, and a line in its session record"""
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "spill").write_text("fictional-batch-token")
        self.write_use(folder, "agent", use=7)
        with next(folder.rglob("*.jsonl")).open("a") as stream:
            stream.write(damage)

    def test_failed_attempt_is_searched(self):
        read = codingtool.read_session

        def unpublished(folder, **kw):
            self.spill(folder)
            raise OSError("No space left on device")

        def unread(folder, **kw):
            self.attempt(folder, **kw)
            self.spill(folder)

        def fails(home):
            if home.parent.name == "agent":
                raise OSError("Cannot read the record")
            return read(home)

        for name, play, reader, cause in (("row", unpublished, read, "No space left on device"),
                                          ("record", unread, fails, "Cannot read the record")):
            with self.subTest(failed=name):
                folder = self.location.with_name(name)
                with patch.object(codingtool, "read_session", reader):
                    self.start(name=name, actions=batch.Actions(play, self.slip, self.score))
                self.assertEqual(list(folder.rglob("spill")), [])
                self.assertEqual(json.loads((folder / "batch.json").read_text())["stop"], cause)
                self.assertIn("7 tokens", batch.show(name))
                batch.resume(name, actions=self.actions)
                self.assertIn("shelf: complete", batch.show(name))

    def test_damaged_usage_does_not_stop_the_token_search(self):
        for number, text in enumerate(('{"calls":', "[]")):
            def play(folder, **kw):
                self.attempt(folder, **kw)
                self.spill(folder)
                folder.with_suffix(".json").write_text(text)

            name = f"usage-{number}"
            folder = self.location.with_name(name)
            with self.subTest(text=text):
                self.start(name=name, actions=batch.Actions(play, self.slip, self.score))
                [usage] = folder.rglob("try-0001.json")
                self.assertEqual([*folder.rglob("spill"), *folder.rglob("attempt.json")], [])
                # a restart searches again before it gives up on the same file
                (usage.with_suffix("") / "spill").write_text("fictional-batch-token")
                with self.assertRaisesRegex(ValueError, f"Cannot read {usage}"):
                    batch.resume(name, actions=self.actions)
                self.assertEqual(list(folder.rglob("spill")), [])
                self.assertEqual(usage.read_text(), text)

    def test_damaged_record_is_searched_and_never_counts(self):
        def play(folder, **kw):
            self.attempt(folder, **kw)
            self.spill(folder, '{"type":"api-request"}\n')

        self.start(actions=batch.Actions(play, self.slip, self.score))
        self.assertEqual((list(self.location.rglob("spill")), self.kinds()), ([], ["void"]))
        self.assertIn("Unreadable agent session record", self.records()[0]["reasons"])
        self.assertIn("Stopped: Unreadable record in", batch.show("example"))
        self.assertIn("7 tokens", batch.show("example"))
        self.resume()
        self.assertEqual(self.kinds(), ["void"] + ["valid"] * 3)

    def test_undecided_damage_goes_on_by_name(self):
        with patch.object(validity, "sweep", side_effect=OSError("Interrupted sweep")):
            self.start()
        folder = next(self.location.rglob("attempt.json")).parent
        self.spill(folder, '{"type":"api-request"}\n')
        self.resume()
        self.assertEqual((list(self.location.rglob("spill")), self.kinds()), ([], ["void"] + ["valid"] * 3))

    def test_unsaved_deletion_leaves_nothing_to_judge(self):
        folder = self.location / "try-0001"
        row = self.attempt(folder, scenario="shelf", case=None, version="plain", repeat=1, run="shelf",
                           scenario_commit="", stop=lambda: None)
        (folder / "spill").write_text("fictional-batch-token")
        saves = [None, OSError("No space left on device"), KeyboardInterrupt]
        with patch.object(batch, "_write", side_effect=saves), self.assertRaises(KeyboardInterrupt):
            batch._audit(folder, row, token=b"fictional-batch-token")
        self.assertEqual([(folder / name).exists() for name in ("spill", "attempt.json")], [False, False])

    def test_full_disk_does_not_stop_the_token_search(self):
        def spilled(folder, **kw):
            row = self.attempt(folder, **kw)
            for name in ("one", "two"):
                (folder / name).write_text("fictional-batch-token")
            return row

        write = batch._write

        def full(path, value):
            if path.name.startswith("try-"):
                raise OSError("No space left on device")
            write(path, value)

        with patch.object(batch, "_write", side_effect=full):
            self.start(actions=batch.Actions(spilled, self.slip, self.score))
        self.assertEqual([*self.location.rglob("one"), *self.location.rglob("two")], [])
        self.assertIn("No space left", batch.show("example"))
        self.resume()
        self.assertEqual(self.kinds(), ["cut short"] + ["valid"] * 3)

    def test_helper_files_are_swept(self):
        def slip(record, facts, *, folder, **kw):
            self.write_use(folder, "slip", use=2)
            if folder.parent.name == "try-0001":
                (folder / "late").write_text("fictional-batch-token")
            return slipcheck.SlipResult()

        def score(folder, spec, **kw):
            self.write_use(folder, "judge", use=4)
            self.score(folder, spec, **kw)
            (folder / "late").write_text("fictional-batch-token")

        self.start(cap=4, actions=batch.Actions(self.attempt, slip, score))
        self.assertEqual(self.kinds(), ["void", "void"])
        self.assertEqual(list(self.location.rglob("late")), [])
        self.assertEqual(list(self.location.rglob("score.json")), [])
        self.assertIn("10 tokens", batch.show("example"))

    def test_slip_limit_leaves_trial_undecided(self):
        def limited(record, facts, *, folder, **kw):
            self.write_use(folder, "slip", limit=True)
            return slipcheck.SlipResult(usage_limit=True)

        self.start(actions=batch.Actions(self.attempt, limited, self.score))
        self.assertEqual(self.kinds(), [None])
        self.resume()
        self.assertEqual(self.kinds(), ["valid"] * 3)

    def test_first_trial_waits_for_held_run(self):
        other = self.make("other")
        self.save()
        self.start("shelf", "other", first_trial=True, cap=1)
        rule = other / "rule.md"
        rule.write_text("Temporarily changed")
        self.resume(cap=100)
        self.assertIn("terms differ", batch.show("example"))
        rule.write_text("")
        self.resume()
        self.assertEqual([t[0] for t in self.turns], ["shelf", "other"])
        self.assertIn("First trial", batch.show("example"))

    def test_resume_recovers_linked_scores_on_changed_terms(self):
        self.linked()
        self.start()
        saved = self.location / "batch.json"
        saved.write_text(saved.read_text().replace('"status": "complete"', '"status": "open"'))
        for result in self.location.rglob("result.json"):
            result.unlink()
        path = next(self.location.rglob("reader/try-0001/attempt.json")).parent
        self.write_use(path, "judge", use=7)
        (self.default / "rule.md").write_text("Changed")
        self.resume()
        self.assertEqual(len(self.scores), 6)
        row = json.loads((path / "attempt.json").read_text())
        self.assertEqual(row["tokens"]["judge"]["new_input"], 7)
        self.assertEqual(row["models"]["judge"], [codingtool.MODELS["judge"]])
        self.assertEqual(len(list(self.location.rglob("result.json"))), 6)
        self.assertEqual(self.state()["runs"]["shelf"]["status"], "complete")

    def test_impossible_settings_refused(self):
        self.text_fixture()
        settings = 'kind="screen"\n' + SETTINGS
        for invalid, field in ((SETTINGS.replace("single_message", "no_such_stop"), "allowed_stops"),
                               (SETTINGS.replace("single_message", "stop_token"), "allowed_stops"),
                               (settings + 'keep="evals/texts/passage.toml"\n', "cut"),
                               (settings.replace("arc = false", "arc = true"), "cut"),
                               (SETTINGS.replace("= 10", "= 9"), "turn_seconds")):
            self.make("shelf", invalid)
            with self.subTest(field=field), self.assertRaisesRegex(refusal.Refusal, field):
                scenario.load(self.default)

    def test_scripted_openings_resolve_and_guard_facts(self):
        settings = ('cases=["red"]\n' + SETTINGS.replace('opening = "Describe the shelf."',
                    'opening=["{case}: {request}", "Repeat {request}"]\nsolo=true')
                    .replace('["single_message"]', '["script_exhausted"]'))
        self.make("shelf", settings)
        with self.assertRaisesRegex(refusal.Refusal, "request"):
            scenario.load(self.default)
        with (self.default / "scenario.toml").open("a") as stream:
            stream.write('\n[requests]\nred="Count books."\n')
        delivered = []

        def play(folder, **kw):
            delivered.append(kw["opening"])
            return self.attempt(folder, **kw)

        self.start(rehearsal=True, cap=1, actions=batch.Actions(play, self.slip, self.score))
        self.assertEqual(delivered, [["red: Count books.", "Repeat Count books."]])
        (self.default / "person.toml").write_text('persona="Person"\ngoal="Agree"\nrules=[]\nturn_limit=2\n'
                                                f'[facts.cap]\ntext="{FACT}"\ntrigger="Ask about capacity."\n')
        self.make("shelf", settings + f'\n[requests]\nred="{FACT}"\n')
        with self.assertRaisesRegex(refusal.Refusal, "Hidden text.*opening"):
            self.start(name="leak", rehearsal=True)

    def test_ignored_inputs_and_links_refused(self):
        ignored = self.default / "local.log"
        (self.repo / ".gitignore").write_text("*.log\n__pycache__/\n")
        self.save()
        ignored.touch()
        with self.assertRaisesRegex(refusal.Refusal, ignored.name):
            self.start()
        ignored.unlink()
        cache = self.default / "__pycache__"
        cache.mkdir()
        (cache / "answers.txt").touch()
        with self.assertRaisesRegex(refusal.Refusal, "answers.txt"):
            self.start()
        (cache / "answers.txt").rename(cache / "scorer.cpython-314.pyc")
        self.start(name="compiled")
        link = self.default / "linked.py"
        link.symlink_to(self.default / "prepare.py")
        self.save()
        with self.assertRaisesRegex(refusal.Refusal, link.name):
            self.start()
        scorer = self.default / "scorer.py"
        scorer.unlink()
        scorer.symlink_to(self.root / "outside.py")
        (self.root / "outside.py").touch()
        with self.assertRaisesRegex(refusal.Refusal, scorer.name):
            scenario.load(self.default)

    def test_read_and_show_labels_and_safe_scorer(self):
        self.make("shelf", 'kind="screen"\n' + SETTINGS)
        self.save()
        self.start(rehearsal=True, cap=1)
        self.assertIn("1 of 3", batch.show("example"))
        batch.drop("example", "shelf", reason="Withdraw this run")
        result = batch.read("example")
        self.assertIn("Withdraw this run", result)
        self.assertIn("1 right, 0 wrong, 2 missing", result)
        self.assertTrue(all("Rehearsal" in line and "decides nothing" in line for line in result.splitlines()))
        self.start(name="complete")
        (self.default / "scorer.py").write_text("raise AssertionError('Changed scorer ran')")
        result = batch.read("complete")
        self.assertIn("scorer.py has changed since this run, so its kept scores are read as they are", result)
        self.assertIn("candidate to cut", result)

    def test_rehearsed_findings_say_so(self):
        (self.default / "scorer.py").write_text("def findings(scores, folder, accepted): return {'findings': 0}\n")
        self.save()
        for rehearsal in (True, False):
            name = f"rehearsal-{rehearsal}"
            self.start(name=name, rehearsal=rehearsal)
            result = json.loads(batch.review_findings(name, "shelf", self.root / name))
            self.assertEqual(result.get("rehearsal"), "decides nothing" if rehearsal else None)

    def test_split_passage_and_full_duplicate(self):
        listing, line = self.text_fixture()
        windows = passages.apply(self.prepared, listing, cut=False)["windows"]
        shown = [line, "Keep this line.\nThen name both of them in the report."]
        self.assertEqual(passages.reasons("keep", windows, shown), ())
        (self.prepared / "duplicate").write_text(f"{line}\nKeep this line.\nThen name both of them in the report.")
        with self.assertRaisesRegex(ValueError, "ledger"):
            passages.apply(self.prepared, listing, cut=True)

    def test_sandbox_check_before_start_and_resume(self):
        bad = refusal.Refusal("Cannot nest", "Fix sandbox")
        with patch.object(sandbox, "check", side_effect=bad), self.assertRaisesRegex(refusal.Refusal, "Cannot nest"):
            self.start()
        self.assertFalse((self.location / "batch.json").exists())
        self.start(cap=1)
        with patch.object(sandbox, "check", side_effect=bad), self.assertRaisesRegex(refusal.Refusal, "Cannot nest"):
            self.resume()
        self.assertEqual(len(self.turns), 1)
