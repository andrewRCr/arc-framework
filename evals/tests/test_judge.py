import json
import os
import tempfile
import unittest
from contextlib import suppress
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import support
from evals.harness import codingtool, judge


TEXT = "Keep the old loans.\nThe shelf stays blue."
KEY = "Private rubric: retain old loans and keep the shelf blue."
ITEMS = {"loans": KEY, "invented": "Look for a green shelf", "short": "Look for a color"}
ANSWER = json.dumps({"found": {
    "loans": "KEEP  THE\nOLD-LOANS", "invented": "The shelf is now green.", "short": "blue",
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
        self.assertEqual(result["loans"], judge.Judgment(True, "KEEP  THE\nOLD-LOANS"))
        self.assertEqual(result["invented"], judge.Judgment(False, "The shelf is now green."))
        self.assertEqual(result["short"], judge.Judgment(False, "blue"))
        self.assertEqual(short["short"], judge.Judgment(True, "blue"))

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

        with support.serve({"default": [ANSWER]}, observe=observe) as server:
            self.ask(server)
        requests = [request for request in server.requests if request.message]
        self.assertEqual(len(requests), 1)
        self.assertEqual(codingtool.offered(requests), set())
        [prompt] = [m["content"] for m in requests[0].body["messages"] if m["role"] == "user"]
        self.assertEqual(json.loads(prompt), {"text": TEXT, "items": ITEMS})
        self.assertTrue(any(argv.split(b"\0")[0].endswith(b"/claude") for argv in observed))
        self.assertFalse(any(KEY.encode() in argv for argv in observed))
