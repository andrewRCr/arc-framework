# Spec (`outline`): local-review-default

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing`'s planning on 2026-12-08; the frontline
  lane's removal was later extracted from this unit to `frontline-lane-removal`.

- **Purpose:** Make code review by a local, non-author evaluator the shipped default. `delegated-agent` becomes the
  default standard-review source, hosted review becomes something a project opts into, and `review.standard_sources: []`
  turns code review off for work units and Errands alike.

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
  the evidence it reads. The review it starts cannot be continued: `arc review resolve` naming that attempt fails in
  `validateConfiguredAttempts` with "attempts must be an ordered unique subsequence of configured sources".
- `readErrandRoutedObligation` reports `review-required` for an Errand head with no recorded standard review, whatever
  the list says.

## Decision(s)

### D1 — The shipped default is `[delegated-agent]`

The packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`, and the catalog default in
`schema.ts` becomes `[delegated-agent]`. `readConfigSettings` fills an absent key from the catalog default, so a config
without the key gets local review, and an explicit `[]` turns it off. Hosted sources (`coderabbit-pr`, `codex-pr`) stay
available and are never assumed: a project adds them to the list itself.

Why: it gives every new install a non-author review before publication, with no provider, pull request or setup.

Alternatives rejected:

- Keeping the empty default and documenting how to turn review on leaves the rule unmet by default.
- A hosted default needs a provider integration and a pull request, so it cannot be a default.

ADR: a new ADR (D8).

### D2 — Code review has no skip; the off value is the only exit

A project where no evaluator can run turns code review off with `review.standard_sources: []`, set before a review is
prepared. Nothing else offers a way out. The standard lane keeps refusing a skip invocation: `validatePolicyCommandInput`
in `review-policy-driver.ts` rejects `invocation: { mode: "skip" }` there ("frontline invocation override cannot be
applied to the standard lane").

Why: a skip decided in the moment would let the authoring session judge whether a check applies to its own commits.

A delegated planning review may be skipped with a note where no fresh context can run (`DEV-RULES.ARC` § Sub-agent
scope). Code review differs: the code under review is the session's own.

ADR: covered by the new ADR (D8).

### D3 — The off value turns code review off for an Errand as for a work unit

- **Errand status.** With `review.standard_sources` empty, `readErrandRoutedObligation` reports an Errand head that has
  no recorded standard review as `settled`, with a detail saying code review is off. Today it reports
  `review-required`. A head with a recorded standard review reads as today. On the work-unit path an empty list
  already behaves this way:
    - The policy returns `no-op`, and pre-publication counts that as settled (`isSettledStandard`).
    - Review status then reads the publication boundary as settled (`readUnreservedObligation`).
- **Local prepare.** With the list empty, `arc review local prepare` refuses before it admits or records a pass, and
  its remedy names `review.standard_sources`: code review is off, and adding `delegated-agent` turns local review on.
  The empty-list fallbacks to `delegated-agent` on that path go with the refusal.

Why: the off value must mean off on both vehicles, and a pass prepared with review off strands the review that started
it.

Alternative rejected: keeping explicit prepare working with review off. That needs a designed continuation through the
response and successor passes on both vehicles.

ADR: covered by the new ADR (D8).

### D4 — The default's reach is stated as it is

By default, code review runs for a work unit delivered as one change and for an Errand under `branch.protection:
full`. Three limits are accepted as they stand:

- **Errand under `partial` protection (the shipped value).** It is not reviewed. `arc errand open` opens no branch and
  records no claim, so `arc review local prepare` refuses ("No single work unit or Errand is active at this checkout
  to review for."). `run-errand` § Ship — partial protection also has no review step. Nothing is reviewed by default
  today, so this is no regression.
- **Work unit with a private delivery plan.** It is blocked before publication, where today's empty list lets it
  publish:
    - The policy returns `ready / local-prepare` for the selected member.
    - Local prepare of a member needs a delivery admission (`LocalPrepareRequestSchema`).
    - `validateLocalDeliveryAdmission` grants one only against a stored delivery reservation and a matching status
      action, and neither exists before publication.

  The block is accepted with a remedy: wherever such a member's review stops before publication for want of a delivery
  admission, the refusal names `review.standard_sources` and two ways forward. Code review can be turned off with
  `[]`, or a hosted source can be named first. This is a regression for a project that uses delivery plans.
  Alternative rejected: having the policy return `no-op` for a delivery member, which is new mechanism in the delivery
  path.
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
3. `review.standard_sources: []` turns code review off, set before a review is prepared, and there is no other exit.
4. Hosted sources are opt-in entries in the same list, and each needs its provider and a pull request.
5. A project that uses delivery plans turns code review off or names a hosted source before its first review.

These are shipped texts, and so are the D3 and D4 remedies. They describe current behavior only: no forward pointers
to planned work, no work-unit names, and no statement that a limit is unintended.

ADR: none. Placing the texts is a tactical choice that follows from D1.

### D6 — No migration and no notice

A config without the key takes the new default as soon as the new CLI runs. A project whose config still holds the
shipped `review.standard_sources: []` line takes `[delegated-agent]` at its next `arc update`. `mergeFileContents`
takes the packaged file when the project's copy equals its stored baseline, and otherwise merges the packaged change
into lines the project left alone, so an untouched `[]` cannot be told from a chosen one. ARC has no users beyond its own
projects, and the pre-release posture allows the change in place.

ADR: none, temporary under the pre-release posture.

### D7 — Landing condition: the evaluator is kept a non-author

D1 lands only when a local review's evaluator is kept a non-author by an expected contract that the review-evaluator
isolation work delivers. Under it, the evaluator discloses what it loaded, and `arc review local attest` refuses a run
the disclosure shows is the author's or one that received the author's reasoning. The contract must be on the base
branch when D1 lands, or land in the same change. D2 to D6 and D8 do not depend on it. No success criterion below
claims that contract's behavior.

ADR: none. This is planning order.

### D8 — A new ADR

The new ADR records:

- code review runs locally before publication by default, through a non-author evaluator;
- hosted review is an opt-in, never assumed;
- the off value is the only exit, and code review has no skip (D2);
- the off value covers Errands as well as work units (D3).

It is written with the implementation and delivered in the change that completes this work. It does not record the
frontline lane's removal; that removal is not built here (Scope boundary), and its ADR disposition is made with it.

### D9 — One work unit

This is one concern: code review's shipped default and its off value. The forecast change is small, well under the
project's size marks for a spec, task list or change set. The frontline lane's removal was extracted earlier because
its stored-state problem made it a separate concern.

ADR: none for D9 or for the planning boundaries under Scope boundary. A planning boundary meets none of the ADR
criteria.

## Scope boundary (No-gos)

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **The frontline review lane stays.** Its verbs, settings and records are unchanged. With no frontline source
  configured it resolves as skipped, which is all the default needs.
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
- **No local review of a delivery plan's members (D4).**
- **No change for a cancelled review.** A local review prepared and then cancelled before it ran keeps its effect: it
  still blocks another source and an Owner-accepted stop at its head. Neither the accepted stop's reach nor a
  conditional approval that a cancelled pass consumed changes. With local review the default, that trap is on the main
  path. The way around it is unchanged: run and attest a prepared review, cancel it only to run it again, or leave it
  behind by moving to a new head.
- **No rule for a source list that changes while a review is in flight.** That includes turning code review off after a
  prepare.
- **This repository's own setting stays.** Its `review.standard_sources` value (`[codex-pr,delegated-agent]`) is not
  changed here, and the catalog change does not reach it, since it names the key.
- **The evaluator's isolation is not built here (D7).** That covers what the evaluator may read, its disclosure, and
  attest's refusals.
- **The pages under `docs/`.**

## Consequences & Risks

- **Cost.** Every new install runs a local review for each work unit and each `full`-protection Errand. The token and
  time cost for a typical project is not measured.
- **Delivery plans regress.** A project with a private delivery plan is blocked before publication until it turns code
  review off or names a hosted source. The D4 remedy and the D5 texts say how. Delivery is paused in this repository.
- **Errand reach is narrower than "on by default" suggests.** Under the shipped `partial` protection an Errand gets no
  review. The texts state this (D5).
- **Silent flip on update.** A project that kept the shipped `[]` gets local review at its next `arc update` with no
  notice. This is accepted under D6.
- **Tests change with the default.** Tests and fixtures that rely on an unconfigured project resolving the standard
  lane as `no-op` either set `[]` explicitly or expect the local path. Updating them is part of this work.

## Success Criteria

Each criterion is checked by an automated test unless it says otherwise.

1. With `review.standard_sources` absent from `arc-config.yml`, `readConfigSettings` returns `[delegated-agent]` for
   it. The packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`.
2. On a project created by `arc init` and left unconfigured, a verified, attested work unit gets
   `ready / local-prepare` for the standard lane from `arc review pre-publication`, where today it gets `no-op`.
3. The end-to-end suite `publication-spine.e2e.test.ts` drives an `arc init` project from attestation through local
   review to publication. Today its project helper rewrites the installed `review.standard_sources: []` to
   `[delegated-agent]` first. With that rewrite removed, the suite passes, and no other source is configured.
4. On an unconfigured project with `branch.protection: full`, `arc review local prepare` admits a complete pass for an
   open Errand.
5. With `review.standard_sources: []`, `arc review local prepare` refuses for a work unit and for an Errand. It
   records no pass, and its remedy names `review.standard_sources`.
6. With `review.standard_sources: []`, review status for a `full`-protection Errand head with no recorded standard
   review reports `settled`, not `review-required`. A work unit's standard lane still resolves `no-op`.
7. With the default list, a work unit with a private delivery plan meets a refusal on its way to local review of its
   member before publication. The refusal names `review.standard_sources` and both ways forward.
8. `arc init`'s closing note states D5's five points. A read of the packaged config's comments and of both setup-
   workflow passages finds the same five points in each. None of these texts, nor the D3 and D4 remedies, names a work
   unit, a planned change, or "until".
9. A new ADR under `.arc/reference/adr/` records the decisions listed in D8. It is checked by reading it.
10. This repository's `.arc/system/arc-config.yml` still reads `review.standard_sources: [codex-pr,delegated-agent]`.

## Open items

- **Where the D4 remedy goes.** The refusal that carries it is found by tracing a delivery member from
  `ready / local-prepare` into `arc review local prepare`. D4 fixes the behavior; only the code site is open.

## Amendments

None.

---
