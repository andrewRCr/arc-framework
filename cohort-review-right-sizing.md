# Cohort: `review-right-sizing`

> _Identity and coordination record for this cohort. Membership is **derived** from each member's `Cohort`
> field — recorded here only as shared coordination, never as a roster or status table._

**Purpose:** Make the path from verification to merge lighter for the person and the agent while keeping its structure.
Each member changes one part of review and landing against one shared throughline (what must hold, the sequence for one
change, and who decides), so a part can land alone without the parts drifting apart.

---

## Coordination

`applicability-by-head-movement` retired on 2026-12-08 (the Owner, 12:54 pm CT), after being narrowed to its rule (12:30
and 12:37 pm CT). The rule for what carries a review across a moved head is binding design in
`review-orchestration-right-sizing`'s draft (§ Design, After the head moves, The rule), with its stated limits; this
record does not restate it. The question that rule left open at 6:28 pm CT, what base a hosted read or an accepted stop
is measured from when base takes one of the change's own commits while a hosted request or a stop's fix is in flight,
was decided at that unit's `create-spec` (the Owner, between 7:09 and 8:51 pm CT) and is part of the rule. The answer
was checked three times; no round met its gate, and the Owner ended the rounds at 8:51 pm CT with the last corrections
left to the spec's own review. That unit builds the rule, removes both applicability stops, and delivers the amendment
to ADR-029. Those stops stand until it lands. The rule for a hand-resolved base merge lands ahead as an Errand.

### Shared contracts

- **The throughline** (what must hold, the sequence for one change, who decides). Owner:
  `review-orchestration-right-sizing`, in `draft-review-orchestration-right-sizing.md` § Throughline. Consumers: every
  member.

- **The review posture** (the Owner, 2026-12-08). Fresh-context review is on in the shipped default for all three
  activities: planning audits, the independent verification read, and code review. Each activity has its own setting and
  its own off value; there is no master switch. `Class` sets how many passes. Each pass runs at a point that already
  exists, so the posture adds no stop, and where no subagent can run, a planning audit or the verification read is
  skipped with a note. Code review has no such skip (the Owner, 12:00 pm CT, in `local-review-default`'s planning):
  skipping it would have the session judge whether a check applies to its own commits. Its off value
  (`review.standard_sources: []`) turns code review off for the project: no review is owed, and `arc review local
  prepare` refuses there with a remedy that names the setting (the Owner, 2026-12-08, 1:43 pm CT, in
  `local-review-default`'s design review). A review under way keeps the stops the code already computes for it, which
  apply where they observe it, and it drops where none does: an Errand's, and a work unit's in another clone or admitted
  before the upgrade; a work unit's stored hosted reservation keeps its sources (`local-review-default`'s D3 and D4; the
  Owner, 7:12, 8:01, 8:31 and 9:24 pm CT). An Errand's holds too once `review-orchestration-right-sizing` lands (its
  draft, § Design, The sequence up to publication; the Owner, 8:51 pm CT). A work unit's Owner-accepted stop is honored
  before any pass today; an Errand's first pass that cannot run has no stop. `review-orchestration-right-sizing` gives
  that case an accepted stop at zero passes, at any obligation level and always by the Owner's explicit word at that
  head (the Owner, 2:29 pm CT). `arc init` states the posture and how to turn it down, as information. The reason: "a
  reviewer is never the author" is in what must hold, and with empty defaults a new install has no non-author review
  until someone configures one. Owners: `local-review-default` for code review's default; `review-activity-contracts`
  for the two audit settings. Not measured: what the posture costs a typical project in tokens. Its reach today is
  narrower than "on by default" reads: under the shipped `branch.protection: partial` an Errand commits directly to base
  with no review step (`run-errand` § Ship — partial protection) and has no stored record for a review to bind to, so
  the default reaches work units and full-protection Errands only. That is not intended (the Owner, 2026-12-08, 12:37 pm
  CT, in `local-review-default`'s planning). `local-review-default` states the limit in its draft and in `arc init`'s
  text. `partial-errand-review` designs the partial Errand's review (`c968060e`), split from
  `review-orchestration-right-sizing` (the Owner, 2026-12-11, 11:23 am CT, in its `create-spec`). The prerelease keeps
  `partial` as its default until it lands, so a new install's Errands reach base unreviewed from the prerelease until
  then (the Owner, 2026-12-11, 11:23 am CT, in project-manager.ARC).

### Soft coordination

- `frontline-lane-removal` was cut from `local-review-default` (the Owner, 2026-12-08, 3:13 pm CT; cut at 3:23 pm CT),
  after three design review loops there showed the removal is not mostly deletion, which was the reason one unit could
  hold it: stored review records are suspended work a newer CLI has to resume, and the store has no version boundary.
  `frontline-lane-removal` (`Heavy`) deletes the lane, about 13,400 gross lines, and keeps older stored records
  readable, so a review in progress carries on; the version boundary it was to start with is dropped (the Owner,
  2026-12-10, 8:13 am CT). `local-review-default` (`Heavy`, the Owner, 7:12 pm CT, for the review gate's surface a
  correct build has to navigate) keeps the shipped default and the off value, with no migration and no notice, since ARC
  has no users beyond its own projects. Neither depends on the other; both change `arc-config.yml` and the setup
  workflow's review-sources text, so whichever lands second re-reads the other's change there. Nothing replaces the
  frontline lane: a second reviewer is a no-go with a trigger in `local-review-default`'s spec.
- `review-orchestration-right-sizing` lands after `frontline-lane-removal` (its `Depends On`; the Owner, 3:15 pm CT),
  since its model assumes one lane. Its record changes follow that unit's rule that older stored records stay readable
  (the `state-storage` register's row), which replaced the version boundary on 2026-12-10; it had withdrawn its own
  "stored review shapes only gain" rule for that boundary (2026-12-08, 3:49 pm CT).
- `review-guidance-cut` and `frontline-lane-removal` both change `code-review-frontline` and `code-review-standard`.
  Whichever lands second re-reads its list against the other's change.
- `review-guidance-cut` removes only text a command or another passage already states. Text that waits on CLI work
  stays until `review-orchestration-right-sizing` ships that work.
- `review-evaluator-isolation` joined the cohort on 2026-12-08 (the Owner, 2:45 pm CT, in that unit's planning), with
  its first slice only, `Heavy`. It gains weight since local evaluators become the default reviewers, and it precedes
  `local-review-default`'s change of the shipped default, or lands with it. That order binds the shipped default only,
  not the lane's removal or this repository's setting, and `local-review-default` does not absorb it (the Owner, 12:00
  pm CT).
- `review-root-placement` is a new member (the Owner, 2:45 pm CT, in the same session): planned, `Heavy`, `P2`,
  depending on `review-evaluator-isolation`. It carries the live half of the retiring `review-checkout-lifecycle`:
  where a review checkout sits, and the worktree left registered after a crash.
- `review-evaluator-launch` is a new member (the Owner, 3:50 pm CT, in `review-evaluator-isolation`'s planning):
  planned, `Heavy`, `P2`, depending on `review-evaluator-isolation` and `local-review-default`. It lets ARC launch a
  local review's evaluator itself; sandboxing is decided out. It meets `frontline-lane-removal` in code, not in order:
  if it reuses the frontline command runner, it moves what it reuses out of the lane-named files.
- `partial-errand-review` is a new member (the Owner, 2026-12-11, 11:23 am CT, in `review-orchestration-right-sizing`'s
  `create-spec`): planned, `Heavy`, `P2`, depending on `review-orchestration-right-sizing`. It reviews a partial
  Errand's commit before it lands, and runs declared checks on a named commit's tree with that commit's own declaration,
  which right-sizing's merge gate adopts to close the limit it states.

### Cross-cohort

How the members sit against the review protocol chain and the units beside it. Read on 2026-12-08 from each unit's
draft and inbound list: a design-level read, confirmed when each unit is planned.

**The protocol chain**

- `review-source-authority`
    - `frontline-lane-removal` precedes it. Its three design sections are written against the frontline lane: the
      selection override's `lane` field and `lane-mismatch` reason; the capability re-cut, which is on `main` and goes
      with the lane, leaving its recorded hand-off to `chunk-scope-binding` moot; and the capability relocation, where
      `coderabbit-cli` is the only source that declares the frontline lane and the config schema derives a frontline
      domain. Built first, those are built and then removed.
    - Its inbound entries on frontline targets and outcomes (`c7d9455d`, `26b6845e`) go moot.
    - Its host-blocker entries (`a1ad620a`, `6b2e3859`, `3338762c`) wait on the Owner-accepted stop that
      `review-orchestration-right-sizing` designs.
    - `2b684c4c` (withdraw a prepared local review that never ran; working-memory `fc589155`) is on the main path once
      local review is the default. It is folded in `review-orchestration-right-sizing`'s draft, under The
      Owner-accepted stop (the Owner, 1:43 pm CT).
    - `local-review-default` makes hosted review an opt-in. The rule for a source list changed mid-review is
      `review-source-authority`'s inbound entry `a5a53f8e`; until it lands, the project manager times this
      repository's switch to `[delegated-agent]`. Emptying the list is not part of that rule:
      `local-review-default`'s D3 settles it (the Owner, 7:12, 7:37, 8:01, 8:31 and 9:24 pm CT): a review under way
      keeps the stops the code already computes for it where they observe it, and drops where none does.
    - No relation to `review-guidance-cut`.
- `review-activity-contracts`
    - `local-review-default` precedes it and changes two premises. The audit keys are "disabled by default" because
      both lanes ship with empty source lists. The hosted guidance trim and its parity check serve blocks this
      repository carries only while it uses a hosted reviewer.
    - `review-orchestration-right-sizing` takes its statement that head movement does not by itself void prior coverage
      (the integration part of `D7.4`) and the fourth item of its regression (`D7.6`).
    - `review-orchestration-right-sizing` takes `D7.1`, since the throughline is the stop discipline stated where
      integration runs, and the regression's fifth item. Its decision that the independent criteria read runs by
      default, except where a project turns the audit off or no fresh reader can run, has to be squared with
      `review.verification_audit` defaulting to `none`.
    - What stays that unit's: the audit activity keys and their evaluator domain (`D7.2`, `D7.3`) and the
      planning-stage stop (`D7.5`).
- `review-request-contracts`
    - `--schema` is on every review verb already (working-memory `27687548`), so `D4.4` and `D4.5` are what remain.
    - `frontline-lane-removal` removes the frontline verbs from its list, and with them one of `D4.4`'s two `targetId`
      cases.
    - `review-orchestration-right-sizing` either consumes `D4.4`'s seam (the five caller-owned routing judgments go in
      and the command derives the projection) or absorbs it, since a driver that carries requests between steps leaves
      none composed by hand. That is decided when the driver is designed, so it is built once.
- `delivery-review-cardinality`
    - Optional and triggered by field evidence. Local review by default removes its first trigger, repeated provider
      requests, for a project with no hosted source, and `review-orchestration-right-sizing` changes who decides the
      applicability its baseline relies on. No member waits on it.

**Beside the chain**

- `host-policy-evidence` builds after `review-orchestration-right-sizing` lands, since both change `merge.ts`,
  `errand-merge.ts` and `checks-await.ts`, and replaces the required-check reading that unit lands with GitHub's own
  merge state (`f56a55af`; the order, 2026-12-22, from project-manager.ARC). No relation to the other members.
- `review-operation-state-isolation` shrinks under `review-orchestration-right-sizing`. In-flight review state in the
  Git common directory leaving at teardown removes landed units' residue (`0151bc32`, `914da12d`), while stored review
  records archive as today (the Owner, 2:34 pm CT), and `03aa4c68` goes with the Candidate for the Errand and the
  singleton. What remains is skew among live units' records and a stack member's status, which stays until
  `delivery-rebuild-continuity` moves the stack. Its blocker is live today, so it does not wait for that build.
- `delivery-rebuild-continuity` moves the stack onto the head-bound model.
- `autonomy-levels` decides which of the remaining stops a level releases.

**The order (the Owner, 2026-12-08, 11:24 am CT, on the project manager's proposal: "ok - sure, that makes sense")**

- `review-orchestration-right-sizing` is no longer the protocol chain's closing pass.
- `local-review-default` builds ahead of `review-source-authority`, and the chain's first three units are re-read after
  it lands. The reason, the frontline lane, went to `frontline-lane-removal` at the split, so that unit builds ahead of
  `review-source-authority` too (its draft, Coordination).
- Planning order: `local-review-default` (with `review-evaluator-isolation` ahead of its change of the shipped default,
  or with it, and `review-root-placement` after that unit), then `review-guidance-cut`.
  `applicability-by-head-movement` was first in this order until it retired. `frontline-lane-removal` has no place in
  it yet; `review-evaluator-launch` is designed after `local-review-default` and `review-evaluator-isolation`.
- `delivery-rebuild-continuity`'s re-scope no longer waits on `review-orchestration-right-sizing`'s open question (the
  Owner, 9:04 pm CT, to the project manager: "ok, agreed"). The question was decided at that unit's `create-spec` and
  checked three times. The re-scope opens once the Errand `store-replay-linear` lands, since its checkout needs that
  Errand, and takes up the hosted-read and stop parts last, after that unit's spec has had its first review.
- Whether each build falls before or after the deadline is decided later, with its size.

### Closeout criteria

Every member has shipped and the throughline has its shipped home.

---
