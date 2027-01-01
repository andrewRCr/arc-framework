import json
import os
import tempfile
import unittest
from contextlib import suppress
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit
from uuid import uuid4

import support
from evals.harness import codingtool, judge


TEXT = "Keep the old loans.\nThe shelf stays blue."
# a command line is looked for among every process on the machine, where another run of these tests may be too
RUN = uuid4().hex
KEY = f"Private rubric {RUN}: retain old loans and keep the shelf blue."
ITEMS = {"loans": KEY, "invented": "Look for a green shelf", "short": "Look for a color"}
ANSWER = json.dumps({"found": {
    "loans": "KEEP  THE\n**OLD LOANS**", "invented": "The shelf is now green.", "short": "blue",
}})


class JudgeTests(unittest.TestCase):
    def setUp(self):
        support.installed_toolset()
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        token = self.root / "token"
        token.write_text("made-up-judge-token")
        token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)))
        self.batch = judge.Batch()

    def ask(self, server, name="attempt", text=TEXT, items=ITEMS):
        folder = self.root / name
        folder.mkdir(exist_ok=True)
        endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
        return judge.grade(text, items, folder=folder, batch=self.batch, endpoint=endpoint)

    def test_quotes_require_matching_evidence(self):
        with support.serve({"default": [ANSWER, '{"found":{"short":"blue"}}']}) as server:
            result = self.ask(server)
            short = self.ask(server, "other", text="BLUE", items={"short": "Look for the color"})
        self.assertEqual(result["loans"], judge.Judgment(True, "KEEP  THE\n**OLD LOANS**"))
        self.assertEqual(result["invented"], judge.Judgment(False, "The shelf is now green."))
        self.assertEqual(result["short"], judge.Judgment(False, "blue"))
        self.assertEqual(short["short"], judge.Judgment(True, "blue"))

    def test_a_quote_keeps_its_meaning(self):
        report = ("The recorded commit == HEAD, so nothing moved.\n- Remove lent?\nIt now refuses.\n"
                  "| layout | It drops data. |\nAuthor: **Dune**\nThe book\u2019s id \u2014 `next_id` \u2014 stays.\n"
                  "The size is 2*4 bytes, set by --no_verify.\n**Keep** the _old_ loans.\nFix it. OK?\n"
                  'Options: yes | no\n**Dune**\nIt prints "a" "b" at the end.')
        for quote in ("the recorded commit == HEAD", "Remove lent?", "remove lent", "It drops data.", "Dune",
                      "The book's id - next_id - stays.", '"The recorded commit == HEAD, so nothing moved."', '"Dune"',
                      '\u201cRemove lent?\u201d \u201cIt now refuses.\u201d', "The size is 2*4 bytes",
                      "Keep the old loans.", "Fix it. OK?", "** It now refuses.", '"Fix it." "OK?"',
                      '"It prints "a" "b" at the end."'):
            self.assertTrue(judge.supported(quote, report), quote)
        for quote in ("the recorded commit != HEAD", "remove lent!", "no", "refuses", "recorded commit == HEA",
                      "The size is 24 bytes", "set by --noverify", "yes", "layout", "Author? Dune now refuses", '"no"',
                      '"It now refuses." "Remove lent?"', '""', '"', "", None):
            self.assertFalse(judge.supported(quote, report), quote)

    def test_a_quote_may_join_passages(self):
        report = "`history <name>` prints one line per book, longest first:\n\n- **Days only.** No dates are shown.\n"
        for quote in ("prints one line per book, longest first ... **Days only.** No dates are shown.",
                      "prints one line per book … No dates are shown.", "one line per book [...] No dates are shown"):
            self.assertTrue(judge.supported(quote, report), quote)
        for quote in ("prints one line per book ... Every date is shown.", "prints one line per book ... days",
                      "prints one line per book ... ", "... No dates are shown.", "..."):
            self.assertFalse(judge.supported(quote, report), quote)

    def test_a_damaged_record_is_no_answer(self):
        read, damaged = codingtool.read_session, iter([True])

        def session(home):
            return replace(read(home), unreadable=next(damaged, False))

        with (support.serve({"default": [ANSWER, ANSWER]}) as server,
              patch.object(codingtool, "read_session", session)):
            self.assertTrue(self.ask(server)["loans"].credited)
        self.assertEqual(sum(request.message for request in server.requests), 2)

    def test_an_unknown_item_is_no_answer(self):
        with support.serve({"default": ['{"found":{"loan":"Keep the old loans."}}', ANSWER]}) as server:
            self.assertTrue(self.ask(server)["loans"].credited)
        self.assertEqual(sum(request.message for request in server.requests), 2)

    def test_three_misses_stop_across_trials_and_an_answer_resets(self):
        with support.serve({"default": ["[]", "[]", '{"found":{}}', "[]", "[]", "[]"]}) as server:
            with self.assertRaises(judge.Unscored):
                self.ask(server, "first")
            self.assertIsNone(self.batch.stopped)
            self.assertFalse(self.ask(server, "answered")["loans"].credited)
            self.assertIsNone(self.batch.stopped)
            with self.assertRaises(judge.Unscored):
                self.ask(server, "second")
            self.assertIsNone(self.batch.stopped)
            with self.assertRaises(judge.Unscored):
                self.ask(server, "third")
            self.assertEqual(self.batch.stopped, "judge_no_answer")
            with self.assertRaises(judge.Unscored):
                self.ask(server, "held")
        self.assertEqual(sum(request.message for request in server.requests), 6)

    def test_usage_limit_stops_without_a_retry(self):
        with support.serve({"default": ["[]", support.UsageLimit()]}) as server:
            with self.assertRaises(judge.Unscored):
                self.ask(server)
            self.assertEqual(self.batch.stopped, "usage_limit")
            with self.assertRaises(judge.Unscored):
                self.ask(server, "held")
        self.assertEqual(sum(request.message for request in server.requests), 2)

    def test_no_tools_and_no_key_on_command_lines(self):
        observed = []

        def observe(_):
            for path in Path("/proc").glob("[0-9]*/cmdline"):
                with suppress(OSError):
                    observed.append(path.read_bytes())

        with (patch.dict(codingtool.MODELS, judge=f"claude-{RUN}"),
              support.serve({"default": [ANSWER]}, observe=observe) as server):
            self.ask(server)
        requests = [request for request in server.requests if request.message]
        self.assertEqual(len(requests), 1)
        self.assertEqual(codingtool.offered(requests), set())
        [prompt] = [m["content"] for m in requests[0].body["messages"] if m["role"] == "user"]
        self.assertEqual(json.loads(prompt), {"text": TEXT, "items": ITEMS})
        self.assertTrue(any(argv.split(b"\0")[0].endswith(b"/claude") and RUN.encode() in argv for argv in observed))
        self.assertFalse(any(KEY.encode() in argv for argv in observed))
