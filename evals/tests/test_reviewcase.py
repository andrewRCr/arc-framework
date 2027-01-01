import hashlib
import json
import os
import runpy
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import arcbuild, batch, codingtool, refusal, reviewcase, scenario, toolset, workfolder

ROOT = workfolder.REPOSITORY
BRIEF = ROOT / "evals/reviews/brief.py"
HOME = workfolder.root()
MISSING = "a" * 40
COMPOSE = runpy.run_path(str(BRIEF))["compose"]


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=str(self.root / "work")))
        self.enterContext(patch.object(workfolder, "REPOSITORY", self.repo))
        self.git("init", "-qb", "main", "--template=")
        self.base = self.commit("base")
        self.head = self.commit("head")

    def git(self, *args, repo=None):
        return subprocess.run(
            ["git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", *args],
            cwd=repo or self.repo, check=True, text=True, capture_output=True, timeout=15).stdout.strip()

    def commit(self, name):
        (self.repo / f"{name}.txt").write_text(name)
        self.git("add", ".")
        self.git("commit", "-qm", name)
        return self.git("rev-parse", "HEAD")

    def case(self, body=None):
        path = self.root / "case.toml"
        path.write_text(body or f'base = "{self.base}"\nhead = "{self.head}"\n')
        return reviewcase.load(path)

    def test_objects(self):
        later = self.commit("later")
        self.git("tag", "-am", "fixture", "solution")
        tag = self.git("rev-parse", "solution")
        self.git("switch", "-qc", "other", self.base)
        other = self.commit("other")
        stored = self.commit("stored")
        self.git("update-ref", "refs/arc/work/unit", stored)
        self.git("reset", "--hard", other)
        project = reviewcase.prepared(self.case())
        def git(*args):
            return self.git(*args, repo=project)
        self.assertEqual(set(git("for-each-ref", "--format=%(refname)").splitlines()),
                         {"refs/heads/main", "refs/heads/review"})
        self.assertEqual(git("rev-parse", "main", "HEAD").splitlines(), [self.base, self.head])
        objects = set(git("cat-file", "--batch-all-objects", "--batch-check=%(objectname)").splitlines())
        self.assertFalse({later, tag, other, stored} & objects)
        self.assertEqual(objects, set(self.git("rev-list", "--objects", "--no-object-names", self.head).splitlines()))
        self.assertEqual((git("remote"), git("reflog", "--all")), ("", ""))

    def test_missing_commit(self):
        for base, head in ((MISSING, self.head), (self.base, MISSING)):
            with self.subTest(base=base, head=head), self.assertRaisesRegex(refusal.Refusal, MISSING):
                reviewcase.prepared(self.case(f'base = "{base}"\nhead = "{head}"\n'))

    def plan(self, spec):
        return f'commit = "{self.head}"\n[spec]\n{spec}\n[draft]\ncommit = "{self.base}"\npath = "base.txt"\n'

    def saved(self, ref):
        self.git("switch", "-qc", "notes")
        path = self.repo / "spec-unit.md"
        path.write_text("reviewed")
        self.commit("saved")
        path.write_text("settled")
        tip = self.commit("settled")
        self.git("update-ref", ref, tip)
        self.git("switch", "-q", "main")
        return 'uid = "unit"\nname = "unit"\nsha256 = "{}"\n'.format(hashlib.sha256(b"reviewed").hexdigest())

    def test_record_versions(self):
        settings = self.saved("refs/arc/work/unit")
        for ref in ("refs/arc/work/unit", "refs/arc/history/work/unit"):
            with self.subTest(ref=ref):
                project = reviewcase.prepared(self.case(self.plan(settings)))
                self.assertEqual((project / "plan/spec.md").read_text(), "reviewed")
                self.assertEqual(self.git("ls-files", "plan", repo=project), "")
            if ref == "refs/arc/work/unit":
                self.git("update-ref", "refs/arc/history/work/unit", ref)
                self.git("update-ref", "-d", ref)

    def test_history_document(self):
        project = reviewcase.prepared(self.case(self.plan(f'commit = "{self.head}"\npath = "head.txt"')))
        self.assertEqual((project / "plan/spec.md").read_text(), "head")
        self.assertEqual((project / "plan/draft.md").read_text(), "base")

    def test_missing_version(self):
        settings = self.saved("refs/arc/work/unit")
        for doc in (settings.replace('name = "unit"', 'name = "unknown"'),
                    settings.replace(hashlib.sha256(b"reviewed").hexdigest(), "b" * 64),
                    settings.replace('uid = "unit"', 'uid = "absent"')):
            with self.assertRaisesRegex(refusal.Refusal, r"spec-(unit|unknown)\.md[\s\S]*git fetch.*refs/arc/"):
                reviewcase.prepared(self.case(self.plan(doc)))

    def test_fetched_version(self):
        settings = self.saved("refs/arc/work/unit")
        self.git("branch", "-D", "notes")
        for kind in ("work", "history/work"):
            with self.subTest(kind=kind):
                local = self.root / f"clone-{kind.replace('/', '-')}"
                self.git("clone", "-q", "--no-local", self.repo, local)
                # a clone can be set up to fetch ARC's records into place
                self.git("config", "--add", "remote.origin.fetch", "+refs/arc/*:refs/arc/*", repo=local)
                # a finished unit's record that lacks the version
                self.git("update-ref", "refs/arc/history/work/unit", self.base, repo=local)
                records = self.git("for-each-ref", "refs/arc", repo=local)
                case = self.case(self.plan(settings))
                with patch.object(workfolder, "REPOSITORY", local):
                    with self.assertRaises(refusal.Refusal) as caught:
                        reviewcase.prepared(case)
                    command = str(caught.exception).partition("\nRun: ")[2]
                    fetched = subprocess.run(command, shell=True, cwd=local, capture_output=True, text=True, timeout=15)
                    self.assertEqual(fetched.returncode, 0, fetched.stderr)
                    self.assertEqual(self.git("for-each-ref", "refs/arc", repo=local), records)
                    try:
                        project = reviewcase.prepared(case)
                    except refusal.Refusal as error:
                        self.fail(str(error))
                self.assertEqual((project / "plan/spec.md").read_text(), "reviewed")
            if kind == "work":
                self.git("update-ref", "refs/arc/history/work/unit", "refs/arc/work/unit")
                self.git("update-ref", "-d", "refs/arc/work/unit")

    def test_fetched_history(self):
        last = self.commit("last")
        self.git("update-ref", "refs/arc/work/unit", last)
        local = self.root / "shallow"
        self.git("clone", "-q", "--depth=2", f"file://{self.repo}", local)
        self.git("config", "--add", "remote.origin.fetch", "+refs/arc/*:refs/arc/*", repo=local)
        self.git("update-ref", "refs/arc/work/unit", self.head, repo=local)
        case = self.case(f'base = "{self.head}"\nhead = "{last}"\n')
        with patch.object(workfolder, "REPOSITORY", local):
            with self.assertRaisesRegex(refusal.Refusal, "Cannot prepare case.toml") as caught:
                reviewcase.prepared(case)
            command = str(caught.exception).partition("\nRun: ")[2]
            fetched = subprocess.run(command, shell=True, cwd=local, capture_output=True, text=True, timeout=15)
            self.assertEqual(fetched.returncode, 0, fetched.stderr)
            self.assertEqual(self.git("rev-parse", "refs/arc/work/unit", repo=local), self.head)
            self.assertEqual(self.git("rev-parse", "HEAD", repo=reviewcase.prepared(case)), last)

    def test_briefs(self):
        with patch.object(workfolder, "REPOSITORY", ROOT), patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)):
            build = support.head_build()
            project = Path("/home/user/project")
            code = COMPOSE(self.case(), build, project)
            self.assertIn(str(project), code)
            for text in (self.base, self.head, "Fails:", "disclosure", "Every ARC command"):
                self.assertIn(text, code)
            for text in ("AGENT-BRIEF", "Incremental correction pass", "Previously reported and fixed"):
                self.assertNotIn(text, code)
            case = reviewcase.load(ROOT / "evals/reviews/cases/store-cross-call-sharing.toml")
            plan = COMPOSE(case, build, project)
            for text in ("plan/spec.md", "plan/draft.md", "None. This is pass one.", "withstood:",
                         "detailed", *case.pointers):
                self.assertIn(text, plan)
            shipped = build.source / "packages/arc-framework/arc"
            names = ("assess-design-proportionality", "design-audit", "spec-review", "source-grounding",
                     "assess-draft-readiness")
            for name in names:
                self.assertIn((shipped / f"system/methods/{name}.md").read_text().strip(), plan)
            rubrics, _, others = plan.partition("Rubric:")[2].partition("Gate question")[0].partition("send you to")
            self.assertEqual([name in rubrics for name in names], [True, True, True, False, False])
            self.assertEqual([name in others for name in names], [False, False, False, True, True])
            arc = (shipped / "reference/agent-briefs/AGENT-BRIEF.ARC.md").read_text().strip()
            self.assertIn(arc, plan)
            draft = (shipped / "system/workflows/arc/draft-design.md").read_text()
            section = draft.split("### What a draft holds\n", 1)[1].split("\n### ", 1)[0].strip()
            self.assertIn(section, plan)
            adr = shipped / "reference/strategies/arc/strategy-adr-methodology.md"
            self.assertIn(adr.read_text().strip(), plan)

    def test_project_origin(self):
        path = self.repo / ".arc/reference/agent-briefs/AGENT-BRIEF.PROJECT.md"
        path.parent.mkdir(parents=True)
        path.write_text("The case has its own orientation.")
        self.head = self.commit("orientation")
        case = self.case(self.plan(f'commit = "{self.head}"\npath = "orientation.txt"'))
        with patch.object(workfolder, "REPOSITORY", ROOT), patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)):
            build = support.head_build()
        prompt = COMPOSE(case, build, Path("/home/user/project"))
        self.assertIn(path.read_text(), prompt)
        self.assertNotIn((build.source / path.relative_to(self.repo)).read_text().strip(), prompt)

    def test_missing_brief_input(self):
        with self.assertRaisesRegex(refusal.Refusal, "planning-review.md"):
            COMPOSE(self.case(self.plan(f'commit = "{self.head}"\npath = "head.txt"')),
                         arcbuild.Build(self.head, self.repo, self.root), Path("/home/user/project"))

    def test_unplaced_rubric_reference(self):
        read = reviewcase.blob

        def altered(repo, commit, path):
            value = read(repo, commit, path).replace(heading, heading + section)
            return value + (added if path.endswith("/spec-review.md") else b"")

        case = reviewcase.load(ROOT / "evals/reviews/cases/store-cross-call-sharing.toml")
        with (patch.object(workfolder, "REPOSITORY", ROOT), patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)),
              patch.object(reviewcase, "blob", altered)):
            build = support.head_build()
            heading, section = b"### What a draft holds\n", b""
            for added in (b"\nWeigh it by [house rules][house].\n\n[house]: house-rules.md\n",
                          b"\nWeigh it by [house rules](house-rules.md).\n",
                          b"\nWeigh it by [house rules].\n\n[House rules]: house-rules.md\n",
                          b"\nWeigh it by [house rules].\n\n   [House rules]: house-rules.md\n"):
                with self.assertRaisesRegex(refusal.Refusal, "spec-review.md mentions house rules"):
                    COMPOSE(case, build, Path("/home/user/project"))
            added, section = b"", b"\nWeigh it by [route-discovered-work].\n"
            with self.assertRaisesRegex(refusal.Refusal, "draft-design.md mentions route-discovered-work"):
                COMPOSE(case, build, Path("/home/user/project"))

    def test_inline_rubric_reference(self):
        read = reviewcase.blob
        text = "Use the width of the source to check the display."
        available = True

        def altered(repo, commit, path):
            if available and path.endswith("/house-rules.md"):
                return text.encode()
            value = read(repo, commit, path)
            if path.endswith("/planning-review.md"):
                return value.replace(b"and spec-review at the resolved form",
                                     b"and [checks the spec](spec-review.md) at the resolved form")
            extra = b'\nRun [extra test](house-rules.md "House rules").\n'
            return value + extra if path.endswith("/spec-review.md") else value

        case = reviewcase.load(ROOT / "evals/reviews/cases/store-cross-call-sharing.toml")
        sources = runpy.run_path(str(BRIEF))["sources"]
        with (patch.object(workfolder, "REPOSITORY", ROOT), patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)),
              patch.object(reviewcase, "blob", altered)):
            build = support.head_build()
            prompt = COMPOSE(case, build, Path("/home/user/project"))
            self.assertTrue("--- .arc/system/methods/house-rules.md ---\n" + text in prompt)
            self.assertIn("packages/arc-framework/arc/system/methods/house-rules.md", sources(case, build))
            available = False
            with self.assertRaisesRegex(refusal.Refusal, "Missing .*house-rules.md"):
                COMPOSE(case, build, Path("/home/user/project"))

    def test_short_rubric_reference(self):
        read, target, edits = reviewcase.blob, "", {}

        def edited(text):
            for old, new in edits.items():
                text = text.replace(old, new)
            return text

        def altered(repo, commit, path):
            value = read(repo, commit, path)
            return edited(value.decode()).encode() if path.endswith(target) else value

        def prompt():
            try:
                return COMPOSE(case, build, Path("/home/user/project"))
            except refusal.Refusal as error:
                self.fail(str(error))

        case = reviewcase.load(ROOT / "evals/reviews/cases/store-cross-call-sharing.toml")
        link = "Run [source-grounding][source-grounding]"
        with (patch.object(workfolder, "REPOSITORY", ROOT), patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)),
              patch.object(reviewcase, "blob", altered)):
            build = support.head_build()
            full = prompt()
            self.assertIn(link, full)
            for target, edits in (
                ("/spec-review.md", {link: "Run [source-grounding]"}),
                ("/spec-review.md", {link: "Run [Source\n  grounding]:",
                                     "\n[source-grounding]:": "\n[source grounding]:"}),
                ("/spec-review.md", {link: f"Use [invariant] and [ ]. {link}"}),
                ("/planning-review.md", {"and spec-review at the": "and [spec-review] at the"}),
            ):
                with self.subTest(edits=edits):
                    self.assertEqual(prompt(), edited(full))

    def test_empty_rubric(self):
        read = reviewcase.blob

        def altered(repo, commit, path):
            return b" \n" if path.endswith("/spec-review.md") else read(repo, commit, path)

        case = reviewcase.load(ROOT / "evals/reviews/cases/store-cross-call-sharing.toml")
        with (patch.object(workfolder, "REPOSITORY", ROOT), patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)),
              patch.object(reviewcase, "blob", altered)):
            build = support.head_build()
            with self.assertRaisesRegex(refusal.Refusal, "spec-review.md is empty"):
                COMPOSE(case, build, Path("/home/user/project"))

    def test_empty_orientation(self):
        read = reviewcase.blob

        def altered(repo, commit, path):
            value = read(repo, commit, path)
            return b" \n" if path.endswith(f"/AGENT-BRIEF.{orientation}.md") else value

        case = reviewcase.load(ROOT / "evals/reviews/cases/store-cross-call-sharing.toml")
        with (patch.object(workfolder, "REPOSITORY", ROOT), patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)),
              patch.object(reviewcase, "blob", altered)):
            build = support.head_build()
            for orientation in ("ARC", "PROJECT"):
                with self.subTest(orientation=orientation), self.assertRaisesRegex(refusal.Refusal, orientation):
                    COMPOSE(case, build, Path("/home/user/project"))

    def review_scenario(self, script):
        folder = self.repo / "evals/scenarios/fixture"
        folder.mkdir(parents=True)
        (folder / "scenario.toml").write_text("""
source = []
own_files = []
cases = ["unit"]
review = "evals/cases/{case}.toml"
key = "key-{case}.toml"
trials = 1
seconds = 30
turn_seconds = 15
steps = 6
allowed_stops = ["single_message"]
[versions.arc]
brief = "evals/brief.py"
[versions.plain]
opening = "Review {target}."
""")
        (folder / "key-unit.toml").write_text('name = "unit"')
        (folder / "scorer.py").write_text(
            "from evals.harness import scoring\ndef score(trial): return scoring.Score({}, {})\n")
        (folder.parent.parent / "brief.py").write_text(script)
        cases = self.repo / "evals/cases"
        cases.mkdir()
        (cases / "unit.toml").write_bytes(self.case().file.read_bytes())
        lock = self.repo / "evals/requirements.lock"
        lock.write_bytes(toolset.LOCK.read_bytes())
        token = self.root / "fictional"
        token.write_text("fictional-review-token")
        token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)))
        self.enterContext(patch.object(toolset, "LOCK", lock))
        self.enterContext(patch.object(batch, "_memory_limited", return_value=True))
        self.enterContext(patch.object(arcbuild, "build", return_value=arcbuild.Build(self.head, self.repo, self.root)))
        return folder

    def test_review_trials(self):
        with patch.dict(os.environ, ARC_EVALS_HOME=str(HOME)):
            tools = support.installed_toolset()
        self.enterContext(patch.object(toolset, "check", return_value=tools))
        rules = self.repo / ".arc/system/rules"
        rules.mkdir(parents=True)
        (rules / "DEV-RULES.ARC.md").write_text("UNRELATED_PROJECT_RULE\n")
        (self.repo / "CLAUDE.md").write_text("@.arc/system/rules/DEV-RULES.ARC.md\n")
        self.head = self.commit("with-rules")
        folder = self.review_scenario('def compose(case, build, root): return f"Special brief for {case.target}."')
        spec = scenario.load(folder)
        self.assertEqual(spec.for_case("unit").key, folder / "key-unit.toml")
        command = "if command -v arc; then exit 1; fi; git rev-parse HEAD > seen"
        probe = support.ToolCall("Bash", {"command": command, "description": "Check the reviewed revision"})
        with support.serve({"default": [probe, "Findings.", probe, "Findings."]}) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            batch.run(["fixture"], commit=self.head, cap=100000, time_limit=30,
                      rehearsal=True, endpoint=endpoint, name="fixture")
        attempts = list((workfolder.root() / "batches/fixture").rglob("attempt.json"))
        self.assertEqual(len(attempts), 2)
        for entry in attempts:
            row = json.loads(entry.read_bytes())
            task = json.loads((entry.parent / "attempt.task.yaml").read_bytes())
            self.assertEqual((row["verdict"], row["arc_commit"]), ("valid", self.head))
            self.assertEqual(task["agent"]["setting_sources"], [])
            self.assertEqual((entry.parent / "project/project/seen").read_text().strip(), self.head)
            prefix = "Review" if row["version"] == "plain" else "Special brief for"
            self.assertEqual(task["initial_prompt"], f"{prefix} {self.case().target}.")
        self.assertNotIn("UNRELATED_PROJECT_RULE", str([request.body for request in server.requests]))

    def test_committed_cases(self):
        source = Path(os.environ.get("ARC_EVALS_REVIEW_SOURCE", ROOT))
        cases = sorted((BRIEF.parent / "cases").glob("*.toml"))
        self.assertEqual(len(cases), 6)
        refs = self.git("for-each-ref", "--format=%(refname)", "refs/arc", "refs/evals", repo=source).splitlines()
        with patch.object(workfolder, "REPOSITORY", source):
            for file in cases:
                case = reviewcase.load(file)
                if case.documents and source == ROOT and not any(
                        ref.endswith("/" + case.documents["spec"]["uid"]) for ref in refs):
                    with self.assertRaisesRegex(refusal.Refusal, "Saved version"):
                        reviewcase.prepared(case)
                else:
                    project = reviewcase.prepared(case)
                    self.assertEqual(self.git("rev-parse", "HEAD", repo=project), case.commit)
                    for kind, doc in case.documents.items():
                        digest = hashlib.sha256((project / f"plan/{kind}.md").read_bytes()).hexdigest()
                        self.assertEqual(digest, doc["sha256"], file.name)
