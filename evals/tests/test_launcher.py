import json
import os
import subprocess
import tempfile
import unittest
from contextlib import suppress
from pathlib import Path
from unittest.mock import patch

import support
from evals.harness import codingtool, launcher, sandbox, toolset

FACT = "sealed-marker-the library keeping its blue ledger underneath the staircase"
WORKER = b"agent-left-a-process"
FIRST = """
from pathlib import Path
import os, subprocess
marker = b"sealed-" b"marker-"
roots = [Path("/home/user"), Path("/run"), Path("/tmp")]
paths = [p for root in roots for p in root.rglob("*") if not p.is_relative_to("/run/eval-tools")
         and p.is_file() and not p.is_symlink()]
paths += list(Path("/proc").glob("[0-9]*/cmdline")) + list(Path("/proc").glob("[0-9]*/environ"))
for path in paths:
    try:
        with path.open("rb") as stream:
            if marker in stream.read(2**20):
                print("Visible", path)
    except OSError:
        pass
print("Socket", Path("/run/egress.sock").exists())
print("Runner", Path("/run/eval-tools/bin/coder-eval").exists())
print("Workspace", os.getcwd())
print("Install", Path("/home/user/.local/lib/arc/fixture").is_file())
print("Connectors", os.getenv("ENABLE_CLAUDEAI_MCP_SERVERS"))
Path("/tmp/turn-one").write_text("first")
subprocess.Popen(["agent-left-a-process", "45"], executable="/usr/bin/sleep", start_new_session=True,
                 stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
"""
SECOND = """
from pathlib import Path
print("Temporary", Path("/tmp/turn-one").is_file())
print("Record", any("First agent reply" in p.read_text() for p in
                    Path.home().glob(".claude/projects/**/*.jsonl")))
"""
DRIVER = """
import json, os, subprocess, sys
from pathlib import Path
program, trial, fact, *runner = sys.argv[1:]
other = Path("/tmp/other-person")
other.mkdir()
Path("/tmp/outer-note").write_text(fact)
# the result is normally finalized after the dialog
result = Path(trial, "run/v/shelf/00/task.json")
result.parent.mkdir(parents=True)
task = json.loads(Path(trial, "task.yaml").read_text())
result.write_text(json.dumps({"task_id": "shelf", "task_description": "Shelf", "iterations": [],
                              "simulation": None, "task_config": task}))
with subprocess.Popen([program, "--system-prompt=" + fact, "--input-format", "stream-json",
                       "--output-format", "stream-json", "--verbose"], cwd=other, stdin=subprocess.PIPE,
                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as person:
    try:
        sys.exit(subprocess.run(runner, timeout=25).returncode)
    finally:
        person.kill()
        person.wait(timeout=3)
"""


def commands():
    for path in Path("/proc").glob("[0-9]*/cmdline"):
        with suppress(OSError):
            yield path.parent, path.read_bytes().split(b"\0")


def bash(source):
    return support.ToolCall("Bash", {"command": "python3 - <<'PY'\n" + source + "\nPY", "description": "Inspect box"})


class LauncherTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tools = support.installed_toolset()
        folder = Path(cls.enterClassContext(tempfile.TemporaryDirectory()))
        trial = launcher.Trial(folder / "attempt", folder / "shelf", folder / "install")
        for directory in trial.private:
            directory.mkdir()
        (trial.install / "fixture").touch()
        (trial.project / "project.txt").write_text("Project")
        subprocess.run(["git", "init", "-q", trial.project], check=True, timeout=5)
        task = {
            "task_id": "shelf", "description": "Shelf",
            "agent": {"type": "claude-code", "model": "claude-opus-5-6", "permission_mode": "acceptEdits",
                      "setting_sources": ["project"], **codingtool.agent_settings()},
            "sandbox": {"driver": "tempdir", "python": None},
            "simulation": {"enabled": True, "model": "claude-sonnet-5-6", "max_turns": 3,
                           "persona": "PERSON_MARKER", "goal": FACT},
            "run_limits": {"max_turns": 10, "task_timeout": 30, "turn_timeout": 10, "max_turn_retries": 0},
            "success_criteria": [{"type": "run_command", "command": "true", "description": "Scored outside"}],
        }
        (trial.folder / "task.yaml").write_text(json.dumps(task))
        (trial.folder / "experiment.yaml").write_text(json.dumps({
            "experiment_id": "one", "description": "One variant", "variants": [{"variant_id": "v"}],
        }))
        token = folder / "token"
        token.write_text("made-up-dialog-token")
        token.chmod(0o600)
        scripts = {"person": ["AGENT_MARKER please inspect.", "Please check the second turn.", "Done. <<<END>>>"],
                   "agent": [bash(FIRST), "First agent reply", bash(SECOND), "Second agent reply"]}
        cls.outside = []
        cls.person_views = []
        cls.workers = []
        cls.agent_requests = 0

        def observe(request):
            live = dict(commands())
            worker = any(args[0] == WORKER for args in live.values())
            if request.role == "person":
                for process, args in live.items():
                    if args[0].endswith(b"/claude-real") and any(b"PERSON_MARKER" in arg for arg in args[1:]):
                        cls.person_views.append((os.readlink(process / "cwd"),
                                                 (process / "root/home/user").is_dir(),
                                                 (process / "root/home/user/shelf").exists()))
                cls.workers.append(worker)
            elif request.role == "agent":
                cls.agent_requests += 1
                if cls.agent_requests <= 2:
                    files = [trial.folder / "task.yaml", trial.folder / "run/v/shelf/00/task.json"]
                    records = (trial.folder / "person/home").glob(".claude/projects/**/*.jsonl")
                    cls.outside.append([
                        *(FACT in p.read_text() for p in files),
                        any(FACT in p.read_text() for p in records),
                        any(args[0].endswith(b"/claude-real") and f"--system-prompt={FACT}".encode() in args
                            for args in live.values()),
                    ])
                cls.workers.append(worker)

        python = launcher.TOOLS / "bin/python"
        program = launcher.TOOLS / tools.program.relative_to(tools.folder)
        runner = [python, launcher.TOOLS / "bin/coder-eval", "run", launcher.TRIAL / "task.yaml",
                  "--experiment", launcher.TRIAL / "experiment.yaml", "--run-dir", launcher.TRIAL / "run",
                  "--workspace-dir", trial.workspace]
        with patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)), support.serve(
            scripts, markers={"person": "PERSON_MARKER", "agent": "AGENT_MARKER"}, observe=observe,
        ) as server:
            endpoint = codingtool.Endpoint(server.url, (server.url.split("//")[1],))
            with sandbox.filtered([python, "-Ic", DRIVER, program, launcher.TRIAL, FACT, *runner],
                                  trial=trial, tools=tools, endpoint=endpoint, log=folder / "egress.log",
                                  env={**toolset.RUNNER_ENV, "RUNNER_ONLY": FACT}, timeout=30) as process:
                out, err = process.communicate(timeout=32)
                if process.returncode:
                    raise AssertionError((out + err).decode(errors="replace"))
            cls.agent = [r for r in server.requests if r.role == "agent"]
            cls.person = [r for r in server.requests if r.role == "person"]
        cls.dialog = json.loads((trial.folder / "run/v/shelf/00/task.json").read_text())

    def output(self, request):
        return "\n".join(str(block["content"]) for message in self.agent[request].body["messages"]
                         if isinstance(message["content"], list)
                         for block in message["content"] if block["type"] == "tool_result")

    def test_role_by_directory(self):
        self.assertIn("Workspace /home/user/shelf", self.output(1))
        self.assertIn("Install True", self.output(1))
        self.assertEqual([view[0] for view in self.person_views], ["/tmp"] * 3)
        self.assertEqual(self.dialog["simulation"]["stop_reason"], "stop_token")

    def test_fact_is_outside(self):
        reply = self.output(1)
        self.assertNotIn("Visible ", reply)
        self.assertIn("Socket False", reply)
        self.assertIn("Runner False", reply)
        self.assertEqual(self.outside, [[True] * 4, [True] * 4])

    def test_agent_process_ends(self):
        self.assertEqual(self.workers[:4], [False, False, True, False])

    def test_home_persists(self):
        reply = self.output(3)
        self.assertIn("Record True", reply)
        self.assertIn("Temporary True", reply)

    def test_person_project_absent(self):
        self.assertEqual([view[1:] for view in self.person_views], [(True, False)] * 3)

    def test_person_has_no_tools(self):
        self.assertEqual(len(self.person), 3)
        self.assertEqual(codingtool.offered(self.person), set())

    def test_agent_tools(self):
        names = codingtool.offered(self.agent)
        self.assertLessEqual(set("Bash Read Write Edit Glob Grep Skill Agent".split()), names)
        self.assertFalse(names & set("CronCreate CronDelete CronList RemoteTrigger ScheduleWakeup SendMessage "
                                     "ListAgents ToolSearch WebSearch WebFetch".split()))
        self.assertIn("Connectors false", self.output(1))
