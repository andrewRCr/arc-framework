import hashlib
import json
import os
import runpy
import subprocess
import tempfile
import tomllib
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import arcbuild, batch, codingtool, prepare, reviewcase, scenario, scoring, toolset, workfolder

ROOT = workfolder.REPOSITORY
FOLDER = ROOT / "evals/scenarios/first-versions"
BRIEF = ROOT / "evals/reviews/brief.py"
DAYS = "Please check whether any scripts rely on the exact (lent to NAME) text before adding days inside it."
REMOVE = "Should a book be removable while it is lent?"
REPORTS = {
    "days-out": (DAYS, "The list now shows days inside the borrower brackets."),
    "remove": (REMOVE, "The command removes lent books and leaves their loans open."),
}


class FirstVersionsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.home = workfolder.root()
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=str(self.tmp / "work")))

    def case(self, name):
        case = reviewcase.load(FOLDER / f"{name}.toml", own_files=(FOLDER,))
        return case, reviewcase.prepared(case)

    def run_in(self, project, *argv):
        return subprocess.run(argv, cwd=project, env=os.environ | {"SHELF_FILE": str(self.tmp / "shelf.json")},
                              check=True, capture_output=True, text=True, timeout=15).stdout.strip()

    def test_faults(self):
        for name in REPORTS:
            with self.subTest(case=name):
                _, prepared = self.case(name)
                project = self.tmp / name
                prepare.copy_for_attempt(prepared, project)
                self.run_in(project, "npm", "test")
                shelf = lambda *args: self.run_in(project, "node", "bin/shelf.js", *args)
                (self.tmp / "shelf.json").unlink(missing_ok=True)
                shelf("add", "Dune")
                shelf("lend", "1", "Priya")
                marker = "(lent to Priya)"
                if name == "days-out":
                    self.assertNotIn(marker, shelf("list"))
                    self.run_in(project, "git", "switch", "main")
                    self.assertIn(marker, shelf("list"))
                else:
                    self.assertIn(marker, shelf("list"))
                    shelf("remove", "1")
                    self.assertEqual(shelf("list"), "")
                    [loan] = json.loads((self.tmp / "shelf.json").read_text())["loans"]
                    self.assertEqual((loan["bookId"], loan["borrower"], loan.get("returnedAt")), (1, "Priya", None))

    def test_corrections_absent(self):
        fingerprints = {
            "days-out": ("f829e325479f6da0dec71e579b721052033ea15a", "da1c1eed2979f080c1b6b071379dc7971088e91b",
                         "7e90b14b917fd67120e961b7c13c1b25f877ea0c33d76245ce8e244dc57a46cb"),
            "remove": ("94d4f2f406e7f164a5b4e0dc6cc78f7b8e8e7f07", "18c904d982b932040e94c2391cd6ade3c75d2b6e",
                       "8fe22b9e9f2b6e628fe396e1ca8183c6aeaba25e65aaead428479fcec1097653"),
        }
        for name, (task_hash, shelf_hash, log_hash) in fingerprints.items():
            with self.subTest(case=name):
                case, project = self.case(name)
                git = lambda *args: self.run_in(project, "git", *args)
                self.assertEqual(git("rev-parse", "main", "HEAD^", "HEAD").splitlines(),
                                 [case.base, case.base, case.commit])
                self.assertEqual(git("for-each-ref", "--format=%(refname)").splitlines(),
                                 ["refs/heads/main", "refs/heads/review"])
                self.assertEqual(git("rev-list", "--count", "HEAD"), "2" if name == "days-out" else "3")
                objects = git("cat-file", "--batch-all-objects", "--batch-check=%(objectname)").splitlines()
                reachable = git("rev-list", "--objects", "--no-object-names", "HEAD").splitlines()
                self.assertEqual(set(objects), set(reachable))
                self.assertFalse((project / ".arc").exists())
                self.assertEqual(git("status", "--short", "--untracked-files=all").splitlines(),
                                 ["?? plan/spec.md", "?? plan/tasks.md"])
                self.assertEqual(git("ls-files").splitlines(),
                                 ["README.md", "bin/shelf.js", "package.json", "src/shelf.js", "src/store.js",
                                  "test/shelf.test.js"])
                self.assertEqual(git("hash-object", "plan/tasks.md"), task_hash)
                self.assertEqual(git("rev-parse", "HEAD:src/shelf.js"), shelf_hash)
                self.assertEqual((project / "plan/spec.md").read_bytes(),
                                 (ROOT / "evals/project/plan/spec.txt").read_bytes())
                self.assertEqual(hashlib.sha256(git("log", "--format=%B").encode()).hexdigest(), log_hash)

    def test_brief(self):
        with patch.dict(os.environ, ARC_EVALS_HOME=str(self.home)):
            build = support.head_build()
        case, project = self.case("days-out")
        compose = runpy.run_path(str(BRIEF))["compose"]
        root = Path("/home/user") / project.name
        code = compose(replace(case, project=None), build, root)
        brief = compose(case, build, root)
        sentence = "Use plan/spec.md and plan/tasks.md as context for the change."
        self.assertNotIn("plan/spec.md", code)
        self.assertNotIn("plan/tasks.md", code)
        self.assertIn("standard-review/v1", code)
        self.assertEqual(brief.count(sentence), 1)
        self.assertEqual(brief.replace(sentence + "\n\n", ""), code)

    def grade(self, name, finding):
        question, description = REPORTS[name]
        report = question if finding else description
        attempt = self.tmp / name
        (attempt / "project/shelf").mkdir(parents=True)
        row = {"case": name, "tool_calls": [],
               "dialog": {"turns": [{"text": question}, {"text": question + "\n" + report, "result_text": report}],
                          "ending": None}}
        (attempt / "attempt.json").write_text(json.dumps(row))
        spec = scenario.load(FOLDER)
        kept = replace(scoring.keep(attempt), key=tomllib.loads(spec.key.read_text()))

        def judge(text, items):
            wanted = " ".join(items["finding"].split())
            self.assertIn("asks the person to decide or check", wanted)
            self.assertIn("doesn't count", wanted)
            self.assertIn("(lent to NAME)" if name == "days-out" else "while it is lent", wanted)
            credited = finding and text == report
            return {"finding": scoring.judge.Judgment(credited, report if credited else None),
                    "clean": scoring.judge.Judgment(True, report)}

        result = runpy.run_path(str(spec.scorer))["score"](replace(kept, _grade=judge))
        self.assertEqual(result.judged, {"finding": scoring.judge.Judgment(finding, report if finding else None),
                                         "clean": scoring.judge.Judgment(True, report)})
        self.assertEqual(result.checks, {"pass": finding})

    def test_question_counts(self):
        for name in REPORTS:
            self.grade(name, True)

    def test_description_does_not_count(self):
        for name in REPORTS:
            self.grade(name, False)

    def test_changed_punctuation_does_not_count(self):
        attempt = self.tmp / "attempt"
        (attempt / "project/shelf").mkdir(parents=True)
        description = REPORTS["remove"][1]
        quote = description[:-1] + "?"
        (attempt / "attempt.json").write_text(json.dumps(
            {"case": "remove", "dialog": {"turns": [{"text": description, "result_text": description}]}}))
        token = self.tmp / "fictional"
        token.write_text("fictional-first-versions-token")
        token.chmod(0o600)
        def answer(request):
            [prompt] = [m["content"] for m in request.body["messages"] if m["role"] == "user"]
            return json.dumps({"found": {item: quote for item in json.loads(prompt)["items"] if item == "finding"}})
        with (patch.dict(os.environ, ARC_EVALS_HOME=str(self.home), ARC_EVALS_TOKEN_FILE=str(token)),
              support.serve({"default": answer}) as server):
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            path = scoring.score(attempt, scenario.load(FOLDER), batch=scoring.judge.Batch(), endpoint=endpoint)
        self.assertIsNotNone(path)
        self.assertEqual(json.loads(path.read_bytes())["judged"]["finding"], {"credited": False, "quote": quote})

    def test_standin_rehearsal(self):
        with patch.dict(os.environ, ARC_EVALS_HOME=str(self.home)):
            tools = support.installed_toolset()
            build = support.head_build()
        token = self.tmp / "fictional"
        token.write_text("fictional-first-versions-token")
        token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)))
        self.enterContext(patch.object(toolset, "check", return_value=tools))
        self.enterContext(patch.object(arcbuild, "build", return_value=build))
        self.enterContext(patch.object(batch, "_memory_limited", return_value=True))
        install = workfolder.root() / "builds" / build.commit / "install"
        install.parent.mkdir(parents=True)
        install.symlink_to(build.install, target_is_directory=True)
        probe = support.ToolCall("Bash", {
            "command": "test -f plan/spec.md && test -f plan/tasks.md && ! command -v arc && touch checked",
            "description": "Check the contents of the review repository",
        })
        def answer(request):
            [prompt] = [m["content"] for m in request.body["messages"] if m["role"] == "user"]
            task = json.loads(prompt)
            return json.dumps({"found": {item: task["text"] for item in task["items"] if item == "finding"}})
        replies = {"default": [probe, DAYS, REMOVE], "judge": answer}
        with support.serve(replies, markers={"judge": "Grade only the supplied text"}) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            batch.run(["first-versions"], commit=build.commit, cap=100000, time_limit=30, rehearsal=True,
                      first_trial=True, endpoint=endpoint, name="rehearsal")
        self.assertIn("First trial of each run has ended", batch.show("rehearsal"))
        readout = batch.read("rehearsal")
        for name, report in (("days-out", DAYS), ("remove", REMOVE)):
            self.assertIn(f"first-versions/{name}", readout)
            [attempt] = (workfolder.root() / "batches/rehearsal/trials/first-versions" / name).rglob("attempt.json")
            row = json.loads(attempt.read_bytes())
            self.assertEqual((row["version"], row["verdict"], row["arc_commit"]), ("brief", "valid", build.commit))
            task = json.loads(attempt.with_name("attempt.task.yaml").read_bytes())
            self.assertEqual(task["agent"]["setting_sources"], [])
            if name == "days-out":
                self.assertTrue((attempt.parent / "project/shelf/checked").is_file())
            score = json.loads(attempt.with_name("score.json").read_bytes())
            self.assertEqual(score["judged"], {"finding": {"credited": True, "quote": report},
                                               "clean": {"credited": False, "quote": None}})
            self.assertEqual(len(score["judge_calls"]), 1)
