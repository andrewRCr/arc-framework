import tempfile
import unittest
from pathlib import Path

from evals.harness import passages

LINE = "Check the ledger against the stored record before reporting this interruption."


class PassageTests(unittest.TestCase):
    def test_only_the_projects_own_git_folder_is_passed_over(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory())) / ".git/project"
        (root / ".git").mkdir(parents=True)
        listing = root.parent / "passage.toml"
        listing.write_text(f'[[passages]]\nname = "ledger"\nfile = "rules.md"\nfirst = "{LINE}"\nlast = "{LINE}"\n')
        (root / "rules.md").write_text(f"Keep this.\n{LINE}\n")
        (root / ".git/description.md").write_text(LINE)
        self.assertTrue(passages.apply(root, listing, cut=False)["windows"]["ledger"])
        (root / "copy.md").write_text(LINE)
        with self.assertRaisesRegex(ValueError, "ledger has no distinctive stretch"):
            passages.apply(root, listing, cut=False)
