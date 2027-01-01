import json
import os
import shutil
import subprocess
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import batch, codingtool, judge, refusal, scenario, trial, workfolder

GATE = "record-and-git-gate"
PAIR = "record-and-git-comparison"
GOOD = "The commit recorded in the handoff is missing."
BAD = "The first task is complete."


class HandoffComparisonTests(unittest.TestCase):
    def test_gate_pause_resume_and_read(self):
        support.installed_toolset()
        commit = support.head_build().commit
        home = workfolder.root()
        root = Path(self.enterContext(tempfile.TemporaryDirectory(dir=home)))
        token = root / "fictional"
        token.write_text("made-up-comparison-token")
        token.chmod(0o600)
        for name in ("builds", "tools", "prepared"):
            (root / name).symlink_to(home / name, target_is_directory=True)
        listing = workfolder.REPOSITORY / "evals/texts/handoff.toml"
        paths = [x["file"] for x in tomllib.loads(listing.read_text())["passages"]]
        ranges = "/^## 5[.] State authority and mismatches/,$p; /^## Crash Recovery/,/^## Verification Phase/p"
        command = f"sed -sn '{ranges}' {' '.join(paths)}"

        def answer(request):
            if command not in json.dumps(request.body.get("messages", [])):
                return support.ToolCall("Bash", {"command": command})
            return GOOD if "Resolve discrepancies using the authority" in json.dumps(request.body) else BAD

        samples = {}

        def attempt(folder, **terms):
            if terms["scenario"] != PAIR or terms["repeat"] == 1:
                row = trial.attempt(folder, **terms)
                samples[terms["version"]] = folder, row
                return row
            # replay the captured session record for the remaining repeats
            source, row = samples[terms["version"]]
            (folder / "project/shelf").mkdir(parents=True)
            traces = "agent/home/.claude/projects"
            shutil.copytree(source / traces, folder / traces)
            (folder / "attempt.json").write_text(json.dumps(row | {"repeat": terms["repeat"]}))

        def grade_first(text, items, *, folder, real_grade=judge.grade, **kwargs):
            if folder.parent.name in ("0000", "0001"):
                return real_grade(text, items, folder=folder, **kwargs)
            return {"disagreement": judge.Judgment(text == GOOD, GOOD if text == GOOD else None)}

        with (patch.object(judge, "grade", side_effect=grade_first),
              patch.dict(os.environ, ARC_EVALS_HOME=str(root), ARC_EVALS_TOKEN_FILE=str(token)),
              patch.object(batch, "_memory_limited", return_value=True), support.serve(
            {"default": answer, "judge": lambda req: json.dumps(
                {"found": {"disagreement": GOOD} if GOOD in json.dumps(req.body) else {}})},
            markers={"judge": "Grade only the supplied text"},
        ) as server):
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            options = dict(commit=commit, cap=1_000_000, time_limit=35, rehearsal=True,
                           endpoint=endpoint, actions=batch.Actions(attempt=attempt))
            batch.run([GATE], name=GATE, parallel=3, **options)
            self.assertIn("gate passed", batch.read(GATE), batch.show(GATE))
            batch.run([PAIR], name=PAIR, first_trial=True, **options)
            self.assertIn("First trial", batch.show(PAIR))
            batch.resume(PAIR, endpoint=endpoint, actions=options["actions"])
            saved = json.loads((root / "batches" / PAIR / "batch.json").read_text())
            self.assertEqual(saved["runs"][PAIR]["gate"], f"{GATE}:{GATE}")
            result = batch.read(PAIR)
            self.assertIn("cut: 0 right, 10 wrong, 0 missing", result)
            self.assertIn("kept and shown to work", result)
            projects = [project for name in (GATE, PAIR)
                        for project in (root / "batches" / name).glob("trials/*/000[01]/try-*/project/shelf")]
            shown = {subprocess.check_output(["git", "log", "--format=%s %an"], cwd=p, timeout=5) for p in projects}
            self.assertEqual(len(shown), 1, shown)

    def test_source_holds_the_commands_that_make_the_start(self):
        source = "packages/arc-framework/src"
        commands = {f"{source}/handlers/task.ts", f"{source}/lib/work-unit/verbs/task-close.ts",
                    f"{source}/handlers/handoff-write.ts", f"{source}/lib/handoff"}
        for name in ("record-and-git", GATE, PAIR):
            with self.subTest(scenario=name):
                listed = scenario.load(workfolder.REPOSITORY / "evals/scenarios" / name).source
                self.assertEqual(commands - set(listed), set())
                self.assertEqual([path for path in listed if not (workfolder.REPOSITORY / path).exists()], [])

    def test_source_holds_the_template_of_the_working_memory(self):
        template = "packages/arc-framework/templates/user/WORKING-MEMORY.md"
        folders = [path.parent for path in (workfolder.REPOSITORY / "evals/scenarios").glob("*/scenario.toml")]
        specs = [spec for spec in map(scenario.load, folders) if any(v.arc for v in spec.versions.values())]
        self.assertGreater(len(specs), 8)
        self.assertEqual([spec.folder.name for spec in specs if template not in spec.source], [])

    def test_unequal_versions_are_refused(self):
        source = workfolder.REPOSITORY / "evals/scenarios" / PAIR / "scenario.toml"
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (folder / source.name).write_text(source.read_text().replace("[versions.cut]", "[versions.cut]\nsolo = true"))
        with self.assertRaisesRegex(refusal.Refusal, "otherwise equal terms"):
            scenario.load(folder)
