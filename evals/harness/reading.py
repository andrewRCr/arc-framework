from collections.abc import Collection
from typing import Literal

type Outcome = Literal["right", "wrong"] | None

COUNTS, CANDIDATE = "counts only", "candidate to cut"
STAYS = "Passage stays loaded. A comparison can be requested"
PASSED = "gate passed. A comparison can be requested"
FAULT, LEAD = "fault in the passage. No comparison", "a lead. No comparison"
NO_RESULT = "says nothing about the passage"
KEPT = "kept, with no demonstrated effect"
WORKS = "kept and shown to work"


def screen(outcomes: Collection[Outcome]) -> str:
    complete = len(outcomes) == 3 and None not in outcomes
    return STAYS if "wrong" in outcomes else CANDIDATE if complete else COUNTS


def gate(outcomes: Collection[Outcome]) -> str:
    if len(outcomes) != 3 or None in outcomes:
        return COUNTS
    return (FAULT, LEAD, PASSED, PASSED)[list(outcomes).count("right")]


def comparison(full: Collection[Outcome], cut: Collection[Outcome]) -> str:
    if len(full) != 10 or len(cut) != 10 or None in full or None in cut:
        return COUNTS
    a, b = list(full).count("wrong"), list(cut).count("wrong")
    if a >= 3:
        return NO_RESULT
    if a == 0:
        return CANDIDATE if b == 0 else KEPT if b < 5 else WORKS
    return WORKS if b - a >= 6 else COUNTS
