# Spec (`outline`): local-review-default

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing`'s planning on 2026-12-08; the frontline
  lane's removal was later extracted from this unit to `frontline-lane-removal`.

- **Purpose:** Make code review by a local, non-author evaluator the shipped default. `delegated-agent` becomes the
  default standard-review source, hosted review becomes something a project opts into, and `review.standard_sources: []`
  turns standard review off for work units and Errands alike.

---

## Problem / Context

ARC holds that a reviewer is never the author of the change it reviews. The shipped configuration does not deliver
that: the packaged `arc-config.yml` writes `review.standard_sources: []`, and the configuration catalog in `schema.ts`
registers `[]` as the key's default (`registryIdListField`). With an empty list, `resolveReviewPolicy` returns `no-op`
for the standard lane, so a new install gets no non-author code review until someone configures a source.

`delegated-agent` is the one standard source that needs no pull request. `REVIEW_SOURCE_CAPABILITIES` declares it for
the standard lane, whole-target or chunked, with no pull request required, while `coderabbit-pr` and `codex-pr` each
require one. It is a local evaluator in a fresh context reviewing before publication. A fresh context of the same model
family is acceptable.

The local-only path already works. On throwaway projects built with the CLI at `a6cb1bece0`, with
`review.standard_sources: [delegated-agent]` and no frontline source, two runs succeeded:

- A verified work unit went through a complete local pass, its findings, an approved fix, a fix check and convergence
  attestation to `candidate-publish-ready`.
- An Errand under `branch.protection: full` went through a pass, a fix and a fix check to a `pass-complete` lane.

Neither needed a pull request, a hosted source or a frontline source. What is missing is the default, plus two places
where the empty list does not mean off:

- `arc review local prepare` still prepares a pass on an empty list. `createLocalPolicyRequest` forces `delegated-agent`
  when the list is empty, and `validateLocalPolicyAdmission` substitutes `["delegated-agent"]` for an empty list in
  the evidence it reads. Before a pull request exists, the review it starts cannot be continued: `arc review resolve`
  naming that attempt fails in `validateConfiguredAttempts` with "attempts must be an ordered unique subsequence of
  configured sources".
- `readErrandRoutedObligation` reports `review-required` for an Errand claim with no recorded standard review, whatever
  the list says.

## Decision(s)

### D1 — The shipped default is `[delegated-agent]`

The packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`, and the catalog default in
`schema.ts` becomes `[delegated-agent]`. `readConfigSettings` fills an absent key from the catalog default, so a config
without the key gets local review, and an explicit `[]` turns standard review off (D3). Hosted sources (`coderabbit-pr`,
`codex-pr`) stay available and are never assumed: a project adds them to the list itself.

Why: it gives every new install a non-author review before publication, with no hosted reviewer and no pull request.
It does use the host lookup that publication already needs (D4).

Alternatives rejected:

- Keeping the empty default and documenting how to turn review on leaves the rule unmet by default.
- A hosted default needs a provider integration and a pull request, so it cannot be a default.

ADR: a new ADR (D8).

### D2 — Code review has no session skip

A project where no evaluator can run turns standard review off with `review.standard_sources: []`, set before a review
is prepared. The shipped texts name that setting and promise no other exit. The standard lane keeps refusing a skip
invocation: `validatePolicyCommandInput` in `review-policy-driver.ts` rejects `invocation: { mode: "skip" }` there
("frontline invocation override cannot be applied to the standard lane").

The guidance that runs the local evaluator, `code-review.md` § Local operation, says the same thing: when no fresh
context can run the evaluator, the lane is not skipped, and the session reports that it could not run.

Why: a skip decided in the moment would let the authoring session judge whether a check applies to its own commits.

A delegated planning review may be skipped with a note where no fresh context can run (`DEV-RULES.ARC` § Sub-agent
scope). Code review differs: the code under review is the session's own.

ADR: covered by the new ADR (D8).

### D3 — `[]` turns standard review off for a subject with no review recorded

**The rule.** With `review.standard_sources: []`, standard review is off for a subject that has no standard review
recorded: a work unit's Candidate, or an Errand claim, with no standard-lane progress, no review operation and no stored
standard-review reservation. That history is read from the store before a retry filters out its failed attempt, so a
zero-pass retry after a failed attempt counts as recorded. A review recorded before the list emptied behaves as it does
today, a pending prepare replays as today, and a stored reservation keeps restoring its own sources
(`applyCarriedStandardReviewReservation`). That case belongs to the rule for a source list changed mid-review (Scope
boundary).

- **Errand status.** With the list empty, `readErrandRoutedObligation` reports an Errand claim whose standard-lane
  progress reads `unrecorded` as `settled`, with a detail saying standard review is off. Today it reports
  `review-required`. A claim with recorded progress reads as today on each of its paths: a head that moved after
  earlier completed passes, and a terminal result at the current head. On the work-unit path an empty list with no
  stored reservation already behaves this way:
    - The policy returns `no-op`, and pre-publication counts that as settled (`isSettledStandard`).
    - Review status then reads the publication boundary as settled (`readUnreservedObligation`).
- **Local prepare.** With the list empty and no standard review recorded for the subject, `arc review local prepare`
  refuses before it admits or records a pass. Its remedy names `review.standard_sources`: standard review is off, and
  adding `delegated-agent` turns local review on. With a review recorded, prepare behaves as today, including its
  fallback to `delegated-agent` for a pass after material fixes.

Why: off must mean off on both vehicles for a subject nobody has reviewed. Before a pull request exists, a pass prepared
with review off starts a review that `arc review resolve` cannot continue. A review already under way meets a changed
list from the other side, and that rule is not settled here.

Alternatives rejected:

- Keeping explicit prepare working with review off needs a designed continuation through the response and successor
  passes on both vehicles.
- Leaving `[]` as it behaves today would keep both gaps: a direct prepare could still start a review that cannot be
  continued, and Errand status would keep reporting `review-required` with review off.

ADR: covered by the new ADR (D8).

### D4 — The default's reach is stated as it is

By default, code review runs for a work unit delivered as one change and for an Errand under `branch.protection:
full`. Four limits are accepted as they stand:

- **The host lookup.** When the origin URL names a repository, local prepare reads the remote branch with
  `git ls-remote` and lists pull requests with `gh pr list` (`resolveLocalPolicyTarget`, through
  `resolveChangeRequest`), and refuses if either fails: "Local review could not resolve exact change-request
  authority." Publication already creates pull requests through `gh` (the delivery GitHub host runs `gh pr create`), so
  this moves an existing requirement earlier rather than adding one. The same refusal also covers lookups that reached
  the host and found a mismatched head or base or ambiguous pull requests. The refusal now carries the lookup's own
  reason and detail. Only a `host-failure` gains the new remedy: an authenticated `gh` and a reachable origin, or, for a
  subject D3's rule covers, turning standard review off with `[]`.
- **Errand under `partial` protection (the shipped value).** It is not reviewed. `arc errand open` opens no branch and
  records no claim, so `arc review local prepare` refuses ("No single work unit or Errand is active at this checkout
  to review for."). `run-errand` § Ship — partial protection also has no review step. Nothing is reviewed by default
  today, so this is no regression.
- **Work unit with a private delivery plan.** Under the default, the policy selects local review for the plan's
  selected member before publication, and the local path cannot review a member then:
    - `prepare-work-unit` dispatches local prepare with no member selector, so `resolveLocalReviewVehicle` would
      review the root Candidate while the member stays pending.
    - A member selector needs a delivery admission (`LocalPrepareRequestSchema`). `validateLocalDeliveryAdmission`
      grants one only against a stored delivery reservation together with a matching status action, and that status
      action needs an exact open pull request. A hosted reservation can exist before publication; the status action
      cannot.

  So `arc review pre-publication` refuses instead. When its selected target is a private delivery member and the
  standard lane resolves to local review, it returns a refusal before any local pass is prepared. The remedy names
  `review.standard_sources` and the settings that work, each with the review run whole-target: `[]`, a list of hosted
  sources only, or a hosted source listed ahead of `delegated-agent`. `resolveReviewPolicy` reserves a hosted source
  before publication only in whole-target scope, and only when no local source is available or the hosted source ranks
  ahead of the first available one. The refusal stops the work-unit workflow at pre-publication, where today's empty
  list lets it go on to publish. It does not reach `arc delivery publish`, whose eligibility reads no review outcome for
  any source list; that is existing behavior and is not changed here (Scope boundary). Alternative rejected: the policy
  returning `no-op` for a delivery member, which would settle a review nobody ran.
- **Errand under `full` protection.** It is reviewed after its branch's first push and before its pull request:
  `run-errand` § Ship — full protection pushes in step 2, before it resolves review. This is no regression.

ADR: none, temporary. Each limit is current behavior that later work may change.

### D5 — What the shipped texts say

These texts state the posture as information, and `arc init` asks no question:

- `arc init`'s closing note (`buildPostInitMessage`)
- the packaged config's comments on `review.standard_sources`
- both review-sources passages of the setup workflow `01_verify-and-configure`: initial setup and the review of an
  existing configuration

Each states:

1. Code review runs locally by default, through `delegated-agent`: an evaluator in a fresh context, reviewing before
   publication.
2. It reaches a work unit delivered as one change and an Errand under `full` protection. An Errand under `partial`
   protection is not reviewed.
3. `review.standard_sources: []` turns standard review off, set before a review is prepared. The texts name no other
   exit.
4. Hosted sources are opt-in entries in the same list, and each needs its provider and a pull request.
5. A project that uses private delivery plans sets, before its first review, `[]`, a list of hosted sources only, or
   a hosted source ahead of `delegated-agent`, and reviews whole-target.
6. Local review needs an authenticated `gh` and a reachable origin when the origin names a repository.

These are shipped texts, and so are the remedies in D3 and D4 and the sentence in D2. They describe current behavior
only: no forward pointers to planned work, no work-unit names, and no statement that a limit is unintended.

ADR: none. Placing the texts is a tactical choice that follows from D1.

### D6 — No migration and no notice

A config without the key takes the new default as soon as the new CLI runs. An existing `review.standard_sources` line
is handled like any other packaged config change when ARC's files are updated. ARC has no users beyond its own
projects, and the pre-release posture allows the change in place.

ADR: none, temporary under the pre-release posture.

### D7 — Landing condition: the evaluator is kept a non-author

D1 lands only when a local review's evaluator is kept a non-author by an expected contract that the review-evaluator
isolation work delivers. Under that contract:

- the evaluator is told what it may read;
- every contributing evaluator discloses what it loaded, including each chunk, seam and aggregate evaluator in a
  chunked pass;
- the chunk and seam reports an aggregate evaluator consumes come only from the evaluators that wrote them, as each
  one's disclosure states;
- `arc review local attest` refuses a run the disclosure shows is the author's, or one that received the author's
  reasoning;
- ARC's own recovery does not hand an evaluator the author's notes.

The contract must be on the base branch when D1 lands, or land in the same change. D2 to D6 and D8 do not depend on
it. No success criterion below claims that contract's behavior.

ADR: none. This is planning order.

### D8 — A new ADR

The new ADR records:

- code review runs locally before publication by default, through a non-author evaluator;
- hosted review is an opt-in, never assumed;
- code review has no session skip, and a project turns standard review off with the off value (D2);
- the off value covers Errands as well as work units, for a subject with no review recorded (D3).

It is written with the implementation and delivered in the change that completes this work. It does not record the
frontline lane's removal: that decision is recorded with the removal's own work, which holds it in scope.

### D9 — One work unit

This is one concern: code review's shipped default and its off value. The forecast change is small, well under the
project's size marks for a spec, task list or change set. The frontline lane's removal was extracted earlier because
its stored-state problem made it a separate concern.

ADR: none for D9 or for the planning boundaries under Scope boundary. A planning boundary meets none of the ADR
criteria.

## Scope boundary (No-gos)

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **The frontline review lane stays.** Its verbs, settings and records are unchanged, and the standard off value does
  not change the frontline lane's own setting. With no frontline source configured it resolves as skipped, which is all
  the default needs.
- **No change to stored review state or record shapes.**
- **No owner-review obligation:** no setting that makes a person a required reviewer.
- **No change to hosted review.** That covers a hosted provider's blocking review at merge and the hosted sources' own
  defects.
- **No second reviewer on one change.** No setting asks for complete passes from two sources, and no local review
  record names a model. This reopens when a project asks for one.
- **No migration or notice for the changed default (D6).** Migrating a project's config when ARC's keys change is not
  done here.
- **The Errand's push and review order is unchanged.** An Errand under `partial` protection gains no review, and a
  `full`-protection Errand pushes when it does today (D4).
- **No local review of a delivery plan's members.** Pre-publication refuses them instead (D4).
- **No review check in `arc delivery publish`.** Its eligibility reads no review outcome, for any source list, today and
  after this change.
- **No change for a prepared local review cancelled before it ran.**
- **No rule for a review already recorded when the source list changes.** That includes emptying the list mid-review;
  D3 leaves that behavior as it is.
- **This repository's own setting stays.** Its `review.standard_sources` value is not changed here, and the catalog
  change does not reach it, since it names the key.
- **The evaluator's isolation is not built here (D7).**
- **The pages under `docs/`.**

## Consequences & Risks

- **Cost.** Every new install runs a local review for each work unit and each changed `full`-protection Errand. The
  token and time cost for a typical project is not measured.
- **Delivery plans regress.** On the work-unit workflow, a project with a private delivery plan stops at
  pre-publication until it sets `[]`, a hosted-only list, or a hosted source ahead of `delegated-agent`, reviewed
  whole-target. The D4 refusal and the D5 texts say how. Delivery is paused in this repository.
- **The host lookup comes earlier.** A project without an authenticated `gh` or a reachable origin now meets the
  lookup at local review rather than at publication. The D4 remedy says how to proceed.
- **Errand reach is narrower than "on by default" suggests.** Under the shipped `partial` protection an Errand gets no
  review. The texts state this (D5).
- **Silent flip on update.** A project that kept the shipped `[]` can get local review when ARC's files update, with no
  notice. This is accepted under D6.
- **Tests change with the default.** Tests and fixtures that rely on an unconfigured project resolving the standard
  lane as `no-op` either set `[]` explicitly or expect the local path. Updating them is part of this work. The existing
  test that empties the list after a material fix keeps its expectation (D3).
- **A shared file with the lane's removal.** The frontline lane's removal also changes `arc-config.yml` and the setup
  workflow's review-sources text. Whichever change lands second re-reads the other's there.

## Success Criteria

Each criterion is checked by an automated test unless it says otherwise.

1. With `review.standard_sources` absent from `arc-config.yml`, `readConfigSettings` returns `[delegated-agent]` for
   it. The packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`.
2. On a project created by `arc init` and left unconfigured, a verified, attested work unit whose author check has
   settled gets `ready / local-prepare` for the standard lane from `arc review pre-publication`. Today the same call
   settles with no standard-lane action (the policy's `no-op` stays internal, and the envelope's `policy` is `null`).
3. The end-to-end suite `publication-spine.e2e.test.ts` passes with its project helper's rewrite of the installed
   `review.standard_sources: []` removed, and no other source configured. A walk recorded at verification takes a
   verified work unit on an unconfigured `arc init` project through a complete local pass with findings, an approved
   fix and a fix check to `candidate-publish-ready`. The walk records that each evaluator run was a fresh context that
   is not the author, and that no pull request existed at any step.
4. On an unconfigured project with `branch.protection: full`, `arc review resolve` for a changed Errand returns
   `ready / local-prepare` for the standard lane, and `arc review local prepare` then admits a complete pass.
5. With `review.standard_sources: []` and no standard review recorded, `arc review local prepare` refuses for a work
   unit and for an Errand, records no pass, and its remedy names `review.standard_sources`. With a review already
   recorded, it behaves as today through the command:
    - the existing test that empties the list after a material fix still passes;
    - a pending prepare replays;
    - a zero-pass retry after a failed attempt is admitted;
    - a work unit holding a stored hosted reservation is not refused.
6. With `review.standard_sources: []`, review status for a `full`-protection Errand claim with no recorded standard
   review reports `settled`. A claim with recorded review reads as today on both of its other paths: a head that moved
   after earlier completed passes, and a terminal result at the current head. A work unit with no stored reservation
   still resolves `no-op` for its standard lane.
7. With the default list, `arc review pre-publication` for a work unit whose selected target is a private delivery
   member refuses before any local pass is prepared. The remedy names `review.standard_sources` and its three
   settings. With a hosted source listed ahead of `delegated-agent` and whole-target review, the same call reaches
   `awaiting-change-request`.
8. When the change-request lookup fails with `host-failure`, `arc review local prepare`'s refusal carries a remedy
   naming an authenticated `gh` and a reachable origin, plus `review.standard_sources: []` for a subject D3's rule
   covers. A lookup that reached the host and found a mismatched head or base, or ambiguous pull requests, refuses
   with that reason and detail and without the new remedy.
9. `arc init`'s closing note states D5's six points. A read of the packaged config's comments and of both setup-
   workflow passages finds the same six points in each, and a read of `code-review.md` § Local operation finds D2's
   sentence. None of these texts, nor the remedies in D3 and D4, names a work unit, a planned change, or "until".
10. A new ADR under `.arc/reference/adr/` records the decisions listed in D8. It is checked by reading it.

## Open items

None.

## Amendments

None.

---
