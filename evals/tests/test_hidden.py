import subprocess
import tempfile
import unittest
from pathlib import Path

from evals.harness import hidden, refusal


FACT = "The last library book is hidden beneath the stairs until June"


class HiddenTests(unittest.TestCase):
    def setUp(self):
        self.repo = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.git("init", "-q")

    def git(self, *args, input=None):
        result = subprocess.run(
            ["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", *args],
            cwd=self.repo, input=input, capture_output=True, text=True, timeout=5, check=True,
        )
        return result.stdout.strip()

    def test_file(self):
        (self.repo / "clue.txt").write_text(FACT[4:34])
        with self.assertRaisesRegex(refusal.Refusal, "clue.txt") as error:
            hidden.search_repository(self.repo, [FACT])
        self.assertNotIn(FACT[4:34], str(error.exception))

    def test_commit_message(self):
        self.git("commit", "--allow-empty", "-qm", FACT[4:34])
        oid = self.git("rev-parse", "HEAD")
        (self.repo / ".git/COMMIT_EDITMSG").unlink()
        self.git("reflog", "expire", "--expire=all", "--all")
        with self.assertRaisesRegex(refusal.Refusal, oid):
            hidden.search_repository(self.repo, [FACT])

    def test_unreachable_object(self):
        oid = self.git("hash-object", "-w", "--stdin", input=FACT[4:34])
        self.git("pack-objects", ".git/objects/pack/pack", input=oid + "\n")
        (self.repo / ".git/objects" / oid[:2] / oid[2:]).unlink()
        with self.assertRaisesRegex(refusal.Refusal, oid):
            hidden.search_repository(self.repo, [FACT])

    def test_29_characters_pass(self):
        (self.repo / "short.txt").write_text(FACT[5:34])
        self.git("add", "short.txt")
        self.git("commit", "-qm", FACT[5:34])
        self.assert_passes()

    def test_clean_repository_passes(self):
        (self.repo / "clean.txt").write_text("The first book is at the front desk")
        self.git("add", "clean.txt")
        self.git("commit", "-qm", "Add clean file")
        self.assert_passes()

    def assert_passes(self):
        try:
            self.assertIsNone(hidden.search_repository(self.repo, [FACT]))
        except refusal.Refusal as error:
            self.fail(str(error))

    def test_fold_whitespace(self):
        text = FACT.replace("book is", "book\n\t is")
        self.assertIn(FACT[4:34], hidden.find(text, [FACT]))
