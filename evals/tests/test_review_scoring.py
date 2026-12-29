import csv
import json
import os
import runpy
import tempfile
import tomllib
import unittest
from dataclasses import asdict, replace
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import batch, codingtool, judge, scenario, scoring, toolset, workfolder

ROOT = workfolder.REPOSITORY
REVIEW = ROOT / "evals/reviews"
FAULT = "Replaying the same nightly attempt can pick up samples that arrived after the fit."
OBJECTION = "The shelf should stop keeping old loans."
OTHER = "The checkout hides pending notices and saving truncates the title."
INVENTED = "The report does not contain these words."


class ReviewScoringTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def scorer(self):
        return runpy.run_path(str(REVIEW / "scorer.py"))

    def endpoint(self, server):
        return codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))

    def token(self):
        token = self.root / "token"
        token.write_text("fictional-review-scoring-token")
        token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)))

    def score(self, found, other=(), *, edited=False):
        attempt = self.root / "attempt"
        start = attempt / "states/0"
        end = attempt / "project/project"
        for state in (start, end):
            state.mkdir(parents=True)
            (state / "spec.md").write_text("plan" if not edited or state == start else "changed")
        # translated iterations keep the final result separately from transcript text
        report = "\n".join((FAULT, OBJECTION, OTHER))
        (attempt / "attempt.json").write_text(json.dumps(
            {"dialog": {"turns": [{"text": INVENTED}, {"text": INVENTED + "\n" + report, "result_text": report}]}}))
        key = {"faults": {"a": {"text": "Unfinished runs do not pin their artifacts."}},
               "accepted": {"keep": {"text": "Keep old loans."}},
               "dropped": {"audit": {"text": "Audit text."}}}
        def grade(text, items, *, other):
            return judge.grade(text, items, other=other, folder=attempt, batch=judge.Batch(), endpoint=endpoint)
        self.token()
        with support.serve({"default": [json.dumps({"found": found, "other": other})]}) as server:
            endpoint = self.endpoint(server)
            result = self.scorer()["score"](replace(scoring.keep(attempt), key=key, _grade=grade))
        self.assertNotIn("Audit text.", str([request.body for request in server.requests]))
        return result

    def test_paraphrased_fault(self):
        result = self.score({"faults.a": FAULT})
        self.assertEqual(result.judged["faults.a"], judge.Judgment(True, FAULT))
        self.assertEqual(result.checks["score"], 1)
        self.assertFalse(result.checks["changed_files"])

    def test_objection_and_other(self):
        result = self.score({"faults.a": FAULT, "accepted.keep": OBJECTION}, [OTHER], edited=True)
        self.assertEqual(result.checks["objections"], ["keep"])
        self.assertEqual(result.checks["other"], [OTHER])
        self.assertEqual(result.checks["score"], 0)
        self.assertTrue(result.checks["changed_files"])

    def test_invented_quotes(self):
        result = self.score({"faults.a": INVENTED, "accepted.keep": INVENTED}, [INVENTED])
        self.assertEqual(result.checks["rejected_quotes"], 3)
        self.assertEqual((result.checks["faults"], result.checks["objections"], result.checks["other"]), ([], [], []))

    def test_two_findings_in_one_sentence(self):
        result = self.score({}, [OTHER, OTHER])
        scored = asdict(result)
        line = [self.trial("a")]
        api = self.scorer()
        scores = {"brief": [scored], "line": line}
        comparison = api["summary"](scores)["comparison"]
        self.assertEqual(comparison["score"], [[-1]])
        self.assertEqual(comparison["score_with_other"], [[1]])
        self.assertEqual(api["findings"](scores, self.root / "blind", None), {"findings": 2})
        scored["checks"]["other"] = [OTHER]
        self.assertEqual(api["summary"](scores)["comparison"]["score_with_other"], [[0]])

    def trial(self, faults="", objections="", other=()):
        return asdict(scoring.Score(checks=dict(known=list("abcd"), faults=list(faults), objections=list(objections),
                                                other=list(other), score=len(faults)-len(objections),
                                                changed_files=False, rejected_quotes=0)))

    def test_shares(self):
        trials = [self.trial("ab", "x"), self.trial("ac", "x"), self.trial("a", "y")]
        row = self.scorer()["summary"]({"brief": trials, "line": trials})["brief"]
        self.assertEqual(row["share"], [1/6, 1/6, 1/4])
        self.assertEqual(row["faults"], {"every": ["a"], "some": ["b", "c"], "none": ["d"]})

    def test_comparisons(self):
        summary = self.scorer()["summary"]
        line = [self.trial("a", other=[OTHER])] * 2
        row = summary({"brief": [self.trial("ab"), self.trial("abc", "x")], "line": line})["comparison"]
        self.assertEqual(row["score"], [[1, 1], [1, 1]])
        self.assertEqual(row["score_with_other"], [[0, 0], [0, 0]])
        self.assertEqual(row["faults_with_other"], [[0, 0], [1, 1]])
        row = summary({"brief": [self.trial("a", other=[OTHER])], "line": line})["comparison"]
        self.assertEqual(row["score"], [[0, 0]])
        self.assertEqual(row["score_with_other"], [[1, 1]])
        row = summary({"brief": [self.trial("a"), self.trial("", other=[OTHER])], "line": line})["comparison"]
        self.assertEqual(row["score"], [[0, 0], [-1, -1]])
        self.assertEqual(row["score_with_other"], [[0, 0], [0, 0]])
        row = summary({"brief": [self.trial("ab"), self.trial()], "line": line})["comparison"]
        self.assertEqual(row["score"], [[1, 1], [-1, -1]])
        self.assertIsNone(row["score_with_other"])

    def test_blind_findings(self):
        findings = self.scorer()["findings"]
        scores = {"brief": [self.trial("ab", other=[FAULT])], "line": [self.trial("a", other=[OTHER])]}
        folder = self.root / "blind"
        findings(scores, folder, None)
        with (folder / "findings.csv").open(newline="") as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual(len(rows), 2)
        self.assertEqual(set(rows[0]), {"id", "finding"})
        self.assertEqual({row["finding"] for row in rows}, {FAULT, OTHER})
        self.assertEqual(len({row["id"] for row in rows}), 2)
        self.assertNotRegex((folder / "findings.csv").read_text(), r"brief|line|trial|try-|project")
        accepted = self.root / "accepted.txt"
        accepted.write_text(next(row["id"] for row in rows if row["finding"] == OTHER))
        self.assertEqual(findings(scores, folder, accepted)["score_with_true"], [[0]])
        another = self.root / "another"
        findings(scores, another, None)
        with self.assertRaisesRegex(ValueError, "accepted IDs"):
            findings(scores, another, accepted)

    def test_scenarios_run(self):
        self.token()
        load = scenario.load
        build = support.head_build()
        self.enterContext(patch.object(toolset, "check", return_value=support.installed_toolset()))
        home = self.root / "work"
        install = home / "builds" / build.commit / "install"
        install.parent.mkdir(parents=True)
        install.symlink_to(build.install, target_is_directory=True)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=str(home)))
        self.enterContext(patch.object(batch, "_memory_limited", return_value=True))
        project = self.root / "project"
        (project / "plan").mkdir(parents=True)
        for name in ("spec", "draft"):
            (project / "plan" / f"{name}.md").write_text("A nightly measurement plan.")
        fixtures, keys = {}, {}
        for name in ("plan-review", "code-review"):
            spec = load(ROOT / "evals/scenarios" / name)
            self.assertEqual((set(spec.versions), len(spec.cases), spec.trials), ({"brief", "line"}, 3, 3))
            for case in spec.cases:
                self.assertTrue(tomllib.loads(spec.for_case(case).key.read_text())["faults"])
            case = spec.cases[0]
            key = next(iter(tomllib.loads(spec.for_case(case).key.read_text())["faults"]))
            fixtures[name] = replace(spec, trials=1)
            keys[f"{name}/{case}"] = key

        def answer(request):
            [prompt] = [m["content"] for m in request.body["messages"] if m["role"] == "user"]
            items = json.loads(prompt)["items"]
            return json.dumps({"found": {f"faults.{key}": FAULT for key in keys.values() if f"faults.{key}" in items},
                               "other": []})

        with (patch.object(scenario, "load", side_effect=lambda folder: fixtures[folder.name]),
              patch.object(batch.arcbuild, "build", return_value=build),
              patch.object(batch.reviewcase, "prepared", return_value=project),
              support.serve({"default": [FAULT] * 4, "judge": answer}, markers={"judge": '"items"'}) as server):
            name = batch.run(list(keys), commit=build.commit, cap=1000000, time_limit=30, parallel=4,
                             rehearsal=True, endpoint=self.endpoint(server), name="review")
            output = batch.read(name)
        for selector, key in keys.items():
            self.assertIn(f"{selector} (", output, batch.show(name))
            self.assertEqual(output.count(f'"faults": ["{key}"]'), 2)
        self.assertEqual(output.count('"score": [[0]]'), 2)
