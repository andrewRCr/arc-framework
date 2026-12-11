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

## For the landing

- Run the check at the merge (the spec, § 11): frontline findings, responses, saved steps and the reason
  `frontline-inactive`, in every live unit's stored records, this clone's in-flight records and the saved checkpoints in
  the identity root's `.internal/integration-checkpoints`. Take any to the Owner. On 2026-12-10 there were none. Search
  with a reason known to be there as a control. Read the local store refs as they are; a fetch onto a local `refs/arc/*`
  name can roll back another session's unpublished state.
- Verification runs that check (task 7.2's script) and the whole-store comparison against the merge base (task 1.3's
  tool) at the verified head, and the landing runs both again at the merge (the Owner, 2026-12-11, 12:29 pm CT). A
  base merge after verification moves the merge base, so the comparison runs against the new one.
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
- Edits to `AGENT-BRIEF.ARC` and `DEV-RULES.PROJECT` go through `naming-conventions`' session until its sweep lands.
- Defects that go moot with the lane: `70ed5312` and `0811a49e` (folded in `review-orchestration-right-sizing`'s draft),
  and `review-source-authority`'s `c7d9455d` and `26b6845e`.
- The units that had waited on the dropped version boundary were each routed their part on 2026-12-10:
  `review-orchestration-right-sizing` (`32ad6597`, corrected by `b4362619`), `delivery-rebuild-continuity` (`d5a1e19f`,
  corrected by `a194a0f5`), `planning-review-records` (`29865b12` and `e5511629`), `chunk-scope-binding` (`de9de66c`)
  and `review-evaluator-isolation` (`5700445b`).
- Inbound `d8f2bc80` was folded at the draft as the removal's ADR.

---
