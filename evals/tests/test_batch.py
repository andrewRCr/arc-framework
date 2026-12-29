import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from multiprocessing import get_context
from pathlib import Path
from threading import Event
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import arcbuild, batch, codingtool, passages, prepare, refusal, runner, scenario, slipcheck
from evals.harness import toolset, validity, workfolder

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
        if self._testMethodName == "test_real_usage_limit_and_resume":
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

    def write_use(self, folder, role, use=1, limit=False):
        record = folder / role / "home/.claude/projects/shelf/dialog.jsonl"
        record.parent.mkdir(parents=True, exist_ok=True)
        # the pin writes one assistant line per block, as in the session tests
        row = dict(type="assistant", message=dict(id=folder.name + role, model=codingtool.MODELS[role],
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
        score.write_text("{}")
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

    def parallel_voids(self):
        entered, stopped = Event(), Event()
        write = batch._write
        completed = []

        def published(path, value):
            write(path, value)
            if path.name == "batch.json" and value.get("stop"):
                stopped.set()

        def play(folder, **kw):
            if kw["repeat"] == 1:
                entered.set()
                self.assertTrue(stopped.wait(5), "the later attempts must decide while the first is running")
                completed.append(kw["stop"]())
                return self.attempt(folder, **kw)
            self.assertTrue(entered.wait(5))
            return self.attempt(folder, **kw, outcome="void")

        with patch.object(batch, "_write", side_effect=published):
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
            (folder / "score.json").write_text(json.dumps({"left_out": "The failure never showed" if
                                                           len(self.scores) == 1 else None}))
        self.actions = batch.Actions(self.attempt, self.slip, score)
        self.start()
        standings = [plan.standing() for plan in batch._plans(self.location, self.state())]
        self.assertEqual(standings, ["missing", "counted", "counted"])
        self.assertEqual(self.state()["runs"]["shelf"]["status"], "complete")
        self.resume()
        self.assertEqual((len(self.turns), len(self.scores)), (3, 3))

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
        other = self.make("other")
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
            f"Keep this line.\n{line}\nKeep this line.\nSecond unique line.\nKeep this line.\n")
        (self.prepared / "other.md").write_text("Set the total against the stored record before reporting the week.\n")
        listing = self.repo / "evals/texts/passage.toml"
        listing.parent.mkdir(exist_ok=True)
        listing.write_text('[[passages]]\nname="ledger"\nfile="rules.md"\n'
                           'first="Check the ledger"\nlast="Second unique line."\n')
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
                    chunks = [f"2\t{line}", "3\tKeep this line.\n4\tSecond unique line."]
                path, = (folder / "agent/home").rglob("*.jsonl")
                saved = path.read_text().splitlines(keepends=True)
                if not correct and mode == "cut":
                    chunks = ["4\tSecond unique line."]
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

    def test_comparison_uses_its_gate_only(self):
        self.text_fixture()
        self.prepared.with_name("text.json").write_text('{"windows": {}, "duplicates": []}')
        kept = 'keep="evals/texts/passage.toml"\n'
        self.make("full", 'kind="gate"\n' + SETTINGS + kept)
        self.make("shelf", 'kind="comparison"\ngate="earlier:full"\nmisses="A later session may differ."\n'
                  + SETTINGS.replace("trials = 3", "trials = 10") + kept
                  + SETTINGS[SETTINGS.index("[versions."):].replace("versions.plain", "versions.cut")
                  + kept.replace("keep", "cut"))
        self.save()

        def score(folder, spec, **kw):
            (folder / "score.json").write_text(json.dumps(dict(checks={"pass": True},
                left_out=folder.is_relative_to(self.location) and folder.parent.name == "0018")))

        actions = batch.Actions(self.attempt, self.slip, score)
        self.start("shelf", name="absent", actions=actions)
        self.assertIn("counts only", batch.read("absent"))
        self.start("full", name="earlier", actions=actions)
        settings = self.default / "scenario.toml"
        original_terms = settings.read_text()
        settings.write_text(original_terms.replace("steps = 20", "steps = 21"))
        with self.assertRaisesRegex(refusal.Refusal, "terms differ from its gate"):
            self.start("shelf", name="unequal", actions=actions, rehearsal=True)
        settings.write_text(original_terms)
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

    def linked(self, *outcomes, output=True):
        self.make("shelf", SETTINGS + "solo=true\n" + ARC + 'reader=["plain", "spec.md"]\n')
        (self.prepared / "QUESTIONS.md").write_text("What must be built?")
        self.documents = []
        planned = iter(outcomes)

        def play(folder, **kw):
            self.attempt(folder, **kw, outcome=next(planned, "valid"))
            if kw["build"]:
                if output:
                    project = folder / "project/shelf"
                    project.mkdir(parents=True)
                    build = kw["build"].commit
                    (project / "spec.md").write_text(f"{build}:{kw['repeat']}:{folder.name}")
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
