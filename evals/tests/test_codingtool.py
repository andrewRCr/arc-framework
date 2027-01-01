import json
import os
import tempfile
import unittest
from contextlib import contextmanager
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import support
from evals.harness import codingtool, refusal, sandbox, toolset


class PolicyTests(unittest.TestCase):
    def test_default_hosts_and_approvals(self):
        with self.subTest("model hosts"):
            self.assertEqual(list(codingtool.DEFAULT_ENDPOINT.hosts),
                             ["api.anthropic.com:443", "platform.claude.com:443"])
        with self.subTest("approved tools"):
            self.assertCountEqual(codingtool.APPROVED,
                                  ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "Skill", "Agent"])


class ToolGroupsTests(unittest.TestCase):
    def setUp(self):
        self.tools = support.installed_toolset()
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=folder, ARC_EVALS_TOKEN_FILE=""))
        self.enterContext(patch.object(toolset, "check", return_value=self.tools))

    def test_current_lock(self):
        self.assertEqual(codingtool.unplaced_tools(), set())
        groups = (codingtool.APPROVED, codingtool.REMOVED, codingtool.RUNNER_REMOVED, codingtool.UNAPPROVED)
        self.assertEqual(len(set().union(*groups)), sum(map(len, groups)))

    def test_new_tool_holds_batch(self):
        self.assertEqual(codingtool.unplaced_tools(), set())
        changed = replace(self.tools, lock_digest="0" * 64)
        with patch.object(toolset, "check", return_value=changed):
            with patch.object(codingtool, "UNAPPROVED", codingtool.UNAPPROVED - {"Monitor"}):
                self.assertEqual(codingtool.unplaced_tools(), {"Monitor"})
        # after placement, the cached inventory is enough to check the same lock
        with patch.object(toolset, "check", return_value=replace(changed, program=Path("/missing-tool"))):
            self.assertEqual(codingtool.unplaced_tools(), set())

    def test_damaged_inventory_is_made_again(self):
        cache = Path(os.environ["ARC_EVALS_HOME"]) / f"tools/offered-{self.tools.lock_digest}.json"
        cache.parent.mkdir()
        for damage in ("[]", '["Bash"'):
            with self.subTest(damage=damage):
                cache.write_text(damage)
                try:
                    self.assertEqual(codingtool.unplaced_tools(), set())
                except refusal.Refusal as error:
                    self.fail(str(error))
                self.assertIn("Bash", json.loads(cache.read_text()))


class SessionTests(unittest.TestCase):
    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.record = self.home / ".claude/projects/shelf/session.jsonl"
        self.record.parent.mkdir(parents=True)

    def assistant(self, key, *, content=None, **fields):
        return {"type": "assistant", "requestRef": "request", "message": {
            "id": key, "model": "fixture-model", "content": content or [{"type": "text", "text": "Done."}], **fields,
        }}

    def test_damaged_line_keeps_later_events(self):
        tool = {"type": "tool_use", "id": "tool_read", "name": "Read", "input": {"file_path": "shelf.txt"}}
        before = json.dumps(self.assistant("first", usage={"input_tokens": 7}))
        after = json.dumps(self.assistant("later", content=[tool], usage={"input_tokens": 93}))
        limit = '{"type":"assistant","isApiErrorMessage":true,"error":"rate_limit"}'
        for broken in ('{"isApiErrorMessage":', 'null', '{"isApiErrorMessage":true,"message":"bad"}',
                       '{"message":null}', '{"message":{"content":[null]}}',
                       '{"message":{"content":[{"type":"tool_use","name":"Read"}]}}'):
            with self.subTest(broken=broken):
                self.record.write_text("\n".join([before, broken, after, limit, ""]))
                self.assertTrue(codingtool.usage_limited(self.home))
                session = codingtool.read_session(self.home)
                self.assertTrue(session.unreadable)
                self.assertTrue(session.usage_limit)
                self.assertEqual([call.usage.new_input for call in session.calls], [7, 93])
                self.assertEqual([call.name for call in session.tools], ["Read"])

    def test_line_that_no_reader_can_use_keeps_the_other_use(self):
        before = json.dumps(self.assistant("first", usage={"input_tokens": 7}))
        after = json.dumps(self.assistant("later", usage={"input_tokens": 93}))
        limit = '{"type":"assistant","isApiErrorMessage":true,"error":"rate_limit"}'
        call = dict(type="tool_use", id="call", name="Bash")
        for broken in (dict(type="api-request"), dict(type="api-request", id=[]), dict(type="user", timestamp=5),
                       dict(type="system", message=dict(content=[dict(type=[])])),
                       self.assistant("odd", content="Done."), self.assistant([]),
                       self.assistant("odd", usage=dict(input_tokens="7")), self.assistant("odd") | dict(effort=5),
                       self.assistant("odd", content=[call | dict(input=["ls"])]),
                       self.assistant("odd", content=[dict(type="text", text=5)])):
            with self.subTest(broken=broken):
                self.record.write_text("\n".join([before, json.dumps(broken), after, limit, ""]))
                try:
                    session = codingtool.read_session(self.home)
                except (AttributeError, KeyError, TypeError) as error:
                    self.fail(f"One line must not hide what the others say: {error!r}")
                self.assertTrue(session.unreadable)
                self.assertTrue(session.usage_limit)
                self.assertEqual([c.usage.new_input for c in session.calls if c.id in ("first", "later")], [7, 93])

    def test_blank_line_is_no_damage(self):
        self.record.write_text("\n" + json.dumps(self.assistant("first")) + "\n\n")
        self.assertFalse(codingtool.read_session(self.home).unreadable)

    def test_usage_limit_without_a_message(self):
        self.record.write_text('{"type":"assistant","isApiErrorMessage":true,"apiErrorStatus":429,"message":null}\n')
        self.assertTrue(codingtool.usage_limited(self.home))
        session = codingtool.read_session(self.home)
        self.assertEqual((session.usage_limit, session.unreadable), (True, False))

    def test_unmetered_answer_keeps_model_and_reasoning(self):
        request = {"type": "api-request", "id": "request", "params": {"output_config": {"effort": "high"}}}
        rows = [request, self.assistant("first"), self.assistant("second", usage={"input_tokens": 3}),
                self.assistant("second")]
        self.record.write_text("".join(json.dumps(row) + "\n" for row in rows))
        self.assertEqual(codingtool.read_session(self.home).calls, (
            codingtool.ModelCall("first", "fixture-model", codingtool.Usage(), "high"),
            codingtool.ModelCall("second", "fixture-model", codingtool.Usage(new_input=3), "high"),
        ))

    def test_growing_line_and_usage_limit(self):
        with tempfile.TemporaryDirectory() as folder:
            home = Path(folder)
            record = home / ".claude/projects/shelf/session.jsonl"
            record.parent.mkdir(parents=True)
            self.assertEqual(codingtool.read_session(home), codingtool.Session((), (), False))
            # request and assistant rows follow the format recorded by the pinned program
            rows = [
                {"type": "api-request", "id": "request", "params": {"output_config": {"effort": "high"}}},
                {"type": "assistant", "requestRef": "request", "message": {
                    "id": "msg_1", "model": "fixture-model", "content": [{"type": "text", "text": "usage limit"}],
                    "usage": {"input_tokens": 10, "output_tokens": 8, "cache_creation_input_tokens": 6},
                }},
            ]
            record.write_text("".join(json.dumps(row) + "\n" for row in rows) + '{"type":')
            try:
                session = codingtool.read_session(home)
            except ValueError as error:
                self.fail(f"A growing line must not invalidate earlier records: {error}")
            self.assertFalse(session.usage_limit)
            self.assertFalse(session.unreadable)
            self.assertEqual([(c.id, c.reasoning, c.usage.cache_write_other) for c in session.calls],
                             [("msg_1", "high", 6)])
            with record.open("a") as stream:
                stream.write('"assistant","isApiErrorMessage":true,"error":"rate_limit"}\n')
            self.assertTrue(codingtool.read_session(home).usage_limit)


class AskTests(unittest.TestCase):
    def test_unusable_result_keeps_usage(self):
        tools = support.installed_toolset()
        with tempfile.TemporaryDirectory() as directory, patch.object(toolset, "check", return_value=tools):
            # the one-turn JSON envelope and separate JSONL usage come from the coding tool
            for role, value, tool_call, expected in (
                ("judge", None, False, None), ("slip", {}, False, None),
                ("slip", "{}", True, None), ("judge", "{}", True, None), ("judge", "{}", False, {}),
            ):
                with self.subTest(role=role, value=value, tool_call=tool_call):
                    folder = Path(tempfile.mkdtemp(dir=directory))

                    @contextmanager
                    def response(*args, **kwargs):
                        record = folder / role / "home/.claude/projects/shelf/session.jsonl"
                        record.parent.mkdir(parents=True)
                        content = [{"type": "text", "text": "{}"}]
                        if tool_call:
                            content.append({"type": "tool_use", "id": "tool_read", "name": "Read", "input": {}})
                        record.write_text(json.dumps({"type": "assistant", "message": {
                            "id": "msg_1", "model": "fixture-model", "content": content, "usage": {"input_tokens": 7},
                        }}) + "\n")
                        envelope = dict(type="result", subtype="success", is_error=False, num_turns=1, result=value)
                        yield SimpleNamespace(returncode=0, communicate=lambda *a, **kw: (json.dumps(envelope), b""))

                    with patch.object(sandbox, "filtered", response):
                        answer = codingtool.ask("Return JSON", system="Read.", role=role, folder=folder,
                                                endpoint=codingtool.Endpoint("http://127.0.0.2:1", ("127.0.0.2:1",)))
                    self.assertEqual(answer.value, expected)
                    self.assertEqual([call.usage.new_input for call in answer.calls], [7])
