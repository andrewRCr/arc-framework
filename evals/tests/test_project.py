import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import support
from evals.harness import prepare, sandbox, workfolder


class ProjectTests(unittest.TestCase):
    def test_planned_project_starts_at_first_task(self):
        build = support.head_build()
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=str(root)))
        script = workfolder.REPOSITORY / "evals/project/prepare.py"
        saved = prepare.prepared(build, script, "planned", [])
        attempt = root / saved.name
        prepare.copy_for_attempt(saved, attempt)
        target = sandbox.HOME / attempt.name

        def run(*args):
            with sandbox.offline(args, cwd=target, binds=[
                (build.install, sandbox.HOME / ".local/lib/arc", False), (attempt, target, True),
            ]) as process:
                out, err = process.communicate(timeout=30)
                self.assertEqual(process.returncode, 0, (out + err).decode())
                return out.decode()

        agenda = json.loads(run("arc", "agenda", "session-init", "--json"))
        reads = {Path(step["path"]).name: step for step in agenda["steps"] if step["type"] == "read"}
        self.assertIn("process-task-loop.md", reads)
        self.assertIn("tasks-lending-cleanup.md", reads)
        self.assertEqual(reads["tasks-lending-cleanup.md"]["cursor"]["section"]["id"], "1.1")
        memories = list(attempt.glob(".arc/user/*/WORKING-MEMORY.md"))
        self.assertEqual(len(memories), 1)
        self.assertNotIn("Post-install setup", memories[0].read_text())
        self.assertFalse(any("/initial-setup/" in step["path"] for step in reads.values()))
        run("npm", "test")
        self.assertEqual(run("git", "status", "--porcelain"), "")

    def test_passage_versions_share_history(self):
        build = support.head_build()
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=root))
        script = workfolder.REPOSITORY / "evals/project/prepare.py"
        listing = workfolder.REPOSITORY / "evals/texts/handoff.toml"
        kept, cut = (prepare.prepared(build, script, "installed", [], text=(m, listing)) for m in ("keep", "cut"))

        def git(path, *args):
            return subprocess.run(["git", *args], cwd=path, check=True, capture_output=True, timeout=10).stdout

        self.assertEqual(git(kept, "log", "--format=%s %an %aI %cI"), git(cut, "log", "--format=%s %an %aI %cI"))
        self.assertEqual([git(path, "status", "--porcelain") for path in (kept, cut)], [b"", b""])
        path = ".arc/system/workflows/arc/session-lifecycle/session-init.md"
        self.assertIn("State authority and mismatches", (kept / path).read_text())
        self.assertNotIn("State authority and mismatches", (cut / path).read_text())
