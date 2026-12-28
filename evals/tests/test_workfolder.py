import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from evals.harness import refusal, workfolder


class WorkfolderTests(unittest.TestCase):
    def test_default(self):
        with tempfile.TemporaryDirectory() as home, patch.dict(os.environ, {"HOME": home}, clear=True):
            self.assertEqual(workfolder.root(), Path(home) / ".local/state/arc-evals")

    def test_override(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, clear=True):
            parent = Path(directory)
            os.environ["XDG_STATE_HOME"] = str(parent / "state")
            self.assertEqual(workfolder.root(), parent / "state/arc-evals")
            os.environ["ARC_EVALS_HOME"] = str(parent / "custom")
            self.assertEqual(workfolder.sub("tools"), parent / "custom/tools")
            self.assertTrue((parent / "custom/tools").is_dir())

    def test_checkout_refused(self):
        checkout = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as directory:
            link = Path(directory) / "link"
            link.symlink_to(checkout, target_is_directory=True)
            for folder in (checkout / "work", link / "work"):
                with self.subTest(folder=folder), patch.dict(os.environ, ARC_EVALS_HOME=str(folder)):
                    with self.assertRaisesRegex(refusal.Refusal, "inside.*repository") as error:
                        workfolder.root()
                    self.assertIn("python3 -m evals.harness install", str(error.exception))
