import json
import os
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

import support
from evals.harness import codingtool, toolset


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


class SessionTests(unittest.TestCase):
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
            self.assertEqual([(c.id, c.reasoning, c.usage.cache_write_other) for c in session.calls],
                             [("msg_1", "high", 6)])
            with record.open("a") as stream:
                stream.write('"assistant","isApiErrorMessage":true,"error":"rate_limit"}\n')
            self.assertTrue(codingtool.read_session(home).usage_limit)
