import hashlib
import json
import os
import socket
import stat
import subprocess
import sys
import tempfile
import traceback
import unittest
from dataclasses import asdict
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import codingtool, judge, runner, scoring, trial, validity


TEXT = "Keep the old loans.\nThe shelf stays blue."
KEY = "Private rubric: check that the old loans stay."
SCRIPT = """from evals.harness import scoring
def score(trial):
    write = trial.run(["sh", "-ec", "test ! -e scratch && touch scratch"])
    path = trial.run(["sh", "-ec", 'test "$PWD" = "$HOME/shelf" && test -x .venv/bin/check && arc'])
    return scoring.Score({"write": write.returncode == 0, "path": path.returncode == 0,
                          "install": path.stdout.decode().strip()})
"""
JUDGED = """from evals.harness import scoring
def score(trial):
    assert trial.row["stops"] == 1 and trial.row["replies"] == 0
    assert [call["name"] for call in trial.tool_calls] == ["Bash"]
    return scoring.Score({"script": True}, trial.judge(trial.dialog["turns"][0]["text"], trial.key))
"""
GOOD = json.dumps({"found": {"loans": "KEEP the\nold LOANS"}})


def digest(folder):
    entries = []
    for path in [folder, *sorted(folder.rglob("*"))]:
        info = path.lstat()
        content = (os.readlink(path) if path.is_symlink() else
                   hashlib.sha256(path.read_bytes()).hexdigest() if stat.S_ISREG(info.st_mode) else "")
        entries.append((str(path.relative_to(folder)), info.st_mode, info.st_ino, info.st_nlink, content))
    return hashlib.sha256(repr(entries).encode()).hexdigest()


class ScoringTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(dir="/tmp")))
        self.attempt = self.root / "attempt"
        self.project = self.attempt / "project/shelf"
        self.project.mkdir(parents=True)
        self.install = self.root / "install"
        cli = self.install / "node_modules/.bin/arc"
        cli.parent.mkdir(parents=True)
        cli.write_text('#!/bin/sh\nprintf "%s\n" "$0"\n')
        cli.chmod(0o755)
        # match the relevant attempt row fields written by trial.attempt; model evidence below comes from a real trial
        (self.attempt / "attempt.json").write_text(json.dumps({
            "arc_commit": "a" * 40, "dialog": asdict(runner.Record(1)), "tool_calls": [],
        }))
        self.token = self.root / "token"
        self.token.write_text("made-up-scoring-token")
        self.token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(self.token),
                                     CLAUDE_CODE_OAUTH_TOKEN="made-up-inherited-token",
                                     ANTHROPIC_API_KEY="made-up-api-key"))
        self.scenario = SimpleNamespace(scorer=self.root / "scorer.py", key=self.root / "key.toml")
        self.scenario.key.write_text(f'loans = "{KEY}"\n')
        self.batch = judge.Batch()

    def score(self, source=SCRIPT, **options):
        self.scenario.scorer.write_text(source)
        return scoring.score(self.attempt, self.scenario, install=self.install, batch=self.batch, **options)

    def test_scoring_twice_preserves_the_original(self):
        program = self.project / ".venv/bin/check"
        program.parent.mkdir(parents=True)
        program.write_text("fixture\n")
        program.chmod(0o751)
        (self.project / "link").symlink_to(".venv/bin/check")
        (self.project / "hardlink").hardlink_to(program)
        before = digest(self.project)
        with support.serve({}) as server:
            first = self.score(endpoint=self.endpoint(server))
            again = self.score("raise AssertionError('existing score ran again')", endpoint=self.endpoint(server))
            second = self.score(rescore=True, endpoint=self.endpoint(server))
        self.assertEqual(server.requests, [])
        self.assertEqual(again, first)
        self.assertNotEqual(first, second)
        self.assertEqual(first.name, "score.json")
        self.assertEqual(first.parent, second.parent)
        self.assertEqual(json.loads(first.read_text()), json.loads(second.read_text()))
        self.assertEqual(json.loads(first.read_text())["checks"], {
            "write": True, "path": True, "install": "/home/user/.local/lib/arc/node_modules/.bin/arc",
        })
        self.assertEqual(digest(self.project), before)

    def test_session_and_fresh_runs(self):
        kept = scoring.keep(self.attempt, install=self.install)
        with kept.session() as run:
            self.assertEqual(run(["sh", "-ec", "cat > note"], stdin="test").returncode, 0)
            self.assertEqual(run(["cat", "note"]).stdout, b"test")
        self.assertNotEqual(kept.run(["cat", "note"]).returncode, 0)

    def test_text_reads_only_plain_files_inside_the_project(self):
        outside = self.root / "private.txt"
        outside.write_text("not the trial's")
        (self.project / "docs").mkdir()
        (self.project / "docs/plan.md").write_bytes(b"caf\xe9")
        (self.project / "plan.md").symlink_to(outside)
        (self.project / "linked").symlink_to(self.root)
        (self.project / "inside.md").symlink_to("docs/plan.md")
        kept = scoring.keep(self.attempt, install=self.install)
        self.assertEqual(kept.text("docs/plan.md"), "caf\ufffd")
        for name in ("plan.md", "linked/private.txt", "../../../private.txt", str(outside), "inside.md", "docs", "none"):
            self.assertIsNone(kept.text(name), name)

    def test_report_is_the_final_answer(self):
        turns = [{"text": "Done.", "result_text": None}, {"text": "Reading.\n\nAll good.", "result_text": "All good."}]
        kept = scoring.Kept({"dialog": {"turns": turns}}, self.project, None)
        self.assertEqual((kept.report(), kept.report(0)), ("All good.", ""))
        self.assertEqual(scoring.Kept({"dialog": {"turns": []}}, self.project, None).report(), "")

    def test_offline_box(self):
        sentinel = self.root / "machine"
        sentinel.write_text("steady")
        (self.project / "machine-link").symlink_to(sentinel)
        with socket.create_server(("127.0.0.1", 0)) as listener:
            result = scoring.keep(self.attempt, install=self.install).run(
                [sys.executable, "-Ic", """
import os, pathlib, socket, sys
try:
    pathlib.Path("machine-link").write_text("changed")
except OSError:
    print("read-only")
print("token absent", not pathlib.Path(sys.argv[1]).exists()
      and not any(k in os.environ for k in ("CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "ARC_EVALS_TOKEN_FILE")))
with socket.socket() as connection:
    connection.settimeout(1)
    try:
        connection.connect(("127.0.0.1", int(sys.argv[2])))
    except OSError:
        print("offline")
print(os.environ["EXPECTED"])
""", self.token, str(listener.getsockname()[1])], env={"EXPECTED": "scorer option"}, timeout=5)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), [b"read-only", b"token absent True", b"offline", b"scorer option"])
        self.assertEqual(sentinel.read_text(), "steady")

    def test_offline_box_blocks_machine_ipc(self):
        (self.root / "machine").write_text("steady")
        with socket.socket(socket.AF_UNIX) as listener:
            listener.bind(str(self.root / "service"))
            listener.listen()
            process = subprocess.run(
                ["bwrap", "--ro-bind", "/", "/", "--bind", self.root, "/etc/opt", "--dev", "/dev", "--proc", "/proc",
                 "--unshare-user", "--unshare-pid", "--die-with-parent", "--setenv", "TMPDIR", "/etc/opt",
                 "--", sys.executable, "-c", """
import sys
from pathlib import Path
from evals.harness import scoring
result = scoring.keep(Path("/etc/opt/attempt"), install=Path("/etc/opt/install")).run(
    [sys.executable, "-Ic", sys.argv[1]], timeout=5)
sys.stdout.buffer.write(result.stdout)
sys.stderr.buffer.write(result.stderr)
sys.exit(result.returncode)
""", """
import pathlib, socket
path = pathlib.Path("/etc/opt/machine")
print(path.read_text())
try:
    path.write_text("changed")
except OSError:
    print("read-only")
with socket.socket(socket.AF_UNIX) as client:
    client.settimeout(1)
    try:
        client.connect("/etc/opt/service")
    except OSError:
        print("offline")
"""], capture_output=True, timeout=15,
            )
        self.assertEqual(process.returncode, 0, process.stderr)
        self.assertEqual(process.stdout.splitlines(), [b"steady", b"read-only", b"offline"])
        self.assertEqual((self.root / "machine").read_text(), "steady")

    def test_project_git_only_runs_in_box(self):
        # configure the test repository before placing it in the kept project
        repo = self.root / "fixture"
        repo.mkdir()
        mark = self.root / "outside-mark"
        hook = repo / "monitor"
        hook.write_text(f'#!/bin/sh\nprintf ran > "{mark}"\nprintf "invoked\\n" >&2\n')
        hook.chmod(0o755)
        for args in (("init", "-q", "--template="), ("config", "core.fsmonitor", "./monitor")):
            subprocess.run(["git", *args], cwd=repo, check=True, timeout=5)
        repo.rename(self.project)
        result = scoring.keep(self.attempt, install=self.install).run(["git", "status", "--porcelain"], timeout=5)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(b"invoked", result.stderr)
        self.assertFalse(mark.exists())
        self.assertNotIn("subprocess", Path(scoring.__file__).read_text())

    def test_scorer_fault_has_trace_and_no_score(self):
        row = (self.attempt / "attempt.json").read_bytes()
        with self.assertRaises(scoring.ScorerFault) as caught:
            self.score("def score(trial):\n    raise ValueError('check crashed')\n")
        trace = "".join(traceback.format_exception(caught.exception))
        self.assertIn("ValueError: check crashed", trace)
        self.assertIn(str(self.scenario.scorer), trace)
        self.assertFalse(list(self.attempt.glob("score*.json")))
        self.assertEqual((self.attempt / "attempt.json").read_bytes(), row)

    def endpoint(self, server):
        return codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))

    def test_unanswered_trial_can_be_scored_again_without_rerunning(self):
        tools = support.installed_toolset()
        prepared = self.root / "prepared/shelf"
        prepared.parent.mkdir()
        self.project.rename(prepared)
        self.attempt = self.root / "real-attempt"
        self.scenario.scorer.write_text(JUDGED)
        command = support.ToolCall("Bash", {"command": "touch done", "description": "Write trial marker"})
        answers = [command, TEXT, support.Metered("[]", 3), support.Metered("unknown", 5), GOOD]
        with support.serve({"default": answers}) as server:
            endpoint = self.endpoint(server)
            row = trial.attempt(
                self.attempt, scenario="shelf", case=None, version="plain", repeat=1, run="test",
                prepared=prepared, opening="Write a marker", person=None, limits=runner.Limits(20, 10, 10),
                scenario_commit="a" * 40, endpoint=endpoint,
            )
            record = runner.read(self.attempt, tools)
            session = codingtool.read_session(self.attempt / "agent/home")
            def verdict():
                current = json.loads((self.attempt / "attempt.json").read_text())
                return validity.verdict(current, record, sessions={"agent": session}, facts=(),
                                        allowed_stops=("single_message",), approved_tools=("Bash",))
            self.assertEqual(verdict().kind, "valid")
            self.assertIsNone(scoring.score(self.attempt, self.scenario, batch=self.batch, endpoint=endpoint))
            self.assertFalse((self.attempt / "score.json").exists())
            self.assertEqual(verdict().kind, "valid")
            self.assertEqual([c.usage.new_input for c in judge.calls(self.attempt)], [3, 5])
            self.assertEqual(sum(request.message for request in server.requests), 4)
            saved = scoring.score(self.attempt, self.scenario, batch=judge.Batch(), endpoint=endpoint)
        self.assertEqual(sum(request.message for request in server.requests), 5)
        self.assertIsNotNone(saved)
        self.assertEqual(json.loads((self.attempt / "attempt.json").read_text()), row)
        self.assertTrue((self.attempt / "project/shelf/done").exists())
        result = json.loads(saved.read_text())
        self.assertEqual(result["checks"], {"script": True})
        self.assertEqual(result["judged"]["loans"], {"credited": True, "quote": "KEEP the\nold LOANS"})
        self.assertEqual([c["usage"]["new_input"] for c in result["judge_calls"]], [3, 5, 10])
