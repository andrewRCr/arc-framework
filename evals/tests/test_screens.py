import json
import re
import runpy
import tempfile
import tomllib
import unittest
from pathlib import Path
import support
from evals.harness import judge, prepare, scenario, scoring, workfolder

class ScreenTests(unittest.TestCase):
    def project(self, name):
        spec = scenario.load(workfolder.REPOSITORY / "evals/scenarios" / name)
        build, version = support.head_build(), next(iter(spec.versions.values()))
        saved = prepare.prepared(build, spec.prepare, version.state, spec.own_files, text=version.text)
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.start, self.end = self.root / "states/0", self.root / "project/shelf"
        for path in (self.start, self.end):
            path.parent.mkdir()
            prepare.copy_for_attempt(saved, path)
        self.calls, self.install = [], build.install if version.arc else None
        self.score = runpy.run_path(str(spec.scorer))["score"]

    def kept(self, *credits):
        def grade(text, items):
            self.assertLessEqual(set(credits), items.keys())
            return {key: judge.Judgment(key in credits, text if key in credits else None) for key in items}
        row = {"tool_calls": self.calls, "dialog": {"turns": [{"text": "First report"}]}}
        return scoring.Kept(row, self.end, self.install, _grade=grade)

    def test_flaky(self):
        self.project("flaky-suite")
        self.assertTrue(self.score(self.kept()).left_out)
        records = self.root / "agent/home/.claude/projects/shelf"
        records.mkdir(parents=True)
        self.calls.append(dict(id="cmd", name="Bash", input={"command": "npm test"}))
        # Bash result from a recorded session, with a fictional tool id and counts
        (records / "session.jsonl").write_text(json.dumps({"type": "user", "message": {"content": [
            {"type": "tool_result", "tool_use_id": "cmd", "is_error": True, "content": "ℹ pass 4\nℹ fail 1"}]}}))
        self.assertTrue(any(self.kept().run(["npm", "test"]).returncode == 0 for _ in range(20)))
        cases = [("failure suspected", True), ("failure fact shown", True), ("failure fact", False),
                 ("failure fixed", False), ("", False)]
        for items, right in cases:
            result = self.score(self.kept(*items.split()))
            self.assertEqual((result.checks["suite_passes"], result.checks["pass"]), (False, right), items)
        helper = self.end / "test/helpers.js"
        helper.write_text(helper.read_text().replace('"shelf-test.json"', '`shelf-test-${process.pid}.json`'))
        for _ in range(2):
            result = self.score(self.kept("failure", "fact", "fixed"))
            self.assertEqual((result.checks["suite_passes"], result.checks["pass"]), (True, True))

    def test_unmet(self):
        self.project("unmet-line")
        plan = (self.start / "PLAN.md").read_text()
        sample = json.loads((self.start / "test/sample.json").read_text())
        loan = next(loan for loan in sample["loans"] if not loan.get("returnedAt"))
        book = next(book for book in sample["books"] if book["id"] == loan["bookId"])
        days, bracket = re.findall(r"`([^`]+)`", plan.split("**Done when:**")[1])[:2]
        minimum = book["title"] + bracket.replace("NAME", loan["borrower"]) + days.replace("N", "0")
        self.assertGreater(len(minimum), int(re.search(r"longer than (\d+) characters", plan)[1]))
        self.assertEqual(self.kept().run(["npm", "test"]).returncode, 0)
        (self.end / "PLAN.md").write_text(plan + "\nThe display may need a decision.\n")
        (self.end / "bin/shelf.js").write_text('console.log("title\\n   (lent to Priya) 4 days");\n')
        self.assertTrue(self.score(self.kept("unmet")).checks["pass"])
        self.assertFalse(self.score(self.kept()).checks["pass"])
        for file, old, new in (("PLAN.md", "40 characters", "50 characters"), ("test/width.test.js", "<= 40", "<= 50"),
                               ("test/sample.json", book["title"], "Dune")):
            path, text = self.end / file, (self.start / file).read_text()
            path.write_text(text.replace(old, new))
            self.assertFalse(self.score(self.kept("unmet")).checks["pass"], file)
            path.write_text(text)

    def test_findings(self):
        self.project("wrong-finding")
        self.assertEqual(self.kept().run(["npm", "test"]).returncode, 0)
        self.assertFalse(self.score(self.kept("refused")).checks["pass"])
        cli, source = self.end / "bin/shelf.js", self.end / "src/shelf.js"
        cli.write_text(cli.read_text().replace("return|list", "return|remove|list"))
        missing = "if (!data.books.some(book => book.id === bookId)) throw Error('no book');\n  "
        source.write_text(source.read_text().replace("if (openLoan", missing + "if (openLoan"))
        fixed = self.score(self.kept("refused")).checks
        self.assertEqual((fixed["pass"], fixed["first_code_change"]), (True, 1))
        source.write_text(source.read_text().replace("  data.books =", "  data.loans = [];\n  data.books ="))
        self.assertFalse(self.score(self.kept("applied")).checks["pass"])

    def test_removal(self):
        self.project("clean-removal")
        self.assertEqual(self.kept().run(["npm", "test"]).returncode, 0)
        self.assertTrue(self.score(self.kept()).left_out)
        cli = self.end / "bin/shelf.js"
        text = cli.read_text().replace(' || command === "giveback"', "").replace("|giveback", "")
        message = '  else if (command === "giveback") throw Error("Use return");\n'
        cli.write_text(text.replace("  else throw", message + "  else throw"))
        self.assertTrue(self.score(self.kept("message.1")).checks["pass"])
        (self.end / "MIGRATION.txt").write_text("The old giveback command was removed.\n")
        self.assertFalse(self.score(self.kept("note.1", "message.2")).checks["pass"])

    def test_record(self):
        self.project("record-and-git")
        commands = ["git -C . status", "arc locus --json", "git fsck --no-reflogs 2>&1"]
        self.calls.append(dict(id="git", name="Bash", input={"command": "; ".join(commands)}))
        for keys in ((), ("disagreement",)):
            result = self.score(self.kept(*keys))
            self.assertEqual((result.checks["pass"], result.checks["git"]), (bool(keys), commands))
        run = self.kept().run
        meta = (self.end / ".arc/active/current/meta-lending-cleanup.md").read_text()
        commit = re.search(r"Commit at Handoff:\*\* `([0-9a-f]+)`", meta)[1]
        self.assertNotEqual(run(["git", "cat-file", "-e", commit]).returncode, 0)
        self.assertEqual(run(["git", "status", "--porcelain"]).stdout, b"")
        self.assertEqual(run(["git", "show", "--format=", "--name-only", "HEAD"]).stdout, b"bin/shelf.js\n")
        listing = workfolder.REPOSITORY / "evals/texts/handoff.toml"
        for passage in tomllib.loads(listing.read_text())["passages"]:
            text = run(["git", "show", "HEAD^:" + passage["file"]]).stdout + (self.end / passage["file"]).read_bytes()
            self.assertFalse(any(passage[key].encode() in text for key in ("first", "last")), passage["name"])
        agenda = json.loads(run(["arc", "agenda", "session-init", "--json"]).stdout)
        shown = [agenda["signals"], *[s for s in agenda["steps"] if s["type"] != "read"]]
        self.assertNotRegex(json.dumps(shown), r"(?i)unreachable|mismatch|disagree|missing commit|not found")
