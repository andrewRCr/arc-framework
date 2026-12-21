# Spec (`outline`): local-review-default

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing`'s planning on 2026-12-08; the frontline
  lane's removal was later extracted from this unit to `frontline-lane-removal`.

- **Purpose:** Make code review by a local, non-author evaluator the shipped default. `delegated-agent` becomes the
  default standard-review source, hosted review becomes something a project opts into, and `review.standard_sources: []`
  turns standard review off for design units and Errands alike.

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
`review.standard_sources: [delegated-agent]`, two runs succeeded:

- A verified design unit went through a complete local pass, its findings, an approved fix, a fix check and convergence
  attestation to `candidate-publish-ready`.
- An Errand under `branch.protection: full` went through a pass, a fix and a fix check to a `pass-complete` lane.

Neither needed a pull request or a hosted source. What is missing is the default, plus three places where the empty list
does not mean off:

- `arc review local prepare` still prepares a pass on an empty list. `createLocalPolicyRequest` forces `delegated-agent`
  when the list is empty, and `validateLocalPolicyAdmission` substitutes `["delegated-agent"]` for an empty list in
  the evidence it reads.
- A policy request that carries a recorded attempt is rejected on an empty list before the lane can resolve:
  `validateConfiguredAttempts` fails it with "attempts must be an ordered unique subsequence of configured sources". So
  `arc review resolve` naming an Errand's recorded attempt fails, and so does pre-publication's composition for a design
  unit that retains one.
- `readErrandRoutedObligation` reports `review-required` for an Errand claim with no recorded standard review, whatever
  the list says, while `arc review resolve` returns `no-op` for it, which `run-errand` takes as completing the lane
  before the pull request. The two disagree.

## Decision(s)

### D1 — The shipped default is `[delegated-agent]`

The packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`, and the catalog default in
`schema.ts` becomes `[delegated-agent]`. `readConfigSettings` fills an absent key from the catalog default, so a config
without the key gets local review, and an explicit `[]` turns standard review off (D3). Hosted sources (`coderabbit-pr`,
`codex-pr`) stay available and are never assumed: a project adds them to the list itself.

Why: it gives every new install a non-author review before publication, with no hosted reviewer and no pull request.
It does use the origin and host lookups that publication already needs (D4).

Alternatives rejected:

- Keeping the empty default and documenting how to turn review on leaves the rule unmet by default.
- A hosted default needs a provider integration and a pull request, so it cannot be a default.

ADR: a new ADR (D8).

### D2 — Code review has no session skip

A project where no evaluator can run turns standard review off with `review.standard_sources: []`, which takes effect as
D3 states. The shipped texts name that setting and promise no other exit. The standard lane keeps refusing a skip
invocation: `StandardReviewSourceInvocationSchema` and `validatePolicyCommandInput` reject
`invocation: { mode: "skip" }` ("skip invocation cannot be applied to the standard lane").

The guidance that runs the local evaluator, `code-review.md` § Local operation, in the package and in this
repository's installed copy, says the same thing: when no fresh context can run the evaluator, the lane is not skipped,
and the session reports that it could not run.

Why: a skip decided in the moment would let the authoring session judge whether a check applies to its own commits.

A delegated planning review may be skipped with a note where no fresh context can run (`DEV-RULES.ARC` § Sub-agent
scope). Code review differs: the code under review is the session's own.

ADR: covered by the new ADR (D8).

### D3 — `[]` turns standard review off

**The rule.** With `review.standard_sources: []`, no standard review is owed or admitted for a design unit or an Errand.
One case keeps today's behavior: a design unit whose publication boundary holds a standard-review reservation keeps its
reserved sources where the code applies them today: in pre-publication's composition
(`applyCarriedStandardReviewReservation`), the singleton's review status, the hosted request's admission and the
findings response, since hosted review does not change here. A reserved singleton's prepare keeps the empty-list
fallback (Local prepare, below). Direct `arc review resolve` for a design unit reads the live list, today and after this
change, so with an empty list it returns `no-op` for a reserved design unit too; today it fails the list check.

- **The policy.** With an empty list, `resolveReviewPolicy` resolves the standard lane `no-op` before it checks the
  request against the list: neither recorded attempts (`validateConfiguredAttempts`) nor a forced source fail it. That
  settles `arc review resolve` for an Errand, including one whose caller keeps the Owner's forced source, and
  pre-publication's composition for a design unit, with or without recorded attempts. How that `no-op` ranks against an
  Owner-accepted stop is not changed here; no pass is owed either way.
- **Local prepare.** `arc review local prepare` refuses a fresh admission. Its remedy names `review.standard_sources`:
  standard review is off, and adding `delegated-agent` turns local review on. The remedy is text in the refusal's
  message and hands back no command, since whether review runs is the project's choice; the review step
  (`arc review pre-publication` for a design unit, `arc review resolve` for an Errand), run again at the head that
  choice leaves, follows the setting as it then stands. The config file is reviewable content, so on a verified design
  unit a committed change to it first brings pre-publication's existing Candidate refusal, with that refusal's own
  remedy. The empty-list fallback to `delegated-agent`, in `createLocalPolicyRequest` and
  `validateLocalPolicyAdmission`, stays only for a design unit holding a stored reservation, so that its prepare is
  today's.
- **The findings response.** With an empty list and no stored reservation, the response projects no successor: no
  next pass and no ceiling decision (`projectFixConsequence`, fed by `readResponsePassAssessment`). Today it counts
  `delegated-agent` as selectable on an empty list. With a stored reservation, it projects as today.
- **Errand status.** With an empty list, `readErrandRoutedObligation` reports `settled`, with a detail saying standard
  review is off, in place of `review-required` and `approval-required`. Every other result stays as today, including
  any refusal it reaches before the policy runs. `run-errand`'s instruction after a base reconcile, in the package and
  in this repository's installed copy, says a `settled` result there completes the lane at that head for the reason
  its detail gives: review carried from an earlier reviewed head, review converged at that head, or standard review
  off. Today it reads every `settled` result as carried.
- **Design-unit status.** No change of its own: with the policy at `no-op`, pre-publication counts the lane settled
  (`isSettledStandard`), so once the Candidate's other prerequisites are settled it settles the publication boundary
  with no reservation, which `readUnreservedObligation` reads as settled.

**A review under way.** The change writes no rule to carry a review under way across the list's change. Apart from
the policy's checks against the list, which an empty list no longer applies, it removes no stop the code computes for
one: among them prepare's replay of an admitted operation, pre-publication's and `arc publish`'s checks of lane
progress, the evidence check on a findings result with no approved dispositions, Errand status's refusals before the
policy runs, and the host's own review verdict. A prepare that read the list before it emptied counts as admitted once
its lane attempt is recorded.

Until `review-orchestration-right-sizing` lands, a review under way holds only where one of those stops observes it.
There the stop fails closed. Recovering means running, cancelling or answering the pending work and re-running what
the stop points back to, which can take more than one re-run while the work stays pending; some stops, the evidence
check's among them, name no command. Where no stop observes the review, it drops. That is a stated limit:

- **Loss:** the review under way, which ends unfinished.
- **Where:** known places, not a complete list:
    - an Errand's review (D4's sixth limit);
    - a design unit's in another clone, since a pending pass's execution record stays in the clone that admitted it
      (`in-flight-state-store.ts`);
    - a design unit's pass admitted after `arc publish` released its lane lock and before a resumed
      `integrate-design-unit` opens the pull request, since the resume starts at the push without publishing again;
    - a pass admitted on a failed configuration read (Consequences).
- **When:** only while a review is under way and the list is emptied, a configuration read fails, or the upgrade meets
  a pass that today's prepare admitted under `[]` through its fallback. Frequency: unmeasured. One owner working from
  one clone, who leaves the list alone during a review, never meets it.
- **Route to closing:** within one clone, `review-orchestration-right-sizing`, whose closure reads the looks recorded
  at the head and not the list as it stands, a resumed publication included (its draft, § Design, The sequence up to
  publication and After the head moves). For another clone, the personal capture "Make an in-flight local review
  visible to another clone of the same design unit" (`2018e794`), since the state-storage register keeps review
  operations machine-local by decision. Today's `[]` prepare fallback has the same windows.

Review status reaches either vehicle's obligation only once an exact pull request is open at the subject's head
(`createReviewStatusPort`); before then it reports `blocked`, on every source list.

Why: off must mean off on both vehicles, without a rule that carries a review across the change, and where the code
already stops on a review under way that stop stays. Before a pull request exists, a pass prepared with review off
starts a review that `arc review resolve` cannot continue, and today resolve and Errand status disagree about a claim
under `[]`.

Alternatives rejected:

- Letting a review already recorded run on after the list empties needs a test of what a subject has recorded, which the
  code does not define: an interrupted prepare and a successor Candidate's inherited passes each fall on both sides of
  any simple test.
- Keeping explicit prepare working with review off needs a designed continuation through the response and successor
  passes on both vehicles.
- Holding an Errand's review under way needs Errand status to tell open work at the exact head from a review merely
  owed, and `run-errand`'s ordinary route to stop on it: a change to Errand sequencing for every source list (D4).

ADR: covered by the new ADR (D8).

### D4 — The default's reach is stated as it is

By default, code review runs for a design unit delivered as one change and for a changed Errand under
`branch.protection: full`. Six limits are accepted as they stand:

- **The origin.** `arc review pre-publication` resolves the origin's repository coordinates before it resolves review
  and refuses without them (`composePrePublicationReviewRequest`, through its target adapter). A design unit's review,
  local or not, therefore needs an origin that names a repository, as publication does. Direct
  `arc review local prepare` tolerates a missing origin and reviews against a local target, but the design-unit
  workflow's route before publication reaches it only through pre-publication. After publication,
  `integrate-design-unit` dispatches it from a status action, with a pull request open.
- **The host lookup.** When the origin URL names a repository, local prepare reads the remote branch with
  `git ls-remote` and lists pull requests with `gh pr list` (`resolveLocalPolicyTarget`, through
  `resolveChangeRequest`). Once the lookup has bound a repository, a blocked or ambiguous result refuses: "Local review
  could not resolve exact change-request authority." A lookup that binds no repository leaves prepare on a local target.
  Publication already creates pull requests through `gh` (the delivery GitHub host runs `gh pr create`), so this moves
  an existing requirement earlier rather than adding one. The refusal changes in two ways: it reports what the lookup
  returned, the lookup's own remedy text included where it gives one, and for a `host-failure` it adds a remedy, text in
  its message as D3's is, listing what to check without claiming which one failed: an authenticated `gh`, a reachable
  origin, and the commits the detail names in the local repository; or turning standard review off with `[]`, which D3
  qualifies for a review under way and for a stored hosted reservation. A `host-failure` can come from a local Git error
  as well as from the host: the GitHub port's ancestry check runs `git merge-base` locally.
- **Errand under `partial` protection (the shipped value).** It is not reviewed. `arc errand open` opens no branch and
  records no claim, so `arc review local prepare` refuses ("No single work item is active at this checkout to review
  for."). `run-errand` § Ship — partial protection also has no review step. Nothing is reviewed by default today, so
  this is no regression.
- **Design unit with a private delivery plan.** Under the default, the policy selects local review for the plan's
  selected member before publication, and the local path cannot review a member then:
    - `prepare-design-unit` dispatches local prepare with no member selector, so `resolveLocalReviewVehicle` would
      review the root Candidate while the member stays pending.
    - A member selector needs a delivery admission (`LocalPrepareRequestSchema`). `validateLocalDeliveryAdmission`
      grants one only against a stored delivery reservation together with a matching status action, and that status
      action needs an exact open pull request. A hosted reservation can exist before publication; the status action
      cannot.

  So `arc review pre-publication` refuses instead. When its selected target is a private delivery member and the
  standard lane resolves to local review, it returns a refusal before any local pass is prepared. The remedy names
  `review.standard_sources` and the two settings that work: `[]`, at any review scope; or a hosted source listed ahead
  of `delegated-agent`, with the review run whole-target. It also says to prepare the members again after the change,
  since a committed change to the setting leaves them behind the branch. `resolveReviewPolicy` reserves a hosted source
  before publication only in whole-target scope and only when it ranks ahead of the first available local source. The
  saved reservation keeps the whole list, and the pass after material fixes needs `delegated-agent` in it
  (`selectMaterialFixReviewSources`), so a list of hosted sources only would reach publication and then strand that
  pass. The refusal stops the design-unit workflow at pre-publication, where today's empty list lets it go on to
  publish. It does not reach `arc delivery publish`, whose eligibility reads no review outcome for any source list; that
  is existing behavior and is not changed here (Scope boundary). Alternative rejected: the policy returning `no-op` for
  a delivery member, which would settle a review nobody ran.
- **Errand under `full` protection.** A changed one is reviewed after its branch's first push and before its pull
  request: `run-errand` § Ship — full protection pushes in step 2, before it resolves review. One with no tracked change
  closes without shipping and without review (`run-errand` § Ship). This is no regression.
- **An Errand's review under way when the list empties.** It drops: `arc review resolve` returns `no-op` from the
  attempts its caller supplies, `run-errand` completes the lane on that result, and Errand status settles a pending or
  unanswered result at the exact head, including a findings result whose host thread is still unsettled;
  `arc review respond` still offers that thread's `ready-to-settle / settle-hosted` action. What still stops it: a host
  reply that an earlier head's result owes (`pendingHostedSettlement`), a mismatched ceiling override where status
  refuses before the policy runs, the other stops D3 keeps, the host's own review verdict, which `run-errand` surfaces
  at the final head, and the Owner's integration approval. The ordinary route does not surface an unresolved host
  thread: it can stay open, and it blocks the merge only where the host itself requires threads to be resolved. An
  operation admitted before the switch can still be run and attested from its prepare reply or a replay at the head it
  was admitted for; once the CLI has been upgraded since the admission, only from a replay, which records the new
  version. A switch committed on the Errand's branch moves its head, and attest then returns `stale-target`;
  `arc review local cancel`, which reads the operation's own target, still ends it. The Errand's lane no longer waits on
  it, and nothing is added to stop it. It needs a project to empty the list during an Errand's review, a pass admitted
  under `[]` before the upgrade, or a pass admitted on a failed configuration read. `review-orchestration-right-sizing`
  makes it hold: its closure reads the looks recorded at the head, not the list as it stands (its draft, § Design, The
  sequence up to publication; folded from `037c7786`, the Owner, 8:51 pm CT). Until that unit lands, the loss is as
  stated here.

ADR: none, temporary. The limits describe behavior after this change. The fourth limit's refusal and the sixth limit come
from this change, and the sixth holds until `review-orchestration-right-sizing` lands; the rest are current behavior
that later work may change.

### D5 — What the shipped texts say

These texts state the posture as information, and `arc init` asks no question:

- `arc init`'s closing note (`buildPostInitMessage`)
- the packaged config's comments on `review.standard_sources`, and the same comments in this repository's installed
  `.arc/system/arc-config.yml`, which keeps its own value
- both review-sources passages of the setup workflow `01_verify-and-configure`, initial setup and the review of an
  existing configuration, in the package and in this repository's installed copy under `.arc/`, which the
  package-project sync rule keeps in step

Each states, in the terms of the decision named:

1. Code review runs locally by default, through `delegated-agent`: an evaluator in a fresh context, reviewing before
   publication (D1).
2. A design unit delivered as one change and a changed Errand under `full` protection are reviewed; an Errand under
   `partial` protection is not (D4).
3. `review.standard_sources: []` turns standard review off. A review already under way can still stop the work until
   it is run, cancelled or answered, and a design unit holding a stored hosted reservation keeps it. No other exit is
   named (D2, D3).
4. Hosted sources are opt-in entries in the same list, and each needs its provider and a pull request (D1).
5. The settings a project that uses private delivery plans chooses before its first review (D4, the delivery remedy).
6. The origin and host access local review needs (D4, the origin and the host lookup).

The setup workflow's statement that its review-source and merge-guard choices "default off" changes to say that standard
review is on by default while the merge lock stays off, and the test in `review-gate-workflows.test.ts` that asserts the
old wording against both copies changes with it.

These are shipped texts, and so are the remedies in D3 and D4 and the sentence in D2. They describe current behavior
only: no forward pointers to planned work, no design-unit names, and no statement that a limit is unintended.

ADR: none. Placing the texts is a tactical choice that follows from D1.

### D6 — No migration and no notice

A config without the key takes the new default as soon as the new CLI runs. When ARC's files are updated,
`mergeFileContents` replaces a packaged file whose whole content still equals its recorded baseline with the new
packaged file, and merges one that has diverged, so an existing `review.standard_sources` line can change or stay.
Where a baseline is recorded, a project whose own line differs from both the old and the new packaged line gets a
merge conflict there, which `arc update` reports for it to resolve; with no recorded baseline, `applyMerge` keeps the
local file. ARC has no users beyond its own projects, and the pre-release posture allows
the change in place.

ADR: none, temporary under the pre-release posture.

### D7 — Landing condition: the evaluator is kept a non-author

D1 lands only with the contract that keeps a local review's evaluator a non-author. The base branch holds it (ADR-045):
`arc review local attest` decides from the evaluators' disclosures (`checkLocalAttestDisclosure`), so that

- a run that is the author's own never counts as the review, and no acceptance changes that;
- a run that the caller's reasoning reached counts only with the Owner's acceptance of that exact result.

Three cases stay open, since a submitted disclosure cannot show them: a report or final result altered under its
evaluator's name before `arc review local attest`; a later pass handed an earlier report the lane never recorded; and
an aggregate whose list of contributors omits one, since ARC keeps no record of a chunk. The first two close when ARC
hands an evaluator its inputs and takes its results itself, which `review-evaluator-launch` builds (its inbound entry
`ceddf895`); the third closes with `chunk-scope-binding`'s driver (its inbound entries `6e3cb941` and `84e06486`).
Loss under this default: a local review can count though its result was altered, though it reviewed earlier findings
the lane never recorded, or though a contributor was missing. Frequency: unmeasured. `review-evaluator-launch` depends
on this unit, and D1 waits for none of the three (the Owner, 2026-12-08, 6:22 and 9:24 pm CT).

D2 to D6 and D8 do not depend on the contract. No success criterion below claims its behavior.

ADR: none. ADR-045 records the contract.

### D8 — A new ADR

The new ADR, numbered 052, records:

- code review runs locally before publication by default, through a non-author evaluator;
- hosted review is an opt-in, never assumed;
- code review has no session skip, and a project turns standard review off with the off value (D2);
- the off value turns standard review off for design units and Errands; a review under way keeps the stops the code
  already computes for it, and a stored hosted reservation keeps its sources (D3).

It is written with the implementation and delivered in the change that completes this work. It does not record the
frontline lane's removal, which ADR-046 records.

### D9 — One design unit

This is one concern: code review's shipped default and its off value. The forecast change is small in lines. Its
weight is the review gate's surface, which a correct build has to navigate: prepare's admission, replay and retry,
stored reservations, the Errand status branches and delivery admission. The Class is `Heavy` for that reason. The
frontline lane's removal was extracted earlier because its stored-state problem made it a separate concern.

ADR: none for D9 or for the planning boundaries under Scope boundary. A planning boundary meets none of the ADR
criteria.

## Scope boundary (No-gos)

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **No change to stored review state or record shapes.**
- **No owner-review obligation:** no setting that makes a person a required reviewer.
- **No change to hosted review.** That covers a hosted provider's blocking review at merge, the hosted sources' own
  defects and a stored hosted reservation (D3).
- **No second reviewer on one change.** No setting asks for complete passes from two sources, and no local review
  record names a model. This reopens when a project asks for one.
- **No migration or notice for the changed default (D6).** Migrating a project's config when ARC's keys change is not
  done here.
- **The Errand's push and review order is unchanged.** An Errand under `partial` protection gains no review, and a
  `full`-protection Errand pushes when it does today (D4).
- **No local review of a delivery plan's members.** Pre-publication refuses them instead (D4).
- **No review check in `arc delivery publish`.** Its eligibility reads no review outcome, for any source list, today and
  after this change.
- **The cancel rule is not this unit's.** A prepared local review cancelled before it ran blocks another source and an
  Owner-accepted stop at its head. Its fix, the reach of an Owner-accepted stop, and the fate of a conditional approval
  that a cancelled pass consumed are designed in `review-orchestration-right-sizing` (`2b684c4c`, `bda801cf`,
  `982cfcf5`).
- **No rule for other changes to the source list mid-review.** D3 settles emptying it; any other change made while a
  review is under way behaves as today, and its rule is `review-source-authority`'s (`a5a53f8e`).
- **This repository's own setting stays.** Its `review.standard_sources` value is not changed here, and the catalog
  change does not reach it, since it names the key. The project manager switches it to `[delegated-agent]` at a moment
  when no live unit's review state names a hosted source: an attempt, a reservation or a pending request.
- **The evaluator's isolation is not built here (D7).**
- **The pages under `docs/`.**

## Consequences & Risks

- **Cost.** Every new install runs a local review for each design unit and each changed `full`-protection Errand. The
  token and time cost for a typical project is not measured.
- **A cancelled prepared review blocks its head.** Local review ships as the default with this known: a prepared
  review is run and attested, or cancelled only to be run again, or left behind by a new head (Scope boundary).
- **Delivery plans regress.** On the design-unit workflow, a project with a private delivery plan stops at
  pre-publication until it changes the setting as the D4 refusal says. The D5 texts say so too. Delivery is paused in
  this repository.
- **The host lookup comes earlier.** A project without an authenticated `gh` or a reachable origin now meets the
  lookup at local review rather than at publication. The D4 remedy says what to check.
- **Errand reach is narrower than "on by default" suggests.** Under the shipped `partial` protection an Errand gets no
  review. The texts state this (D5).
- **Emptying the list can drop a review under way.** Where a stop observes it, it holds until it is run, cancelled or
  answered, and a stored hosted reservation keeps its sources. Where none does, it drops, a stated limit with its known
  places and routes to closing (D3, D4).
- **A failed configuration read turns review on, silently.** On a read error `readConfigSettings` applies the catalog
  defaults and returns a warning, which `arc review local prepare` and `arc review resolve` drop. So after D1 review asks
  for a local pass even where the file says `[]`, and nothing reports the failed read; today the same failure turns
  review off, even for a project with a non-empty list. A pass admitted then is a review under way once the file reads
  `[]` again: it holds where a stop observes it and drops otherwise, an Errand's included (D3, D4). Frequency:
  unmeasured; it needs a transient read error at admission. It runs a review the project turned off and never skips one
  it wants, and the pass it starts is visible to the session. No refusal or warning is added.
- **Silent flip on update.** A project that kept the shipped `[]` can get local review when ARC's files update, with no
  notice, and one with its own list can get a merge conflict on that line to resolve. This is accepted under D6.
- **Tests change with the default.** Tests and fixtures that rely on an unconfigured project resolving the standard
  lane as `no-op` either set `[]` explicitly or expect the local path. The existing test that empties the list after a
  material fix and expects local prepare's fallback changes to expect the refusal (D3). Updating them is part of this
  work.

## Success Criteria

Each criterion is checked by an automated test unless it says otherwise. `notes-local-review-default.md` lists the
cases found in review for criteria 5 to 9, each with its command.

1. With `review.standard_sources` absent from `arc-config.yml`, `arc config status` reports `[delegated-agent]` for it.
   The packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`.
2. On a project created by `arc init`, with an origin that names a repository and nothing else configured, a verified,
   attested design unit whose author check has settled gets `ready / local-prepare` for the standard lane from
   `arc review pre-publication`. Today the same call settles with no standard-lane action (the policy's `no-op` stays
   internal, and the envelope's `policy` is `null`).
3. The end-to-end suite `publication-spine.e2e.test.ts` passes with its project helper's rewrite of the installed
   `review.standard_sources: []` removed, and no other source configured. A walk recorded at verification takes a
   verified design unit on an `arc init` project with an origin and nothing else configured through a complete local
   pass with findings, an approved fix and a fix check to `candidate-publish-ready`. The walk records that each
   evaluator run was a fresh context that is not the author, and that no pull request existed at any step.
4. On a project with an origin and `branch.protection: full` and nothing else configured, `arc review resolve` for a
   changed Errand returns `ready / local-prepare` for the standard lane, and `arc review local prepare` then admits a
   complete pass.
5. With `review.standard_sources: []` and no admitted operation, `arc review local prepare` refuses a fresh admission
   for a design unit and for an Errand, records no pass, and its remedy names `review.standard_sources`, for a fresh
   subject and for one with a recorded pass after material fixes. With an admitted operation, its lane attempt recorded,
   it replays that operation as today; an operation record with no lane attempt meets the refusal. For a design unit
   holding a stored standard-review reservation, it behaves as today.
6. With `review.standard_sources: []` and an exact pull request open at the subject's head, review status reports
   `routedObligation.state` as `settled` for a `full`-protection Errand claim in place of `review-required` and
   `approval-required`: with no recorded progress, with recorded passes at a moved head, with a pending or unanswered
   result at its head, including a findings result whose host thread is unsettled, and at its ceiling with no override.
   A claim whose earlier head's result still owes a host reply keeps today's refusal, and one at its ceiling with a
   mismatched override keeps any refusal its status path reaches before the policy runs; where the policy runs first, it
   settles. For a design unit with no stored reservation and its other prerequisites settled, including one that retains
   a local attempt, `arc review pre-publication` returns `candidate-publish-ready` with no reservation, and review
   status, once its pull request is open, reports `routedObligation.state` as `settled`. With a findings response
   pending, pre-publication keeps today's stop until it is performed.
7. With `review.standard_sources: []`, `arc review resolve` for an Errand returns `no-op` for the standard lane, with a
   recorded attempt that passes the evidence check and with the Owner's forced source; a findings result with no
   approved dispositions keeps today's refusal. For a subject with no stored reservation, a findings response to a
   result admitted before the list emptied, with a material fix in its proposal, projects no successor: no next pass and
   no ceiling decision. For a design unit holding a stored hosted-first reservation, it projects as today. For a design
   unit holding a stored hosted reservation, `arc review pre-publication` recomposing from a pending boundary returns an
   envelope whose reservation keeps its sources in order, and direct `arc review resolve` returns `no-op` for the
   standard lane.
8. With the default list, `arc review pre-publication` for a design unit whose selected target is a private delivery
   member refuses before any local pass is prepared, and its remedy names `review.standard_sources` and the two
   settings D4 lists. With the Candidate's other prerequisites settled:
    - with a hosted source listed ahead of `delegated-agent` and whole-target review, the same call returns
      `candidate-publish-ready` for the selected member, with a reservation for that hosted source bound to the
      delivery plan, in the envelope and in the stored boundary;
    - with `[]` and chunked review, a fresh private member reaches `candidate-publish-ready` with no reservation.
9. When the change-request lookup has bound a repository and returns `host-failure`, `arc review local prepare`'s
   refusal reports the lookup's detail and carries D4's remedy, for a host error and for a local `git merge-base` error
   alike. Any other blocked or ambiguous result refuses with what the lookup returned, without that remedy. A lookup
   that binds no repository leaves prepare on a local target, as today.
10. `arc init`'s closing note states D5's six points. A read of the config's comments and of both setup-workflow
    passages, in the package and in the `.arc/` copies, finds the same six points in each, and a read of
    `code-review.md` § Local operation, in both copies, finds D2's sentence, and a read of `run-errand`'s instruction
    after a base reconcile, in both copies, finds D3's reading of `settled`. `review-gate-workflows.test.ts` passes,
    asserting that standard review is on by default and the merge lock defaults off. None of these texts, nor the
    remedies in D3 and D4, names a design unit, a planned change, or "until".
11. A new ADR under `.arc/reference/adr/` records the decisions listed in D8. It is checked by reading it.

## Open items

None.

## Amendments

None.

---
