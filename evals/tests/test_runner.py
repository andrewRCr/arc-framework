import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import codingtool, launcher, refusal, runner, workfolder


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.tools = support.installed_toolset()
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.box = launcher.Trial(folder / "attempt", folder / "shelf", folder / "install")
        for path in self.box.private:
            path.mkdir()
        subprocess.run(["git", "init", "-q", self.box.project], check=True, timeout=5)
        self.token = folder / "token"
        self.token.write_text("made-up-runner-token")
        self.token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(self.token)))

    def run_trial(self, tasks, experiment, server):
        endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
        runner.run(self.box, tasks, experiment, tools=self.tools, endpoint=endpoint, seconds=15)

    def test_multipliers(self):
        folder = self.box.folder
        person = runner.Person("Person", "Agree.", (), (), 2)
        first = runner.write_task(folder, "Opening.", name="first")
        second = runner.write_task(folder, "Opening.", name="second")
        dataset = runner.write_task(folder, "Opening.", name="dataset", rows=("one", "two"))
        simulated = runner.write_task(folder, "Opening.", name="person", person=person, person_trials=2)
        standard = runner.write_experiment(folder)
        variants = runner.write_experiment(folder, name="variants", variants=("a", "b"))
        repeats = runner.write_experiment(folder, name="repeats", repeats=2)
        inputs = {
            "tasks": ([first, second], standard), "variants": ([first], variants),
            "dataset": ([dataset], standard), "repeats": ([first], repeats), "person": ([simulated], standard),
        }
        with support.serve({"default": []}) as server:
            for label, (tasks, experiment) in inputs.items():
                with self.subTest(multiplier=label):
                    with self.assertRaisesRegex(refusal.Refusal, "Exactly one trial is required; resolved 2"):
                        self.run_trial(tasks, experiment, server)
                    with patch.object(runner, "_CHECK_ONE", False):
                        with self.assertRaisesRegex(refusal.Refusal, "--workspace-dir requires exactly one.*got 2"):
                            self.run_trial(tasks, experiment, server)
            self.assertEqual(server.requests, [])

    def test_record_count(self):
        folder = self.box.folder
        task = runner.write_task(folder, "Opening.")
        experiment = runner.write_experiment(folder)
        with support.serve({"default": ["Answer."]}) as server:
            self.run_trial([task], experiment, server)
        self.assertIsNone(runner.read(folder, self.tools).count_reason)
        [original] = runner.record_files(folder)
        project_file = original.parent / "artifacts" / "work" / original.parent.name / original.name
        project_file.parent.mkdir(parents=True, exist_ok=True)
        project_file.write_text("Project data that happens to use the same filename")
        self.assertEqual(runner.record_files(folder), [original])
        duplicate = original.parent.with_name("01") / original.name
        duplicate.parent.mkdir()
        shutil.copyfile(original, duplicate)
        for count in (2, 0):
            with self.subTest(count=count):
                if count == 0:
                    original.unlink()
                    duplicate.unlink()
                record = runner.read(folder, self.tools)
                self.assertEqual(record.trials, count)
                self.assertIn(f"shows {count} trials", record.count_reason)


class FormatBoundaryTests(unittest.TestCase):
    def test_runner_format_is_private(self):
        root = workfolder.REPOSITORY / "evals"
        private = root / "harness"
        # assemble the sentinels here so the guard can check its own source too
        names = ("task" + ".json", "run" + ".json", "agent_" + "output", "user_" + "input",
                 "result_" + "summary", "record_" + "kind", "standalone_" + "user",
                 "max_turns_" + "exhausted", "simulator_" + "failures")
        for path in root.rglob("*"):
            if not path.is_relative_to(private) and path.suffix in (".py", ".toml", ".txt", ".md"):
                source = path.read_text()
                for name in names:
                    self.assertFalse(name in source, f"{path.relative_to(root)} uses the runner field {name}")
