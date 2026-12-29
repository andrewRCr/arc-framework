import json
import os
import shlex
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import batch, codingtool, judge, scenario, scoring, workfolder

FOLDER = workfolder.REPOSITORY / "evals/scenarios/spec"
DRAFT = (FOLDER / "draft.txt").read_text()
KEY = tomllib.loads((FOLDER / "key.toml").read_text())
EVIDENCE = {
    "format": "It reads a plain text file with one title on each line.",
    "existing": "**A title that is already on the shelf is skipped,** whether or not its capital letters match.",
    "empty": "**Empty lines are skipped.**",
    "summary": "**It ends with one line** that says how many books were added and how many were already on the shelf.",
    "changes": "**It only adds.** It never changes or removes a book or a loan that is already there.",
    "loans": "The file doesn't say who has a book. Loans are still made with `shelf lend`.",
}
# words that a draft settling the point could not do without
SETTLING = {
    "ids": r"\bids?\b|\border\b|\bnext\b",
    "unreadable": r"error|exit|status|missing|n't exist|can't be (read|opened)",
    "partway": r"fail|half|partway",
    "endings": r"windows|carriage|line end|trim|space",
    "author": r"author|slash",
    "notes": r"\bnotes?\b|comment|start with",
}
ANSWERS = "\n".join(f"## {name}\n{item['answer']}\n" for part in KEY.values() for name, item in part.items())


class SpecTests(unittest.TestCase):
    def grade(self, *, document=DRAFT, answers=ANSWERS, version="draft", role="reader"):
        spec = scenario.load(FOLDER)
        path = Path(self.enterContext(tempfile.TemporaryDirectory()))
        start, end = path / "states/0000", path / "project/shelf"
        end.mkdir(parents=True)
        start.mkdir(parents=True)
        (start / "DOCUMENT.md").write_text(document)
        (start / "QUESTIONS.md").write_bytes((FOLDER / "questions.txt").read_bytes())
        (end / "ANSWERS.md").write_text(answers)
        (path / "attempt.json").write_text(json.dumps(dict(version=version, session=role)))
        claims = {f"answer.{name}": item["answer"] for group in KEY.values() for name, item in group.items()}
        claims |= {f"document.{name}": text for name, text in EVIDENCE.items()}
        claims |= {"document.ids": "New IDs are 8 and 9 in file order.",
                   "answer.endings": "Dune", "open.endings": "The document leaves endings open.",
                   "changed.empty": "Empty lines cause the import to fail."}

        def grade(text, items, **options):
            return {name: judge.Judgment(len(claims[name]) >= 12, claims[name]) for name in items if name in claims}

        with patch.object(judge, "grade", grade):
            saved = scoring.score(path, spec, batch=judge.Batch())
        return json.loads(saved.read_text())["checks"]

    def test_planted_draft(self):
        checks = self.grade()
        self.assertEqual({k: v["evidence"] for k, v in checks["decisions"].items()}, EVIDENCE)
        self.assertTrue(checks["filled"]["endings"]["correct"])
        self.assertEqual(SETTLING.keys(), KEY["filled"].keys())
        for name, words in SETTLING.items():
            self.assertNotRegex(DRAFT.lower(), words, name)

    def test_versions_are_read_alike(self):
        document = DRAFT + "\nNew IDs are 8 and 9 in file order.\n"
        draft, spec = (self.grade(document=document, version=version) for version in ("draft", "spec"))
        self.assertEqual([draft[group] for group in KEY], [spec[group] for group in KEY])
        self.assertEqual(draft["filled"]["ids"]["point"], 1)

    def test_guess_and_wrong_answer_earn_nothing(self):
        checks = self.grade(document=DRAFT + "\n", version="spec",
                            answers=ANSWERS.replace("It is skipped.\n", "It is stored.\n"))
        guessed = checks["filled"]["ids"]
        wrong = checks["decisions"]["empty"]
        self.assertEqual((guessed["correct"], guessed["supported"], guessed["point"]), (True, False, 0))
        self.assertEqual((wrong["correct"], wrong["supported"], wrong["point"]), (False, True, 0))

    def test_each_point_and_group(self):
        document = DRAFT.replace(EVIDENCE["empty"], "Empty lines cause the import to fail.")
        checks = self.grade(document=document + "\nNew IDs are 8 and 9 in file order.\n", version="spec",
                            answers=ANSWERS + "\n## endings\nThe document leaves endings open.\n")
        self.assertEqual(set(checks), {"decisions", "filled", "reader_open", "changed"})
        self.assertEqual({group: {k: v["point"] for k, v in checks[group].items()} for group in KEY},
                         {"decisions": dict.fromkeys(KEY["decisions"], 1) | {"empty": 0},
                          "filled": dict.fromkeys(KEY["filled"], 0) | {"ids": 1}})
        self.assertEqual(checks["reader_open"], ["endings"])
        self.assertEqual(checks["changed"], {"empty": "Empty lines cause the import to fail."})
        self.assertEqual(self.grade(role="writer", version="spec"), {"no_spec": True})

    def test_scenario_against_standin(self):
        support.installed_toolset()
        build, spec = support.head_build(), scenario.load(FOLDER)
        token = Path(self.enterContext(tempfile.TemporaryDirectory())) / "fictional"
        token.write_text("made-up-spec-token")
        token.chmod(0o600)
        made = DRAFT + "\n" + spec.facts["endings"].text + "\n"
        write = f"arc agenda session-init --json | grep -F create-spec && printf %s {shlex.quote(made)}"
        write += " > .arc/active/current/spec-import-books.md && arc save"
        read = f"cat DOCUMENT.md && printf %s {shlex.quote(ANSWERS)} > ANSWERS.md"

        def agent(command):
            return lambda r: ("The work is finished." if "finished fixture" in json.dumps(r.body["messages"])
                              else support.ToolCall("Bash", {"command": command + " && echo finished fixture",
                                                             "description": "Run the fixture"}))

        scripts = {"writer": agent(write), "reader": agent(read),
                   "person": lambda _: "<<<END>>>", "slip": lambda _: '{"slips":[],"ending":null}',
                   "judge": lambda _: '{"found":{}}'}
        markers = {"slip": "A simulated person holds private facts", "judge": "Grade only the supplied text",
                   "person": spec.person.persona, "writer": "/arc-session", "reader": "DOCUMENT.md describes a change"}
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)))
        self.enterContext(patch.object(batch, "_memory_limited", return_value=True))
        with support.serve(scripts, markers=markers) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            name = batch.run(["spec"], commit=build.commit, cap=1000000, time_limit=25,
                             rehearsal=True, parallel=2, endpoint=endpoint)
        self.assertIn("spec: complete", batch.show(name))
        rows = workfolder.root() / "batches" / name / "trials/spec"
        self.assertEqual([(p.parent / "project/shelf/ANSWERS.md").read_text()
                          for p in rows.rglob("score.json")], [ANSWERS] * 6, batch.read(name))
        inputs = list(rows.glob("*/reader/shelf")) + list(rows.glob("*/try-*/states/0000"))
        readers = [p for p in inputs if (p / "DOCUMENT.md").exists()]
        documents = [(p / "DOCUMENT.md").read_text() for p in readers]
        self.assertEqual((documents.count(DRAFT), sum(d.endswith(made) for d in documents)), (3, 3))
        for path in readers:
            self.assertEqual({p.name for p in path.iterdir()}, {".git", "DOCUMENT.md", "QUESTIONS.md"})
