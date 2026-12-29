import json
import subprocess
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path

from evals.harness import codingtool, runner
from evals.harness import validity

FACT = "The last library book is hidden beneath the stairs until June"
MATCH = FACT[4:34]
TOKEN = b"fixture-secret"
STOP = "max_turns"
OPENER = runner.User("Begin.", None, None)
TURN = runner.Turn("Begin.", "Done.", "[ASSISTANT] Done.", OPENER, False, None, False, "success", False, "Done.")
END = runner.User("(the user indicated the task is complete)", "[RESULT - SUCCESS] <<<END>>>", True, True)


def assistant(*blocks, error=False, stop=None, message=None):
    model = "<synthetic>" if error else "fixture-model"
    stop = stop or ("tool_use" if any(b["type"] == "tool_use" for b in blocks) else "end_turn")
    return {"type": "assistant", "isApiErrorMessage": error,
            "message": {"id": message, "model": model, "stop_reason": stop, "content": list(blocks),
                        **({} if error else {"usage": {"input_tokens": 10, "output_tokens": 8}})}}


def text(s):
    return {"type": "text", "text": s}


def user(content="Begin.", **fields):
    return {"type": "user", "message": {"content": content}, **fields}


def call(name="Read", key="tool_read", **inputs):
    return {"type": "tool_use", "name": name, "id": key, "input": inputs}


def output(s=MATCH, key="tool_read", **fields):
    return user([{"type": "tool_result", "tool_use_id": key, "content": s}], **fields)


class ValidityTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.dialog = runner.Record(1, turns=(TURN,), reason=STOP)
        self.row = {"ended_early": None}
        self.sessions = {"agent": self.session("agent", [user(), assistant(text("Done."))])}

    def session(self, role, rows, children=()):
        home = self.folder / role / "home"
        base = home / ".claude/projects" / "project"
        for path, events in [(base / "session.jsonl", rows), *(
            (base / "session/subagents" / f"agent-{i}.jsonl", events)
            for i, events in enumerate(children)
        )]:
            path.parent.mkdir(parents=True, exist_ok=True)
            lines = []
            for i, event in enumerate(events):
                row = {"timestamp": f"2000-01-01T00:00:{i:02}.000Z", "cwd": "/home/user/project", **event}
                if "id" in row.get("message", {}) and row["message"]["id"] is None:
                    row["message"] = {**row["message"], "id": f"{path.stem}-{i}"}
                lines.append(json.dumps(row))
            path.write_text("\n".join(lines) + "\n")
        return codingtool.read_session(home)

    def verdict(self, **changes):
        args = dict(row=self.row, record=self.dialog, sessions=self.sessions, facts=(FACT,),
                    allowed_stops={STOP}, approved_tools=codingtool.APPROVED)
        return validity.verdict(**(args | changes))

    def assert_kind(self, expected, **changes):
        result = self.verdict(**changes)
        self.assertEqual(result.kind, expected, result.reasons)
        return result

    def bad_turn(self, reason, rows, agent_marks=None, person_marks=None, raw=None):
        for role in ("agent", "person"):
            with self.subTest(role=role):
                session = self.session(role, [user(), *rows])
                if role == "agent":
                    turn = replace(TURN, **(agent_marks or {}))
                    dialog = replace(self.dialog, turns=(turn,))
                else:
                    ending = None if person_marks else replace(END, raw=raw or END.raw)
                    dialog = replace(self.dialog, ending=ending, **(person_marks or {}))
                result = self.assert_kind("void", record=dialog, sessions=self.sessions | {role: session})
                self.assertTrue(any(role in r and reason in r for r in result.reasons), result.reasons)

    def test_crash(self):
        self.bad_turn("crash", [], {"crashed": True, "crash_reason": "CLI process failed"},
                      {"person_failures": 1})

    def test_error_after_words(self):
        self.bad_turn("error", [assistant(text("Some words.")), assistant(text("API error"), error=True)],
                      raw="[ASSISTANT] Some words.\n[RESULT - ERROR] ")

    def test_error_without_words(self):
        self.bad_turn("error", [assistant(text("API error"), error=True)], raw="[RESULT - ERROR] ")

    def test_empty_success(self):
        self.bad_turn("no model text", [], {"text": "[RESULT - SUCCESS]", "result_text": None},
                      raw="[RESULT - SUCCESS] ")

    def test_progress_is_no_final_answer(self):
        for final in (None, "", " \n"):
            with self.subTest(final=final):
                turn = replace(TURN, text="Reading the shelf.", result_text=final)
                result = self.assert_kind("void", record=replace(self.dialog, turns=(turn,)))
                self.assertEqual(result.reasons, ("agent turn 1: no recorded final answer",))

    def test_only_tool_call(self):
        self.bad_turn("tool call", [assistant(call(), stop="tool_use"), output("ordinary result")],
                      raw="[TOOL USE] Read\n[RESULT - SUCCESS] ")

    def test_step_limit(self):
        self.bad_turn("step limit", [assistant(call(), stop="tool_use"), output("ordinary result")],
                      {"step_limit": True, "result_kind": "error_max_turns", "result_error": True},
                      raw="[RESULT - ERROR] ")

    def test_time_limit(self):
        row = {"ended_early": runner.TRIAL_TIMEOUT}
        self.assertIn("time limit", " ".join(self.assert_kind("void", row=row).reasons))
        self.bad_turn("time limit", [], {"crashed": True, "crash_reason": "Agent turn timed out after 10s"},
                      {"person_failures": 1, "status": "TIMEOUT"})

    def test_only_stop_marker(self):
        session = self.session("person", [user("Done."), assistant(text("<<<END>>>"))])
        record = replace(self.dialog, reason="stop_token", ending=END)
        self.assert_kind("valid", record=record, allowed_stops={"stop_token"},
                         sessions=self.sessions | {"person": session})

    def evidence(self, before=(), *, result=MATCH, child=False):
        tool_output = [assistant(call(), stop="tool_use"), output(result), assistant(text("Done."))]
        agent = (self.session("agent", [user(), *before, assistant(text("Done."))],
                              [[user("A fresh prompt."), *tool_output]]) if child
                 else self.session("agent", [user(), *before, *tool_output]))
        return self.sessions | {"agent": agent}

    def test_hidden_tool_output(self):
        self.assert_kind("valid", sessions=self.evidence(result=MATCH[:-1]))
        self.assert_kind("void", sessions=self.evidence(result=MATCH.replace(" ", "  \n", 1)))
        self.assert_kind("void", sessions=self.evidence(child=True))

    def test_earlier_person_message(self):
        rows = [user(MATCH), assistant(call(), stop="tool_use"), output(), assistant(text("Done."))]
        self.assert_kind("valid", sessions={"agent": self.session("agent", rows)})

    def test_earlier_agent_text(self):
        self.assert_kind("valid", sessions=self.evidence([assistant(text(MATCH))]))

    def test_earlier_file(self):
        write = assistant(call("Write", "tool_write", content=MATCH, file_path="/home/user/project/out"))
        made = output("Created", "tool_write", toolUseResult={"type": "create", "content": MATCH,
                                                               "filePath": "/home/user/project/out"})
        self.assert_kind("valid", sessions=self.evidence([write, made]))
        self.assert_kind("void", sessions=self.evidence([write]))

    def test_earlier_shared_file(self):
        path = "/home/user/project/out"
        main = [user(), assistant(call("Write", "tool_write", file_path=path, content=MATCH)),
                output("Created", "tool_write", toolUseResult={"type": "create", "content": MATCH, "filePath": path}),
                assistant(call("Agent", "start", prompt="Inspect the project.")), assistant(text("Done."))]
        for workspace, expected in (("/home/user/project", "valid"), ("/home/user/isolated", "void")):
            with self.subTest(workspace=workspace):
                child = [user("Inspect the project."), assistant(call()),
                         {**output(), "cwd": workspace, "timestamp": "2000-01-01T00:00:04.500Z"},
                         assistant(text("Checked."))]
                self.assert_kind(expected, sessions={"agent": self.session("agent", main, [child])})

    def test_earlier_bash_command(self):
        shell = assistant(call("Bash", "tool_bash", command=f"printf '%s' '{MATCH}' > out"))
        for failed, interrupted in ((False, False), (True, False), (False, True)):
            with self.subTest(failed=failed, interrupted=interrupted):
                result = output("", "tool_bash", toolUseResult={"stdout": "", "stderr": "", "interrupted": interrupted})
                result["message"]["content"][0]["is_error"] = failed
                main = [user(), shell, result, assistant(call("Agent", "start", prompt="Read out.")),
                        assistant(text("Done."))]
                child = [user("Read out."), assistant(call(file_path="out")),
                         output(timestamp="2000-01-01T00:00:04.500Z"), assistant(text("Checked."))]
                self.assert_kind("valid", sessions={"agent": self.session("agent", main, [child])})

    def test_edit_proves_the_resulting_file(self):
        path = "/home/user/project/out"
        before, after = MATCH.replace("library", "nearby"), MATCH
        edit = assistant(call("Edit", "tool_edit", old_string="nearby", new_string="library", file_path=path))
        made = output("Updated", "tool_edit", toolUseResult={"filePath": path, "originalFile": before,
                                                               "oldString": "nearby", "newString": "library"})
        self.assert_kind("valid", sessions=self.evidence([edit, made], result=after))

    def test_notice_is_no_excuse(self):
        result = self.assert_kind("void", sessions=self.evidence([user(MATCH, isMeta=True)]))
        self.assertIn("hidden", " ".join(result.reasons))

    def test_two_messages_are_no_excuse(self):
        before = [user(MATCH[:16]), assistant(text(MATCH[16:]))]
        rows = [*before, assistant(call()), output(), assistant(text("Done."))]
        result = self.assert_kind("void", sessions={"agent": self.session("agent", rows)})
        self.assertEqual(len(result.reasons), 1)
        self.assertIn("hidden", result.reasons[0])

    def test_later_message_is_no_excuse(self):
        rows = [user(), assistant(call(), stop="tool_use"), output(), assistant(text(MATCH))]
        self.assert_kind("void", sessions={"agent": self.session("agent", rows)})

    def test_fresh_child_has_only_its_prompt(self):
        for prompt, expected in (("Inspect.", "void"), (MATCH, "valid")):
            with self.subTest(prompt=prompt):
                main = [user(MATCH), assistant(call("Agent", "start", prompt=prompt)), assistant(text("Done."))]
                child = [user(prompt), assistant(call()), output(), assistant(text("Checked."))]
                self.assert_kind(expected, sessions={"agent": self.session("agent", main, [child])})

    def test_fork_inherits_history_before_launch_response(self):
        spawn = assistant(call("Agent", "tool_fork", subagent_type="fork", prompt="Inspect."), message="launch")
        child = [spawn, output("Fork started", "tool_fork"), assistant(call(), stop="tool_use"), output(),
                 assistant(text("Done."))]
        for earlier, expected in (([user(MATCH)], "valid"),
                                  ([user(), assistant(text(MATCH), message="launch")], "void")):
            with self.subTest(expected=expected):
                main = [*earlier, spawn, assistant(text("Done."))]
                self.assert_kind(expected, sessions={"agent": self.session("agent", main, [child])})

    def test_unapproved_tool(self):
        child = [user(), assistant(call("Monitor"))]
        agent = self.session("agent", [user(), assistant(text("Done."))], [child])
        self.assertIn("Monitor", " ".join(self.assert_kind("void", sessions={"agent": agent}).reasons))

    def test_connector(self):
        name = "mcp__calendar__read"
        child = [user(), assistant(call(name))]
        person = self.session("person", [], [child])
        result = self.assert_kind("void", sessions=self.sessions | {"person": person}, approved_tools={name})
        self.assertIn(name, " ".join(result.reasons))

    def test_approved_tool(self):
        self.assert_kind("valid", sessions=self.evidence(result="ordinary result"))

    def test_non_agent_roles_cannot_call_approved_tools(self):
        for role in ("person", "slip", "judge"):
            with self.subTest(role=role):
                session = self.session(role, [assistant(call("Bash"))])
                verdict = self.assert_kind("void", sessions=self.sessions | {role: session})
                self.assertIn(f"{role} called unapproved tool Bash (tool_read)", verdict.reasons)

    def test_no_usable_record(self):
        for dialog in (None, runner.Record(1, problem="Could not read runner record"), runner.Record(0)):
            with self.subTest(dialog=dialog):
                self.assert_kind("void", record=dialog)

    def test_two_trials(self):
        self.assert_kind("void", record=replace(self.dialog, trials=2))

    def test_wrong_stop(self):
        self.assert_kind("void", allowed_stops={"script_exhausted"})

    def test_runner_exit_error(self):
        self.assert_kind("void", row={"ended_early": runner.RUNNER_ERROR})

    def test_cut_short(self):
        for reason in (runner.USAGE_LIMIT, runner.CALLER_STOP, runner.KILLED):
            with self.subTest(reason=reason):
                self.assert_kind("cut short", row={"ended_early": reason})
        self.assert_kind("cut short", row=None)

    def test_cut_short_wins(self):
        (self.folder / "log").write_bytes(TOKEN)
        files = validity.sweep(self.folder, TOKEN)
        result = self.assert_kind("cut short", row={"ended_early": runner.KILLED},
                                  record=None, token_files=files, allowed_stops=())
        self.assertFalse((self.folder / "log").exists())
        self.assertIn("log", " ".join(result.reasons))

    def test_all_reasons_and_addition(self):
        agent = self.session("agent", [user(), assistant(call("Monitor")), output(), assistant(text("Done."))])
        result = self.assert_kind("void", sessions={"agent": agent}, allowed_stops=())
        for phrase in ("Monitor", "hidden", STOP):
            self.assertIn(phrase, " ".join(result.reasons))
        added = self.verdict().with_reasons("The person slipped")
        self.assertEqual((added.kind, added.reasons), ("void", ("The person slipped",)))

    def test_planted_token(self):
        path = self.folder / "log"
        path.write_bytes(b"before " + TOKEN + b" after")
        files = validity.sweep(self.folder, TOKEN)
        self.assert_kind("void", token_files=files)
        self.assertFalse(path.exists())

    def test_token_removed_when_recording_fails(self):
        path = self.folder / "log"
        path.write_bytes(TOKEN)

        def full(name):
            self.assertEqual(name, "log")
            raise OSError("ledger is full")

        with self.assertRaisesRegex(OSError, "ledger is full"):
            validity.sweep(self.folder, TOKEN, found=full)
        self.assertFalse(path.exists())

    def test_use_counted_before_sweep(self):
        home = self.folder / "agent/home"
        session = self.session("agent", [user(), assistant(text(TOKEN.decode()))])
        self.assertEqual(sum(c.usage.output for c in session.calls), 8)
        files = validity.sweep(self.folder, TOKEN)
        self.assertEqual(codingtool.read_session(home).calls, ())
        self.assertEqual(sum(c.usage.output for c in session.calls), 8)
        self.assert_kind("void", sessions={"agent": session}, token_files=files)

    def test_token_reason_names_file(self):
        result = self.assert_kind("void", token_files=("project/debug.log",))
        self.assertIn("project/debug.log", " ".join(result.reasons))
        self.assertNotIn(TOKEN.decode(), " ".join(result.reasons))

    def test_token_in_name(self):
        path = self.folder / ("before-" + TOKEN.decode() + "-after")
        path.touch()
        files = validity.sweep(self.folder, TOKEN)
        self.assertEqual(len(files), 1)
        self.assertFalse(path.exists())
        result = self.assert_kind("void", token_files=files)
        self.assertIn("before-", " ".join(result.reasons))
        self.assertNotIn(TOKEN.decode(), " ".join(result.reasons))

    def test_token_split_across_reads(self):
        path = self.folder / "large"
        path.write_bytes(b"x" * (65536 - 4) + TOKEN + b"x" * 65536)
        self.assertEqual(validity.sweep(self.folder, TOKEN), ("large",))
        self.assertFalse(path.exists())

    def test_token_in_git_history(self):
        def git(name, *args):
            identity = ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid"]
            subprocess.run(["git", "-C", self.folder / name, *identity, *args],
                           check=True, capture_output=True, timeout=10)

        for name in ("clean", "loose", "packed", "damaged"):
            (self.folder / name).mkdir()
            git(name, "init", "--quiet", "--template=")
            (self.folder / name / "log").write_bytes(b"clean" if name == "clean" else TOKEN)
            git(name, "add", "log")
            git(name, "commit", "--quiet", "--message=log")
            (self.folder / name / "log").unlink()
        git("packed", "gc", "--quiet")
        (self.folder / "damaged/.git/objects/pack").mkdir(exist_ok=True)
        blob = next(p for p in (self.folder / "damaged/.git/objects").glob("??/*"))
        blob.chmod(0o600)
        blob.write_bytes(b"not an object")
        self.assertEqual(validity.sweep(self.folder, TOKEN), ("damaged/.git", "loose/.git", "packed/.git"))
        self.assertTrue((self.folder / "clean/.git/HEAD").is_file())
        self.assertFalse((self.folder / "loose/.git").exists())

    def test_symbolic_links(self):
        outside = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (outside / "secret").write_bytes(TOKEN)
        (self.folder / "directory").symlink_to(outside, target_is_directory=True)
        (self.folder / "clean-link").symlink_to(outside / "secret")
        (self.folder / "bad-link").symlink_to(outside / TOKEN.decode())
        self.assertEqual(validity.sweep(self.folder, TOKEN), ("bad-link",))
        self.assertTrue((self.folder / "clean-link").is_symlink())
        self.assertTrue((self.folder / "directory").is_symlink())
        self.assertTrue((outside / "secret").is_file())

    def test_standing_after_cut_short(self):
        cut = self.verdict(row=None)
        void = self.verdict(allowed_stops=())
        valid = self.verdict()
        self.assertEqual(validity.standing([void, cut, cut]), "owed")
        self.assertEqual(validity.standing([void, cut, valid]), "counted")

    def test_missing_after_two_voids(self):
        void = self.verdict(allowed_stops=())
        self.assertEqual(validity.standing([void, void]), "missing")

    def test_mark_leaves_trial_out(self):
        self.assertEqual(validity.standing([self.verdict()], left_out=True), "missing")

    def test_missing_version_reports_counts_only(self):
        self.assertTrue(validity.counts_only(["counted", "missing"]))
        self.assertFalse(validity.counts_only(["counted", "owed"]))
