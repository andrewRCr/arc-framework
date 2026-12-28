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
