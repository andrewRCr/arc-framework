# Notes: frontline-lane-removal

## Design review of the draft

`Heavy`, cap 2 for each loop, fold verification on. Each recorded pass holds its findings, accounts and actions as a
planning pass of this unit; its prompt and report are named there by file name and hash.

| Loop | Pass | Recorded as | Material findings | Ended as         |
| ---- | ---- | ----------- | ----------------- | ---------------- |
| 1    | 1    | 1           | 12                | `re-entered`     |
| 2    | 1    | 2           | 13                | `re-entered`     |
| 3    | 1    | 3           | 17                | `re-entered`     |
| 4    | 1    | 4           | 12                | `re-entered`     |
| 5    | 1    | 5           | 10                | `owner-accepted` |

### Loop 4, pass 1

Ended as `re-entered` after one fix-check round, which found 3 critical and 6 major problems in the fixes. The complete
set, its accounts and the fix check are in the recorded pass. The Owner cut the stop on frontline findings and its
closing command, approved the other six fixes and three changed success-signal points, and approved one fresh complete
design review of the reworked draft (2026-12-10, 11:34 am CT, "yes, agreed").

### Loop 5, pass 1

3 critical, 7 major and 4 minor findings, then 4 major and 4 minor in its fix check. The complete sets, accounts and
actions are in the recorded pass. The Owner approved the pass's set, two changed success-signal points and one check at
12:15 pm CT ("ok, agreed"), and the check's seven fixes and one deferral (`c1d31655`) at 12:51 pm CT ("yes"), ending the
draft's reviews there. It ended as `owner-accepted`, not converged: the last seven fixes have had no independent read,
and no complete pass on this draft came back without material findings. The spec's own review reads them.

## Spec review

`Heavy`, cap 2, fold verification on. Each recorded pass holds its findings, accounts and actions, and its fix checks;
its prompt and report files are named there by file name and hash.

| Pass | Fix checks | Material findings by look | Ended as         |
| ---- | ---------- | ------------------------- | ---------------- |
| 1    | 3          | 6, 3, 4, 7                | continued        |
| 2    | 0          | 7                         | `owner-accepted` |

### Pass 1 and its fix checks

The Owner approved pass 1's set at 2:19 pm CT on 2026-12-10, and the first two fix checks' sets at 2:35 and 3:04 pm CT.
The second check's critical finding was settled by a cut: `arc store repair-review-roots` refuses a frontline producer
on the new build. After the third check, five topics had drawn a finding in all four looks. The Owner set the bar on
2026-12-11 (8:52 am CT): build nothing the project does not need now, since there is no other clone or installation.
`project-manager.ARC` checked five cuts, and the Owner approved them with the third check's dispositions at 10:21 am CT.
The draft's "What the change cut" list counts cuts 8 to 13.

### Pass 2

7 major and 3 minor findings: eight fixed in the text, two accepted. The Owner ended the spec review there at 11:07 am
CT, without a fix check and without a pass over the cap. The last fixes have had no independent read; F1 to F3 are each
pinned by a success criterion (13, 8 and 3).

## Task plan decisions

The task list's grounding audit, three full-depth task audits of Phases 1 to 7 by another model on 2026-12-11, found 49
problems, one of them critical. The Owner approved fixing all of them, with the spec's § 6 sentence on which listings
select a branch corrected and the calls below (2026-12-11, 1:11 pm CT, "ok, agreed").

- **Each commit stands on its own.** Through Phase 5, a task carries every importer, test, fixture and helper its change
  breaks, so both type checks pass at its commit. A module goes in the commit that removes its last importer, and a type
  narrows with or after its consumers. Most of the audits' ordering findings were cases of this rule.
- **The order.** The flag changes (4.1) before routing (4.2) removes the flag's inputs, and pre-publication stops asking
  lane policy about the frontline lane before lane policy narrows (4.4). The shared error reaches `respond` and `reduce`
  (4.3) before lane policy narrows, since `respond` writes an approval before it resolves policy, and the other commands
  that meet frontline work (5.1, 5.2) before results, readers and live input narrow (5.3 to 5.5), so a command meets the
  error rather than a parse failure. The search of source and tests for the lane runs at 6.6, after the method's
  registry entry and the tests that read the method go.
- **The eligibility check on a stored frontline request stays.** With `coderabbit-cli` gone from
  `REVIEW_SOURCE_CAPABILITIES`, `lastEligibleAttempt` finds no eligible attempt and `validateTerminalPassProgress` stops
  checking a stored frontline request's `completedPasses`. `stored-frontline.ts` holds the source's eligibility facts
  for stored reads, since the spec keeps every other check the older reader makes (2.3, 4.4.d).
- **A superseded Candidate that only a frontline owner accounts for stops with the shared error.** Today
  `readCandidateInheritedLaneProgress` lets it continue, which would count frontline work as standard progress, and § 3
  rules that out. One with a response no owner accounts for keeps today's error (5.1.b).
- **How the shared error reaches the user.** `ReduceCommandError` fixes its code, the review handler derives remedies
  from codes, root repair catches `StoreRefusalError`, and merge's catch answers `operation-failed` with a re-checkpoint
  remedy. The error carries its own remedy and the vehicle's kind, read from the work item's primary record, and each
  command reports it under its own code with the remedy unchanged (4.3.a).
- **Where the advance check gets the branch's records.** The whole-review harnesses delete their stores, so the 3.1
  tests share a hook that, when `ARC_TEST_REVIEW_CAPTURE_DIR` is set, copies their review records there after seeding
  and after each step. A record compared with itself passes `isReviewEvidenceAdvance`, so the advance check needs
  distinct successive versions of one record (1.3.d).
- **The command-surface test and the comparison § 7 keeps.** `integration-boundary-locus-shared.ts` keeps comparing a
  saved command with `arc review frontline resolve -`, and `command-surface-documentation.test.ts` flags every such
  literal. The comparison goes in the test's exception list with its reason, with a case each way (3.3.c).

### Settled while revising

Applying the approved fixes settled three more points. The Owner approved them, with an independent review of the task
list, on 2026-12-14 (7:39 am CT, "yes, go ahead").

- **Pre-publication moves into Phase 3, ahead of the commands, and the commands go in one commit with their modes,
  envelope variants and machinery** (3.2, 3.3). Pre-publication's procedure emits `arc review frontline resolve -` while
  it composes the frontline lane, so removing the command first leaves a live emitter, and the modes, variants and run
  and resolve machinery are each other's last callers. Both approved constraints still hold: pre-publication goes before
  lane policy narrows, and the flag before routing.
- **A replay token decodes as stored and drops its frontline part on resume** (spec §§ 7 and 11; 2.5, 3.2.b). The
  fixtures pin the older decoded value with both lanes, and the merge check has to see the frontline part, so dropping
  it at decoding would hide it from both. The spec said decoding drops it; § 7 and § 11 now say resuming does, and a
  spec review over both passages found nothing further.
- **The method file's own upgrade case is evidence, not a committed test** (6.1.a), since source and tests may name the
  lane only in the Success Criteria's categories; the committed update test stays generic.

### From the task list's review

Pass 1's fixes settled three more design points, approved with the set (the Owner, 2026-12-14, 8:03 am CT, "yes -
agreed").

- **The shared error is a typed native refusal** beside the three `native-refusal.ts` recognizes, so the in-flight
  store, the result reader and `reduce`'s invocation pass it through instead of reporting an unavailable snapshot or
  `corrupt-result`. Code without the work item's primary record, such as `selectReviewEvidenceBranch`, raises it without
  the vehicle word, and the reporting command fills it in from that record (4.3.a).
- **A superseded Candidate's two errors are told apart by history.** The supersession reader never continues on a
  frontline owner's account, but still reads which ancestor responses a frontline producer performed, to choose between
  the shared error and today's restore-the-owner error (5.1.b).
- **The merge check's skip exemption.** A token whose only frontline part is a skip needs nothing only when a standard
  `owner-accepted` terminus decision, not withdrawn, exists for the same unit, Candidate subject and, where the token
  names one, delivery member. Anything else goes to the Owner (7.2).

## Cross-build evidence

What the comparison (task 1.3's tool) and the merge check (task 7.2's script) found, each run with its invocation, head,
merge base and build commits. The verification run and the landing's run are marked as such.

## Task list review

`Heavy`, cap 2, fold verification on. Each pass's brief, report and the versions it reviewed are kept beside each other,
named here by file name and the first 16 hex digits of their SHA-256.

| Pass | Fix checks | Material findings by look | Ended as  |
| ---- | ---------- | ------------------------- | --------- |
| 1    | 0          | 19                        | continued |

### Pass 1

One fresh reviewer (Codex, `review` route) at full task-audit depth over the spec and the whole task list, against
`main` at `a7f9b839bd`: 19 major and 1 minor findings, all confirmed at source and all fixed. Eight fixes were new
design (F3, F7 to F10, F16 to F18), the rest local corrections. The Owner approved the set and a fix check of the fixes
rather than a second full pass (2026-12-14, 8:03 am CT, "yes - agreed"). Files: `pass-1.brief.txt` (`739d39b70f49715f`),
`pass-1.md` (`f013d580fcc4d38c`), and the reviewed versions `pass-1.reviewed.tasks.md` (`1b77ef3f9bafd8cd`),
`pass-1.reviewed.spec.md` (`f1b7c21fb39a384b`) and `pass-1.reviewed.notes.md` (`f45d74fe70521b33`).

The new-design fixes were checked for proportionality after approval rather than before the set was presented; each
removes a gap the task as written could not close, and none adds machinery the spec does not call for.

## For the landing

- Run the check at the merge (the spec, § 11): frontline findings, responses, saved steps and the reason
  `frontline-inactive`, in every live unit's stored records, this clone's in-flight records and the saved checkpoints in
  the identity root's `.internal/integration-checkpoints`. Take any to the Owner. On 2026-12-10 there were none. Search
  with a reason known to be there as a control. Read the local store refs as they are; a fetch onto a local `refs/arc/*`
  name can roll back another session's unpublished state.
- Verification runs that check (task 7.2's script) and the whole-store comparison against the merge base (task 1.3's
  tool) at the verified head, and gives both results to the Owner. The landing runs both again at the merge from the
  invocations in § Cross-build evidence, records them there as the landing's run, and gives the results to the Owner
  before the merge (the Owner, 2026-12-11, 12:29 pm CT). A base merge after verification moves the merge base, so the
  comparison runs against the new one.
- When the change lands, close the register's format-versions row in `cohort-state-storage.md`, which this unit owns.
- Tell `project-manager.ARC` when the merge is close. They ask live sessions to finish or cancel a running review before
  merging `main`, have the four older checkouts merge it, and propose new text to the Owner for working memory
  `438cc21a` and `27687548`, whose recipes pass a frontline part the new build refuses.

## For task generation

Supplemental context from the design draft, which the spec replaced. The spec is binding; this is not.

### Where the edits sit

Measured at `a6cb1bece0`: 37 source files named for the lane (4,539 lines) and 43 test files (8,607 lines), plus 249
lines in the two provider files. 117 other source files name the lane (1,062 matching lines) and 188 other test, fixture
and helper files (1,770). 36 of the 117 import a lane-named module, and 16 name the lane more than 15 times:
`handlers/review.ts` 158, `review-command-envelope.ts` 62, `pre-publication-request.ts` 60. Matching lines under-count
an edit.

### Traced at source

- **What stored records embed.** `ReviewEvidenceObjectSchema` stores the response's whole policy request under
  `ReviewPolicyCommandRequestSchema`, a strict object whose keys include `lane` and `frontlineActive`. The outcome
  schema embeds `FrontlineOutcomeBindingSchema`, and the operation state embeds `PortableFrontlineAdmissionSchema` and
  `BoundFrontlineResponseBindingSchema`. Schema imports from the stored review kinds and the in-flight record reach
  seven lane-named modules, 943 lines; the frontline resolve request's module is an eighth.
- **Who reads them.** `readReviewReadinessBinding` lists every outcome, evidence record and decision of one owner, and
  `deriveReviewReadinessBinding` parses them before it filters. `checkReviewIntegrationBoundary` lists the same three
  when a unit is published. `checkReviewOutcome` lists and parses an owner's outcomes on each write of one.
  `prepareLocalReview` runs a source sweep in which `createNativeLocalSourceSweepRecords` reads the in-flight record of
  every pinned local review, whoever owns it.
- **Keys.** An outcome's key is its attempt ID, or its hosted admission ID as one path segment (`reviewOutcomeKey`). A
  decision's key digests its subject, lane, choice, decider and basis (`reviewDecisionKey`).
- **The routing reason.** `bindReviewMethodActivity` reads the `code-review-frontline` method's `active` flag, and
  `applyAssuranceAndActivity` adds `frontline-inactive` only when it is off. This repository's copy is on.
- **What a merge checks.** `evaluateStoredErrandReadiness` and `evaluateStoredWorkUnitReadiness` read no review
  findings.
- **The unrecorded-lane advisory stays.** `unrecordedLaneAdvisory` in `pre-publication-request.ts` takes the lane as an
  argument and also reports missing standard-lane progress; only its frontline call goes.

### Evidence from the design

- A throwaway prototype on `b4ba075a72`, with the frontline bindings' schemas, the flag and the `coderabbit-cli` source
  entry gone, read 490 of 490 stored records and 232 of 232 in-flight records to the same values as the build before
  it, apart from the flag it dropped. All 166 stored policy requests parsed as command input, and the build before it
  read all 448 standard-lane records as the prototype parsed them.
- On `d7ba1f2d66`, with the flag left out of a new record, the checkpoint reader and `isReviewEvidenceAdvance` refused
  it; written as `false`, both accepted it. An ordinary update that changes a stored `true` to `false` is refused.
- After a CLI version change, a finished local review needs one more `arc review local prepare` before it attests, and
  the refusal does not say so. The personal Errand capture `c1d31655` holds that.

### Coordination

- `review-orchestration-right-sizing` lands after this unit; its `Depends On` names it.
- `review-source-authority` builds after this unit. Its inbound entry `f4cb47e7` names what goes (D2.1, D2.2) and the
  entries that go moot (`c7d9455d`, `26b6845e`, `61ca6487`). `review-activity-contracts` (`3729600e`) and
  `review-request-contracts` (`7c4cb291`) hold entries saying what goes moot for them; neither has an order with this
  unit.
- Whichever lands second re-reads the other: `review-evaluator-launch`, if it reuses the frontline process runner;
  `review-guidance-cut`, which also changes `code-review-frontline` and `code-review-standard`; `naming-conventions`'
  rename sweep, against the 63 moved exports; and `local-review-default`, which also changes `arc-config.yml` and the
  setup workflow's review-sources text (its inbound `20954b7d` lists its passages that change).
- Defects that go moot with the lane: `70ed5312` and `0811a49e` (folded in `review-orchestration-right-sizing`'s draft),
  and `review-source-authority`'s `c7d9455d` and `26b6845e`.
- The units that had waited on the dropped version boundary were each routed their part on 2026-12-10:
  `review-orchestration-right-sizing` (`32ad6597`, corrected by `b4362619`), `delivery-rebuild-continuity` (`d5a1e19f`,
  corrected by `a194a0f5`), `planning-review-records` (`29865b12` and `e5511629`), `chunk-scope-binding` (`de9de66c`)
  and `review-evaluator-isolation` (`5700445b`).
- Inbound `d8f2bc80` was folded at the draft as the removal's ADR.

---
