# Notes: frontline-lane-removal

**Contents**

- [Design review of the draft](#design-review-of-the-draft)
- [Spec review](#spec-review)
- [Task plan decisions](#task-plan-decisions)
- [Cross-build evidence](#cross-build-evidence)
- [Mentions of the lane left in source and tests](#mentions-of-the-lane-left-in-source-and-tests)
- [Task list review](#task-list-review)
- [For the landing](#for-the-landing)
- [For task generation](#for-task-generation)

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
  tests and 3.2.d's Owner-accepted stop test share a hook that, when `ARC_TEST_REVIEW_CAPTURE_DIR` is set, copies there
  the records each test seeds and every record it writes, each version of an evidence record in the order it was
  written. Snapshots after each step could merge two writes into one transition the older build refuses, so the advance
  check takes every adjacent pair of distinct versions (1.3.d).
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

Pass 1's fixes and its two fix checks settled these, each approved with its set (the Owner, 2026-12-14: pass 1 at 8:03
am CT, "yes - agreed"; fix check 1 at 9:11 am CT, "ok, agreed"; fix check 2 at 9:31 am CT, "yes, agreed").

- **The shared error is a typed native refusal** beside the three `isNativeTypedRefusal` recognizes. Every catch between
  a store read and the reporting command passes it on unchanged, `resolveReduceInvocation`'s and the stored result
  reader's among them, which today wrap any error they do not list. Code without the work item's primary record, such as
  the selection loader, raises it without the vehicle word, and the reporting command fills it in from that record
  (4.3.a).
- **Competing roots stop at the read-side selection, not the selector.** `selectReviewEvidenceBranch` keeps its stop, so
  the store's write and sync checks report competing roots as today; the selection loader that response and disposition
  reads share (`createReviewSelectionLoader`) raises the shared error in its place for a frontline producer (5.1.c, the
  spec, § 6).
- **A superseded Candidate's two errors are told apart by history.** The supersession reader never continues on a
  frontline owner's account, but still reads which ancestor responses a frontline producer performed, to choose between
  the shared error and today's restore-the-owner error (5.1.b).
- **One test keeps frontline values out of registered live schemas.** It walks every command request and result schema
  in the production schema registry and fails on any key or literal value naming `frontline` or `coderabbit-cli`, except
  the flag, the retained routing reasons and the stored types the slug status query reads (5.3.a, 5.4, 5.5). It replaces
  lists of the schemas to narrow, which missed nested shapes at three consecutive looks. It cannot see a source a
  pattern admits, a parser outside the registry or a command held as free text, so the refusals § 7 names for live input
  are also tested at every parser that takes the field (5.4), and a saved resolver action against the live boundary
  results (5.5).
- **Any skip-only token needs nothing at the merge.** Resuming drops a token's frontline part, so a token whose only
  frontline part is a skip strands no work, whatever decision it came with; the merge check matches no decisions (7.2,
  the spec, § 11). This cuts what goes to the Owner: tokens whose only frontline part is an ordinary skip are no longer
  reported.
- **The whole-review tests replay a stored `true` (the spec, § 10).** A test's approval submits the policy request its
  caller builds, so the design-unit cases take it from the request the build composes, `true` before 4.1 and `false`
  after, against the same resolved stored `true`; the Errand cases seed `false`, as older builds wrote (3.1).

## Cross-build evidence

What the comparison (task 1.3's tool) and the merge check (task 7.2's script) found, each run with its invocation, head,
merge base and build commits. The verification run and the landing's run are marked as such.

### Baseline before any reader changes (2026-12-14)

- **Builds:** the branch at `23bacbfd6f`, whose readers are the base's, against the merge base `fc21567024`, exported
  with `git archive` into the unit's runs folder with its own `npm ci`. Each reader ran from its own sources and
  asserted its module root.
- **Invocation**, from the branch checkout, with the tool in `packages/arc-framework/.scratch/cross-build/` and its
  reader copy at the same path in the base export: `node --import tsx <tool>/tool.ts capture <corpus> <base>`; then
  `read <corpus>` in each checkout into `branch.json` and `base.json`; then
  `compare <corpus> <corpus>/branch.json <corpus>/base.json`. The corpus is `captures/baseline-2026-12-14-final`.
- **Result: no difference.** 1,486 records from 503 store refs, the in-flight records and the saved checkpoints: 1,476
  equal, 10 refused by both, none changed, refused by one build alone or unreported. By kind: outcome 557, evidence
  356, decision 62, Candidate 114, integration boundary 114, evidence-root selection 0, in-flight 270, saved
  checkpoint 13; 131 `review/adversarial-pass` records counted apart.
- **Older refusals:** five Candidate records, each in its archive ref and its history ref, refused by both builds for
  older treatment values and obsolete fields: those of `integration-boundary-accuracy`, `decompose-extraction`,
  `delivery-native-stack-composition`, `plan-segmentation` and `test-suite-right-sizing`.
- **Test-write layout** that advance mode reads and the whole-review tests' capture hook writes:
  `<dir>/<test-key>/manifest.jsonl`, one line per record version,
  `{ "seq", "phase": "seeded" | "written", "kind", "storeRef", "path", "file" }`, with the bytes in `file` beside it.
  `seq` is the write order within the test. Evidence pairs group by test, ref and path in `seq` order, skipping equal
  consecutive versions; a seeded evidence version is the predecessor of the first written one at its path, so the step
  from an older record is checked, and seeded rows never count as written. Advance mode runs as
  `advance <writes> <writer checkout>` from the reading build's checkout.

### With the reading layer in place (2026-12-14)

- **Builds:** the branch at `3188593b49`, with Phase 2's stored readers, against the merge base `fc21567024`; same
  invocation as the baseline, corpus `captures/phase2-2026-12-14`.
- **Result: no difference.** 1,498 records from 506 store refs: 1,487 equal, 11 refused by both, none changed, refused
  by one build alone or unreported. By kind: outcome 562, evidence 357, decision 62, Candidate 115, integration
  boundary 115, evidence-root selection 0, in-flight 274, saved checkpoint 13; 131 adversarial passes apart.
- **Refused by both:** the ten Candidate records of the baseline, and one local outcome in another unit's work ref
  (`cf71d44e`) whose receipt carries a `disclosure` member, written by a newer build that adds it
  (`review-evaluator-isolation`'s register row); neither build here reads it.

### The merge base reads and advances what the branch writes (2026-12-14)

- **Builds:** the branch at `552a2947b3` (Phase 4 complete) as writer, the merge base `fc21567024`'s export as reader.
- **Invocation:** with `ARC_TEST_REVIEW_CAPTURE_DIR=<runs>/captures/p4-whole-review`, `npm run test:file --` the four
  whole-review cases (`store-local-review-publication`, `store-hosted-review-checkpoint`, `store-errand-review`) and
  `pre-publication-owner-accepted`, run on this machine; then, from the base export,
  `node --import tsx <tool>/tool.ts advance <runs>/captures/p4-whole-review <branch checkout>`.
- **Result: passes.** Six test runs. Written and decoded by the older build, none refused: outcome 2, evidence 8,
  decision 2, integration boundary 3; evidence-root selection, Candidate and adversarial pass none. Six evidence
  advances, all accepted: two in each Errand case, one in the design unit's local and one in its hosted case. No
  missing kind and no layout issue.
- **Whole-store read comparison at the same head**, as the baseline's invocation over `captures/phase4-2026-12-14`: no
  difference. 1,500 records from 506 store refs: 1,488 equal, 12 refused by both (the ten Candidate records and two
  local outcomes in `cf71d44e` whose receipts carry the newer build's `disclosure` member), none changed or refused by
  one build alone; in-flight 275, saved checkpoint 13; 131 adversarial passes apart.

### `arc update` keeps a customized copy of the retired method (2026-12-14)

- **Setup:** a scratch project initialized from the merge base's package, its manifest holding
  `code-review-frontline.md` as a managed `Configurable` entry with its pristine baseline, and an installed copy
  customized (`active: true` and a project note; 2,996 bytes). Then `arc update` from the branch's package, twice, with
  a commit between.
- **First update:** lists `.arc/system/methods/code-review-frontline.md` under "Removed from framework but kept for
  review (may contain your changes)" and keeps its bytes (SHA-256 unchanged); the manifest and pristine store drop the
  key.
- **Second update:** does not list the file, which keeps its bytes and stays outside the manifest and pristine store.

### At Phase 7's close (2026-12-15)

- **Builds:** the branch at `984953f440`, with Phases 1 to 6 in place, against the merge base `fc21567024`'s export;
  each reader ran from its own sources and asserted its module root.
- **Invocation**, from the branch checkout's root, with `tool=packages/arc-framework/.scratch/cross-build-final/tool.ts`
  (a copy of the tool, byte-identical to the export's) and `base=<runs>/base`:
  `node --import tsx $tool capture <runs>/captures/final-2026-12-15 $base`; then `read` in each checkout into
  `branch.json` and `base.json`, and `compare`. Then, with
  `ARC_TEST_REVIEW_CAPTURE_DIR=<runs>/captures/final-whole-review-2026-12-15`, `npm run -s test:file --` the
  whole-review cases (`store-local-review-publication`, `store-hosted-review-checkpoint`, `store-errand-review`) and
  `pre-publication-owner-accepted`, on this machine, 6 tests passing; then, from the export,
  `node --import tsx packages/arc-framework/.scratch/cross-build/tool.ts advance <capture dir> <branch checkout>`.
- **Read comparison: no difference.** 1,534 records from 510 store refs: 1,522 equal, 12 refused by both, none changed,
  refused by one build alone or unreported. By kind: outcome 582, evidence 363, decision 63, Candidate 115, integration
  boundary 115, evidence-root selection 0, in-flight 283, saved checkpoint 13; 131 adversarial passes apart.
- **Older refusals:** the ten Candidate records of the baseline, and the two local outcomes in `cf71d44e` whose
  receipts carry the newer build's `disclosure` member.
- **Advance: passes.** Six test runs. Written and decoded by the older build, none refused: outcome 2, evidence 8,
  decision 2, integration boundary 3; no whole-review case writes an evidence-root selection, a Candidate or an
  adversarial pass. Six evidence advances, all accepted: two in each Errand case, one in the design unit's local and
  one in its hosted case. No missing kind and no layout issue.

### After the verification review's first fixes (2026-12-15)

- **Builds:** the branch at `de9cdc5180`, with the fixes of the first verification review pass, against the merge base
  `fc21567024`'s export; each reader ran from its own sources and asserted its module root. Same invocation as the final
  head's run, corpus `captures/verify-de9cdc5180-2026-12-15`; the whole-review capture is
  `captures/verify-whole-review-de9cdc5180`.
- **Read comparison: no difference.** 1,575 records from 517 store refs: 1,561 equal, 14 refused by both, none changed,
  refused by one build alone or unreported. By kind: outcome 596, evidence 372, decision 67, Candidate 116, integration
  boundary 116, evidence-root selection 0, in-flight 293, saved checkpoint 15; 145 adversarial passes apart.
- **Older refusals:** the ten Candidate records of the baseline, and four local outcomes whose receipts carry the newer
  build's `disclosure` member, now in `cf71d44e`'s history ref and its archive.
- **Advance: passes.** Nine tests, eight captured runs. Written and decoded by the older build, none refused: outcome 2,
  evidence 10, decision 2, integration boundary 3. Eight evidence advances, all accepted: two in each Errand case that
  continues an earlier pass, one in each case continuing an older build's review of the Errand's current head (local and
  hosted), one in the design unit's local case and one in its hosted case. No missing kind and no layout issue.

### The merge check over this clone at Phase 7's close (2026-12-15)

- **Invocation**, from the branch checkout's root at 6:45 am CT, head `984953f440`, merge base `fc21567024`:
  `node --import tsx packages/arc-framework/.scratch/cross-build/merge-check.ts --output
  <runs>/captures/7.3-verification/merge-check.json`, with the default control `sensitive-change-set`.
- **Verdict: incomplete (exit 2)**, for the two records under "Could not read"; every other input was read.
- **Control:** `sensitive-change-set`, found in six places in the live work refs `9c5e23f4` and `cf71d44e`: four
  evidence records' `responsePolicyRequest` reasons and two local outcomes' `requirement.reasons`.
- **Read:** 178 live work refs, with 333 other refs skipped (301 work history, 14 cohort, 9 cohort history, 5 archive,
  2 project, 1 temporary, 1 personal); 11 review records in the live refs, 9 decoded, which is every review record
  they hold besides 53 adversarial passes; 13 saved checkpoints and 283 in-flight records, all decoded.
- **Found: two saved frontline steps**, each `settlementPlan.actions[1]`, a `review-response` with a frontline source,
  in two saved checkpoints of work item `00551c03` in the identity root's `.internal/integration-checkpoints`, written
  on 2026-12-03 at 3:56 and 4:15 pm CT. Both fix heads, `218a287354` and `ef3de63aeb`, reached `main` through #1433
  (`cutover-documentation`), merged that day, and no store ref names the work item. Nothing else was found: no
  frontline finding or approved response, no token with a frontline part, no competing roots without a selector and no
  `frontline-inactive`; no skip-only token was there to pass.
- **Could not read:** two local outcomes in `cf71d44e`, `review/outcome-local-575fbfb2…` and
  `review/outcome-local-d19844b4…`, refused with `local.receipt: Unrecognized key: "disclosure"`, a member a newer
  build writes; both builds refuse them in the comparison too. Their raw bytes name neither `frontline` nor
  `coderabbit-cli`.
- **Only at `origin`:** `refs/arc/work/4e3fa14a-392c-42b0-86c6-dbf6095df833`, the Errand merged as #1530 on
  2026-12-15; the listing returned 507 refs.
- **Leftovers on disk:** 15 frontline run and 15 frontline lane-progress in-flight records; 702 files in `evidence`,
  1,393 in `operations` and 581 in `retired`.

### The merge check after the verification review's first fixes (2026-12-15)

The first verification review pass found that the merge check counted fewer saved shapes than the merge refuses: a
checkpoint step only by its frontline source, and an approval without its override or a `coderabbit-cli` source. It now
imports the production checks, `carriesRetiredReviewWork` for saved steps, `namesRetiredReviewWork` for approvals and
`assertAttestableBoundary` for boundaries, so it runs from the branch checkout only; its rehearsal adds a standard step
and an approval that name the retired source.

- **Invocation**, from the branch checkout's root at 12:43 pm CT, head `de9cdc5180`, merge base `fc21567024`, as before,
  output `captures/merge-check-de9cdc5180/merge-check.json`, control `sensitive-change-set`.
- **Verdict: found (exit 1).** Every input was read: 180 live work refs, 337 other refs skipped; 19 review records
  decoded besides adversarial passes; 15 saved checkpoints and 293 in-flight records decoded.
- **Control:** `sensitive-change-set`, found in ten places in `9c5e23f4`: five evidence records' `responsePolicyRequest`
  reasons and five local outcomes' `requirement.reasons`.
- **Found: the same two saved frontline steps** in work item `00551c03`'s identity-root checkpoints as the earlier run,
  and nothing else; the wider checks add none.
- **Only at `origin`:** `refs/arc/work/fa955c63-9929-4f7e-8302-07341e6a0929`, whose work item has ended here (its
  history ref is local); the listing returned 510 refs.
- **Leftovers on disk:** unchanged: 15 frontline run and 15 frontline lane-progress in-flight records; 702 files in
  `evidence`, 1,393 in `operations` and 581 in `retired`.

### At the verified head: the verification run (2026-12-15)

- **Builds:** the branch at `ef5fde14ba`, with the fixes of both verification review passes, against the merge base
  `fc21567024`'s export; each reader ran from its own sources and asserted its module root. Same invocations as at
  Phase 7's close: corpus `captures/verify-ef5fde14ba-2026-12-15`, whole-review capture
  `captures/verify-whole-review-ef5fde14ba`, and the merge check at 1:34 pm CT with output
  `captures/merge-check-ef5fde14ba/merge-check.json` and control `sensitive-change-set`.
- **Read comparison: no difference.** 1,599 records from 520 store refs: 1,585 equal, 14 refused by both, none changed,
  refused by one build alone or unreported. By kind: outcome 607, evidence 380, decision 70, Candidate 116, integration
  boundary 116, evidence-root selection 0, in-flight 295, saved checkpoint 15; 147 adversarial passes apart. The 14
  refused by both are those at `de9cdc5180`.
- **Advance: passes.** Eleven tests, eight captured runs. Written and decoded by the older build, none refused: outcome
  2, evidence 10, decision 2, integration boundary 3. Eight evidence advances, all accepted, as at `de9cdc5180`; the
  Errand refusal cases write nothing the advance reads.
- **Merge check: found (exit 1).** Every input was read: 180 live work refs, 340 other refs skipped; one review record
  decoded besides adversarial passes, since `9c5e23f4`'s unit landed at 1:01 pm CT and its records moved to history; 15
  saved checkpoints and 295 in-flight records decoded. The control `sensitive-change-set` was found in seven places in
  `f0a18d24`'s hosted outcome. Found: the same two saved frontline steps in work item `00551c03`'s identity-root
  checkpoints, and nothing else. No name is held only at `origin` (519 refs listed). Leftovers on disk are unchanged.

### At the merge: the landing's run (2026-12-16)

- **Builds:** the branch at `d44405b8cb`, after merging `main` at `acc3be3ae0`, against that new merge base's export,
  whose lockfile matches `fc21567024`'s, so it reuses that export's installed modules; each reader ran from its own
  sources and asserted its module root. Same invocations as at Phase 7's close: corpus
  `captures/landing-d44405b8cb-2026-12-16`, and the merge check at 10:36 am CT with output
  `captures/merge-check-landing-d44405b8cb/merge-check.json` and control `sensitive-change-set`.
- **Read comparison: no difference.** 1,682 records from 527 store refs: 1,672 equal, 10 refused by both, none changed,
  refused by one build alone or unreported. By kind: outcome 638, evidence 399, decision 75, Candidate 118, integration
  boundary 118, evidence-root selection 0, in-flight 319, saved checkpoint 15; 162 adversarial passes apart. The 10
  refused by both are the baseline's ten Candidate records; the four local outcomes with a `disclosure` member now read
  on both builds, since the new merge base reads that member.
- **Merge check: found (exit 1).** Every input was read: 179 live work refs, 348 other refs skipped; 20 review records
  decoded besides adversarial passes; 15 saved checkpoints and 319 in-flight records decoded. The control
  `sensitive-change-set` was found in 25 places, in outcomes and evidence records of three live work refs. Found: the
  same two saved frontline steps in work item `00551c03`'s identity-root checkpoints, unchanged since 2026-12-03, and
  nothing else. No name is held only at `origin` (526 refs listed).

## Mentions of the lane left in source and tests

At `de9cdc5180` (2026-12-15), every file under `packages/arc-framework/src` and `__tests__` that mentions
`frontline` or `coderabbit-cli`, case-insensitive, by the category that keeps it. A file is listed once, under the
category of most of its mentions; a test belongs to the category it exercises. A tolerant shared schema with a
standard-only live form beside it (the ceiling override, the hosted request) is listed as a stored reader.

**Source** (65 files under `src`):

- Stored readers and saved continuations (spec § 3, § 7), 26:

  `lib/store/kinds/review/README.md`, `lib/store/kinds/review/decision/README.md`,
  `lib/store/kinds/review/decision/schema.ts`, `lib/store/kinds/review/evidence/composed-record.ts`,
  `lib/store/kinds/review/evidence/result-check.ts`, `lib/store/kinds/review/evidence/validation.ts`,
  `lib/store/kinds/review/outcome/README.md`, `lib/store/kinds/review/outcome/result.ts`,
  `lib/store/kinds/review/outcome/schema.ts`, `lib/store/kinds/review/outcome/validation.ts`,
  `lib/store/kinds/review/stored-frontline.ts`, `scripts/review-gate/core/advisory-records.ts`,
  `scripts/review-gate/core/disposition-records.ts`, `scripts/review-gate/core/in-flight-state-schema.ts`,
  `scripts/review-gate/core/lane-attempt-validation.ts`, `scripts/review-gate/core/lane-progress-state-validation.ts`,
  `scripts/review-gate/core/operation-state-schema.ts`, `scripts/review-gate/core/response-plan-schema.ts`,
  `scripts/review-gate/core/review-source-reference.ts`, `scripts/review-gate/core/schema-inventory.ts`,
  `scripts/review-gate/policy/earlier-review-applicability.ts`,
  `scripts/review-gate/policy/integration-boundary-locus-shared.ts`,
  `scripts/review-gate/policy/integration-boundary-policy-schema.ts`,
  `scripts/review-gate/policy/review-ceiling-override.ts`, `scripts/review-gate/policy/review-policy-driver.ts`,
  `scripts/review-gate/policy/review-source-eligibility.ts`

- Strict live input, 1:

  `scripts/review-gate/policy/review-source-id.ts`

- The flag `frontlineActive`, 7:

  `scripts/review-gate/policy/hosted-reservation-admission.ts`, `scripts/review-gate/policy/pre-publication-request.ts`,
  `scripts/review-gate/policy/review-execution-admission.ts`, `scripts/review-gate/runtime/hosted-terminal-policy.ts`,
  `scripts/review-gate/runtime/local-prepare-composition.ts`, `scripts/review-gate/runtime/native-review-approval.ts`,
  `scripts/review-gate/status-errand.ts`

- Readable routing reasons, 2:

  `scripts/review-gate/policy/routing-reason-facts.ts`, `scripts/review-gate/policy/routing-schema.ts`

- The shared error, 27:

  `handlers/delivery-execution.ts`, `handlers/integration.ts`, `handlers/lifecycle-delivery-review.ts`,
  `handlers/review-handler-errors.ts`, `handlers/review-handler.ts`, `handlers/review.ts`,
  `lib/delivery/review-fix-continuation.ts`, `lib/delivery/review-fix.ts`, `lib/store/attest-publication.ts`,
  `lib/store/kinds/review/access-shared.ts`, `lib/store/kinds/review/evidence-root-selection/loader.ts`,
  `lib/store/native-refusal.ts`, `lib/store/review-refusal-vehicle.ts`, `lib/store/review-root-repair.ts`,
  `scripts/integration/checkpoint.ts`, `scripts/integration/lineage-review-composition.ts`,
  `scripts/integration/merge-composition.ts`, `scripts/integration/merge.ts`,
  `scripts/review-gate/hosts/local/review-result-reader.ts`, `scripts/review-gate/hosts/local/stored-result-reader.ts`,
  `scripts/review-gate/lane-progress-supersession.ts`,
  `scripts/review-gate/policy/candidate-review-fix-continuation.ts`,
  `scripts/review-gate/runtime/lane-read-composition.ts`, `scripts/review-gate/runtime/reduce-command.ts`,
  `scripts/review-gate/runtime/reduce-invocation.ts`, `scripts/review-gate/runtime/respond-command.ts`,
  `scripts/review-gate/runtime/source-invocation.ts`

- The dropped token part, 2:

  `handlers/review-pre-publication-replay.ts`, `scripts/review-gate/policy/pre-publication-replay.ts`

**Tests** (124 files under `__tests__`):

- Stored readers and saved continuations (spec § 3, § 7), 65:

  `fixtures/review-evidence.ts`, `fixtures/review-outcome.ts`, `fixtures/review-response-policy.ts`,
  `fixtures/stored-frontline/checkpoints.ts`, `fixtures/stored-frontline/evidence.ts`,
  `fixtures/stored-frontline/operations.ts`, `fixtures/stored-frontline/outcomes-and-decisions.ts`,
  `helpers/production-schema-ids.ts`, `helpers/store/competing-review-roots.ts`, `helpers/store/seed-review-outcome.ts`,
  `integration/command-surface-documentation.test.ts`, `integration/lifecycle-review-project-identity.test.ts`,
  `integration/review-lane-read.test.ts`, `integration/review-policy-native-context.test.ts`,
  `integration/review-status-base-movement.test.ts`, `integration/status-boundary-native.test.ts`,
  `integration/store-errand-review.test.ts`, `integration/store-hosted-review-checkpoint.test.ts`,
  `integration/store-local-review-publication.test.ts`, `unit/delivery/review-fix-continuation.test.ts`,
  `unit/lib/store/kinds/review/decision/check.test.ts`, `unit/lib/store/kinds/review/decision/key.test.ts`,
  `unit/lib/store/kinds/review/decision/schema.test.ts`,
  `unit/lib/store/kinds/review/decision/stored-frontline.test.ts`,
  `unit/lib/store/kinds/review/evidence/composed-record.test.ts`,
  `unit/lib/store/kinds/review/evidence/result-check.test.ts`, `unit/lib/store/kinds/review/evidence/schema.test.ts`,
  `unit/lib/store/kinds/review/evidence/stored-frontline.test.ts`, `unit/lib/store/kinds/review/family-access.test.ts`,
  `unit/lib/store/kinds/review/integration-boundary/parser.test.ts`,
  `unit/lib/store/kinds/review/integration-boundary/readiness.test.ts`,
  `unit/lib/store/kinds/review/outcome/access.test.ts`, `unit/lib/store/kinds/review/outcome/bindings.test.ts`,
  `unit/lib/store/kinds/review/outcome/check.test.ts`, `unit/lib/store/kinds/review/outcome/counts.test.ts`,
  `unit/lib/store/kinds/review/outcome/identity.test.ts`, `unit/lib/store/kinds/review/outcome/result.test.ts`,
  `unit/lib/store/kinds/review/outcome/schema.test.ts`, `unit/lib/store/kinds/review/outcome/settlement.test.ts`,
  `unit/lib/store/kinds/review/outcome/stored-frontline.test.ts`,
  `unit/lib/store/kinds/review/stored-frontline-fixtures.test.ts`, `unit/scripts/integration/checkpoint-store.test.ts`,
  `unit/scripts/integration/settlement-plan.test.ts`, `unit/scripts/review-gate/core/advisory-records.test.ts`,
  `unit/scripts/review-gate/core/in-flight-state-schema.test.ts`,
  `unit/scripts/review-gate/core/lane-progress-state-validation.test.ts`,
  `unit/scripts/review-gate/core/operation-state-schema.test.ts`,
  `unit/scripts/review-gate/core/review-source-reference.test.ts`,
  `unit/scripts/review-gate/hosts/local/in-flight-state-store-composition.test.ts`,
  `unit/scripts/review-gate/hosts/local/in-flight-state-store.test.ts`, `unit/scripts/review-gate/lane-read.test.ts`,
  `unit/scripts/review-gate/policy/earlier-review-attempts.test.ts`,
  `unit/scripts/review-gate/policy/pre-publication-procedure.test.ts`,
  `unit/scripts/review-gate/policy/pre-publication-request.test.ts`,
  `unit/scripts/review-gate/policy/published-boundary-actions.test.ts`,
  `unit/scripts/review-gate/policy/review-policy-evidence.test.ts`,
  `unit/scripts/review-gate/review-schema-registration.test.ts`,
  `unit/scripts/review-gate/review-semantic-schemas.test.ts`,
  `unit/scripts/review-gate/runtime/continuation-reference-errors.test.ts`,
  `unit/scripts/review-gate/runtime/local-prepare-singleton.test.ts`,
  `unit/scripts/review-gate/runtime/native-extra-pass.test.ts`,
  `unit/scripts/review-gate/runtime/native-policy-grants.test.ts`,
  `unit/scripts/review-gate/runtime/respond-command-policy-replay.test.ts`,
  `unit/scripts/review-gate/runtime/respond-command.test.ts`, `unit/work-unit/verbs/publish-store-native.test.ts`

- Strict live input, 11:

  `e2e/schema.e2e.test.ts`, `unit/kernel/review-command-schema-surfaces.test.ts`,
  `unit/scripts/review-gate/live-request-schemas.test.ts`,
  `unit/scripts/review-gate/policy/approval-policy-binding.test.ts`,
  `unit/scripts/review-gate/policy/review-applicability-resolution.test.ts`,
  `unit/scripts/review-gate/policy/coverage-required-terminus.test.ts`,
  `unit/scripts/review-gate/policy/review-next-pass-binding.test.ts`,
  `unit/scripts/review-gate/policy/review-policy-driver.test.ts`,
  `unit/scripts/review-gate/runtime/native-conditional-admission.test.ts`,
  `unit/scripts/review-gate/runtime/native-conditional-withdrawal.test.ts`,
  `unit/scripts/review-gate/runtime/respond-extra-pass-reach.test.ts`

- The flag `frontlineActive`, 22:

  `fixtures/local-review-continuation.ts`, `fixtures/respond-command.ts`,
  `integration/candidate-response-head-continuation.test.ts`, `integration/review-fan-out-lifecycle.test.ts`,
  `integration/review-project-identity.test.ts`, `integration/review-status-errand-fallback.test.ts`,
  `integration/review-status-errand.test.ts`, `unit/handlers/review-producer-reference.test.ts`,
  `unit/handlers/review-source-selection.test.ts`, `unit/handlers/review-terminal-attempt.test.ts`,
  `unit/scripts/review-gate/hosted/coderabbit-rate-limit.test.ts`, `unit/scripts/review-gate/hosted/request.test.ts`,
  `unit/scripts/review-gate/hosts/local/record-stores.test.ts`,
  `unit/scripts/review-gate/policy/local-review-coverage-selection.test.ts`,
  `unit/scripts/review-gate/policy/pre-publication-procedure-boundary-v2.test.ts`,
  `unit/scripts/review-gate/policy/review-policy-driver-fix-check-successor.test.ts`,
  `unit/scripts/review-gate/review-retained-contracts.test.ts`,
  `unit/scripts/review-gate/runtime/local-prepare-member.test.ts`,
  `unit/scripts/review-gate/runtime/local-prepare-target-recovery.test.ts`,
  `unit/scripts/review-gate/runtime/native-review-approval.test.ts`,
  `unit/scripts/review-gate/runtime/native-review-successor.test.ts`,
  `unit/scripts/review-gate/runtime/review-policy-remedy.test.ts`

- Readable routing reasons, 3:

  `unit/scripts/review-gate/core/pre-publication-remedy.test.ts`,
  `unit/scripts/review-gate/policy/routing-reason-facts.test.ts`,
  `unit/scripts/review-gate/policy/routing-totality.test.ts`

- The shared error, 18:

  `integration/attest-design-export-native.test.ts`, `integration/integration-landing-link-native.test.ts`,
  `integration/native-lineage-review.test.ts`, `integration/review-frontline-native-response.test.ts`,
  `integration/review-terminal-attempt-input.test.ts`, `integration/store-ref-review-root-repair-cli.test.ts`,
  `integration/store-ref-review-root-selection-snapshot.test.ts`, `integration/store-ref-review-root-selection.test.ts`,
  `unit/handlers/delivery-execution.test.ts`, `unit/handlers/review-frontline-refusal.test.ts`,
  `unit/handlers/review-handler-errors.test.ts`, `unit/handlers/review-terminal-attempt-frontline.test.ts`,
  `unit/scripts/integration/checkpoint.test.ts`, `unit/scripts/integration/merge.test.ts`,
  `unit/scripts/review-gate/hosts/local/stored-result-reader-frontline.test.ts`,
  `unit/scripts/review-gate/lane-progress-history.test.ts`,
  `unit/scripts/review-gate/policy/candidate-review-fix-continuation.test.ts`,
  `unit/scripts/review-gate/status-errand-store.test.ts`

- The dropped token part, 5:

  `fixtures/stored-frontline/boundaries-and-replay.ts`, `unit/handlers/review-pre-publication-replay.test.ts`,
  `unit/handlers/review-pre-publication-store.test.ts`, `unit/handlers/review.test.ts`,
  `unit/scripts/review-gate/policy/pre-publication-replay.test.ts`

## Task list review

`Heavy`, cap 2, fold verification on. Each pass's brief, report and the versions it reviewed are kept beside each other,
named here by file name and the first 16 hex digits of their SHA-256.

| Pass | Fix checks | Material findings by look | Ended as         |
| ---- | ---------- | ------------------------- | ---------------- |
| 1    | 2          | 19, 8, 8                  | `owner-accepted` |

### Pass 1

One fresh reviewer (Codex, `review` route) at full task-audit depth over the spec and the whole task list, against
`main` at `a7f9b839bd`: 19 major and 1 minor findings, all confirmed at source and all fixed. Eight fixes were new
design (F3, F7 to F10, F16 to F18), the rest local corrections. The Owner approved the set and a fix check of the fixes
rather than a second full pass (2026-12-14, 8:03 am CT, "yes - agreed"). Files: `pass-1.brief.txt` (`739d39b70f49715f`),
`pass-1.md` (`f013d580fcc4d38c`), and the reviewed versions `pass-1.reviewed.tasks.md` (`1b77ef3f9bafd8cd`),
`pass-1.reviewed.spec.md` (`f1b7c21fb39a384b`) and `pass-1.reviewed.notes.md` (`f45d74fe70521b33`).

`assess-design-proportionality` ran on the eight new-design fixes after the Owner approved the set, not before it was
presented as the method asks, and returned `proportionate`.

Fix check 1, by the same route over the change between the reviewed and settled versions: 8 major and 3 minor findings,
all confirmed at source and all fixed. Three causes had drawn findings at three consecutive looks (the stored and live
schema split, the merge check and the cross-build tool), so the fixes cut back or settle rather than repair: the schema
test, the skip cut and a one-line record identity for the tool. The other fixes corrected the shared error's path
through two catches and the selector, the 3.3 claims, the 3.1 flag, and the inventory. `assess-design-proportionality`
returned `proportionate` for the schema test before the set was presented. The Owner approved the set and a second
fix-check round over its changes (2026-12-14, 9:11 am CT, "ok, agreed"). Files: `fc1.brief.txt` (`310d0e0276d6139c`),
`fc1.md` (`724712edab396c17`), and the versions it checked, `fc1.settled.tasks.md` (`8500be1a25fc9868`),
`fc1.settled.spec.md` (`76e83dea4fd1168e`) and `fc1.settled.notes.md` (`42a45d2a36b7577b`).

Fix check 2, over the change fix check 1's fixes made: 8 major findings, all confirmed at source and all fixed. The
schema test caught the nested values it was meant to, but not a source admitted by pattern, the parsers outside the
registry, or a saved resolver action held as free text, so the live-input refusals § 7 names are also tested at every
parser that takes the field. The shared error moved again, from the response port to the selection loader that
disposition reads share. Fix check 1's cut of the stored `true` from the whole-review tests had contradicted the spec's
§ 10 and is reversed. The others corrected test placement in 4.3.a and 5.3.a and named a fourth interim pointer in 3.3.
The stored and live schema split had then drawn findings at four consecutive looks. Under the Owner's rule for a look
that again finds many material problems in new places, the fixes were written as rules, and the Owner approved the set
and stopping the rounds there, over the review method's default of another round (2026-12-14, 9:31 am CT, "yes,
agreed"). Files: `fc2.brief.txt` (`9c4c4cc811bceac9`), `fc2.md` (`4e74d1235aea9b68`), and the versions it checked,
`fc2.settled.tasks.md` (`1fa1538db33b6620`), `fc2.settled.spec.md` (`a74978eaf75f872a`) and `fc2.settled.notes.md`
(`4ab915aeb25fa907`).

## Verification

The criteria walk at the verified head, `ef5fde14ba`, over the complete change from the merge base `fc21567024`, with
the independent read's two passes. The scope resolver returned `scope-selected / continue-review` for each pass (500
files and 32,777 lines at the second), and both passes ran in the same five chunks and a seam pass.

### Criteria

- **1, unknown command and no shipped mention.** `npx arc review frontline` → `error: unknown command 'frontline'`;
  `arc config status` lists no frontline setting; case-insensitive search of packages/arc-framework/arc/ for `frontline`
  or `coderabbit-cli` finds 0 files; the help walk covers 205 commands with 0 mentions of `frontline` or
  `coderabbit-cli` (ef5fde14ba).
- **2, every remaining mention.** Fresh search finds 189 files (65 src, 124 tests); each is listed once in § Mentions of
  the lane left in source and tests under a category the criterion names, checked one-for-one at ef5fde14ba (the review
  handler joined the shared-error category with pass 2's G4). Pass 1's F6: schema discovery registers only the standard
  reduction projection.
- **3, fixtures and the whole-store comparison.** stored-frontline-fixtures.test.ts reads every fixture to its
  older-build value (merge gate at ef5fde14ba); whole-store comparison at ef5fde14ba vs fc21567024: 1,599 records / 520
  refs, 1,585 equal, 14 refused by both (10 Candidate, 4 outcomes with a newer build's `disclosure` member), none
  changed, one-sided or unreported.
- **4, the merge base advances.** Advance at ef5fde14ba: the merge base decodes all 17 records the whole-review tests
  wrote (outcome 2, evidence 10, decision 2, boundary 3) and accepts all 8 evidence advances.
- **5, whole-review tests.** store-local-review-publication (candidate-publish-ready), store-hosted-review-checkpoint
  (checkpoint discharge), store-errand-review (earlier-pass cases, an older build's local and hosted review of the
  Errand's current head, each settled) begin on older-build records and pass (11 tests with
  pre-publication-owner-accepted and the Errand refusal cases, ef5fde14ba).
- **6, `frontlineActive`.** respond-command-policy-replay.test.ts and native-review-approval.test.ts:47 (pending
  projection keeps the stored flag, replays against `false`); live-request-schemas accepts the flag both ways.
- **7, routing reasons.** routing-totality.test.ts:107 (no frontline reasons emitted); stored-frontline-fixtures.test.ts
  and live-request-schemas parse stored reasons.
- **8, the shared error.** Candidate named response: native-lineage-review.test.ts and checkpoint.test.ts; saved
  checkpoint step: merge.test.ts (zero owner reads; lane, ceiling override, coderabbit-cli attempt and forced source);
  checkpoint composition refuses a retired-source approval before saving; competing roots: root-selection, repair-cli
  and status tests, and an Errand's local prepare, resume and cancel name the Errand (store-errand-review.test.ts; G4 at
  2c143c7e85 binds the vehicle where the store reader raises the error); every review command mode reports the shared
  error with its remedy (review-handler-errors.test.ts); attest: attest-design-export-native.test.ts.
- **9, a host-merged checkpoint.** integration-landing-link-native.test.ts:111 records the landing link for a
  host-merged checkpoint with saved frontline actions.
- **10, live commands.** live-request-schemas.test.ts refuses the lane value, `coderabbit-cli`, a frontline ceiling and
  the `--lanes` frontline half, and accepts the flag; review-applicability-resolution.test.ts refuses `coderabbit-cli`;
  review-frontline-native-response.test.ts refuses a frontline response source; pre-publication-owner-accepted.test.ts
  records the standard-only stop.
- **11, replay tokens.** review-pre-publication-store.test.ts:729 resumes both token versions with the standard part
  only; pre-publication-replay.test.ts decodes both.
- **12, standard beside frontline outcomes.** store-ref-review-root-repair-cli.test.ts:14 stores a standard outcome
  beside a frontline one and previews and applies a selection through the built CLI.
- **13, delivery-plan selection.** pre-publication-native-delivery.test.ts:38 (every member examined, last selected),
  :76 and :87 (grants kept when an earlier member holds the scope).
- **14, ADRs and register.** ADR-045 and ADR-046 Accepted (2026-12-15); ADR-045 and the register's outcome row carry the
  spec's qualification (pass 1 F8); ADR-046 records the older build's blocked root repair (pass 2 G7, ef5fde14ba);
  DEV-RULES.PROJECT § Engineering Standards cites ADR-045; the register holds the format-versions row and ten rows owned
  by this unit.
- **15, the merge check.** Merge check at ef5fde14ba: store (180 live refs), checkpoints (15) and in-flight (295) read
  complete; control found in 7 places (f0a18d24's hosted outcome); verdict `found`: the same two saved frontline steps
  in checkpoints of work item 00551c03 (#1433, merged 2026-12-03), nothing else; no origin-only ref; given to the Owner
  with this verification; the landing re-runs it.
- **16, quality gates.** Merge gate (forced) at `ef5fde14ba`: 23 passed, 5 left to CI; CI run `49631299230` at that
  head, plain dispatch, passed; the increment check passed.
- **17, ready for integration.** Companion: pass 1 (13 findings: 8 fixed, 5 rejected) and pass 2 (7: 2 fixed, 2 deferred
  to the integration's base reconcile, 3 rejected), stopped at the cap with Owner approval; residual (G4, G7 fixes) goes
  to the Candidate's standard review.

### The independent read

- **Pass 1, at `f0a1b5b3e8`:** 13 findings, 4 major. Fixed: F1 the shared error crashed or named the unit for an Errand
  in four review commands; F2 a saved standard response naming a retired source passed the merge's whole-plan check, and
  checkpoint composition copied it; F3 the merge check counted fewer saved shapes than the merge refuses; F4 the Errand
  whole-review tests did not continue an older build's review at the current head; F6 schema discovery published a
  projection that allowed a frontline retry; F7 applicability selection accepted `coderabbit-cli`; F8 ADR-045 and the
  register row lacked the spec's qualification; F9 a method still spoke of two rows. Rejected, as unreachable or inert:
  F5, F10, F11, F12, F13. Fixes in `9c84ad7f38`, `40ea8d8c8c` and `de9cdc5180`.
- **Pass 2, at `de9cdc5180`:** 7 findings, the two major ones landing work. Deferred to the integration's base
  reconcile: G1 this unit's ADR-045 collides with `main`'s, and G2 `main` conflicts in 8 paths. Fixed: G4 Errand
  continuations named the unit, now settled where the store reader raises the error (`2c143c7e85`); G7 ADR-046 lacked
  the older build's blocked root repair (`ef5fde14ba`). Rejected: G3 (F10's cause again), G5 (a token read as stored and
  not acted on), G6 (a shape no build produced).
- **Repeated causes**, each on its third look at pass 2 and settled rather than repaired again: the shared error's
  Errand naming (author check, F1, G4), and retired values crossing from stored to live (author check, F6 and F7, G5 and
  G6), settled on the spec's line: strict where a command acts on a value or takes it fresh, as stored where it is read
  and not acted on.
- **Stop:** the Owner stopped the loop at the cap after pass 2 (2026-12-15, 1:24 pm CT). The G4 and G7 fixes are the
  residual no companion pass attacked; the Candidate's standard review covers the whole change.

### Delivery integrity

- The whole-review tests, the store comparison and the advance run fail if a stored review cannot continue on the new
  build or the older build cannot read what the new one writes; the unknown-command and help checks fail if the lane
  remains. Behavior shown live: the comparison and the merge check ran over this repository's own store and this clone's
  in-flight records. Deferred: only the base reconcile, owned by this unit's integration.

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
  comparison runs against the new one. Run the comparison from `.scratch/cross-build-final/`, the copy that matches the
  reader in the merge base's export: the merge check shares, and reshaped, the capture and reader files in
  `.scratch/cross-build/`.
- The merge check's run at Phase 7's close (§ Cross-build evidence) went to the Owner, who agreed on 2026-12-15 at 7:06
  am CT: its `incomplete` verdict, from the two `cf71d44e` outcomes a newer build wrote, still meets 7.3's exit
  criterion; the two saved checkpoints of #1433's unit stay in place, since that unit merged and nothing runs them; and
  the 5.6 commit stays listed under 5.3.d, 5.4 and 5.5 beside each task's own fix commit. The landing's run will report
  the first two again; they need no new decision unless they change.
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
