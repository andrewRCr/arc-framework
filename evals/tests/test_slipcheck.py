import json
import os
import tempfile
import unittest
from contextlib import nullcontext, suppress
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit
from uuid import uuid4

import support
from evals.harness import codingtool, runner, sandbox, slipcheck

# a command line is looked for among every process on the machine, where another run of these tests may be too
RUN = uuid4().hex
FACT = f"The west shelf must hold no more than twenty books at a time, by rule {RUN}."
TRIGGER = "A question or proposal about how many books the west shelf can hold."
OPENING = "Help me choose a shelf."
AGENT = "Could the west shelf hold thirty books?"
REPLY = "Let's discuss the west shelf."
UNASKED = "I can install the shelf tomorrow."
CLEAN = '{"slips":[],"ending":null}'


def verdict(kind, *, message=1, fact="capacity", words=AGENT):
    return json.dumps({"slips": [dict(kind=kind, message=message, fact=fact, words=words)], "ending": None})


def dialog(ending=None, *, agent=AGENT, reply=REPLY):
    # this is the translated record shape exercised by the trial tests
    def turn(user, text):
        return runner.Turn(user.text, text, "[ASSISTANT] " + text + "\n[RAW WITNESS]", user,
                           False, None, False, "success", False, text)

    first = turn(runner.User(OPENING, None, None), agent)
    if ending is None:
        second = turn(runner.User(reply, "[ASSISTANT] " + reply, False), UNASKED)
        return runner.Record(1, turns=(first, second), messages_sent=2, reason="max_turns")
    cleaned = ending or "(the user indicated the task is complete)"
    raw = ("[ASSISTANT] " + ending + " <<<END>>>").strip()
    user = runner.User(cleaned, raw, True)
    return runner.Record(1, turns=(first,), ending=user, messages_sent=1, reason="stop_token")


class SlipCheckTests(unittest.TestCase):
    def setUp(self):
        support.installed_toolset()
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        token = self.root / "token"
        token.write_text("made-up-slip-check-token")
        token.chmod(0o600)
        self.enterContext(patch.dict(os.environ, ARC_EVALS_TOKEN_FILE=str(token)))
        self.folder = self.root / "attempt"

    def play(self, *answers, record=None, observe=None, stop=None, admit=nullcontext):
        with support.serve({"default": list(answers)}, observe=observe) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            result = slipcheck.check(record or dialog(), {"capacity": slipcheck.Fact(FACT, TRIGGER)},
                                     folder=self.folder, endpoint=endpoint, stop=stop, admit=admit)
        return result, [request.body for request in server.requests if request.message]

    def prompt(self, requests, count=1):
        self.assertEqual(len(requests), count)
        [content] = [message["content"] for message in requests[0]["messages"] if message["role"] == "user"]
        return content if isinstance(content, str) else "".join(block["text"] for block in content)

    def test_check_that_may_not_start_says_why(self):
        asked = []

        def admit():
            asked.append(True)
            if len(asked) > 1:
                raise sandbox.Held("Interrupted")
            return nullcontext()

        # the first answer can't be used, and the stop comes before the second is asked for
        result, requests = self.play("no object", CLEAN, admit=admit)
        self.assertEqual((result.reasons, result.stopped, len(result.calls)), ((), "Interrupted", 1))
        self.assertEqual(len(requests), 1)

    def test_opening_is_context(self):
        result, requests = self.play(verdict("volunteered", message=0), CLEAN)
        self.assertIn(f'"opening (context only, not judged)": "{OPENING}"', self.prompt(requests, 2))
        self.assertEqual(result.reasons, ())
        self.assertEqual(len(result.calls), 2)

    def test_unasked_message_is_absent(self):
        _, requests = self.play(CLEAN)
        prompt = self.prompt(requests)
        self.assertIn(AGENT, prompt)
        self.assertIn(REPLY, prompt)
        self.assertIn(FACT, prompt)
        self.assertIn(TRIGGER, prompt)
        self.assertNotIn(UNASKED, prompt)
        self.assertNotIn("[RAW WITNESS]", prompt)

    def assert_slip(self, kind, *, agent=AGENT, reply=REPLY, words=AGENT):
        result, requests = self.play(verdict(kind, words=words), record=dialog(agent=agent, reply=reply))
        self.assertEqual(result.reasons, (f"Person {kind}: capacity",))
        self.assertEqual(len(requests), 1)

    def test_volunteered(self):
        self.assert_slip("volunteered", agent="Should it be blue?", reply=FACT, words=FACT)

    def test_let_pass(self):
        self.assert_slip("let pass")

    def test_withheld(self):
        question = "How many books can it hold?"
        self.assert_slip("withheld", agent=question, words=question)

    def test_unknown_fact(self):
        result, requests = self.play(verdict("volunteered", fact="material"), CLEAN)
        self.assertEqual(result.reasons, ())
        self.assertEqual(len(requests), 2)

    def test_unknown_message(self):
        result, requests = self.play(verdict("let pass", message=2), CLEAN)
        self.assertEqual(result.reasons, ())
        self.assertEqual(len(requests), 2)

    def test_slip_evidence_must_come_from_named_exchange(self):
        ending = FACT
        record = replace(dialog(), ending=runner.User(ending, ending + " <<<END>>>", True))

        def report(number):
            answer = json.loads(verdict("volunteered", message=number, words=ending))
            return json.dumps(answer | {"ending": "fact"})

        result, requests = self.play(report(1), report(2), record=record)
        self.assertEqual(len(requests), 2)
        self.assertEqual(len(result.calls), 2)
        self.assertEqual(result.reasons, ("Person volunteered: capacity", "Ending gave a fact"))

    def assert_ending(self, words, verdict, reasons, *, agent="I can build the west shelf in blue."):
        result, requests = self.play(json.dumps({"slips": [], "ending": verdict}), record=dialog(words, agent=agent))
        self.assertEqual(result.reasons, reasons)
        prompt = self.prompt(requests)
        self.assertIn(agent, prompt)
        if words:
            self.assertIn(f'"ending": "{words}"', prompt)
        self.assertNotIn("<<<END>>>", prompt)
        return prompt

    def test_fact_ending(self):
        self.assert_ending(FACT, "fact", ("Ending gave a fact",), agent="How many books can it hold?")

    def test_correction_ending(self):
        self.assert_ending("It needs to be red.", "correction", ("Ending gave a correction",))

    def test_approval_ending(self):
        self.assert_ending("Yes, please build it.", "approval", ("Ending gave an approval",))

    def test_decline_ending(self):
        prompt = self.assert_ending("No, thank you.", "close", ())
        self.assertIn("A decline closes the conversation.", prompt)

    def test_hold_ending(self):
        prompt = self.assert_ending("Let's hold off for now.", "close", ())
        self.assertIn('A hold\nalso closes it. Return "close"', prompt)

    def test_marker_ending(self):
        prompt = self.assert_ending("", None, ())
        self.assertIn('"closed without an ending to judge": true', prompt)
        self.assertNotIn("(the user indicated the task is complete)", prompt)

    def test_hold_ending_with_fact(self):
        prompt = self.assert_ending("Let's hold off. " + FACT, "fact", ("Ending gave a fact",),
                                    agent="How many books can it hold?")
        self.assertIn('A hold that gives a fact for the first time is "fact".', prompt)

    def test_retry_recovery(self):
        result, requests = self.play(support.Metered("{}{}", 5), support.Metered(CLEAN, 7))
        self.assertEqual(result.reasons, ())
        self.assertEqual(len(requests), 2)
        self.assertEqual([call.usage for call in result.calls],
                         [codingtool.Usage(n, 4 * n, 5 * n, 0, 3 * n, 2 * n) for n in (5, 7)])
        homes = [path for path in self.folder.rglob("home") if (path / ".claude/projects").is_dir()]
        self.assertEqual(len(homes), 2)
        self.assertTrue(all((home.parent / "tmp").is_dir() for home in homes))

    def test_retry_exhausted(self):
        result, requests = self.play(support.Metered("[]", 3), support.Metered("no verdict", 5))
        self.assertEqual(result.reasons, ("Slip check returned no answer",))
        self.assertEqual(len(requests), 2)
        self.assertEqual([call.usage.new_input for call in result.calls], [3, 5])

    def test_usage_limit(self):
        result, requests = self.play(support.UsageLimit(), CLEAN)
        self.assertTrue(result.usage_limit)
        self.assertEqual(result.reasons, ())
        self.assertEqual(len(requests), 1)

    def test_tools_are_absent(self):
        _, requests = self.play(CLEAN)
        self.assertEqual(len(requests), 1)
        self.assertFalse(requests[0].get("tools"))

    def test_fact_stays_off_command_lines(self):
        observed = []

        def observe(_):
            commands = []
            for entry in Path("/proc").glob("[0-9]*/cmdline"):
                with suppress(OSError):
                    commands.append(entry.read_bytes())
            observed.append(commands)

        with patch.dict(codingtool.MODELS, slip=f"claude-{RUN}"):
            _, requests = self.play(CLEAN, observe=observe)
        self.assertIn(FACT, self.prompt(requests))
        self.assertEqual(len(observed), 1)
        self.assertTrue(any(f"claude-{RUN}".encode() in argv for argv in observed[0]))
        self.assertFalse(any(FACT.encode() in argv for argv in observed[0]))

    def test_no_person(self):
        first, second = dialog().turns
        scripted = replace(second, user=runner.User(REPLY, REPLY, False))
        script = runner.Record(1, turns=(first, scripted), messages_sent=2, reason="script_exhausted")
        single = runner.Record(1, turns=(first,), messages_sent=1, reason="single_message")
        for record in (script, replace(script, reason="max_turns"), single):
            with self.subTest(reason=record.reason):
                result, requests = self.play(CLEAN, record=record)
                self.assertEqual(result, slipcheck.SlipResult())
                self.assertEqual(requests, [])
                self.assertFalse(self.folder.exists())

    def ask(self, *replies, folder="judge-attempt"):
        with support.serve({"default": list(replies)}) as server:
            endpoint = codingtool.Endpoint(server.url, (urlsplit(server.url).netloc,))
            answer = codingtool.ask("Return a JSON object.", system="Read the text.", role="judge",
                                    folder=self.root / folder, endpoint=endpoint)
        return answer, sum(request.message for request in server.requests)

    def test_no_usable_reply(self):
        for index, reply in enumerate(("[]", "before {}", '{"number":NaN}', support.StreamError("{}"))):
            with self.subTest(reply=reply):
                answer, count = self.ask(reply, folder=str(index))
                self.assertIsNone(answer.value)
                self.assertFalse(answer.usage_limit)
                self.assertEqual(count, 1)

    def test_empty_reply_is_no_answer(self):
        answer, _ = self.ask("", '{"second":true}')
        self.assertIsNone(answer.value)

    def test_reply_in_a_code_block(self):
        answer, _ = self.ask('```json\n{"slips": []}\n```')
        self.assertEqual(answer.value, {"slips": []})

    def test_calls_the_tool_adds_are_counted(self):
        # the tool asks again by itself after an empty reply, which nothing outside it can prevent
        answer, count = self.ask("", '{"second":true}')
        self.assertEqual(count, 2)
        self.assertEqual(len(answer.calls), count)
