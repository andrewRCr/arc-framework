import json
from collections import Counter
from collections.abc import Callable, Sequence
from contextlib import AbstractContextManager, nullcontext
from dataclasses import asdict
from pathlib import Path

from . import arcbuild, codingtool, launcher, prepare, runner, sandbox, toolset


def attempt(
    folder: Path, *, scenario: str, case: str | None, version: str, repeat: int, run: str,
    prepared: Path, opening: str | Sequence[str], person: runner.Person | None, limits: runner.Limits,
    scenario_commit: str, build: arcbuild.Build | None = None, settings: Sequence[str] = ("project",),
    review_commit: str | None = None,
    endpoint: codingtool.Endpoint = codingtool.DEFAULT_ENDPOINT, stop: Callable[[], str | None] | None = None,
    admit: Callable[[], AbstractContextManager] = nullcontext,
) -> dict:
    """run once in a fresh project copy and publish the row after collecting the evidence"""
    tools = toolset.check()
    folder.mkdir(parents=True)
    project = folder / "project" / prepared.name
    project.parent.mkdir()
    prepare.copy_for_attempt(prepared, project)
    install = build.install if build else folder / "no-arc"
    if build is None:
        install.mkdir()
    task = runner.write_task(folder, opening, person=person, limits=limits, settings=settings)
    experiment = runner.write_experiment(folder)

    def should_stop() -> str | None:
        reason = stop() if stop else None
        if reason:
            return reason
        if any(codingtool.usage_limited(folder / role / "home") for role in ("agent", "person")):
            return runner.USAGE_LIMIT
        return None

    try:
        execution = runner.run(launcher.Trial(folder, project, install), [task], experiment, tools=tools,
                               endpoint=endpoint, seconds=limits.seconds, stop=should_stop, admit=admit)
    except sandbox.Held as held:
        execution = runner.Execution(0.0, runner.CALLER_STOP, str(held))
    dialog = runner.read(folder, tools)
    sessions = {role: codingtool.read_session(folder / role / "home") for role in codingtool.MODELS}
    tokens = {}
    for role, session in sessions.items():
        total = Counter(asdict(codingtool.Usage()))
        for call in session.calls:
            total.update(asdict(call.usage))
        tokens[role] = dict(total)
    agent = sessions["agent"]
    ended_early = execution.ended_early
    if ended_early not in (runner.CALLER_STOP, runner.KILLED) and any(s.usage_limit for s in sessions.values()):
        ended_early = runner.USAGE_LIMIT
    if ended_early is None and dialog.timed_out:
        ended_early = runner.TRIAL_TIMEOUT
    row = dict(scenario=scenario, case=case, version=version, repeat=repeat, run=run,
               arc_commit=build.commit if build else review_commit, scenario_commit=scenario_commit,
               runner_version=tools.runner_version, program_version=tools.program_version,
               models={role: sorted({call.model for call in session.calls}) for role, session in sessions.items()},
               agent_reasoning=sorted({call.reasoning for call in agent.calls if call.reasoning}),
               tokens=tokens, tool_calls=[asdict(call) for call in agent.tools],
               seconds=execution.seconds, stops=sum(not t.crashed and t.result_kind is not None for t in dialog.turns),
               replies=max(0, dialog.messages_sent - 1), dialog=asdict(dialog), ended_early=ended_early,
               end_detail=execution.end_detail)
    pending = folder / "attempt.tmp"
    payload = json.dumps(row, indent=2) + "\n"
    pending.write_text(payload)
    pending.replace(folder / "attempt.json")
    return json.loads(payload)


def dialog(row: dict) -> runner.Record:
    """read the translated dialog from the kept attempt row"""
    data = row["dialog"]
    return runner.Record(**(data | {
        "turns": tuple(runner.Turn(**(turn | {"user": runner.User(**turn["user"])})) for turn in data["turns"]),
        "ending": runner.User(**data["ending"]) if data["ending"] is not None else None,
    }))
