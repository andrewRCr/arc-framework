import os
import subprocess
import tempfile
import unittest
from contextlib import suppress
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import support
from evals.harness import codingtool, launcher, runner, sandbox, toolset

# the observer reads every process on the machine, and another run of these tests may be among them
RUN = uuid4().hex
FACT = f"sealed-marker-{RUN} the library keeping its blue ledger underneath the staircase"
WORKER = f"agent-left-a-process-{RUN}"
PERSON = f"PERSON_MARKER-{RUN}"
FIRST = f"""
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
subprocess.Popen(["{WORKER}", "45"], executable="/usr/bin/sleep", start_new_session=True,
                 stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
"""
SECOND = """
from pathlib import Path
print("Temporary", Path("/tmp/turn-one").is_file())
print("Record", any("First agent reply" in p.read_text() for p in
                    Path.home().glob(".claude/projects/**/*.jsonl")))
"""
DRIVER = """
import subprocess, sys
from pathlib import Path
program, trial, fact, *runner = sys.argv[1:]
other = Path("/tmp/other-person")
other.mkdir()
Path("/tmp/outer-note").write_text(fact)
Path(trial, "private-note").write_text(fact)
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
        person = runner.Person(PERSON, FACT, (), (), 3)
        task = runner.write_task(trial.folder, None, person=person, limits=runner.Limits(30, 10, 10))
        experiment = runner.write_experiment(trial.folder)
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
            worker = any(args[0] == WORKER.encode() for args in live.values())
            if request.role == "person":
                for process, args in live.items():
                    if args[0].endswith(b"/claude-real") and any(PERSON.encode() in arg for arg in args[1:]):
                        cls.person_views.append((os.readlink(process / "cwd"),
                                                 (process / "root/home/user").is_dir(),
                                                 (process / "root/home/user/shelf").exists()))
                cls.workers.append(worker)
            elif request.role == "agent":
                cls.agent_requests += 1
                if cls.agent_requests <= 2:
                    files = [task, trial.folder / "private-note"]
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
        argv = runner.command(trial, [task], experiment)
        with patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)), support.serve(
            scripts, markers={"person": PERSON, "agent": "AGENT_MARKER"}, observe=observe,
        ) as server:
            endpoint = codingtool.Endpoint(server.url, (server.url.split("//")[1],))
            with sandbox.filtered([python, "-Ic", DRIVER, program, launcher.TRIAL, FACT, *argv],
                                  trial=trial, tools=tools, endpoint=endpoint, log=folder / "egress.log",
                                  env={**toolset.RUNNER_ENV, "RUNNER_ONLY": FACT}, timeout=30) as process:
                out, err = process.communicate(timeout=32)
                if process.returncode:
                    raise AssertionError((out + err).decode(errors="replace"))
            cls.agent = [r for r in server.requests if r.role == "agent"]
            cls.person = [r for r in server.requests if r.role == "person"]
        cls.dialog = runner.read(trial.folder, tools)

    def output(self, request):
        return "\n".join(str(block["content"]) for message in self.agent[request].body["messages"]
                         if isinstance(message["content"], list)
                         for block in message["content"] if block["type"] == "tool_result")

    def test_role_by_directory(self):
        self.assertIn("Workspace /home/user/shelf", self.output(1))
        self.assertIn("Install True", self.output(1))
        self.assertEqual([view[0] for view in self.person_views], ["/tmp"] * 3)
        self.assertEqual(self.dialog.reason, "stop_token")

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
