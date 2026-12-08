# Draft: Review Evaluator Launch

- **Origin:** [internal] — a scope call in `review-evaluator-isolation`'s planning (the Owner, 2026-12-08, 3:50 pm CT),
  after both that unit and `review-root-placement` had excluded it.
- **Cohort:** `review-right-sizing`
- **Purpose:** Let ARC launch a local review's evaluator itself: run a configured command in the review root and take
  the result from that process, so the authoring session relays neither the result nor the disclosure.
- **State:** Draft — rough (2026-12-08). The scope is set; no design is chosen.

---

## Problem / Motivation

A local review's evaluator is launched by the session that wrote the change, and that session carries the evaluator's
result into `arc review local attest` (`code-review.md` § Local operation). `review-evaluator-isolation` has the
evaluator disclose what it loaded and has attest refuse an author's run or one that received the author's reasoning.
Both rest on an account the authoring session relays: it can drop a refused result, and nothing but the evaluator's word
says where it worked or what its brief carried. Only a launch ARC performs closes that.

## What is known (2026-12-08)

- The Owner tabled this at 1:12 pm CT as "named later alternative but not yet planned", for three reasons recorded in
  `draft-review-evaluator-isolation.md` § Decisions: it is the kind of process machinery the frontline lane's removal
  deletes, it rules out harness subagents, and it stops reads by absolute path only inside a sandbox.
- An evaluator identity already names a kind of evaluator, and `reviewRunId` the run
  (`LocalReviewEvaluatorResultSchema`), so a launched evaluator needs no new identity.
- A launched evaluator cannot be a harness subagent. So launching is a second way to run an evaluator beside
  `delegated-agent`, not its replacement, unless the design finds otherwise.

## Decided

- **Sandboxing is out** (the Owner, 2026-12-08, 3:50 pm CT). Confining a process's file reads is a mechanism of each
  operating system, and ARC supports four platforms and any harness. The configured launch command is where a project
  wraps a sandbox of its own.

## Open

- Whether the shipped default launches, or launching is opt-in beside `delegated-agent`.
- How the result and the disclosure come back from the process, and what ARC then states itself instead of asking.
- The working directory and environment ARC sets, and what it does when the command hangs or is killed.
- What trust the configured command gets, since a project setting names a program ARC runs.
- How a chunked pass launches its chunk, seam and aggregate evaluators.

## Scope boundary

- **In:** ARC launching a configured evaluator command in the review root, the directory and environment it sets, taking
  the result and the disclosure from that process, and what attest may then verify instead of trusting.
- **Not here:** the disclosure's contract and attest's refusals (`review-evaluator-isolation`). Where the root sits and
  how an abandoned one is removed (`review-root-placement`). The chunk-series driver (`chunk-scope-binding`).
  Sandboxing, decided out above.

## Coordination

- `review-evaluator-isolation` lands first; this unit builds on its disclosure and refusals.
- `local-review-default` changes the lane this is designed against, and this unit is designed after it.
- `frontline-lane-removal` deletes the frontline's command runner. The two meet in code, not in order, so there is no
  edge (the project manager's read, 2026-12-08). If this unit reuses any of that runner
  (`providers/coderabbit/executable.ts`, `process.ts`), it moves what it reuses out of the lane-named files under a
  neutral name, and whichever unit lands second re-reads the other's change.
- `review-root-placement` owns the root a launched evaluator starts in and the reaping of one whose process died.

---
