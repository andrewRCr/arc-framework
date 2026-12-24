# Draft: Merge Confirmation

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  serves.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Record a person's confirmation at an exact head, that they read the change or that the team's review
  policy is met, where a project or a person wants more than acceptance before a merge.

## Planning Continuity

- **Readiness:** maturing. The design is settled in § A person's confirmation before merge.
- **Resolved:** one record with two statements; who owes one; that it rides the merge ask and takes its own answer; its
  witness; its binding to the exact head; that no level releases it and no grant supplies it.
- **Open:** nothing in the design.
- **Next:** create-spec once `host-policy-evidence` lands.

## Problem / Motivation

A wide autonomy level, or a merge approval given ahead, takes away the person's look at a change before it merges. Some
projects need that look, or a second person's, on record. Until this unit lands, such a project uses the host's required
review, which the merge given ahead treats as a condition (`draft-errand-merge-release.md`).

## Success Signal

- Where a project's setting or a person's word owes a confirmation, the merge ask names it and takes two answers, and
  nothing merges without the confirmation or its recorded waiver.
- Where none is owed, a merge is unchanged.

## A person's confirmation before merge

Approval at a stop is acceptance, and under a wide level the person did not watch the change take shape. Where a project
or a person wants more than acceptance before a merge, one opt-in record carries it.

- **One record, two statements.** A person confirms at an exact head either that they read the revision, with feedback
  or with none, or that the team's review policy is met. ARC records the confirmation. It models no reviewers, approvals
  or counts, and never judges a policy; who may give one is the host's to enforce. A confirmation is never presented as
  independent review or as review by a second person.
- **Who owes one.** Nothing is built in. A project setting names the changes that owe one, all of them or those touching
  named paths (the pattern form a named exception uses: `draft-unit-scoped-review.md`, § The levels for a design unit),
  with the policy's text where it states one; or the person says so for one work item. The agent may recommend one in
  its ask. It never records or waives one: a waiver is the person's word, and it is recorded.
- **It rides the merge ask.** The ask names each confirmation owed and takes two answers, recorded separately: the
  confirmation, then the merge. No stop is added, and nothing merges without the confirmation or its waiver. Feedback
  the person wants acted on is direction: the run continues, and the new head owes a new read. Where a finding or an
  undecided point rides to the same ask (`spec-autonomy-levels.md`, D3.8; `draft-errand-review-release.md`), the
  person's word on it is asked first, since a reversal makes a new head and a read given before it would be spent.
- **Witness.** Where the host records a review, ARC reads it there: `host-policy-evidence` holds the merge ask while a
  review the host requires is missing, and names it. Otherwise the witness is the person's word in their own session,
  written by a verb on that word as the grant is. It is never a message from another session and never inferred from a
  merge approval.
- **Binding.** The confirmation binds the exact head and follows the merge approval: a new head asks for both again, in
  the same ask, a clean base merge included. `merge-approval-carry` would change that for both together, since after a
  clean base merge the change the person read is unchanged; that unit waits on right-sizing's counts of repeated
  approvals and may not be built. Until it lands the cost is a repeated read when a base merge makes a new head: 11 of
  172 landings since 2026-12-01 ended in clean base merges (`draft-merge-approval-carry.md`, § Evidence).
- **Levels and grants.** No level releases a confirmation and no grant supplies one, and nothing releases a merge ask
  where one is owed. This unit adds that to the conditions of the merge given ahead (`draft-errand-merge-release.md`):
  no confirmation owed.
- **Cost.** A confirmation is one record for one head of one work item, read at the merge ask and the merge. It adds
  nothing to session start or status.
- **Build.** After `host-policy-evidence` lands: that unit settles what a merge approval covers and when it ends, which
  the confirmation follows, and both change `merge.ts`. The confirmation needs neither the grant nor the Errand level. A
  clean base merge asks for a new read unless `merge-approval-carry` is built.

## Scope Boundary (Won't Do)

- It models no reviewers, approvals or counts, and never judges a policy. Who may give a confirmation is the host's to
  enforce.
- A confirmation is never presented as independent review or as review by a second person.
- No level releases a confirmation and no grant supplies one.

## Left to the Spec

- the record's fields;
- how a project's setting names the changes and sits beside `review-orchestration-right-sizing`'s review routing;
- what the merge ask shows;
- how the draft lock's release orders with it (ADR-031);
- whether a waived recommended pass in `review-orchestration-right-sizing` shares the record's shape.
