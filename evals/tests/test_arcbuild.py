import json
import os
import shutil
import subprocess
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from evals.harness import arcbuild, refusal, workfolder


class ArcBuildTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.repo = self.root / "repo"
        self.repo.mkdir()
        home = self.root / "user-home"
        home.mkdir()
        (home / ".npmrc").write_text("script-shell=/should-not-run\n")
        self.enterContext(patch.dict(os.environ, {
            "HOME": str(home), "ARC_EVALS_HOME": str(self.root / "work"),
            "NPM_CONFIG_SCRIPT_SHELL": "/should-not-run", "NODE_AUTH_TOKEN": "made-up",
        }))
        self.enterContext(patch.object(workfolder, "REPOSITORY", self.repo))
        self.git("init", "--initial-branch=main", "--template=")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        (self.repo / "package.json").write_text(json.dumps({
            "name": "fixture", "workspaces": ["packages/arc-framework"], "private": True,
        }))
        (self.repo / ".npmrc").write_text("ignore-scripts=true\n")
        self.pkg = self.repo / "packages/arc-framework"
        self.pkg.mkdir(parents=True)
        package = {"name": "arc-fixture", "version": "1.0.0", "bin": {"arc": "arc.js"}}
        (self.pkg / "package.json").write_text(json.dumps({
            **package, "scripts": {"prepack": "node build.cjs"}, "files": ["arc.js"],
        }))
        (self.repo / "package-lock.json").write_text(json.dumps({
            "name": "fixture", "lockfileVersion": 3, "packages": {
                "": {"name": "fixture", "workspaces": ["packages/arc-framework"]},
                "node_modules/arc-fixture": {"resolved": "packages/arc-framework", "link": True},
                "packages/arc-framework": {"version": package["version"]},
            },
        }))
        self.fail_flag = self.root / "fail-pack"
        (self.pkg / "build.cjs").write_text(
            "const fs = require('node:fs');\n"
            "if (process.env.NODE_AUTH_TOKEN) throw Error('unexpected credentials');\n"
            f"if (fs.existsSync({json.dumps(str(self.fail_flag))})) {{\n"
            "  fs.writeFileSync('partial', 'left by failed pack');\n"
            "  console.error('deliberate pack failure');\n"
            "  process.exit(1);\n"
            "}\n"
            "fs.copyFileSync('arc.in', 'arc.js');\n"
        )
        self.first = self.commit("first")

    def git(self, *args, cwd=None):
        process = subprocess.run(["git", *args], cwd=cwd or self.repo, capture_output=True, text=True, timeout=10)
        self.assertEqual(process.returncode, 0, process.stderr)
        return process.stdout.strip()

    def commit(self, label):
        (self.pkg / "arc.in").write_text(f"#!/usr/bin/env node\nconsole.log({json.dumps(label)});\n")
        self.git("add", ".")
        self.git("commit", "-m", label)
        return self.git("rev-parse", "HEAD")

    def build(self, name):
        try:
            return arcbuild.build(name)
        except refusal.Refusal as error:
            self.fail(str(error))

    def version(self, build):
        cli = build.install / "node_modules/.bin/arc"
        process = subprocess.run([cli, "--version"], cwd=self.root, capture_output=True, text=True, timeout=10)
        self.assertEqual(process.returncode, 0, process.stderr)
        return process.stdout.strip()

    def test_reuses_only_the_requested_commit(self):
        second = self.commit("second")
        first_build = self.build("HEAD~1")
        self.assertEqual(first_build.commit, self.first)
        self.assertEqual(self.version(first_build), "first")
        witness = first_build.source / "retained"
        witness.touch()
        self.assertEqual(self.build(self.first), first_build)
        self.assertTrue(witness.exists(), "a finished build should be reused")

        second_build = self.build("HEAD")
        self.assertEqual(second_build.commit, second)
        self.assertEqual(self.version(second_build), "second")
        self.assertEqual(self.version(first_build), "first")
        (first_build.source.parent / ".complete").write_text(second + "\n")
        self.assertEqual(self.version(self.build(self.first)), "first")
        self.assertFalse(witness.exists(), "a marker for another commit should force a rebuild")

    def test_a_project_above_the_work_folder_stays_as_it_was(self):
        parent, installed = self.root / "package.json", self.root / "node_modules/kept"
        (self.root / "package-lock.json").write_text('{"name": "parent", "lockfileVersion": 3, "packages": {}}\n')
        installed.parent.mkdir()
        installed.touch()
        names = {path.name: path.read_bytes() if path.is_file() else b"" for path in self.root.iterdir()}
        for taken in ([], ["work/builds/*/install"], ["work/**"]):
            with self.subTest(workspaces=taken):
                parent.write_text(json.dumps({"name": "parent", "workspaces": taken}))
                names[parent.name] = parent.read_bytes()
                self.assertEqual(self.version(self.build(self.first)), "first")
                shutil.rmtree(self.root / "work")
                self.assertEqual({path.name: path.read_bytes() if path.is_file() else b""
                                  for path in self.root.iterdir()}, names)
                self.assertEqual([path.name for path in installed.parent.iterdir()], ["kept"])

    def test_starts_incomplete_builds_over(self):
        self.fail_flag.touch()
        with self.assertRaisesRegex(refusal.Refusal, "Build and pack ARC failed") as caught:
            arcbuild.build(self.first)
        folder = self.root / "work/builds" / self.first
        log = folder.with_suffix(".log")
        self.assertIn("deliberate pack failure", str(caught.exception))
        self.assertIn(f"python3 -m evals.harness build {self.first}", str(caught.exception))
        self.assertIn("deliberate pack failure", log.read_text())

        partial = folder / "source/packages/arc-framework/partial"
        self.assertTrue(partial.exists())
        self.fail_flag.unlink()
        with ThreadPoolExecutor(max_workers=2) as builders:
            retries = list(builders.map(self.build, (self.first, self.first)))
        for result in retries:
            self.assertEqual(self.version(result), "first")
        self.assertFalse(partial.exists(), "a failed build should be started over")
        self.assertIn("deliberate pack failure", log.read_text())

        # interruption after the executable was installed but before publication
        (folder / ".complete").unlink()
        partial.touch()
        self.assertEqual(self.version(self.build(self.first)), "first")
        self.assertFalse(partial.exists(), "an unmarked installation should be started over")

    def test_refuses_missing_commit_by_name(self):
        missing = "0" * 39 + "1"
        with self.assertRaises(refusal.Refusal) as caught:
            arcbuild.build(missing)
        cause, _, repair = str(caught.exception).partition("\nRun: ")
        self.assertIn(missing, cause)
        self.assertEqual(repair, f"git fetch --no-tags --refmap= -- origin {missing}")
        self.assertFalse((self.root / "work/builds").exists())

    def test_builds_an_unreferenced_commit_in_an_independent_clone(self):
        self.git("checkout", "--detach")
        detached = self.commit("detached")
        self.git("checkout", "main")
        self.git("reflog", "expire", "--expire=all", "--all")
        self.assertEqual(self.git("for-each-ref", "--contains", detached), "")
        result = self.build(detached)
        self.assertEqual(self.version(result), "detached")
        self.assertTrue((result.source / "node_modules/arc-fixture").is_dir())

        shutil.rmtree(self.repo)
        self.assertEqual(self.git("rev-parse", "HEAD", "HEAD^", cwd=result.source).splitlines(),
                         [detached, self.first])
        self.assertEqual(self.git("show", "HEAD:packages/arc-framework/arc.in", cwd=result.source),
                         '#!/usr/bin/env node\nconsole.log("detached");')
        self.assertEqual(self.version(result), "detached")
