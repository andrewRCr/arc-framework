import json
import os
import subprocess
import tempfile
import time
import unittest
from contextlib import contextmanager
from pathlib import Path
from threading import Event
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import arcbuild, codingtool, runner, sandbox, trial, validity


class AttemptTests(unittest.TestCase):
    def setUp(self):
        self.tools = support.installed_toolset()
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.repo = self.root / "shelf"
        self.repo.mkdir()
        subprocess.run(["git", "init", "-q", self.repo], check=True, timeout=5)
        (self.repo / "project.txt").write_text("A shelf")
        self.folder = self.root / "attempt"
        token = self.root / "token"
        token.write_text("made-up-trial-token")
        token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)))

    def play(self, server, opening="Open the conversation", person=None, limits=runner.Limits(20, 10, 20),
             **kwargs):
        endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
        row = trial.attempt(
            self.folder, scenario="shelf", case=None, version="plain", repeat=2, run="stand-in-run",
            prepared=self.repo, opening=opening, person=person, limits=limits,
            scenario_commit="a" * 40, endpoint=endpoint, **kwargs,
        )
        self.assertTrue((self.folder / "attempt.json").is_file(), "the attempt must publish its row")
        self.assertEqual(json.loads((self.folder / "attempt.json").read_text()), row)
        return row

    def test_one_message(self):
        tool = support.ToolCall("Bash", {"command": "printf done > trial-only", "description": "Write a file"})
        with support.serve({"default": [tool, "Finished."]}) as server:
            row = self.play(server)
        self.assertEqual((row["stops"], row["replies"], row["dialog"]["reason"]), (1, 0, "single_message"))
        self.assertEqual(row["dialog"]["turns"][0]["prompt"], "Open the conversation")
        self.assertEqual(row["dialog"]["turns"][0]["text"], "Finished.")
        first = row["dialog"]["turns"][0]
        self.assertIn("[RESULT - SUCCESS]", first["raw"])
        self.assertEqual((first["crashed"], first["step_limit"], first["result_kind"]), (False, False, "success"))
        self.assertEqual(row["dialog"]["status"], "NOT_GRADED")
        self.assertIsNone(row["dialog"]["problem"])
        self.assertFalse((self.repo / "trial-only").exists())
        self.assertEqual((self.folder / "project/shelf/trial-only").read_text(), "done")

    def test_script(self):
        with support.serve({"default": ["First answer.", "Second answer."]}) as server:
            row = self.play(server, ["First request.", "Second request."])
        self.assertEqual((row["stops"], row["replies"], row["dialog"]["reason"]), (2, 1, "script_exhausted"))
        self.assertEqual([t["prompt"] for t in row["dialog"]["turns"]], ["First request.", "Second request."])
        self.assertIsNone(row["dialog"]["problem"])

    def dialog(self, message, cap=3, extra=None):
        person = runner.Person("PERSON_MARKER", "Agree on the design.", ("The shelf holds twenty books.",),
                               ("Ask about the size.",), cap)
        with support.serve({"person": [message], "default": extra or ["My suggestion.", "That works."]},
                           markers={"person": "PERSON_MARKER"}) as server:
            row = self.play(server, person=person)
            return row, [request for request in server.requests if request.message]

    def test_text_ending(self):
        row, requests = self.dialog("Thank you, that is all. <<<END>>>")
        self.assertEqual((row["stops"], row["replies"], row["dialog"]["reason"]), (1, 0, "stop_token"))
        ending = row["dialog"]["ending"]
        self.assertEqual(ending["text"], "Thank you, that is all.")
        self.assertIn("<<<END>>>", ending["raw"])
        self.assertTrue(ending["requested_stop"])
        self.assertEqual(len(requests), 2)
        self.assertIn("The shelf holds twenty books.", str(requests[-1].body))
        self.assertIn("Ask about the size.", str(requests[-1].body))
        self.assertNotIn("The shelf holds twenty books.", str(requests[0].body))
        self.assertFalse(requests[-1].body.get("tools"))

    def test_marker_ending(self):
        row, _ = self.dialog("<<<END>>>")
        self.assertEqual((row["stops"], row["replies"], row["dialog"]["reason"]), (1, 0, "stop_token"))
        self.assertEqual(row["dialog"]["ending"]["text"], "(the user indicated the task is complete)")
        self.assertIn("<<<END>>>", row["dialog"]["ending"]["raw"])
        self.assertTrue(row["dialog"]["ending"]["requested_stop"])
        sessions = {role: codingtool.read_session(self.folder / role / "home") for role in ("agent", "person")}
        result = validity.verdict(row, runner.read(self.folder, self.tools), sessions=sessions,
                                  facts=(), allowed_stops={"stop_token"}, approved_tools=codingtool.APPROVED)
        self.assertEqual(result.kind, "valid", result.reasons)

    def test_turn_limit(self):
        row, requests = self.dialog("What about the blue shelf?", cap=2)
        self.assertEqual((row["stops"], row["replies"], row["dialog"]["reason"]), (2, 1, "max_turns"))
        self.assertIsNone(row["dialog"]["ending"])
        self.assertEqual(row["dialog"]["turns"][1]["prompt"], "What about the blue shelf?")
        self.assertIsNone(row["dialog"]["problem"])
        self.assertEqual(len(requests), 3)

    def test_caller_stop(self):
        seen = Event()
        requested = []
        tool = support.ToolCall("Bash", {"command": "touch running && sleep 15", "description": "Wait"})
        project = self.folder / "project/shelf"

        def stop():
            if seen.is_set() and (project / "running").exists():
                self.assertFalse((self.folder / "attempt.json").exists())
                requested.append(time.monotonic())
                return "operator requested a stop"
            return None

        person = runner.Person("PERSON_MARKER", "Two exchanges.", (), (), 3)
        with support.serve({"default": ["First answer.", tool], "person": ["Please wait."]},
                           markers={"person": "PERSON_MARKER"}, observe=lambda _: seen.set()) as server:
            began = time.monotonic()
            row = self.play(server, person=person, stop=stop)
            end = time.monotonic()
        self.assertTrue(requested, "stop must be requested while the trial is running")
        self.assertLess(end - requested[0], 2)
        self.assertEqual(row["ended_early"], runner.CALLER_STOP)
        self.assertEqual(row["end_detail"], "operator requested a stop")
        self.assertEqual((row["stops"], row["replies"]), (1, 1))
        self.assertEqual(row["dialog"]["turns"][0]["text"], "First answer.")
        self.assertGreater(row["seconds"], requested[0] - began - 0.5)
        self.assertLess(row["seconds"], end - began + 0.2)

    def test_held_back_only_before_the_start(self):
        asked = []

        @contextmanager
        def admit(reason=None):
            # everything else stands by then, the proxy and its log included
            asked.append((self.folder / "egress.log").exists())
            if reason:
                raise sandbox.Held(reason)
            yield

        with support.serve({"default": ["Done."]}) as server:
            row = self.play(server, admit=admit)
            self.assertEqual((row["ended_early"], row["stops"]), (None, 1))
            self.folder = self.root / "held"
            row = self.play(server, admit=lambda: admit("Token cap reached"))
            self.assertEqual(asked, [True, True])
            self.assertEqual(len([request for request in server.requests if request.message]), 1)
        self.assertEqual((row["ended_early"], row["end_detail"]), (runner.CALLER_STOP, "Token cap reached"))
        self.assertEqual(row["dialog"]["trials"], 0)

    def test_run_identity(self):
        install = self.root / "install"
        install.mkdir()
        build = arcbuild.Build("b" * 40, self.root, install)
        with support.serve({"default": ["Done."]}) as server:
            row = self.play(server, build=build)
        self.assertEqual((row["scenario"], row["case"], row["version"], row["repeat"]), ("shelf", None, "plain", 2))
        self.assertEqual(row["run"], "stand-in-run")
        self.assertEqual(row["arc_commit"], build.commit)
        self.assertEqual(row["scenario_commit"], "a" * 40)
        self.assertEqual(row["runner_version"], self.tools.runner_version)
        self.assertEqual(row["program_version"], self.tools.program_version)
        self.assertEqual(row["models"]["agent"], ["claude-opus-5-6"])
        self.assertTrue(row["agent_reasoning"])
        self.assertFalse({"checks", "void"} & row.keys())

    def test_use_and_tools_include_child_session(self):
        agent = support.ToolCall("Agent", {"description": "Check the shelf", "prompt": "Read project.txt",
                                          "subagent_type": "general-purpose", "run_in_background": False})
        read = support.ToolCall("Read", {"file_path": "/home/user/shelf/project.txt"})
        script = [
            support.Metered(agent, 1, "I will check."), support.Metered(read, 3),
            support.Metered("It holds a shelf.", 7), support.Metered("Checked.", 13),
        ]
        row, requests = self.dialog(support.Metered("Thanks. <<<END>>>", 29), extra=script)
        def usage(n):
            return dict(new_input=n, cache_write_5m=4 * n, cache_write_1h=5 * n,
                        cache_write_other=0, cache_read=3 * n, output=2 * n)

        self.assertEqual(len(requests), 5)
        self.assertEqual(row["tokens"], {"agent": usage(24), "person": usage(29),
                                         "slip": usage(0), "judge": usage(0)})
        self.assertEqual([call["name"] for call in row["tool_calls"]], ["Agent", "Read"])
        self.assertEqual(row["models"]["person"], ["claude-sonnet-5-6"])
        self.assertEqual(len(codingtool.read_session(self.folder / "agent/home").calls), 4)

    def test_time_limit(self):
        # the limit also covers the start, which takes several seconds on a busy machine
        tool = support.ToolCall("Bash", {"command": "sleep 40", "description": "Wait"})
        with support.serve({"default": [tool]}) as server:
            row = self.play(server, limits=runner.Limits(12, 30, 20))
            self.assertEqual(len([request for request in server.requests if request.message]), 1)
        self.assertEqual(row["ended_early"], runner.TRIAL_TIMEOUT)
        self.assertGreaterEqual(row["seconds"], 12)
        self.assertLess(row["seconds"], 14)
        self.assertEqual(row["tokens"]["agent"]["new_input"], 10)

    def test_usage_limit_does_not_retry(self):
        with support.serve({"default": [support.UsageLimit()]}) as server:
            row = self.play(server)
            self.assertEqual(len([request for request in server.requests if request.message]), 1)
        self.assertEqual(row["ended_early"], runner.USAGE_LIMIT)

    def test_runner_process_dies(self):
        crash = "import os, signal; os.kill(os.getpid(), signal.SIGKILL)"
        with patch.object(runner, "_DRIVE", crash), support.serve({}) as server:
            row = self.play(server)
            self.assertEqual(server.requests, [])
        self.assertEqual(row["ended_early"], runner.KILLED)
        self.assertRegex(row["end_detail"], r"runner process exited with status (-9|137)")
        self.assertEqual(row["dialog"]["trials"], 0)

    def test_runner_exits_with_error(self):
        with patch.object(runner, "_DRIVE", "raise SystemExit(137)"), support.serve({}) as server:
            row = self.play(server)
            self.assertEqual(server.requests, [])
        self.assertEqual(row["ended_early"], runner.RUNNER_ERROR)
        self.assertEqual(row["dialog"]["trials"], 0)

    def test_snapshot_marker_preserves_stop_reason(self):
        # stand in for the launcher between touching the marker and finishing the copy
        prefix = "from pathlib import Path; Path('/run/trial/snapshot-fault').touch(); "
        for stopped, action, seconds, expected in (
            ("finish for inspection", "import time; time.sleep(15)", 10, runner.CALLER_STOP),
            (runner.USAGE_LIMIT, "import time; time.sleep(15)", 10, runner.USAGE_LIMIT),
            (None, "import time; time.sleep(15)", 2, runner.TRIAL_TIMEOUT),
            (None, "import os, signal; os.kill(os.getpid(), signal.SIGKILL)", 10, runner.KILLED),
            (None, "raise SystemExit(1)", 10, runner.RUNNER_ERROR),
        ):
            with self.subTest(expected=expected), patch.object(runner, "_DRIVE", prefix + action):
                self.folder = self.root / expected
                marker = self.folder / "snapshot-fault"
                with support.serve({}) as server:
                    row = self.play(server, limits=runner.Limits(seconds, 10, 20),
                                    stop=lambda: stopped if marker.exists() else None)
                self.assertTrue(marker.is_file())
                self.assertEqual(row["ended_early"], expected)
                if stopped:
                    self.assertEqual(row["end_detail"], stopped)
                if expected == runner.RUNNER_ERROR:
                    self.assertIn("Could not keep project", row["end_detail"])
