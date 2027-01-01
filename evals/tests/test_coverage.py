import contextlib
import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from evals.harness import coverage, workfolder


class CoverageTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.shipped = self.root / "arc"
        self.shipped.mkdir()
        for name in ("rules.md", "other.md", "another.template.md"):
            (self.shipped / name).write_text("# Header\n\nKeep the record.\n")
        self.mapping = self.root / "coverage.csv"
        self.agenda = {"steps": [{"type": "read", "path": ".arc/" + name}
                                 for name in ("rules.md", "other.md", "another.md", "project.md")]}
        for name in ("arc/system/methods/pick.md", "arc/system/workflows/hand-over.md", "templates/user/MEMORY.md"):
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            (self.root / name).touch()

    def measure(self, *, first="# Header", size=27, state="untested"):
        self.mapping.write_text("file,passage,first,last,bytes,needed,scenario,state,enforced,tripwire\n"
                                f"rules.md,record,{first},Keep the record.,{size},always,,{state},,\n")
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            return coverage.check(self.mapping, self.shipped, self.agenda), output.getvalue()

    def test_invalid_rows(self):
        for invalid in (dict(first="# Gone"), dict(size=1), dict(state="safe")):
            with self.subTest(**invalid):
                self.assertEqual(self.measure(**invalid)[0], 1)

    def test_unmapped_reads(self):
        code, output = self.measure()
        self.assertEqual(code, 0, output)
        self.assertIn("untested: 1 passage", output)
        for filename in ("other.md", "another.template.md"):
            self.assertIn(filename, output)

    def test_files_that_are_not_shipped(self):
        self.agenda["steps"].append({"type": "read", "path": "/home/user/shelf/.arc/user/shelf/MEMORY.md"})
        code, output = self.measure()
        self.assertEqual(code, 0, output)
        self.assertIn("(no row): project.md (the project's own record)\n", output)
        self.assertIn("(no row): user/shelf/MEMORY.md (made from templates/user/MEMORY.md)\n", output)

    def test_files_that_other_steps_point_to(self):
        for target in ({"kind": "method", "name": "pick"},
                       {"kind": "workflow", "path": ".arc/system/workflows/hand-over.md"}):
            self.agenda["steps"].append({"type": "fragment", "target": target, "args": {}})
        code, output = self.measure()
        self.assertEqual(code, 0, output)
        self.assertIn("(no row): system/methods/pick.md\n", output)
        self.assertIn("(no row): system/workflows/hand-over.md\n", output)

    def test_shipped_map_partitions_files(self):
        measured = subprocess.run([sys.executable, "-m", "evals.harness", "coverage"], timeout=30,
                                  cwd=workfolder.REPOSITORY, capture_output=True, text=True)
        self.assertEqual(measured.returncode, 0, measured.stderr)
        self.assertIn("shown to fail without: 2 passages", measured.stdout)
        self.assertIn("QUICK-REFERENCE.template.md", measured.stdout)
        for method in ("read-load-set", "session-state", "assess-start-readiness", "discover-next-work"):
            self.assertIn(f"(no row): system/methods/{method}.md\n", measured.stdout)
        self.assertRegex(measured.stdout, r"WORKING-MEMORY\.md \(made from templates/user/WORKING-MEMORY\.md\)")
        self.assertRegex(measured.stdout, r"meta-[\w-]+\.md \(the project's own record\)")
        self.assertIn("arc-session/SKILL.md", measured.stdout)
        code, output = self.measure(first="Keep the record.", size=17)
        self.assertEqual(code, 1)
        self.assertIn("Gap or overlap", output)
