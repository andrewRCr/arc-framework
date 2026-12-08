# Draft: local-review-default

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Make local review through `delegated-agent` the shipped default, make hosted review an opt-in, and
  remove the frontline lane.
- **State:** Draft — maturing (2026-12-08). The direction is decided; what replaces the lane's slot and how the removal
  lands are open.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing.
- **Class:** `Heavy`, seeded at the extraction on the scale trigger: the frontline lane is named in 37 source files
  (about 4,500 lines) and about 8,500 lines of tests, which a correct plan has to map. This unit's own planning
  confirms it.
- **Resolved (2026-12-08):** local review by default and hosted review as an opt-in. Removing the frontline lane is the
  working direction on the Owner's lean ("I lean towards going all the way, so far").
- **Open:**
    - What takes the lane's place where a project wants a second reviewer: an ordered source, or a pass rule such as
      two model families for a sensitive class.
    - What happens to stored frontline records and dispositions when the lane goes (`0811a49e`).
    - The end-to-end walk of the local-only path, owed before `review.standard_sources` changes.
- **Next:** this unit's own draft-design pass.

## Local review by default

Decided (the Owner, 2026-12-08).

- Agent review runs locally and before publication by default, through `delegated-agent`; a fresh context of
  the same model family is acceptable. Hosted review is opt-in and never assumed. The pull request is for people
  and CI. This repository's sources and the shipped default follow (`160d770a`).
- The frontline lane no longer fits as a core-path concept. Leaning: remove it, since the pre-release posture
  rules out compatibility aliases. Extra review layers are ordered sources and risk-routed rules on the one lane,
  added when a project needs one.

From the inbound entries:

- `160d770a`: without a hosted pass after publication the frontline lane is one more pass, at most a slot for another
  model. Reviewer diversity becomes a pass rule (for example, a sensitive class needs complete passes from two model
  families). Research found no norm on placement, and that review activity is configured apart from merge
  authorization.
- `70ed5312`, `0811a49e`: frontline-specific defects that go with the lane: `executeFrontlineRun` refuses replay
  (`uncertain-provider-execution`) and `assertFreshRetryAdmission` leaves no reachable retry; stale private frontline
  dispositions were selected as pending corrections (`review-fix-response-invalid`, `review-fix-response-ambiguous`).
- This repository's `review.standard_sources` is `[codex-pr,delegated-agent]` and the shipped default is empty; both
  change. Walk the local-only path end to end before the flip.

## Scope

- The shipped default for `review.standard_sources`, this repository's setting, the frontline lane's code, tests,
  methods and workflow text.

## Non-goals

- An owner-review obligation (`160d770a`, open in `review-orchestration-right-sizing`).
- A hosted provider's blocking review at merge, and hosted sources' own defects (`review-source-authority`).

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the seams between members.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second
  re-reads its list against the other's change.
- `review-source-authority` and `host-policy-evidence` design hosted review, which becomes an opt-in here.

---
