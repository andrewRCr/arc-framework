"""turn finished batches into tables, and fill the figures of a written account from them"""
import argparse
import csv
import json
import re
import shlex
import sys
import tomllib
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from dataclasses import fields
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from itertools import chain, product
from pathlib import Path

from evals.harness import batch, codingtool, workfolder
from evals.harness.refusal import Refusal

_COMMAND = "python3 -m evals.publish"
# a file or an answer has a name, and anything with a space or a full stop at its end is somebody's words
_NAME = re.compile(r"[\w./@+:-]*\w")
_FILTER = re.compile(r"([^=!>]+)(!=|=|>(?=\d+(?:\.\d+)?$))(.*)", re.DOTALL)
_ROLES = ("agent", "person", "slip", "judge")
_KINDS = tuple(field.name for field in fields(codingtool.Usage))
_ANSWERED = ("agent_model", "agent_level")
_TOOLS = ("coding_tool_version", "runner_version")
_ALIKE = ("scenario", "case", "set", *_ANSWERED, *_TOOLS)
_PRICED = dict(tokens=_ROLES, agent_tokens=("agent",))
# the cells that hold several values by name, which a figure reaches as cell.name
_NAMED = ("checks", "judged", "writer")
# each column of use, with the field of an attempt that it comes from and how the attempts of a trial add up
_USED = {f"{role}_{kind}": ("tokens", lambda used, role=role, kind=kind: sum(
             roles.get(role, {}).get(kind, 0) for roles in used)) for role, kind in product(_ROLES, _KINDS)} | dict(
    agent_tokens=("tokens", lambda used: sum(sum(roles.get("agent", {}).values()) for roles in used)),
    tokens=("tokens", lambda used: sum(batch._tokens(dict(tokens=roles)) for roles in used)),
    seconds=("seconds", lambda seconds: round(sum(seconds), 1)), stops=("stops", sum), replies=("replies", sum),
    tool_calls=("tool_calls", lambda calls: sum(map(len, calls))))
_VERSION = ("set", "scenario", "case", "version")
_NO_FORM = "no such figure. See the forms in evals/README.md"
_ACCOUNT = re.compile(r"""
    ^[ ]{0,3}(?P<fence>`{3,}|~{3,})[^`\n]*$.*?(?:^[ ]{0,3}(?P=fence)|\Z)     # a block of code
    | (?<![`\\])(?P<tick>`++)(?:(?!\n[ \t]*\n).)+?(?<!`)(?P=tick)(?!`)       # code in a line, never past a blank line
    | \]\([^\s()]*(?:\([^\s()]*\)[^\s()]*)*                                 # where a link leads
    | ^[ ]{0,3}\[[^\]\n]+\]:[ \t]*\S+ | <https?:[^>\s]+>
    | ^\#{1,6}[ \t]+\d+(?:\.\d+)*[.)](?=\s)                                # a heading's own number
    | ^(?P<indent>[ \t>]*)(?P<item>\d{1,9})[.)](?=\s)
    | \{(?P<figure>[^{}]*)\}
    | (?P<stray>[{}]|\d(?:[\d.,]*\d)?)
""", re.MULTILINE | re.DOTALL | re.VERBOSE)
_BLOCKS = re.compile(r"^[ ]{0,3}(?P<fence>`{3,}|~{3,})[^`\n]*$.*?(?:^[ ]{0,3}(?P=fence)|\Z)"
                     r"|^\|[^\n]*\|\n\|[ :|-]+\|(?:\n\|[^\n]*\|)*$", re.MULTILINE | re.DOTALL)
# collect writes these, and a table of trials or runs made any other way needs them as well
_COLUMNS = dict(
    trials=("set", "run", "scenario", "case", "version", "repeat", "arc_commit", "scenario_commit", "agent_model",
            "agent_level", "person_model", "slip_model", "judge_model", "other_model", *_TOOLS,
            *(f"{role}_{kind}" for role in _ROLES for kind in _KINDS), "agent_tokens", "tokens", "uncounted_tokens",
            "seconds", "stops", "replies", "tool_calls", "writer", "checks", "judged", "verdict", "void_because",
            "not_recorded"),
    runs=("set", "name", "scenario", "case", "kind", "commit", "planned", "ended", "started", "gate", "status",
          "reason", "counts_only", "tokens"))


def _joined(values: Iterable[str]) -> str:
    return " ".join(sorted(set(values)))


def _wordless(value):
    """keep names, numbers and booleans, and put a count where somebody's words stood"""
    if isinstance(value, dict):
        return {name: _wordless(entry) for name, entry in value.items()}
    if isinstance(value, list):
        words = any(isinstance(entry, str) and _wordless(entry) != entry for entry in value)
        return len(value) if words else [_wordless(entry) for entry in value]
    return 1 if isinstance(value, str) and value and not _NAME.fullmatch(value) else value


def _trial(name: str, run: dict, plan: batch.Planned) -> dict:
    """describe a trial by the attempts that counted, and give what its other attempts used apart"""
    # a void attempt is no work of the version's, so adding it in would charge a slip of the person's to the version
    stages = plan.stages()
    attempts = [batch._read(stage.last() / "attempt.json") for stage in stages]
    score = batch._score(plan.final().last()) or {}
    counted = plan.final().standing() == "counted"
    models = run["terms"].get("models", {})
    absent = []

    def field(column: str, key: str, read: Callable, *, always: bool = False) -> None:
        row[column] = ""
        if (counted or always) and all(key in attempt for attempt in attempts):
            row[column] = read([attempt[key] for attempt in attempts])
        elif counted:
            absent.append(column)

    row = dict(set=name, run=run["name"], scenario=run["scenario"], case=run["case"], version=plan.version,
               repeat=plan.repeat, verdict="valid" if counted else "missing")
    field("arc_commit", "arc_commit", lambda commits: commits[0], always=True)
    field("scenario_commit", "scenario_commit", lambda commits: commits[0], always=True)
    field("agent_level", "agent_reasoning", lambda levels: _joined(chain(*levels)))
    field("coding_tool_version", "program_version", _joined)
    field("runner_version", "runner_version", _joined)
    for role in _ROLES:
        field(f"{role}_model", "models", lambda answered: _joined(chain(*(roles.get(role, ()) for roles in answered))))
    for column, (key, read) in _USED.items():
        field(column, key, read)
    row["uncounted_tokens"] = batch._spent([plan]) - (row["tokens"] or 0)
    # the trial's own columns add its two sessions up, and what writing the document cost has to stay readable
    row["writer"] = json.dumps({column: read([attempts[0][key]]) for column, (key, read) in _USED.items()
                                if key in attempts[0]}) if counted and plan.follow else ""
    row["checks"] = json.dumps(_wordless(score["checks"]), ensure_ascii=False) if counted else ""
    row["judged"] = json.dumps({item: found["credited"] for item, found in score.get("judged", {}).items()}
                               ) if counted else ""
    others = {f"{role}: {model}" for attempt in attempts if attempt.get("verdict") == "valid"
              for role, answered in attempt.get("models", {}).items() for model in answered
              if models and model != models.get(role)}
    row["other_model"] = ", ".join(sorted(others))
    tries = [batch._read(path / "attempt.json", {}) for stage in stages for path in stage.attempts()]
    reasons = chain(*(attempt["reasons"] for attempt in tries if attempt.get("verdict") == "void"))
    row["void_because"] = "; ".join([*reasons, *filter(None, [score.get("left_out")])])
    return row | dict(not_recorded=" ".join(absent))


def _ended(name: str, run: dict, plan: batch.Planned) -> bool:
    """tell whether a trial ended, and refuse a lost one, since its row would be gone with no sign of it"""
    def lost(path: Path, remedy: str) -> Refusal:
        return Refusal(f"Cannot read {path}, so {run['name']} would lose a trial", remedy)

    # a score can be made again, and nothing but a copy brings an attempt's own record back
    restore = f"python3 -m evals.harness show {name}"
    for path in chain(*(sorted(stage.glob("try-*/attempt.json")) for stage in (plan.path, plan.path / "reader"))):
        try:
            whole = isinstance(batch._read(path), dict)
        except (OSError, ValueError):
            whole = False
        if not whole:
            raise lost(path, restore)
    final = plan.final()
    if batch._finished(final) or run["status"] != "complete":
        return batch._finished(final)
    last = final.last() or plan.path / "try-0001"
    if not (last / "attempt.json").exists():
        raise lost(last / "attempt.json", restore)
    raise lost(last / "score.json", f"python3 -m evals.harness resume {name}")


def _run(name: str, run: dict, plans: list[batch.Planned], counts_only: str) -> dict:
    return dict(set=name, name=run["name"], scenario=run["scenario"], case=run["case"], kind=run.get("kind") or "run",
                commit=run["terms"]["commit"], planned=len(plans), started=run["started"], gate=run.get("gate"),
                ended=sum(batch._finished(plan.final()) for plan in plans), status=run["status"],
                reason=run.get("reason"), counts_only=counts_only, tokens=batch._spent(plans))


def _table(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8") as stream:
        table = csv.DictReader(stream)
        rows = list(table)
    absent = ", ".join(name for name in _COLUMNS.get(path.stem, ()) if name not in (table.fieldnames or ()))
    if absent or any(None in row or None in row.values() for row in rows):
        cause = f"has no column {absent}" if absent else "has a row with too few or too many cells"
        raise Refusal(f"{path.name} {cause}", f"${{EDITOR:-vi}} {shlex.quote(str(path))}")
    return rows


def _replace(path: Path, rows: list[dict], names: Sequence[str]) -> None:
    """put these batches' rows in a table, and keep every other row and column as it stands"""
    kept = [row for row in _table(path) if row["set"] not in names] if path.exists() else []
    columns = dict.fromkeys([*_COLUMNS[path.stem], *(kept[0] if kept else ())])
    with path.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, columns, restval="", lineterminator="\n")
        writer.writeheader()
        writer.writerows(sorted(kept + rows, key=lambda row: row["set"]))


def collect(folder: Path, names: Sequence[str]) -> None:
    """write a row for each trial and each run of these batches, in place of the ones they had"""
    trials, runs = [], []
    for name in dict.fromkeys(names):
        root = batch._path(name)
        data = batch._load(root)
        if data["rehearsal"]:
            raise Refusal(f"{name} is a rehearsal, which decides nothing. Leave it out",
                          f"{_COMMAND} collect --help")
        plans = batch._plans(root, data)
        for key, run in data["runs"].items():
            if run["status"] not in ("complete", "dropped"):
                raise Refusal(f"{run['name']} is neither complete nor dropped. Finish it, or drop it with a reason",
                              f"python3 -m evals.harness show {name}")
            own = [plan for plan in plans if plan.run == key]
            trials += [_trial(name, run, plan) for plan in own if _ended(name, run, plan)]
            # a rate would say more than a screen, a gate or a comparison is read for, whatever came out
            runs.append(_run(name, run, own, f"a {kind} is published as counts" if (kind := run.get("kind"))
                             else batch.counts_only(root, data, key)))
    folder.mkdir(parents=True, exist_ok=True)
    _replace(folder / "trials.csv", trials, names)
    _replace(folder / "runs.csv", runs, names)


class _Problem(Exception):
    """why a figure cannot stand, and what to change"""


def _outcome(checks: object, name: str):
    """find an outcome by its name, which can itself hold a dot, or None when there is no such check"""
    for key, value in checks.items() if isinstance(checks, dict) else ():
        if key == name:
            return "" if value is None else value
        if name.startswith(f"{key}.") and (found := _outcome(value, name[len(key) + 1:])) is not None:
            return found
    return None


def _cell(row: dict, column: str):
    cell, _, name = column.partition(".")
    value = _outcome(json.loads(row.get(cell) or "{}"), name) if cell in _NAMED and name else row.get(column)
    if isinstance(value, dict):
        raise _Problem(f"{column} holds several outcomes. Name one: {', '.join(value)}")
    return value


def _words(value: object) -> str:
    return json.dumps(value) if isinstance(value, bool) else "" if value is None else str(value)


def _holds(row: dict, column: str, wanted: str) -> bool:
    """tell whether a cell is the wanted value, or the value of the column that an @ names"""
    value = _cell(row, column)
    wanted = _words(_cell(row, wanted[1:])) if wanted.startswith("@") else wanted
    return wanted in map(_words, (value or [""]) if isinstance(value, list) else [value])


def _number(row: dict, columns: str) -> Decimal:
    """read a number, or the sum of the columns that a plus joins"""
    total = Decimal()
    for column in columns.split("+"):
        value = _cell(row, column)
        if value in ("", None):
            raise _Problem(f"{column} is empty in a row, which is not a zero. Leave such rows out")
        try:
            total += len(value) if isinstance(value, list) else Decimal(_words(value))
        except InvalidOperation:
            raise _Problem(f"{column} holds {_words(value)}, which is no number") from None
    return total


def _rounded(value: Decimal, places: int) -> str:
    return f"{value.quantize(Decimal(1).scaleb(-places), ROUND_HALF_UP):,}"


def _shown(value: Decimal) -> str:
    return _rounded(value, 0 if value == value.to_integral_value() or value >= 100 else 1)


def _mean(rows: list[dict], column: str) -> str:
    """print a mean with its range, since a mean alone hides how far apart the trials were"""
    values = [_number(row, column) for row in rows]
    mean = sum(values) / len(values)
    return f"{_rounded(mean, 0 if mean >= 100 else 1)} ({_shown(min(values))} to {_shown(max(values))})"


def _listed(rows: list[dict], column: str) -> str:
    shown = []
    for row in rows:
        value = _cell(row, column)
        text = {True: "yes", False: "no"}[value] if isinstance(value, bool) else value
        shown.append(text if isinstance(text, str) and text else _shown(_number(row, column)))
    return ", ".join(shown)


def _narrowed(table: str, rows: list[dict], filters: list[str]) -> list[dict]:
    """keep the rows that every filter matches"""
    parts = [match.groups() for word in filters if (match := _FILTER.fullmatch(word))]
    if len(parts) < len(filters):
        raise _Problem("a filter is column=value, column!=value or column>number")
    # what can fail on a row comes last, so that the order in which the filters stand makes no difference
    for column, sign, wanted in sorted(parts, key=lambda part: (part[1] == ">", part[0].partition(".")[0] in _NAMED)):
        for named in (column, wanted[1:]) if wanted.startswith("@") else (column,):
            _known(table, rows, named)
        if sign == ">":
            rows = [row for row in rows if _number(row, column) > Decimal(wanted)]
        else:
            rows = [row for row in rows if _holds(row, column, wanted) == (sign == "=")]
    return rows


def _named(word: str) -> list[str]:
    """give the columns that a filter or a column of a figure names, on either side of a comparison"""
    column, _, wanted = match.groups() if (match := _FILTER.fullmatch(word)) else (word, "", "")
    return [*column.split("+"), *([wanted[1:]] if wanted.startswith("@") else [])]


def _known(table: str, rows: list[dict], columns: str) -> None:
    for column in columns.split("+"):
        # a check that belongs to another scenario would otherwise count here as one that never held
        if rows and all(_cell(row, column) is None for row in rows):
            raise _Problem(f"{table} has no column {column} for these rows")


def _alike(rows: list[dict], columns: Iterable[str]) -> None:
    """refuse one figure for trials that differ in what a result holds for"""
    for column in columns:
        # nothing answered in a missing trial, so it has no model or version to differ in
        values = dict.fromkeys(row[column] for row in rows if row[column] or row["verdict"] != "missing")
        if len(values) > 1:
            raise _Problem(f"its trials differ in {column} ({', '.join(values)}). Give each a figure, with {column}=")


def _grouped(rows: list[dict], columns: Sequence[str]) -> dict[tuple, list[dict]]:
    groups = {}
    for row in rows:
        groups.setdefault(tuple(row[column] for column in columns), []).append(row)
    return groups


def _several(rows: list[dict], *columns: str) -> bool:
    return any(len(set(chain(*(row[column].split() for row in rows)))) > 1 for column in columns)


class _Tables:
    """the tables of one result, and the figures they give"""

    def __init__(self, folder: Path):
        self.rows = {path.stem: _table(path) for path in sorted(folder.glob("*.csv"))}
        prices = folder / "prices.toml"
        self.prices = tomllib.loads(prices.read_text(encoding="utf-8"), parse_float=Decimal) if prices.exists() else {}
        self.priced = f"{date.day} {date:%B %Y}" if (date := self.prices.get("date")) else ""

    def figure(self, text: str) -> str:
        """print one figure"""
        verb, _, rest = text.strip().partition(" ")
        if verb == "as-is" and rest.strip():
            return rest.strip()
        try:
            verb, table, *words = shlex.split(text)
            column = "" if verb in ("count", "count?", "share") else words.pop(0)
            split = words.index("of") if verb == "share" else 0
            whole = words.pop(words.index("of", 0, 1) + 1) if verb == "percent" else ""
            words = words[1:] if whole else words
        except (ValueError, IndexError):
            raise _Problem(_NO_FORM) from None
        if table not in self.rows:
            raise _Problem(f"no table {table}. There is {', '.join(self.rows) or 'none'}")
        fits = dict(table=column.startswith("checks."), cost=column in _PRICED)
        if verb in fits and (table != "trials" or not fits[verb]):
            raise _Problem("table shows a check of trials, such as checks.score, and cost their tokens or agent_tokens")
        named = {name for word in (column, whole, *words) for name in _named(word)}
        scope = words[split + 1:] if split else words
        rows = _narrowed(table, self.rows[table], scope)
        chosen = _narrowed(table, rows, words[:split])
        if not chosen and verb != "count?":
            raise _Problem("no row matches. Write count? where none is an answer")
        for asked in filter(None, (column, whole)):
            _known(table, rows, asked)
        # before the of of a share it would leave these rows in the whole
        if any("left_out" in row for row in self.rows[table][:1]) and not any(
                "left_out" in _named(word) for word in (column, whole, *scope)):
            raise _Problem(f"{table} has rows that were left out. Add left_out= for the others, or left_out!= for them"
                           + ", after of" * bool(split))
        if table == "trials":
            self.compared(rows, counts=verb in ("count", "count?"), block=verb == "table")
        reasons = "; ".join(self.dropped(table, rows).values())
        allocated = any(name.startswith("allocated_") for name in named)
        return self.printed(verb, rows, chosen, column, whole) + " (an allocation)" * allocated + (
            f" (dropped: {reasons})" if reasons else "")

    def compared(self, rows: list[dict], *, counts: bool, block: bool) -> None:
        """refuse a figure that pools trials, or that says more of them than their number"""
        versions, every = _grouped(rows, _VERSION), _grouped(self.rows["trials"], _VERSION)
        # a version that two models answered can still be counted
        apart = _ANSWERED if counts and len(versions) == 1 else ("set", *_TOOLS) if block else ()
        _alike(rows, [column for column in _ALIKE if column not in apart])
        if block:
            # the block names the tool versions in each row, and only trials with the same ones have to share a set
            for trials in _grouped(rows, _TOOLS).values():
                _alike(trials, ["set"])
        if counts:
            return
        for key in versions:
            # every trial of the version matters, also one that a filter left out of this figure
            whole, version = every[key], key[-1]
            advice = f"It can only be counted. Leave it out with version!={version}"
            if any(row["verdict"] == "missing" for row in whole):
                raise _Problem(f"a trial of {version} is missing, so one outcome is unknown. {advice}")
            if any(row["other_model"] for row in whole) or _several(whole, *(f"{role}_model" for role in _ROLES)):
                raise _Problem(f"another model answered in a trial of {version}. {advice}")
            if _several(whole, "agent_level"):
                raise _Problem(f"the reasoning level differs between the trials of {version}. {advice}")
        for run in self.rows.get("runs", ()):
            if run["counts_only"] and run["name"] in {row["run"] for row in rows}:
                raise _Problem(f"the run {run['name']} can only be counted ({run['counts_only']}). "
                               f"Leave it out with run!={run['name']}")

    def dropped(self, table: str, rows: list[dict]) -> dict[str, str]:
        """give the dropped runs among these rows, with the reason for each"""
        names = {row.get({"trials": "run", "runs": "name"}.get(table)) for row in rows}
        return {run["name"]: " ".join(run["reason"].split()).rstrip(".") for run in self.rows.get("runs", ())
                if run["name"] in names and run["status"] == "dropped"}

    def printed(self, verb: str, rows: list[dict], chosen: list[dict], column: str, whole: str) -> str:
        match verb:
            case "count" | "count?":
                return f"{len(rows):,}"
            case "share":
                percent = _rounded(Decimal(100 * len(chosen)) / len(rows), 0)
                return f"{len(chosen):,} of {len(rows):,} ({percent}%)"
            case "percent":
                if not (total := sum(_number(row, whole) for row in rows)):
                    raise _Problem(f"{whole} adds up to nothing")
                return f"{_shown(100 * sum(_number(row, column) for row in rows) / total)}%"
            case "sum":
                return _shown(sum(_number(row, column) for row in rows))
            case "millions":
                return f"{_rounded(sum(_number(row, column) for row in rows) / 1_000_000, 1)} million"
            case "mean":
                return _mean(rows, column)
            case "list":
                return _listed(rows, column)
            case "cost":
                return f"{self.cost(rows, column)} at list price on {self.priced}"
            case "table":
                return self.block(rows, column)
        raise _Problem(_NO_FORM)

    def cost(self, rows: list[dict], column: str, trials: int = 1) -> str:
        """price the tokens of each kind that these trials used, or that one of them used on average"""
        if not self.priced:
            raise _Problem("there is no prices.toml with a date")
        total = Decimal()
        for row, role, kind in product(rows, _PRICED[column], _KINDS):
            if used := _number(row, f"{role}_{kind}"):
                price = self.prices.get("models", {}).get(row[f"{role}_model"], {}).get(kind)
                if price is None:
                    raise _Problem(f"prices.toml has no price for {kind} of {row[f'{role}_model'] or 'no model'}")
                total += used * price
        return f"${_rounded(total / 1_000_000 / trials, 2)}"

    def block(self, rows: list[dict], check: str) -> str:
        """print a table with a row for each version, and for each pair of tool versions that it ran on"""
        lines = [("Version", "Coding tool", "Runner", "Trials", f"`{check.partition('.')[2]}` of each trial",
                  "Agent tokens", "Seconds", "Stops", "Tool calls", "Agent cost per trial"), ("---",) * 10]
        for versions in _grouped(rows, ["version"]).values():
            for (tool, runner), trials in _grouped(versions, _TOOLS).items():
                absent = set(chain(*(row["not_recorded"].split() for row in trials)))
                priced = {"agent_model", *(f"agent_{kind}" for kind in _KINDS)}
                lines.append((trials[0]["version"], tool, runner, str(len(trials)), _listed(trials, check),
                              *("not recorded" if column in absent else _mean(trials, column)
                                for column in ("agent_tokens", "seconds", "stops", "tool_calls")),
                              "not recorded" if absent & priced else self.cost(trials, "agent_tokens", len(trials))))
        note = "Mean (lowest to highest)." + f" Cost at list price on {self.priced}." * bool(self.priced)
        return "\n".join([*(f"| {' | '.join(line)} |" for line in lines), "", note])


def _lined_up(match: re.Match) -> str:
    """pad a table's cells, since a figure is seldom as long as the braces it replaced"""
    rows = [[cell.strip() for cell in re.split(r"(?<!\\)\|", line)[1:-1]] for line in match[0].splitlines()]
    if match["fence"] or len(set(map(len, rows))) > 1:
        return match[0]
    widths = [max(map(len, column)) for column in zip(*rows)]
    rows[1] = [cell.replace("---", "-" * (width - len(cell) + 3), 1) for cell, width in zip(rows[1], widths)]
    return "\n".join(f"| {' | '.join(map(str.ljust, row, widths))} |" for row in rows)


def _filled(folder: Path) -> str:
    """put its figures in an account, or name everything in it that cannot stand"""
    account = folder / "account.txt"
    if not account.exists():
        raise Refusal(f"No account.txt in {folder}", f"{_COMMAND} --help")
    text = account.read_text(encoding="utf-8")
    tables, problems, items = _Tables(folder), [], {}

    def put(match: re.Match) -> str:
        found = match[0]
        try:
            if match["figure"] is not None:
                return tables.figure(match["figure"])
            number, indent = int(match["item"] or 0), match["indent"]
            # a line of prose can start with a figure and a full stop, and a list goes up from one
            if number and number in (1, items.get(indent, 0) + 1):
                items[indent] = number
            elif found in "{}":
                raise _Problem("a brace without its other half")
            elif number or match["stray"]:
                raise _Problem(f"no table gives {number or found}. Write a figure in braces, and a number that is none "
                               f"as {{as-is {number or found}}}")
        except _Problem as problem:
            figure = f"{found}: " if match["figure"] is not None else ""
            problems.append(f"account.txt line {text.count('\n', 0, match.start()) + 1}: {figure}{problem}")
        return found

    result = _ACCOUNT.sub(put, text)
    if problems:
        raise Refusal("\n".join(problems), f"{_COMMAND} fill {shlex.quote(str(folder))}")
    return _BLOCKS.sub(_lined_up, result)


def fill(folder: Path) -> None:
    """write a result's README.md from its account and its tables"""
    (folder / "README.md").write_text(_filled(folder), encoding="utf-8")


def check(folder: Path) -> None:
    """refuse a README.md that its account and its tables do not give, and tables that lost a trial or a run"""
    rows = {name: _table(path) for name in ("trials", "runs") if (path := folder / f"{name}.csv").exists()}
    trials = Counter((row["set"], row["run"]) for row in rows.get("trials", ()))
    ended = {(run["set"], run["name"]): run["ended"] for run in rows.get("runs", ())}
    if lost := [f"{run[1]} has {trials[run]} rows in trials.csv, and runs.csv says that {ended.get(run, 'none')} ended"
                for run in sorted({*trials, *ended}) if str(trials[run]) != ended.get(run)]:
        raise Refusal("\n".join(lost), f"${{EDITOR:-vi}} {shlex.quote(str(folder / 'trials.csv'))}")
    readme = folder / "README.md"
    if not readme.exists() or readme.read_text(encoding="utf-8") != _filled(folder):
        raise Refusal("README.md is not what account.txt and the tables give",
                      f"{_COMMAND} fill {shlex.quote(str(folder))}")


def main(arguments: Sequence[str] | None = None) -> int:
    """run one command on a result, which a name or a path stands for"""
    parser = argparse.ArgumentParser(prog=_COMMAND)
    commands = parser.add_subparsers(required=True)
    for run in (collect, fill, check):
        command = commands.add_parser(run.__name__, help=run.__doc__)
        command.set_defaults(run=run)
        command.add_argument("result", help="a folder's name in evals/results, or a path with a slash")
        if run is collect:
            command.add_argument("batches", nargs="+")
    chosen = parser.parse_args(arguments)
    folder = Path(chosen.result) if "/" in chosen.result else workfolder.REPOSITORY / "evals/results" / chosen.result
    try:
        chosen.run(folder, *([chosen.batches] if chosen.run is collect else []))
    except Refusal as error:
        print(error, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
