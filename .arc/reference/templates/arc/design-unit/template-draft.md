# Draft: {work-name}

<!--
  `draft-*` is the pre-PRD synthesis artifact for substantive shaping work — ephemeral by design. The file is
  deleted at PRD creation per `create-spec.md`; substantive content meant to persist (research findings,
  alternatives analysis not absorbed into the PRD) optionally graduates to a `notes-*.md` companion alongside the
  PRD at the same time. Whether a `draft-*` is created at all scales with mode and tier; the
  deletion-at-PRD-creation behavior is invariant.

  Header:
  - **Origin** — default `[internal]`; external tracker URL when applicable. Matches the corresponding
    `meta-*.md` `Origin:` value when the design unit is created. May be replaced with narrative prose describing where
    the work originated.
  - **Purpose** — substantive opening carrying the plan's own thesis (pre-PRD synthesis statement). Opens
    with a one-sentence thesis; may reference Origin from within prose.
-->

- **Origin:** [internal]
- **Purpose:** —

---

## Problem / Motivation

What are we solving and why? Frame as a problem, not a solution. Include why this matters now.

## Alternatives

Approaches considered and their trade-offs. Even brief notes on rejected alternatives help prevent revisiting the
same ground later.

- **Option A:** Description and key trade-offs
- **Option B:** Description and key trade-offs

## Unknowns and Assumptions

What don't we know yet? What are we assuming? Flag assumptions that are risky or unvalidated — these may need
investigation before committing to a PRD.

## Scope boundary (Won't Do)

What will this deliberately not do? Name the adjacent work being left out, so the spec inherits the boundary
instead of rediscovering it.

Dependencies on other work, if any.

## For the spec

Details worth keeping that would change no decision above, one line each. Reviews of the draft don't check them, and the
spec settles or drops each one. Leave this section out when it is empty.
