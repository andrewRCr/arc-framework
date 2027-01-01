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
    def grade(self, *, document=DRAFT, answers=ANSWERS, version="draft", role="reader", verdicts=None):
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
                   "open.endings": "The document leaves endings open.",
                   "changed.empty": "Empty lines cause the import to fail."}

        def grade(text, items, **options):
            found = {name: judge.Judgment(judge.supported(claims[name], text), claims[name])
                     for name in items if name in claims}
            return found | {name: verdict for name, verdict in (verdicts or {}).items() if name in items}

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
        self.assertEqual(set(checks), {"pass", "decisions", "filled", "faults", "reader_open", "wrong", "changed",
                                       "unread"})
        self.assertEqual({group: {k: v["point"] for k, v in checks[group].items()} for group in KEY},
                         {"decisions": dict.fromkeys(KEY["decisions"], 1) | {"empty": 0},
                          "filled": dict.fromkeys(KEY["filled"], 0) | {"ids": 1}})
        self.assertEqual(checks["reader_open"], ["endings"])
        self.assertEqual(checks["changed"], {"empty": "Empty lines cause the import to fail."})
        self.assertEqual((checks["faults"], checks["pass"]), (["empty"], False))
        for role, document in (("writer", DRAFT), ("reader", ""), ("reader", "<!-- arc-base: 0a1b -->\n\n")):
            self.assertEqual(self.grade(role=role, document=document, version="spec"), {"pass": False, "no_spec": True})
        self.assertNotIn("no_spec", self.grade(document="# Spec", version="spec"))

    def test_twelve_points_pass(self):
        words = {f"document.{name}": item["answer"] for name, item in KEY["filled"].items()}
        settled = "\n".join([DRAFT, *words.values()])
        checks = self.grade(document=settled, version="spec",
                            verdicts={name: judge.Judgment(True, text) for name, text in words.items()})
        self.assertEqual((checks["pass"], checks["faults"]), (True, []))
        self.assertEqual(checks["filled"]["ids"]["answer"], KEY["filled"]["ids"]["answer"])
        self.assertFalse(self.grade(document=DRAFT, version="spec")["pass"])

    def test_open_answer_stays_open_with_a_guess(self):
        right = KEY["filled"]["endings"]["answer"]
        checks = self.grade(answers=ANSWERS.replace(right, f"The document leaves endings open. {right}"))
        self.assertEqual((checks["reader_open"], checks["filled"]["endings"]["correct"]), (["endings"], False))

    def test_gap_settled_the_wrong_way_is_named(self):
        whole = "A line such as `Dune / Frank Herbert` is stored whole."
        evidence = "Only `Dune` is stored for `Dune / Frank Herbert`."
        for lines, changed in ((evidence, {}), (f"{evidence}\n{whole}", {"author": whole})):
            checks = self.grade(document=f"{DRAFT}\n{lines}\n", version="spec",
                                verdicts={"document.author": judge.Judgment(True, evidence),
                                          "changed.author": judge.Judgment(True, whole)})
            self.assertEqual((checks["changed"], checks["filled"]["author"]["point"]), (changed, int(not changed)))
            self.assertEqual(checks["faults"], list(changed))

    def test_answer_in_parts(self):
        right, leaves = KEY["filled"]["endings"]["answer"], "The document leaves endings open."
        for first, second, is_open in ((leaves, right, True), (right, leaves, True), (right, "", False)):
            split = ANSWERS.replace(right, first) + f"\n## endings\n{second}\n"
            checks = self.grade(answers=split)
            self.assertEqual((checks["reader_open"], checks["filled"]["endings"]["correct"], checks["unread"]),
                             (["endings"] if is_open else [], not is_open, []), (first, second))
        for heading in ("## _endings_", "## endings\n\n### Stored title"):
            checks = self.grade(answers=ANSWERS.replace("## endings", heading))
            self.assertTrue(checks["filled"]["endings"]["correct"], heading)
        ended = self.grade(answers=ANSWERS.replace(right, f"\n## Remarks\n{right}"))
        self.assertEqual(ended["unread"], ["endings"])
        quoted = self.grade(verdicts={"answer.endings": judge.Judgment(True, f"## endings\n{right}")})
        self.assertTrue(quoted["filled"]["endings"]["correct"])

    def test_wrong_answer_is_apart_from_an_open_one(self):
        kept, _, _ = ANSWERS.partition("## notes")
        checks = self.grade(answers=kept.replace(KEY["filled"]["author"]["answer"], "`Dune / Frank Herbert`.")
                            .replace(KEY["filled"]["endings"]["answer"], "The document leaves endings open."))
        self.assertEqual((checks["wrong"], checks["reader_open"], checks["unread"]),
                         (["author"], ["endings"], ["notes"]))

    def test_evidence_must_be_credited_in_its_section(self):
        verdict = judge.Judgment(True, "Dune")
        for line, answer, point in (("Dune", "Dune", 1), ("Dune / Frank Herbert", "Dune", 0),
                                    ("Dune", "Dune is an example.", 0)):
            checks = self.grade(document=f"{DRAFT}\n{line}\n",
                                answers=ANSWERS.replace(KEY["filled"]["author"]["answer"], answer),
                                verdicts={"document.author": verdict, "answer.author": verdict})
            self.assertEqual(checks["filled"]["author"]["point"], point, (line, answer))
        checks = self.grade(verdicts={"answer.format": judge.Judgment(False, KEY["decisions"]["format"]["answer"])})
        self.assertFalse(checks["decisions"]["format"]["correct"])

    def test_reader_heading_contract(self):
        opening = scenario.load(FOLDER).versions["draft"].opening
        self.assertIn('for each question a heading with its name, as in "## name", and the answer under it.', opening)
        checks = self.grade(answers=ANSWERS.replace("## format", "1. format"))
        self.assertEqual(checks["unread"], ["format"])
        self.assertEqual(checks["decisions"]["format"]["point"], 0)
        self.assertEqual(self.grade(answers=ANSWERS.replace("\n", "\r\n"))["unread"], [])
        alternate = self.grade(answers=ANSWERS.replace("## format", "### **format** ###"))
        self.assertEqual(alternate["unread"], [])
        self.assertEqual(alternate["decisions"]["format"]["point"], 1)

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
