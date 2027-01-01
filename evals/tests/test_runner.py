import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import codingtool, launcher, refusal, runner, toolset, validity, workfolder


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

    def test_failed_or_incomplete_record(self):
        folder = self.box.folder
        person = runner.Person("PERSON_MARKER", "Close the conversation.", (), (), 2)
        task = runner.write_task(folder, "Opening.", person=person)
        experiment = runner.write_experiment(folder)
        with support.serve({"default": ["Done."], "person": ["<<<END>>>"]},
                           markers={"person": "PERSON_MARKER"}) as server:
            self.run_trial([task], experiment, server)
        sessions = {role: codingtool.read_session(folder / role / "home") for role in ("agent", "person")}
        [path] = runner.record_files(folder)
        data = json.loads(path.read_text())

        def kind():
            record = runner.read(folder, self.tools)
            return validity.verdict({}, record, sessions=sessions, facts=(), allowed_stops={"stop_token"},
                                    approved_tools=codingtool.APPROVED).kind

        self.assertEqual(kind(), "valid")
        for label, changes in {
            **{status: {"final_status": status} for status in (
                "ERROR", "BUILD_FAILED", "TIMEOUT", "TOKEN_BUDGET_EXCEEDED", "COST_BUDGET_EXCEEDED")},
            "missing ending": {"iterations": data["iterations"][:-1]},
            "iteration count": {"iteration_count": 2},
            "simulation count": {"simulation": data["simulation"] | {"total_turns": 2}},
        }.items():
            with self.subTest(label=label):
                path.write_text(json.dumps(data | changes))
                self.assertEqual(kind(), "void")

    def test_opening_survives_loader_and_serializers(self):
        opening = "Keep the 📚 marker.\nA\u0085B\u2028C\u2029D\x7fE\uffffF"
        path = runner.write_task(self.box.folder, opening)
        script = """
import json, sys
from pathlib import Path
from coder_eval.models.results import TaskConfigRecord
from coder_eval.orchestration.task_loader import load_task
from coder_eval.streaming.events import AgentStartEvent

task, source = load_task(Path(sys.argv[1]))
out = [AgentStartEvent(task_id=task.task_id, prompt=task.initial_prompt),
       TaskConfigRecord(resolved=task.model_dump(warnings=False), source_yaml=source)]
print(json.dumps([json.loads(item.model_dump_json()) for item in out]))
"""
        result = subprocess.run([self.tools.python, "-Ic", script, path], env=toolset.RUNNER_ENV,
                                capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)
        progress, snapshot = json.loads(result.stdout)
        self.assertEqual(progress["prompt"], opening)
        self.assertEqual(snapshot["resolved"]["initial_prompt"], opening)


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
