# Notes: git-read-reuse

Planning review history for this work unit's draft, kept for continuity across sessions and loops.

## Draft review — loop 1

- **Pass 1 of 2** (2026-12-07; `Class` `Heavy`): independent, headless Codex through the host's review route on a
  disposable clone at `main` `00c64171`, with the draft and its untracked upstream records copied in. Rubric:
  `assess-draft-readiness`, `assess-design-proportionality`, `design-audit`, and `source-grounding`.
    - 4 critical, 11 major, 1 minor; all 16 verified against source, none refuted. Recorded with
      `arc review adversarial record` (`draft-readiness`, pass 1).
    - Shared causes: levers sized from trace buckets without checking the code at each call site; no stated rule for
      when an answer may be reused within a command; measures without a fixed observation.
    - Approved (Owner, 11:35 am CT): all 16 as fixes, seven new design and nine local corrections, folded through
      reshaping. Fix check declined: the return to shaping supersedes these folds.
    - Stop reason: `re-entered`. The return to shaping covers phases 1, 3, 4, and 5 and the freshness rule. Scope
      change accepted: drop blob staging, put capture reuse under phase 1's rule, build no command-wide store scope,
      and close `store-cross-call-sharing` with its measurement; run by `project-manager.ARC` before reshaping
      commits to it.
    - Kept files: the reviewed draft as `d155c9a3….md` under the identity's `reviewed-versions/git-read-reuse/`; the
      prompt `e164c2df….md` and report `23fcd315….md` under the work unit's scratch `adversarial-review/`.
- **Next:** reshape, re-run readiness and the loop-exit proportionality check, then offer a fresh loop with a fresh cap
  that takes loop 1's findings as context.

---
