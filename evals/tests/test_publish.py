import csv
import io
import json
import os
import re
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest.mock import patch

from evals import publish
from evals.harness import workfolder
from evals.harness.refusal import Refusal

KINDS = ("new_input", "cache_write_5m", "cache_write_1h", "cache_write_other", "cache_read", "output")
MODELS = dict(agent="large", person="small", slip="small", judge="small")


STOPS = [dict(reply=reply, stage=stage, lines=lines, left_out=left_out) for reply, stage, lines, left_out in (
    ("bare", "design", 4, ""), ("bare", "code", 10, ""), ("a question", "code", 1, ""), ("", "", "", "no text"))]


PRICES = """date = 2026-01-02
[models.large]
cache_read = 0.5
output = 25
[models.small]
output = 10.0
"""


def unpadded(text):
    return re.sub(r" {2,}", " ", re.sub(r"-{3,}", "---", text))


def usage(**used):
    return dict.fromkeys(KINDS, 0) | used


def used(**roles):
    """name each role's tokens as the table's columns do"""
    return {f"{role}_{kind}": tokens for role, kinds in roles.items() for kind, tokens in kinds.items()}


def trial(repeat=1, checks=None, **changes):
    """give the table's row for a trial, with the cells that a figure can depend on"""
    row = dict(set="first", run="first:shelf/red", scenario="shelf", case="red", version="arc", repeat=repeat,
               agent_model="large", agent_level="medium", judge_model="small", coding_tool_version="2.1",
               runner_version="0.1", agent_tokens=100, tokens=105, seconds=61.2, stops=2, tool_calls=4, verdict="valid",
               checks=json.dumps({"score": 3} if checks is None else checks))
    tokens = used(**dict.fromkeys(MODELS, usage())) | used(agent=dict(cache_read=90, output=10), judge=dict(output=5))
    return dict.fromkeys(publish._COLUMNS["trials"], "") | tokens | row | changes


def run(name="first:shelf/red", **changes):
    row = dict(set=name.partition(":")[0], name=name, planned=3, ended=3, status="complete")
    return dict.fromkeys(publish._COLUMNS["runs"], "") | row | changes


class Fixture(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.result = self.root / "result"
        self.enterContext(patch.dict(os.environ, ARC_EVALS_HOME=str(self.root / "work")))

    def attempt(self, folder, number=1, *, checks=None, judged=(), left_out=None, verdict="valid", tokens=None,
                **changes):
        """keep one attempt in the files that the harness leaves"""
        tokens = {role: usage() for role in MODELS} | (tokens or {"agent": usage(cache_read=90, output=10)})
        row = dict(arc_commit="a" * 40, scenario_commit="c" * 40, runner_version="0.1", program_version="2.1",
                   models={role: [model] if any(tokens[role].values()) else [] for role, model in MODELS.items()},
                   agent_reasoning=["medium"], tokens=tokens, tool_calls=[{"name": "Read"}, {"name": "Bash"}],
                   seconds=61.234, stops=2, replies=1, verdict=verdict, reasons=[]) | changes
        path = folder / f"try-{number:04d}"
        path.mkdir(parents=True)
        (path / "attempt.json").write_text(json.dumps({k: v for k, v in row.items() if v is not Ellipsis}))
        path.with_suffix(".json").write_text(json.dumps(dict(calls={"agent": {"made-up": {}}}, use=tokens)))
        if verdict == "valid":
            score = dict(checks=checks if checks is not None else {"score": 3}, judged=dict(judged), left_out=left_out)
            (path / "score.json").write_text(json.dumps(score))

    def batch(self, name, *versions, rehearsal=False, **changes):
        """record a batch of one run, and return the folder of each of its trials"""
        run = dict(name=f"{name}:shelf/red", selector="shelf/red", scenario="shelf", case="red", readers={},
                   terms={"commit": "b" * 40, "models": MODELS, "scenario files": {}}, documents={},
                   status="complete", gate=None, kind=None,
                   started="2026-01-02T03:04:05+00:00", trials=versions) | changes
        root = self.root / "work/batches" / name
        root.mkdir(parents=True)
        (root / "batch.json").write_text(json.dumps(dict(rehearsal=rehearsal, runs={run["selector"]: run})))
        return [root / "trials" / run["selector"] / f"{index:04d}" for index in range(len(versions))]

    def rows(self, table):
        with (self.result / f"{table}.csv").open(newline="") as stream:
            return list(csv.DictReader(stream))

    def collect(self, *batches):
        publish.collect(self.result, batches)
        return self.rows("trials")


class CollectTests(Fixture):
    def test_a_trial_has_a_row(self):
        [folder] = self.batch("first", ("arc", 1))
        self.attempt(folder, tokens={"agent": usage(cache_read=90, output=10), "judge": usage(output=5)})
        [row] = self.collect("first")
        expected = dict(
            set="first", run="first:shelf/red", scenario="shelf", case="red", version="arc", repeat="1",
            arc_commit="a" * 40, scenario_commit="c" * 40, agent_model="large", agent_level="medium", person_model="",
            slip_model="", judge_model="small", other_model="", coding_tool_version="2.1", runner_version="0.1",
            agent_tokens="100", tokens="105", uncounted_tokens="0", seconds="61.2", stops="2", replies="1",
            tool_calls="2", checks='{"score": 3}', verdict="valid", void_because="", not_recorded="",
            **used(agent=dict(cache_read="90", output="10", new_input="0"), judge=dict(output="5")))
        self.assertEqual({key: row[key] for key in expected}, expected)
        self.assertEqual(sum(key.startswith(tuple(f"{role}_{kind}" for role in MODELS for kind in KINDS))
                             for key in row), 24)

    def test_a_run_has_a_row(self):
        [folder, _] = self.batch("first", ("arc", 1), ("plain", 1), status="dropped", reason="The key was wrong.",
                                 kind="comparison", gate="earlier:shelf-gate")
        self.attempt(folder)
        self.collect("first")
        [run] = self.rows("runs")
        self.assertEqual([run], [dict(
            set="first", name="first:shelf/red", scenario="shelf", case="red", kind="comparison", commit="b" * 40,
            planned="2", ended="1", started="2026-01-02T03:04:05+00:00", gate="earlier:shelf-gate", status="dropped",
            reason="The key was wrong.", counts_only=run["counts_only"], tokens="100")])
        self.assertTrue(run["counts_only"])

    def test_a_run_says_why_it_can_only_be_counted(self):
        rule = {"rule": "evals/scenarios/screen-rule.md"}
        other = {"readers": {"plain": ["reader", "SPEC.md"]}, "documents": rule}
        for name, changes, reason in (
                ("a", {}, ""), ("b", other, "its rule changed after it ran"),
                ("c", dict(status="dropped", reason="The key was wrong."), "the run was dropped"),
                *((kind, {"kind": kind}, f"a {kind} is published as counts")
                  for kind in ("screen", "gate", "comparison"))):
            with self.subTest(run=name):
                for folder in self.batch(name, ("arc", 1), **changes):
                    self.attempt(folder)
                self.collect(name)
                [said] = (run["counts_only"] for run in self.rows("runs") if run["set"] == name)
                self.assertEqual(said, reason)
                (self.result / "account.txt").write_text(f"{{count trials set={name}}}")
                publish.fill(self.result)
                (self.result / "account.txt").write_text(f"{{share trials stops=2 of set={name}}}")
                if reason:
                    with self.assertRaisesRegex(Refusal, rf"{name}:shelf/red can only be counted \({reason}\)"):
                        publish.fill(self.result)
                else:
                    publish.fill(self.result)

    def test_a_complete_run_that_lost_a_trial_is_refused(self):
        for name, damaged, text in (("first", "score.json", "{"), ("second", "attempt.json", "{"),
                                    ("third", "score.json", None), ("fourth", "attempt.json", None),
                                    ("fifth", "attempt.json", "[]")):
            kept, lost = self.batch(name, ("arc", 1), ("arc", 2))
            self.attempt(kept)
            self.attempt(lost)
            path = lost / "try-0001" / damaged
            path.write_text(text) if text else path.unlink()
            with self.subTest(damaged=damaged, text=text):
                with self.assertRaisesRegex(Refusal, rf"Cannot read {re.escape(str(path))}.*{name}:shelf/red"):
                    publish.collect(self.result, [name])
                self.assertFalse(self.result.exists())

    def test_what_the_judge_decided_stays_without_its_words(self):
        [folder] = self.batch("first", ("arc", 1))
        self.attempt(folder, judged={"blocker": {"credited": True, "quote": "It waits for you."},
                                     "answer.next": {"credited": False, "quote": None}})
        [row] = self.collect("first")
        self.assertEqual(json.loads(row["judged"]), {"blocker": True, "answer.next": False})
        (self.result / "account.txt").write_text(
            "{count trials judged.blocker=true}, {list trials judged.answer.next}")
        publish.fill(self.result)
        self.assertEqual((self.result / "README.md").read_text(), "1, no")

    def test_a_run_counts_the_tokens_of_every_attempt(self):
        [folder, unfinished] = self.batch("first", ("arc", 1), ("arc", 2), status="dropped", reason="The key was wrong.")
        self.attempt(folder, 1, verdict="void", tokens={"agent": usage(output=40)})
        self.attempt(folder, 2, tokens={"agent": usage(output=7), "judge": usage(output=2)})
        self.attempt(unfinished, 1, verdict="void", tokens={"agent": usage(output=300)})
        self.collect("first")
        self.assertEqual(self.rows("runs")[0]["tokens"], "349")

    def test_a_void_attempt_stands_apart(self):
        [folder] = self.batch("first", ("arc", 1))
        self.attempt(folder, 1, verdict="void", reasons=["Person volunteered: pages"], stops=7,
                     tokens={"agent": usage(output=40), "person": usage(output=2)})
        self.attempt(folder, 2)
        [row] = self.collect("first")
        self.assertEqual((row["tokens"], row["uncounted_tokens"], row["stops"]), ("100", "42", "2"))
        self.assertEqual((row["verdict"], row["void_because"]), ("valid", "Person volunteered: pages"))

    def test_a_missing_trial_has_no_usage_of_its_own(self):
        twice, left_out = self.batch("first", ("arc", 1), ("arc", 2))
        for number in (1, 2):
            self.attempt(twice, number, verdict="void", reasons=[f"Reason {number}"])
        self.attempt(left_out, left_out="The suite never failed")
        rows = self.collect("first")
        self.assertEqual([row["void_because"] for row in rows], ["Reason 1; Reason 2", "The suite never failed"])
        for row, spent in zip(rows, ("200", "100")):
            self.assertEqual((row["verdict"], row["uncounted_tokens"]), ("missing", spent))
            self.assertEqual({row[key] for key in ("tokens", "agent_cache_read", "seconds", "stops", "checks", "judged",
                                                   "writer")}, {""})
            self.assertEqual(row["not_recorded"], "")

    def test_two_sessions_make_one_trial(self):
        [folder] = self.batch("first", ("arc", 1), readers={"arc": ["reader", "PLAN.md"]})
        self.attempt(folder, checks={}, has_artifact=True)
        self.attempt(folder / "reader", checks={"score": 5}, arc_commit=None)
        [row] = self.collect("first")
        self.assertEqual([row[key] for key in ("tokens", "stops", "tool_calls", "checks", "uncounted_tokens")],
                         ["200", "4", "4", '{"score": 5}', "0"])
        self.assertEqual(row["arc_commit"], "a" * 40)

    def test_what_the_writer_used_stands_beside_the_total(self):
        both, plain, no_document = self.batch("first", ("arc", 1), ("plain", 1), ("arc", 2),
                                              readers={"arc": ["reader", "PLAN.md"]})
        written = dict(tokens={"agent": usage(output=200), "slip": usage(output=7)}, seconds=50.04, stops=4, replies=3)
        self.attempt(both, checks={}, has_artifact=True, **written)
        self.attempt(both / "reader", tokens={"agent": usage(output=12)}, stops=1, replies=0)
        self.attempt(no_document, has_artifact=False, **written)
        self.attempt(plain)
        rows = self.collect("first")
        writers = [json.loads(row["writer"] or "null") for row in rows]
        self.assertEqual([row["tokens"] for row in rows], ["219", "100", "207"])
        for writer in writers[::2]:
            used = dict(tokens=207, slip_output=7, seconds=50.0, stops=4, replies=3, tool_calls=2)
            self.assertEqual({key: writer[key] for key in used}, used)
        self.assertIsNone(writers[1])
        (self.result / "account.txt").write_text(
            "{sum trials writer.tokens version=arc} of {sum trials tokens version=arc}")
        publish.fill(self.result)
        self.assertEqual((self.result / "README.md").read_text(), "414 of 426")

    def test_a_field_the_attempt_lacks_is_named(self):
        old, plain = self.batch("first", ("arc", 1), ("plain", 1))
        self.attempt(old, stops=..., agent_reasoning=...)
        self.attempt(plain, arc_commit=None)
        rows = self.collect("first")
        self.assertEqual([row["not_recorded"] for row in rows], ["agent_level stops", ""])
        self.assertEqual((rows[0]["stops"], rows[1]["arc_commit"]), ("", ""))

    def test_no_table_holds_words(self):
        [folder] = self.batch("first", ("arc", 1))
        self.attempt(folder, checks={
            "faults": ["lost-entry", "docs/plan.md"], "other": ["It loses an entry.", "short"], "pass": True,
            "none": None, "loans": {"right": 2, "evidence": "Loans are kept."}, "word": ["Fine."],
            "stops": [{"phase": "first", "text": "May I go on?"}]})
        [row] = self.collect("first")
        self.assertEqual(json.loads(row["checks"]), {
            "faults": ["lost-entry", "docs/plan.md"], "other": 2, "pass": True, "none": None,
            "loans": {"right": 2, "evidence": 1}, "word": 1, "stops": [{"phase": "first", "text": 1}]})

    def test_a_model_that_was_not_named_is_noted(self):
        [folder] = self.batch("first", ("arc", 1))
        self.attempt(folder, models=dict(agent=["large", "tiny"], person=[], slip=[], judge=["large"]))
        [row] = self.collect("first")
        self.assertEqual((row["agent_model"], row["other_model"]), ("large tiny", "agent: tiny, judge: large"))

    def test_a_dropped_run_needs_no_ended_trial(self):
        self.batch("first", ("arc", 1), ("arc", 2), status="dropped", reason="The key was wrong.")
        self.assertEqual(self.collect("first"), [])
        [run] = self.rows("runs")
        self.assertEqual((run["kind"], run["planned"], run["ended"], run["status"]), ("run", "2", "0", "dropped"))

    def test_only_the_named_batches_change(self):
        for name in ("first", "second"):
            [folder] = self.batch(name, ("arc", 1))
            self.attempt(folder)
        self.collect("first", "second")
        table = self.result / "trials.csv"
        header, *lines = table.read_text().splitlines()
        by_hand = "by hand," + "," * (header.count(",") - 1) + ",7"
        table.write_text("\n".join([header + ",allocated_hours", by_hand, *(line + "," for line in lines)]) + "\n")
        saved = table.read_text()
        self.assertEqual([row["set"] for row in self.collect("first")], ["by hand", "first", "second"])
        self.assertEqual(table.read_text(), saved)
        self.assertEqual([row["set"] for row in self.rows("runs")], ["first", "second"])

    def test_a_rehearsal_is_refused(self):
        for name, rehearsal in (("first", False), ("practice", True)):
            [folder] = self.batch(name, ("arc", 1), rehearsal=rehearsal)
            self.attempt(folder)
        with self.assertRaisesRegex(Refusal, "practice is a rehearsal"):
            publish.collect(self.result, ["first", "practice"])
        self.assertFalse(self.result.exists())

    def test_an_unfinished_run_is_refused(self):
        self.batch("first", ("arc", 1), status="open")
        with self.assertRaisesRegex(Refusal, "first:shelf/red is neither complete nor dropped"):
            publish.collect(self.result, ["first"])
        self.assertFalse(self.result.exists())


class AccountTests(Fixture):
    def write(self, account, *, prices=None, **tables):
        """lay out a result from its account and the rows of its tables"""
        self.result.mkdir(exist_ok=True)
        (self.result / "account.txt").write_text(account)
        for name, rows in tables.items():
            with (self.result / f"{name}.csv").open("w", newline="") as stream:
                writer = csv.DictWriter(stream, dict.fromkeys(key for row in rows for key in row), restval="")
                writer.writeheader()
                writer.writerows(rows)
        if prices is not None:
            (self.result / "prices.toml").write_text(prices)

    def filled(self, account, **parts):
        self.write(account, **parts)
        publish.fill(self.result)
        return (self.result / "README.md").read_text()

    def refused(self, account, *patterns, **parts):
        self.write(account, **parts)
        (self.result / "README.md").unlink(missing_ok=True)
        with self.assertRaises(Refusal) as caught:
            publish.fill(self.result)
        for pattern in patterns:
            self.assertRegex(str(caught.exception), pattern)
        self.assertFalse((self.result / "README.md").exists())


class ProseTests(AccountTests):
    def test_prose_stays_as_written(self):
        account = """# A result

## 2. What was done

Two versions, `claude-large-5`, see [the table](trials-2.csv "each trial"), [the rule][rule] and <https://a.test/7>.

```sh
sleep 5
```

1. First, with ``a ` 6``
2. Second

   1) Nested
> 1. Quoted

[rule]: ../4/rule.md
"""
        self.assertEqual(self.filled(account), account)

    def test_tables_line_up_once_their_figures_are_filled(self):
        account = """| Kind | Stops |
| --- | --- |
| all \\| any | {count stops reply=bare left_out=} |

```text
| a | b |
| --- | --- |
| `long` | b |
```

| uneven |
| --- |
| a | b |
"""
        self.assertEqual(self.filled(account, stops=STOPS), """| Kind       | Stops |
| ---------- | ----- |
| all \\| any | 2     |

```text
| a | b |
| --- | --- |
| `long` | b |
```

| uneven |
| --- |
| a | b |
""")

    def test_a_number_that_is_no_figure_is_marked(self):
        self.assertEqual(self.filled("Run on {as-is 28 December 2026}, by the person's {as-is own 2}.\n"),
                         "Run on 28 December 2026, by the person's own 2.\n")

    def test_a_digit_in_the_prose_is_refused_with_its_line(self):
        for line, number in (("It took 12 trials.", "12"), ("[All 3](a.csv) passed.", "3"), ("## 12 trials", "12"),
                             ("[a](b.csv \"all 9\")", "9"), ("It passed in\n14. That is all.", "14"),
                             ("A stray ` and 8\n\nand another `.", "8"), ("| arc | 1,234.5 |", "1,234.5"),
                             ("```sh``` took 7.", "7"), ("A stray ``` and 4``.", "4"), ("Not \\`6\\`.", "6")):
            with self.subTest(line=line):
                where = 4 if "\n14" in line else 3
                self.refused(f"# A result\n\n{line}\n", rf"account.txt line {where}: no table gives {number}\b",
                             "as-is")

    def test_every_problem_is_named_at_once(self):
        self.refused("Of 5\n\nand 6\n", "line 1: no table gives 5", "line 3: no table gives 6")

    def test_an_unknown_figure_is_refused(self):
        for figure in ("{tally trials}", "{tally stops lines left_out=}", "{}", "{as-is}", "{share stops left_out=}",
                       "{count stops reply=\"bare}"):
            with self.subTest(figure=figure):
                self.refused(f"A result\n{figure}\n", "line 2: .*no such figure", stops=STOPS)
        for brace in ("{count stops", "count stops}"):
            with self.subTest(brace=brace):
                self.refused(f"A result\n{brace}\n", "line 2: a brace without its other half", stops=STOPS)

    def test_a_filter_has_one_of_three_forms(self):
        for word in ("bare", "=bare", "lines>few", "lines<3"):
            with self.subTest(word=word):
                self.refused(f"{{count stops {word}}}", "a filter is column=value", stops=STOPS)


class FigureTests(AccountTests):
    def test_a_count_and_a_share(self):
        for figure, printed in (
                ("{count stops left_out=@left_out}", "4"), ("{count stops reply=bare left_out=}", "2"),
                ("{count stops left_out=}", "3"), ("{count stops left_out!=}", "1"),
                ("{count stops reply!=bare left_out=}", "1"), ("{count stops reply='a question' left_out=}", "1"),
                ("{count stops lines>3 left_out=}", "2"), ("{count? stops reply=change left_out=}", "0"),
                ("{share stops reply=bare of left_out=}", "2 of 3 (67%)"),
                ("{share stops reply=bare\n  stage=code of left_out=}", "1 of 3 (33%)")):
            with self.subTest(figure=figure):
                self.assertEqual(self.filled(f"So {figure}.", stops=STOPS), f"So {printed}.")

    def test_the_sum_of_two_columns_can_be_asked(self):
        rounds = [dict(critical=critical, major=major) for critical, major in ((0, 2), (1, 0), (0, 0))]
        self.assertEqual(self.filled("{share rounds critical+major>0 of critical!=}", rounds=rounds), "2 of 3 (67%)")

    def test_two_columns_can_be_compared(self):
        read = [dict(label=label, second=second) for label, second in (("a", "a"), ("b", "a"), ("b", ""), ("a", "a"))]
        self.assertEqual(self.filled("{share read second=@label of second!=}", read=read), "2 of 3 (67%)")
        self.assertEqual(self.filled("{count read second!=@label second!=}", read=read), "1")
        self.refused("{count? read second=@first}", "read has no column first", read=read)

    def test_a_filter_that_matches_nothing_is_refused(self):
        for figure in ("{count stops reply=change left_out=}", "{share stops reply=change of left_out=}",
                       "{share stops reply=bare of stage=plan left_out=}"):
            with self.subTest(figure=figure):
                self.refused(f"A\n\n{figure}\n", rf"line 3: {re.escape(figure)}: no row", stops=STOPS)

    def test_a_figure_says_what_it_does_with_rows_that_were_left_out(self):
        for figure in ("{count stops}", "{count? stops reply=bare}", "{sum stops lines stage=code}",
                       "{share stops reply=bare of stage=code}", "{share stops left_out= reply=bare of stage=code}"):
            with self.subTest(figure=figure):
                self.refused(figure, "stops has rows that were left out.*left_out=.*left_out!=", stops=STOPS)

    def test_a_table_with_no_rows_counts_zero(self):
        self.write("{count? stops reply=bare}, {count? trials}.\n", trials=[])
        for name, columns in (("stops", "reply,left_out"), ("trials", ",".join(publish._COLUMNS["trials"]))):
            (self.result / f"{name}.csv").write_text(columns + "\n")
        publish.fill(self.result)
        self.assertEqual((self.result / "README.md").read_text(), "0, 0.\n")

    def test_an_unknown_table_or_column_is_refused(self):
        for figure, named in (("{count stop}", "no table stop.*stops"),
                              ("{count? stops answer=bare left_out=}", "column answer"),
                              ("{count? stops answer!=bare left_out=}", "column answer"),
                              ("{sum stops line left_out=}", "column line"),
                              ("{count? stops line>3 left_out=}", "column line")):
            with self.subTest(figure=figure):
                self.refused(f"A\n\n{figure}\n", rf"line 3: {re.escape(figure)}: .*{named}", stops=STOPS)

    def test_a_blank_is_not_a_zero(self):
        for figure in ("{count stops lines>3 left_out=@left_out}", "{sum stops lines left_out=@left_out}",
                       "{mean stops lines left_out=@left_out}", "{list stops lines left_out=@left_out}"):
            with self.subTest(figure=figure):
                self.refused(figure, "lines is empty in a row", stops=STOPS)

    def test_a_check_is_reached_inside_its_cell(self):
        trials = [trial(1, {"pass": True, "faults": ["lost", "late"], "otherwise": {"told.lent": 1}, "none": None}),
                  trial(2, {"pass": False, "faults": [], "otherwise": {"told.lent": 4}, "none": None})]
        for figure, printed in (
                ("{count trials checks.pass=true}", "1"), ("{count trials checks.faults=late}", "1"),
                ("{count trials checks.faults!=late}", "1"), ("{count trials checks.faults=}", "1"),
                ("{count trials checks.faults>0}", "1"), ("{sum trials checks.faults}", "2"),
                ("{list trials checks.pass}", "yes, no"), ("{sum trials checks.otherwise.told.lent}", "5"),
                ("{count trials checks.none=}", "2")):
            with self.subTest(figure=figure):
                self.assertEqual(self.filled(figure, trials=trials), printed)
        for figure in ("{count? trials checks.scoer=3}", "{list trials checks.scoer}",
                       "{count? trials checks.pass.a>0}"):
            with self.subTest(figure=figure):
                self.refused(figure, "column checks", trials=trials)
        self.refused("{count trials checks.otherwise=4}", "told.lent", trials=trials)

    def test_a_check_that_another_scenario_has_is_unknown_here(self):
        trials = [trial(checks={"pass": True}), trial(scenario="desk", run="first:desk/red")]
        self.refused("{count? trials checks.pass=true scenario=desk}", "column checks.pass", trials=trials)

    def test_sums_means_and_lists(self):
        for figure, printed in (
                ("{sum stops lines left_out=}", "15"), ("{mean stops lines left_out=}", "5.0 (1 to 10)"),
                ("{list stops lines left_out=}", "4, 10, 1"),
                ("{list stops reply left_out=}", "bare, bare, a question"),
                ("{sum used tokens}", "19,664,501"), ("{mean used tokens}", "9,832,251 (4,000,001 to 15,664,500)"),
                ("{millions used tokens}", "19.7 million")):
            with self.subTest(figure=figure):
                printed_now = self.filled(figure, stops=STOPS, used=[dict(tokens=4000001), dict(tokens=15664500)])
                self.assertEqual(printed_now, printed)

    def test_words_give_no_number(self):
        self.refused("{sum stops reply left_out=}", "reply holds bare", stops=STOPS)
        self.refused("{mean trials checks.pass}", "checks.pass holds true", trials=[trial(checks={"pass": True})])

    def test_a_part_of_a_sum_is_a_percentage(self):
        calls = [dict(session=1, cost=2, allocated_text=0.5, runs="yes"), dict(session=2, cost=6, allocated_text=2.5, runs="")]
        self.assertEqual(self.filled("{percent calls allocated_text of cost}; {percent calls allocated_text of cost "
                                     "session=1}", calls=calls), "37.5% (an allocation); 25% (an allocation)")
        for figure, reason in (("{percent calls allocated_text cost}", "no such figure"),
                               ("{percent calls cost of}", "no such figure"),
                               ("{percent calls cost of price}", "no column price"),
                               ("{percent calls cost of allocated_none}", "no column allocated_none")):
            self.refused(figure, reason, calls=calls)
        self.refused("{percent calls cost of allocated_text}", "adds up to nothing",
                     calls=[dict(cost=2, allocated_text=0)])

    def test_an_allocation_says_so(self):
        work = [dict(kind="plan", allocated_hours=2, hours=3), dict(kind="code", allocated_hours=0, hours=3)]
        for figure, printed in (("{sum work allocated_hours}", "2"), ("{mean work allocated_hours}", "1.0 (0 to 2)"),
                                ("{sum work hours+allocated_hours}", "8"), ("{list work allocated_hours}", "2, 0"),
                                ("{count work allocated_hours>0}", "1"), ("{count? work hours=@allocated_hours}", "0"),
                                ("{count? work allocated_hours=@hours}", "0"),
                                ("{share work kind=plan of allocated_hours!=}", "1 of 2 (50%)")):
            with self.subTest(figure=figure):
                self.assertEqual(self.filled(figure, work=work), f"{printed} (an allocation)")
        for figure, printed in (("{sum work hours}", "6"), ("{count work kind!=allocated_hours}", "2")):
            self.assertEqual(self.filled(figure, work=work), printed)


class PoolingTests(AccountTests):
    def test_trials_that_differ_have_no_figure_in_common(self):
        for column, other in (("agent_model", "larger"), ("agent_level", "high"), ("scenario", "desk"),
                              ("case", "blue"), ("set", "second"), ("coding_tool_version", "2.2"),
                              ("runner_version", "0.2")):
            trials = [trial(), trial(version="plain", **{column: other})]
            for figure in ("{count trials}", "{sum trials stops}", "{share trials stops=2 of repeat=1}"):
                with self.subTest(column=column, figure=figure):
                    self.refused(f"A\n{figure}", rf"line 2: {re.escape(figure)}: .*differ in {column} \(.*{other}\)"
                                 rf".*{column}=", trials=trials)
        self.assertEqual(self.filled("{sum trials stops}", trials=[trial(), trial(version="plain")]), "4")

    def test_another_model_leaves_a_version_with_counts(self):
        for changed in (dict(other_model="agent: tiny"), dict(agent_model="large tiny"), dict(judge_model="tiny")):
            trials = [trial(1), trial(2, **changed), trial(1, version="plain")]
            with self.subTest(changed=changed):
                for figure in ("{sum trials stops repeat=1 version=arc}", "{sum trials stops repeat=1}",
                               "{list trials checks.score version=arc repeat=1}",
                               "{share trials stops=2 of version=arc repeat=1}"):
                    self.refused(figure, "another model answered in a trial of arc", "version!=arc", trials=trials)
                self.assertEqual(self.filled("{count trials version=arc}, {sum trials stops version=plain}",
                                             trials=trials), "2, 2")

    def test_two_levels_leave_a_version_with_counts(self):
        trials = [trial(1), trial(2, agent_level="high"), trial(1, version="plain")]
        self.refused("{sum trials stops repeat=1}", "the reasoning level differs between the trials of arc",
                     "version!=arc", trials=trials)
        self.assertEqual(self.filled("{count trials version=arc}, {sum trials stops version=plain}", trials=trials),
                         "2, 2")

    def test_a_dropped_run_gives_counts_with_its_reason(self):
        parts = dict(trials=[trial(1), trial(2)],
                     runs=[run(status="dropped", reason="The key was\nwrong.", counts_only="it was dropped"),
                           run("b:c")])
        for figure in ("{sum trials stops}", "{list trials checks.score}", "{share trials stops=2 of repeat=1}"):
            with self.subTest(figure=figure):
                self.refused(figure, r"the run first:shelf/red can only be counted \(it was dropped\)",
                             "run!=first:shelf/red", **parts)
        for figure, printed in (("{count trials}", "2 (dropped: The key was wrong)"), ("{sum runs planned set=b}", "3"),
                                ("{sum runs ended}", "6 (dropped: The key was wrong)")):
            with self.subTest(figure=figure):
                self.assertEqual(self.filled(figure, **parts), printed)

    def test_a_missing_trial_can_only_be_counted(self):
        blank = dict.fromkeys(("agent_model", "agent_level", "judge_model", "coding_tool_version", "runner_version",
                               "stops", "checks"), "")
        trials = [trial(1), trial(2, verdict="missing", **blank)]
        self.assertEqual(self.filled("{count trials}, {count trials verdict=missing}, {count trials checks.score=}",
                                     trials=trials), "2, 1, 1")
        for figure in ("{mean trials stops}", "{mean trials stops verdict=valid}", "{sum trials stops repeat=1}",
                       "{share trials stops=2 of repeat=1}"):
            self.refused(figure, "a trial of arc is missing", "version!=arc", trials=trials)
        self.assertEqual(self.filled("{sum trials stops version=plain}", trials=[*trials, trial(1, version="plain")]),
                         "2")


class CostTests(AccountTests):
    used = used(agent=dict(cache_read=2000000, output=100000), judge=dict(output=50000))

    def test_cost_is_at_the_dated_list_price(self):
        trials = [trial(1, **self.used), trial(2, **self.used)]
        for figure, printed in (("{cost trials agent_tokens}", "$7.00"), ("{cost trials tokens}", "$8.00"),
                                ("{cost trials tokens repeat=1}", "$4.00")):
            with self.subTest(figure=figure):
                self.assertEqual(self.filled(figure, trials=trials, prices=PRICES),
                                 f"{printed} at list price on 2 January 2026")

    def test_a_model_with_no_price_is_refused(self):
        for prices in (PRICES.replace("models.small", "models.other"), PRICES.replace("output = 10.0", "")):
            with self.subTest(prices=prices):
                self.refused("A\n{cost trials tokens}", "line 2: .*prices.toml has no price for output of small",
                             trials=[trial(**self.used)], prices=prices)

    def test_prices_without_a_date_are_refused(self):
        for prices in (None, PRICES.partition("\n")[2]):
            with self.subTest(prices=prices):
                self.refused("{cost trials tokens}", "no prices.toml with a date", trials=[trial(**self.used)],
                             prices=prices)

    def test_cost_never_pools(self):
        self.refused("{cost trials tokens}", "differ in case", prices=PRICES,
                     trials=[trial(**self.used), trial(case="blue", **self.used)])

    def test_only_tokens_have_a_cost(self):
        for figure in ("{cost trials stops}", "{cost stops lines left_out=}"):
            with self.subTest(figure=figure):
                self.refused(figure, "cost their tokens or agent_tokens", trials=[trial()], stops=STOPS,
                             prices=PRICES)


class BlockTests(AccountTests):
    head = ("| Version | Coding tool | Runner | Trials | `score` of each trial | Agent tokens | Seconds | Stops | "
            "Tool calls | Agent cost per trial |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n")
    figure = "{table trials checks.score scenario=shelf case=red}"

    def test_a_block_has_a_row_for_each_version(self):
        trials = [trial(1, **used(agent=dict(output=100000)), stops=1), trial(1, version="plain"),
                  trial(2, dict(score=1), agent_tokens=1201, tool_calls=9)]
        self.assertEqual(
            unpadded(self.filled(f"Before.\n\n{self.figure}\n\nAfter.\n", trials=trials, prices=PRICES)),
            "Before.\n\n" + self.head +
            "| arc | 2.1 | 0.1 | 2 | 3, 1 | 651 (100 to 1,201) | 61.2 (61.2 to 61.2) | 1.5 (1 to 2) | 6.5 (4 to 9) "
            "| $1.25 |\n"
            "| plain | 2.1 | 0.1 | 1 | 3 | 100 (100 to 100) | 61.2 (61.2 to 61.2) | 2.0 (2 to 2) | 4.0 (4 to 4) "
            "| $0.00 |\n\nMean (lowest to highest). Cost at list price on 2 January 2026.\n\nAfter.\n")

    def test_two_tool_versions_have_a_row_each(self):
        later = dict(set="second", coding_tool_version="2.2")
        trials = [trial(), trial(version="plain"), trial(**later), trial(version="plain", **later)]
        text = unpadded(self.filled(self.figure, trials=trials, prices=PRICES))
        self.assertEqual([line.split(" | ")[:4] for line in text.splitlines()[2:6]],
                         [["| arc", "2.1", "0.1", "1"], ["| arc", "2.2", "0.1", "1"],
                          ["| plain", "2.1", "0.1", "1"], ["| plain", "2.2", "0.1", "1"]])

    def test_a_block_pools_no_more_than_a_figure(self):
        for column, other in (("set", "second"), ("case", "blue"), ("agent_model", "larger"), ("agent_level", "high")):
            with self.subTest(column=column):
                self.refused("{table trials checks.score}", f"differ in {column} ", prices=PRICES,
                             trials=[trial(), trial(version="plain", **{column: other})])
        self.refused(self.figure, "another model answered", prices=PRICES,
                     trials=[trial(1), trial(2, other_model="agent: tiny")])
        self.refused(self.figure, "was dropped", prices=PRICES, trials=[trial()], runs=[
            run(status="dropped", reason="The key was wrong.", counts_only="it was dropped")])

    def test_what_a_source_did_not_have_is_said(self):
        trials = [trial(stops="", not_recorded="stops agent_cache_read", agent_cache_read="")]
        row = unpadded(self.filled(self.figure, trials=trials, prices=PRICES)).splitlines()[2]
        self.assertEqual(row, "| arc | 2.1 | 0.1 | 1 | 3 | 100 (100 to 100) | 61.2 (61.2 to 61.2) | not recorded "
                              "| 4.0 (4 to 4) | not recorded |")

    def test_a_block_shows_a_check_of_trials(self):
        for figure in ("{table trials stops}", "{table stops lines}"):
            with self.subTest(figure=figure):
                self.refused(figure, "checks.score", trials=[trial()], stops=STOPS, prices=PRICES)


class CommandTests(AccountTests):
    def run_main(self, *arguments):
        output = io.StringIO()
        with redirect_stderr(output):
            code = publish.main(arguments)
        return code, output.getvalue()

    def test_a_result_is_collected_filled_and_checked(self):
        [folder] = self.batch("first", ("arc", 1))
        self.attempt(folder)
        self.assertEqual(self.run_main("collect", str(self.result), "first"), (0, ""))
        self.write("{count trials} trial, as `1`.\n")
        self.assertEqual(self.run_main("fill", str(self.result)), (0, ""))
        self.assertEqual((self.result / "README.md").read_text(), "1 trial, as `1`.\n")
        self.assertEqual(self.run_main("check", str(self.result)), (0, ""))

    def test_a_readme_that_differs_fails_the_check(self):
        self.write("{count stops left_out=@left_out} stops.\n", stops=STOPS)
        readme = self.result / "README.md"
        for text in (None, "5 stops.\n"):
            with self.subTest(text=text):
                if text:
                    readme.write_text(text)
                code, said = self.run_main("check", str(self.result))
                self.assertEqual(code, 2)
                self.assertRegex(said, "README.md is not what account.txt and the tables give\nRun: .* fill ")
                self.assertEqual(readme.read_text() if text else readme.exists(), text or False)

    def test_a_lost_row_fails_the_check(self):
        for folder in self.batch("first", ("arc", 1), ("arc", 2)):
            self.attempt(folder)
        self.collect("first")
        self.write("Two trials were run.\n")
        publish.fill(self.result)
        self.assertEqual(self.run_main("check", str(self.result)), (0, ""))
        for table, said in (("trials", "has 1 rows in trials.csv, and runs.csv says that 2 ended"),
                            ("runs", "has 2 rows in trials.csv, and runs.csv says that none ended")):
            with self.subTest(table=table):
                path = self.result / f"{table}.csv"
                whole = path.read_text()
                path.write_text(whole[:whole.rstrip("\n").rindex("\n") + 1])
                code, problem = self.run_main("check", str(self.result))
                self.assertEqual(code, 2)
                self.assertRegex(problem, f"first:shelf/red {said}")
                path.write_text(whole)

    def test_a_name_stands_for_a_folder_of_results(self):
        with patch.object(workfolder, "REPOSITORY", self.root):
            self.result = self.root / "evals/results/first-look"
            self.result.mkdir(parents=True)
            self.write("None yet.\n")
            self.assertEqual(self.run_main("fill", "first-look"), (0, ""))
        self.assertTrue((self.result / "README.md").exists())

    def test_what_cannot_be_read_is_refused(self):
        self.assertRegex(self.run_main("fill", str(self.result))[1], "No account.txt in .*result")
        self.write("{count stops}\n")
        for text, named in (("reply,lines\nbare\n", "too few"), ("reply\nbare,4\n", "too many cells")):
            with self.subTest(text=text):
                (self.result / "stops.csv").write_text(text)
                self.assertRegex(self.run_main("fill", str(self.result))[1], named)
        (self.result / "stops.csv").unlink()
        self.write("{count trials}\n", trials=[dict(version="arc")])
        self.assertRegex(self.run_main("fill", str(self.result))[1], "trials.csv has no column .*agent_model")


if __name__ == "__main__":
    unittest.main()
