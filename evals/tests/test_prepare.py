import json
import os
import socket
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from evals.harness import arcbuild, prepare, refusal, sandbox

SCRIPT = """
import json, os, socket, subprocess, sys
from pathlib import Path

state, folder = sys.argv[1:]
root = Path(folder)
assert not list(root.iterdir()), "previous preparation left files"
build = subprocess.check_output(["arc"], text=True, timeout=5).strip()
data = Path(__file__).with_name("inputs") / "data.txt"
with socket.socket() as probe:
    probe.settimeout(1)
    online = probe.connect_ex(("127.0.0.1", int(data.read_text()))) == 0
project = Path(os.environ["ARC_EVAL_PROJECT"])
try:
    (project / "shelf/package.json").open("ab").close()
except OSError:
    readonly = True
else:
    readonly = False
result = {
    "build": build, "state": state, "folder": folder, "cwd": str(Path.cwd()), "online": online,
    "home_config": (Path.home() / ".gitconfig").exists(), "readonly": readonly,
}
subprocess.run(["git", "init", "--quiet", "--template="], check=True, timeout=5)
(root / "result").write_text(json.dumps(result))
(root / "result").chmod(0o751)
(root / "link").symlink_to("result")
(root / "hardlink").hardlink_to(root / "result")
if state == "fail":
    sys.exit("deliberate failure after writing the repository")
"""


class PreparationTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.script = self.root / "scenario.py"
        self.script.write_text(SCRIPT)
        self.files = self.root / "inputs"
        self.files.mkdir()
        self.data = self.files / "data.txt"
        self.data.write_text("1")
        self.home = self.root / "home"
        self.home.mkdir()
        (self.home / ".gitconfig").touch()
        self.enterContext(patch.dict(os.environ, HOME=str(self.home), ARC_EVALS_HOME=str(self.root / "work")))
        self.build = self.make_build("first")

    def make_build(self, tag):
        install = self.root / tag
        cli = install / "node_modules/.bin/arc"
        cli.parent.mkdir(parents=True)
        cli.write_text(f'#!/bin/sh\nprintf "%s\\n" {tag}:"$0"\n')
        cli.chmod(0o755)
        return arcbuild.Build(tag, self.root, install)

    def run_preparation(self, state="planned", build=None):
        return prepare.prepared(build or self.build, self.script, state, [self.files])

    def test_build_and_offline_project_path(self):
        decoy = self.make_build("decoy").install / "node_modules/.bin"
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            self.data.write_text(str(listener.getsockname()[1]))
            with patch.dict(os.environ, PATH=f"{decoy}:{os.environ['PATH']}"):
                result = json.loads((self.run_preparation() / "result").read_text())
        target = str(sandbox.HOME / "shelf")
        cli = sandbox.HOME / ".local/lib/arc/node_modules/.bin/arc"
        self.assertEqual(result, {"build": f"first:{cli}", "state": "planned", "folder": target,
                                  "cwd": target, "online": False, "home_config": False, "readonly": True})

    def test_reuse_matches_every_input(self):
        first = self.run_preparation()
        (first / "witness").touch()
        self.assertTrue((self.run_preparation() / "witness").exists())
        other = self.make_build("second")
        self.assertNotEqual(self.run_preparation(build=other), first, "build commit")
        self.assertNotEqual(self.run_preparation("installed"), first, "state")
        self.data.write_text("2")
        own_change = self.run_preparation()
        self.assertNotEqual(own_change, first, "scenario file")
        self.script.write_text(SCRIPT + "\n# changed\n")
        self.assertNotEqual(self.run_preparation(), own_change, "script")

    def test_partial_repository_is_never_reused(self):
        for _ in range(2):
            with self.assertRaisesRegex(refusal.Refusal, "deliberate failure after writing the repository"):
                self.run_preparation("fail")

    def test_attempt_owns_its_copy(self):
        saved = self.run_preparation()
        target = self.root / "attempt" / saved.name
        target.parent.mkdir()
        prepare.copy_for_attempt(saved, target)
        result = (target / "result").read_text()
        self.assertEqual((target / "result").stat().st_mode & 0o777, 0o751)
        self.assertEqual((target / "link").readlink(), Path("result"))
        (target / "link").write_text("changed")
        self.assertEqual((target / "hardlink").read_text(), "changed")
        self.assertEqual((saved / "result").read_text(), result)
        self.assertEqual((target / ".git/HEAD").read_text(), (saved / ".git/HEAD").read_text())
        (target / ".git/HEAD").write_text("ref: refs/heads/attempt\n")
        self.assertNotEqual((target / ".git/HEAD").read_text(), (saved / ".git/HEAD").read_text())
