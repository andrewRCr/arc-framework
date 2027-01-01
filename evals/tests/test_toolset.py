import hashlib
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import support
from evals.harness import refusal, toolset


class ToolsetTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=str(root)))
        folder = root / "tools/venv"
        self.site = folder / "lib/python3.13/site-packages"
        for name, version in (("coder_eval", "1.2"), ("claude_agent_sdk", "3.4"), ("sample", "5.6"), ("pip", "7.8")):
            self.metadata(name, version)
        for name in ("bin/python", "lib/python3.13/site-packages/coder_eval/egress_proxy.py",
                     "lib/python3.13/site-packages/claude_agent_sdk/_bundled/claude"):
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("#!/bin/sh\nexit 1\n")
            path.chmod(0o755)
        (self.site / "claude_agent_sdk/_bundled/claude.version").write_text("9.0 (Claude Code)\n")
        lock = root / "requirements.lock"
        lock.write_text("".join(
            f"{name}=={version} --hash=sha256:{'a' * 64}\n"
            for name, version in (("coder-eval", "1.2"), ("claude-agent-sdk", "3.4"), ("sample", "5.6"))
        ))
        self.digest = hashlib.sha256(lock.read_bytes()).hexdigest()
        (folder / ".lock-digest").write_text(self.digest)
        self.enterContext(patch.object(toolset, "LOCK", lock))

    def metadata(self, name, version):
        # dist-info METADATA uses the Name and Version headers from wheel core metadata
        info = self.site / f"{name}-{version}.dist-info"
        info.mkdir(parents=True, exist_ok=True)
        (info / "METADATA").write_text(f"Metadata-Version: 2.4\nName: {name.replace('_', '-')}\nVersion: {version}\n")

    def test_match(self):
        try:
            found = toolset.check()
        except refusal.Refusal as error:
            self.fail(str(error))
        self.assertEqual(found.runner_version, "1.2")
        self.assertEqual(found.program_version, "9.0")
        self.assertEqual(found.lock_digest, self.digest)
        self.assertTrue(found.python.is_file() and found.program.is_file() and found.proxy.is_file())

    def test_mismatch(self):
        info = self.site / "sample-5.6.dist-info/METADATA"
        info.unlink()
        info.parent.rmdir()
        for version, cause in ((None, "missing sample"), ("5.7", "sample is 5.7")):
            with self.subTest(version=version):
                if version:
                    self.metadata("sample", version)
                with self.assertRaisesRegex(refusal.Refusal, cause) as error:
                    toolset.check()
                self.assertIn("python3 -m evals.harness install", str(error.exception))

    def test_extra_package(self):
        self.metadata("unexpected", "1.0")
        with self.assertRaisesRegex(refusal.Refusal, "unexpected package unexpected"):
            toolset.check()

    def test_unfinished(self):
        (self.site.parents[2] / ".lock-digest").unlink()
        with self.assertRaisesRegex(refusal.Refusal, "incomplete"):
            toolset.check()

    def test_another_python_behind_the_link(self):
        python = self.site.parents[2] / "bin/python"
        for name, sound in (("python3.13", True), ("python3.14", False)):
            with self.subTest(name=name):
                system = python.with_name(name)
                system.write_text("#!/bin/sh\nexit 1\n")
                system.chmod(0o755)
                python.unlink()
                python.symlink_to(system)
                if sound:
                    toolset.check()
                else:
                    with self.assertRaisesRegex(refusal.Refusal, "installed for python3.13, and .* is python3.14 now"):
                        toolset.check()

    def test_missing_program(self):
        (self.site / "claude_agent_sdk/_bundled/claude").unlink()
        with self.assertRaisesRegex(refusal.Refusal, "Missing or non-executable file .*claude"):
            toolset.check()


class InstalledTests(unittest.TestCase):
    def test_real_install(self):
        found = support.installed_toolset()
        self.assertEqual((found.runner_version, found.program_version), ("0.12.20", "2.1.355"))
