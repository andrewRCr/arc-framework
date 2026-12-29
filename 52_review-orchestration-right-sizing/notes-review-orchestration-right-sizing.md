# Notes: review-orchestration-right-sizing

- [Design boundaries and review evidence](#design-boundaries-and-review-evidence)
    - [Comparison and coverage evidence](#comparison-and-coverage-evidence)
    - [Hosted observations and accepted stops](#hosted-observations-and-accepted-stops)
- [Execution and command behavior](#execution-and-command-behavior)
    - [Proposed answers](#proposed-answers)
    - [Review commands and build ordering](#review-commands-and-build-ordering)
    - [Fix evidence and promotion](#fix-evidence-and-promotion)
- [Compatibility and cleanup](#compatibility-and-cleanup)
- [Publication and landing](#publication-and-landing)
    - [Publication, reopen and checkpoint continuations](#publication-reopen-and-checkpoint-continuations)
    - [Landing measurements](#landing-measurements)
    - [The landings on an installed build](#the-landings-on-an-installed-build)
- [Performance and portability](#performance-and-portability)
    - [Review read measurements](#review-read-measurements)
    - [Platform and check evidence](#platform-and-check-evidence)
- [Amendments](#amendments)
- [Accepted limits](#accepted-limits)
- [Landing and follow-up work](#landing-and-follow-up-work)

## Design boundaries and review evidence

This unit put singleton design units and Errands on a head-bound review sequence. The comparison carries evidence
across movement when the change would land the same way. A singleton's verification workflow ends at claimed
publication. Its integration workflow resumes there and carries the change to merge. Stack members retain Candidate
state until the delivery rebuild.

### Planning and delivery boundaries

The model and landing sequence ship together. Splitting them required interim publication guidance and two workflow
rewrites. The edit forecast rose from 10,000–20,000 lines to 12,000–25,000 for the model and 20,000–35,000 for the
unit. About 6,100 existing lines name Candidate state.

- The inventory counted IDs, types, fixtures, stored selections, attestation, `--new-root` and authorization refresh.
  Of 744 test files mentioning Candidate, 410 named no Candidate state, 164 named state without delivery terms (1,358
  of 35,057 lines), 68 were Candidate-heavy with delivery terms (1,588 of 41,227 lines), 57 were delivery-heavy, 37
  were delivery tests and eight tested Candidate modules. Among the 164 and 68, 109 files had at least 5% Candidate
  lines and totaled 21,236 lines. Of 157 source files importing Candidate code or naming its ID, 32 were Candidate
  modules (5,964 lines), 16 delivery-only (13,048) and 109 singleton, Errand or shared (46,031). The discarded
  inventory left 740 of 752 files unclassified.
- Planning pass records were the clean split because they share no decision with the model or sequence. Their unit
  depends on `frontline-lane-removal` and has no dependency on this one. The launch binding for verification and
  criteria records stayed here. Writing an immutable record at first approval could never add later fix-check rounds.
- Advance approval went to `autonomy-levels`. In a 75-finding replay, a complete look had 37 eligible local fixes out
  of 62 findings. The two follow-up reads had three of eight and one of five. The complete look's other findings were
  11 deferrals, three rejections, ten design fixes and one regrade. All three asks would still have been necessary.
- The launch kind registered separately in #1554. A unit lands in one pull request, so registration inside the build
  could never put the kind on `main` ahead of its use. Only the Git comparison avoided files that the frontline
  removal was rewriting. The removals and registration joined the branch in `f45e768a37` and `337420f130`. The
  intervening task audited the merged removal and wrote no launch. Its new-head check passed 11 checks and left nine
  unselected.
- The pre-release default remains partial protection. Review before a partial Errand's push belongs to
  `partial-errand-review`, along with commit-bound checks for the merge gate. An exact-commit push could still succeed
  after a concurrent remote advance. A fast-forward probe with an explicit lease on the observed tip refused that
  race. A fresh remote-tip check before the push would have narrowed the window without a force flag.
- The decisive check probe removed the working checkout's declaration and got exit zero with no checks declared. A
  live edit during a gate, or an edit hidden by `assume-unchanged`, also passed with the selected commit's tree in the
  result. `executeNativeSelectedCheck` reads the live checkout, so the tree in the result attests to selection. Until
  commit-bound checks arrive, the merge gate retains that window. With no required pull-request checks, the run on
  base is the remaining guard.
- A stack member keeps its Candidate machinery through the delivery rebuild, including the shared applicability
  command and historical projections. Neither fix continuation nor suffix rematerialization reads a Candidate record.
  The rebuild inherits member admission, correction admission, the correction loop, continuation stops and
  bound-delivery ordering. A Git probe showed an unrelated advance on a predecessor leaves the merge base alone.
  Absorbing a member's commit moves it. Admission may use either the configured base or the member's predecessor, and
  terminal delivery may retarget a pull request or delete the predecessor branch. The rebuild owns those cases.
- The shipped precondition for changing the shape of stored review data is readability across builds. Branch-held
  state is already refused by the supported CLI. Expanding that path or requiring a format boundary here would have
  added migration work for behavior the project is removing.

### Comparison and coverage evidence

A read needs the whole two-tree difference under local Git's merge. The comparison has the limits in `spec.md` on
content absorbed by base, local merges, host landing trees and hosted observation.

- Recomputing the old pair's base lost a reviewed change when base absorbed its first commit and reverted it. In a
  second history the two-tree diff found two paths, the branch commits touched one and both remerge diffs were empty.
  Commits plus merge departures hid the deletion despite a nonempty range.
- In 40 histories and 42 decisions, recorded-base restatement was wrong 15 times. The would-land comparison was wrong
  in five histories where Git's clean merge chose the wrong composition. All 64 rows of the wider corpus passed with
  whole-difference input. In the chain example an earlier read bounded the loss, so the later read needed only `A
  finalfix`. Without the earlier read, narrowing to `A correction` hid `D required`.
- The earlier recomputation came from stack rewrites in `34fd9d06c7`. Its test has the same recorded and recomputed
  base, so it cannot distinguish the rules. There was no separate singleton or Errand case. `spec.md` records the
  production frequency.
- A composite change accumulated on the original base failed on a hand resolution, a restored path and a base move
  during the read. Taking each carried head as a new start accepted a sequence the end-to-end comparison refused. The
  comparison cannot identify who moved a head.
- Adding commits to the diff still credited an unread base-merge resolution. A rebase could force a complete pass the
  lane did not count. Replay by configured merge method failed on rebase conflicts and local Git composing a different
  tree from GitHub. A green pull-request run can lag a base-only move. Base may be the first place an error is caught.
- After an approved fix and disjoint base merge, the diff from the acceptance head held the fix file. The diff from
  the fix head was empty. The two starting points cannot be used interchangeably. A local launch supplies the pair
  used to measure a later base move. A hosted reader gets only the pull request.

### Hosted observations and accepted stops

The stop uses the merge base observed for its ask. A hosted result can satisfy all four observed coverage conditions
even when the provider read against a base ARC never observed.

- Of the local, confirmation-time and ask-time pairs, only the last exposed a path base absorbed while the response
  was under way. The lagging local branch ordered an extra read, and the confirmation-time pair hid a hand resolution
  after the ask. Using an earlier read's base could end a stop at its own acceptance head after a prior hand
  resolution or prefix revision.
- If base held the topic prefix at the offer, later removing it can leave the stop standing because the pair treats
  that content as base's. An earlier read could expose the loss. If base instead absorbs and removes it after a stop
  following a refused pass, the stop ends. Ambiguous and unrelated bases were refused. Merging base can repair a
  crisscross. Ordinary merging is no general repair for unrelated histories.
- Request-time base alone credits content absorbed before the read. Completion-time base alone can hide a deletion
  after base takes the addition. Matching observations cannot detect a rewind and return, a retarget and return, or
  automatic review begun earlier. Recreating the base can break descent without a force push. A lasting pull-request
  retarget passed the two Git observations alone, so completion must check the admitted base.
- The fourth condition reapplied the last-read head in nine histories. All four losses or conflicts refused and the
  other five passed. Refusing every subsequent hosted pass after base moves would leave hosted-only projects with
  almost no second pass. Some hand resolutions satisfy the content comparison.
- None of 701 first-parent merges sampled on `main` had multiple merge bases or one off the first-parent line. The
  first count of 700 was capped by the script. The sample gives a lower bound for movement a topic later merged away.
  Failed completion observations supply no coverage. A refused completion charges the ceiling once across reloads
  while keeping the bar and any held pass.
- Timeline events cover only some hidden histories. Only one result path exposes a provider range, which would need
  binding to the credited result. Supplying a diff base to admission does not pass it to the provider. Completion
  replay adds no observation.
- A stop can hold again after content returns to its accepted state and before a later starting point replaces it. If
  unrelated work lands between the approved fix and its first witnessing launch, the stop can carry it unread. The gap
  already exists when a code fix records the current checkout head. Closing it would need an exact fix witness for
  both code and criteria.

### Planning review evidence and limits

The detailed moved-head and hosted-base repairs kept producing new defects. The design kept both readings open through
formalization and isolated the host and stop questions. Returning to shaping would have reopened only those questions.
Combining draft text would have produced another unreviewed version, and dropping capabilities would have changed the
design. The narrow checks supported the observed hosted conditions and a pinned stop but did not clear the gate. The
final one-rule stop base and the property describing the hidden hosted window had no further independent check. The
stop rule had the full set of local stop-history probes.

The unresolved spec risks were the partial Errand's push check, unread content credited as reviewed, and criteria
rereads after a fix. The design refused paths that could not supply evidence and split off commit-bound checks. One
reproduction failed to create its temporary index. A separate probe reproduced the claim. A full repeat review was
considered for both the spec and task list. The remaining task-list gaps had observable code paths, so their
replacement paths and seams were checked in the build against current code. An earlier independent check had received
the author's reasoning. The input exposure mattered despite different runner labels.

The host-policy read was originally a prerequisite. Taking only its required-check distinction would have split one
host design across two units. The provisional policy is settled in [A9](#a9) and [A10](#a10-required-check-rows). The
host-policy unit owns its replacement.

The review bar counts distinct causes and weighs errors about current code by whether fixing them changes a decision.
It separates existing decisions, new design, local corrections and detail for a later stage. Counts alone cannot
establish convergence. Repeated findings call for identifying the specific cause.

The baseline included an unusual timed landing on a window day. Gateway and merge refusals already gave runnable
continuations. The missing commands were ordinary status actions. The ask, dispatch and guidance measurements are in
`spec.md`. An old Candidate path could still return `decided-at-fixed-head` after a minor-only fix. Meeting the bar
had no automatic effect in that path.

### Code review evidence

Three looks followed the author check: two complete passes over the whole build, and a fix check between them over what
the first one's fixes changed. Each ran locally, in eleven chunks cut by contract, with a separate read of the seams
between them and a fresh aggregate over both. A model that did not write the change ran every part. Each finding was
checked at source, and many were run, before the Owner decided it.

| Look                | Commit       | Findings | Fixed | Deferred | Declined |
| ------------------- | ------------ | -------- | ----- | -------- | -------- |
| Complete pass 1     | `b2a802bcaa` | 75       | 40    | 0        | 35       |
| Fix check, round 1  | `ccbbeab67c` | 49       | 17    | 0        | 32       |
| Complete pass 2     | `fa261a4aa7` | 76       | 16    | 20       | 40       |

The independent criteria read ran beside each look. It returned four gaps, six and four, and three of the six were
declined. The rest were fixed.

Three causes drew findings in all three looks: marks owed after a fix, printed steps, and what status says once a unit
is published. Repairing cases one at a time kept turning up rarer ones, so the printed steps left over go to one unit
with one test for all of them. The mark fix removes a special case. The Owner restarted the first two causes for the
four fixes that carry them.

The Owner then ended review with an accepted stop. The last 20 fixes have no formal read, and the 34 criteria marks are
unconfirmed for them. Each code fix has a test that fails without it. A second model looked at those fixes four times
before they were committed. It found a failed lookup that could hold a ready merge, a refused reviewer repeated in a
corrected command, and two routes that still dropped the Owner's choice of another review, all corrected. Two edits
came after its last look, one line with its own test and one sentence.

One of those fixes then failed the merge gate. A type-only import in `status.ts` had brought 71 more modules into the
reach of `test:retirement-release`, one of which it can't trace. `d2e0e539cf` removes the import and changes nothing
the program does. The new content ended the stop, and the Owner gave it again at that commit on the same terms.

## Execution and command behavior

The frontline removal (`f45e768a37`) and launch registration (`337420f130`) were merged before the head-bound writers
took effect. The [planning boundary](#planning-and-delivery-boundaries) explains the separate registration.

### Proposed answers

The spec's open questions are recorded there with their design decisions. One answer changed after the code audit.
Only an admitting command can admit an interrupted launch's named request, and only while the recorded head and base
tip hold. Otherwise a new launch supersedes the unadmitted launch. The request ID cannot establish this because it
names the merge base. The frequency of losing an approved reader between approval and dispatch was unmeasured.

### Task 2.1.b's re-audit

The audit used the merged frontline removal and settled shared records and their writers first. The remaining findings
depended on code still changing and were checked against the implementations that used them.

- The first comparison modules had no live callers. Frontline removal dropped `assertLocalReviewTargetBase` in
  `2c2d5ff917`. Admission uses the coordinates provided by each route. These can be recorded delivery coordinates,
  observed remote tips or explicit admission coordinates.
- Keeping singleton fixes on Candidate lineage until the publication boundary switched avoided a gap where Candidate
  readiness could no longer find approved evidence. Moving the lineage with the first launch writer would have exposed
  it. The correction proof still needed the tip observed at admission, and replay needed to read its admitted target
  before any fresh fetch.
- Launches are immutable and may differ only by time at the same head. A publication-to-launch link would add a field.
  The post-publication answer already establishes the ordering.
- A stop at a pending attempt's own head retires the exact attempt as `stale-target` under the lane lock. A timestamp
  inference could hide a failure attested after the stop. Bringing the cancel mark into this path would widen A1's
  compatibility window. A hosted attempt that already ended ambiguous cannot take that transition because the
  admission outcome is create-only. It retires by head, with no write. An exact retry replays it without dispatch.
- Returning to the exact head makes an ambiguous attempt current and keeps closure open. A local receipt whose last
  check saw movement can likewise be confirmed after a return to the commit it read. Making either retirement
  permanent would require a stored move record outside the design. Closure needs the confirmation record to
  distinguish a completed receipt from one whose final head check failed. Building held-pass consumption first could
  not do that.
- An interrupted criteria launch can leave an orphan until a rerun replaces it. A stop and read recorded at the same
  instant are ordered by key. Command-entry tests separate stale responses, retries, new passes and carried evidence.
  Stored IDs alone cannot.
- The criteria recorder binds head and artifacts to the referenced launch, including layered design parts. A bounded
  result records under its own key without an over-cap approval. Launch-less and legacy shapes still work
  (`54f71cb42e`). It refuses the wrong owner or launch.
- The segment check could not take the two-phase range. The later segment passed 10 checks, reused five and skipped
  eight unselected checks. The earlier commits took the pre-push check. A second explicit-range check was set aside.
  The combined exit exercised closure before each act.
- A7 made the pre-merge archive workarounds unnecessary. Under the old order, a checkpoint could reject incomplete
  lifecycle evidence before displaying the erratum choice.

### Review commands and build ordering

The criteria recorder could stand alone. Its approval, retry across recording and task close, publication and fourteen
other behaviors depended on commands still being built. Building typed facts first let command-entry tests exercise
those paths without temporary asks.

- Approval scopes changed in one sweep because tolerance on old readers while all writers still wrote the old field
  would add a rollout the repository does not need. The inventory covered 18 files and the numbering change about 20
  sites. Scope remains part of an older approval's integrity digest, even where live policy ignores it.
- The criteria read needed the launch's observed tip as well as its merge base, because the criteria-only launch lacks
  lane admission to supply those coordinates. A performed-response record for a criteria fix would supply no other
  consumer. One witness binds the transition once per approval, with the exact-fix assertion still shared with the
  code path.
- A criteria pass links to its launch because several reads can share a head and artifact versions. Hosted completion
  needs the request tip, which only admission can supply. The starting-point reader took local launches first, then
  sealed hosted completions and stops.
- Combining patches by hand left three duplicate imports and pushed a hosted end-to-end file to 1,622 lines, over the
  1,500 limit. The fixture and Errand conflict cases moved out in `07a649d233`. A dependent build stopped at the line
  limit and another patch conflicted in four shared modules. Overlapping edits then used the latest commit.
- A stop withdraws an approved code-fix set whole. The first build accepted a split, then respond could still record
  performance of the withdrawn fix. Performance proves the entire authorized set. Re-disposing an unperformed set and
  offering the stop on its successor worked both before and after a stop, on both vehicles. Allowing partial execution
  would need narrower performance authority and weaken that invariant.
- A held pass can follow the stop itself when no complete producer precedes it, including a zero-pass stop or a stop
  that retired the only request. An outstanding hold coalesces a repeat. Once released, the newer basis permits a new
  generation. A separate recording action would create a second path to the same authorization.
- Reading a base deletion cleared singleton closure, but stale Candidate readiness still blocked checkpoint and merge,
  and `full-final` wanted a complete pass. Under `incremental`, prepare said `pass-complete`, pre-publication said
  `coverage-required` and only another approved pass let publication through. The Errand needed no complete pass. The
  lane bar now takes comparison evidence in both policies. A bare pre-publication retry lacked the change-set facts.
- Hosting operations do not all use the same head check. Settlement already checks the pull request's reported head
  and consults local ancestry for registration lag. A local approval conveys no authority for that host action.
- Adding hosted terminal failure to the stop's reachable routes does not make a later same-head request reliable. One
  request can credit a later report from a retired request, or fail on overlap. Even a later generation can fail.
  Attribution by time and head cannot promise a second evaluation. An attribution repair belongs with the provider. An
  attempt to read late findings without a request had no posting times and could lose an earlier finding behind the
  latest clean result. It also had no findings attempt for respond to bind. A thread may still block the host, while a
  finding in the review body can land unread.

#### Typed inputs and exits (Task 5.1 as built)

The ask reads typed facts. Launch returns `criteriaRead`, `codeRead`, `binding`, `criteriaMarks`, `owedCodeRead` and
the fix witness. `chunkedCodeRead` carries whole-target hosted sources, the recovered local reader and stop options.
An unfinished criteria result waits for its recorder. Resolve, closure blockers and prepare supply `laterRead`, the
lane supplies `nextLooks`, and status supplies `routedObligation`, including an open Errand look when its source list
emptied.

Hosted request supplies the refusal reason and exits. Await supplies the wait or sealed refusal and
`reviewCopyInDiff`, which also appears on earlier code passes in criteria recording. A singleton first read locally
has no hosted reservation, so it derives hosted terms from the credited producer. Replay tests caught a missing
complete-pass grant. Resolve binds that grant when it has a typed hosted route.

#### Approving a joint reply (Task 5.2, first round)

The offer supplies the reply reference, revision and groups. Since the revision comes from the offer and there is no
durable ask record, a reply with the old draft can release that draft's approval. A new record was declined. A
code-only reply cannot bypass unfinished criteria. A mixed reply previews the criteria before a pass number exists,
records criteria before code approval and releases fixes once across either interruption. A criteria-only result can
start a reply. Resolve gained `reviewTerms` because no command returned the terms together. `passBudget` retains the
ceiling. A separation failure returns through respond without a new record.

#### Pass counts and recurring causes (Task 5.4.b as built)

The display counts launched complete passes. It shows the ordinal of a charged hosted refusal without crediting it as
an adequate look, and shows fix reads beneath their passes. Older unlaunched looks contribute no display count.

- Reusing the displayed count in the policy driver changed an older Errand from approval-required to ready. An
  existing test caught it. The driver keeps its own count. `pass` and respond's `approvalPolicyBinding` still supply
  the inputs the workflows used.
- One optional `restartCause` restarts one cause. Two simultaneous causes take separate asks. A complete look with no
  keyed cause ends a streak just as a complete look without that key does. An initial build counted keyed looks with a
  keyless look between them. A lone finding normally has no key, and the session counts what it recognizes. A fix read
  without the cause leaves the streak standing (A6).

#### Cancellation and retry (Task 5.5 as built)

A cancel mark belongs to the exact operation, repository, request and launch, under the local review lock. Release of
the source has its own result and retry. A sweep leaves a marked source pinned while the outcome is pending.

- A replay of an ended cancel now returns `cancelled / rerun-review`. This replaced `terminal-operation` in three
  tests. Prepare, reduction, resume, status and hosted admission go back to finish the marked cancel. An unmarked
  failed local look blocks another source and names the local retry on either vehicle.
- After two cancels, a repeated approval replays a spent content key. A renewal field was built and removed because it
  would require an extra stored member for an unusual case. The refusal offers a stop at this head or a new head with
  its own approval key. Withdrawing a mark by hand was left out as contrived.
- An older checkout replayed its control beside cancelled looks and released a cancelled pin beside a pending look. A
  sealed hosted completion and a launch-bound criteria record also left its neighbor unchanged, though it refused both
  records directly. Those fixtures could neither prepare nor save with or without the new records. The hosted seal
  sits under the lane owner digest, outside the older sweep's local pin lookup.
- A hosted failure leaves a reachable stop. Only a project with no local source faces that route as its sole exit at
  the head. The stop is offered beside the new-head remedy, and it can name a held pass by its key.

### Fix evidence and promotion

The review bar reads a clean difference under either routing mode. A verified major that was deferred or rejected does
not satisfy `full-final`. Six existing tests moved to the further-pass or stop result. A stack's lane keeps its earlier
rule and ends once its response is performed, whatever grade the response deferred or rejected. The first build applied
the new rule there too, and two fan-out tests had been switched to minor findings, which hid it. Verification restored
the rule and both tests' major findings.

- A fix proof takes a `new-head` result from the approved head, or an `increment` whose fixer wrote the committed tree.
  Every row has to pass or be reused, or be left out for a stated reason, such as inputs that did not change. The first
  build accepted a failed feedback row and an empty commit gate, and refused a range that touched no declared input.
- Promotion reads the current vehicle from the primary record, or the newest retained role if the primary is gone.
  Exact replay, late-result recovery and cleanup use the original binding. A late Errand result changes nothing for
  the promoted unit. A role change never goes back to Errand, so it needs no new marker to restore old looks.
- Before the role write, the command lists pending approved fixes for keep or withdraw. IDs may contain punctuation,
  so the options take JSON arrays. Kept fixes become work in the next action without transferring approval. A list
  printed only after promotion would arrive too late for that choice.
- Promotion names the close and its own retry before writing. Putting the host write inside promotion would create a
  half-finished state. The role and re-entry commits identify the closed request with `Arc-Promotion-Pull`, which
  older builds skip. A rerun can finish after someone has reopened and merged that already-closed request: it is no
  longer a second live request, and the promoted owner cannot be closed as an Errand.
- If growth is noticed after performance was stored, the approved response stands. Declined growth comes out in a
  further commit. The next read covers it. Approving the wider fix at that point records no second performance.
- The promotion fixture once put a projection warning before its JSON because the anchored shell merges stderr. Zero
  bounds reproduced it on every run, and the forced-warning case passed after filtering `projection:` lines. The
  warning uses a nine-sample median. Other anchored JSON tests have the same exposure. The new change-request verb
  uses piped test transport for that reason.

## Compatibility and cleanup

### Older-build and cleanup tests (Phase 4's entry re-check)

Compatibility tests ran the older `main` build against records produced by real commands on the new build. Each case
used a separate repository with a neighboring checkout holding its own unit and a control with no new records.

- The cases covered a pending launch, a confirmed local result, first singleton approval evidence, an accepted stop, a
  held additional pass, and ready and published boundaries. The neighbor's session start, project and unit status,
  save, sync, Errand list, own attestation and local preparation matched the control. Named status for the upgraded
  unit refused on the new boundary and gave the CLI update remedy. The sweep left a valid new in-flight record alone
  and this branch then attested it. Adding an unknown field made the older sweep refuse.
- In the upgraded unit's own checkout the older build projected the unit, but prepare and pre-publication refused the
  new choices or singleton evidence with the entry-repair remedy (A4). A pending older local look can be attested or
  cancelled. An older hosted look can await a provider answer or head move. If it crashed between admission and
  receiving a handle, await cannot run and a repeat returns `ambiguous-delivery`. That crash on a unit already
  reviewing at upgrade remains a compatibility limit.
- Two gaps appeared beyond the fixture list. A prior additional-pass decision with the same head and count still
  authorized the new path. Hosted settlement with an old approval could post a reply and resolve its thread. Both were
  gated. Attest is offered before cancel for a pending local result so a reviewer still running can finish.
- Teardown ran on a copy of the clone's actual state mounted at the original checkout location, because the source
  descriptor checks its location. It removed 359 of 370 in-flight records, 133 hosted-request entries and 177 sources
  in 24 seconds. The second run removed nothing in 0.2 seconds. It kept the three live units' records, an archived
  unit's pending look and associated record, and the historical directories.
- An earlier snapshot held 243 in-flight records from 96 owners, 94 of them closed. In the later cleanup inventory,
  361 records belonged to archived or removed owners. Hosted-request entries included 134 with an owner and 695
  without one. Of 483 source descriptors, 299 had no in-flight reference. A descriptor belongs to its last referencing
  in-flight record for cleanup purposes. Entries without ownership proof remain. About 3,100 historical files across
  operations, evidence, outcomes, retired and quarantine have no UID. Automatic cleanup cannot prove their ownership.
- Abandon and decompose retire the unit before teardown, after which the store rejects a new outcome. Its pending look
  and source remain with a notice. Ended ones can go, and later expiry frees the checkout pin. A special
  post-retirement write rule was set aside because these leftovers block nothing and require abandoning a live read.
- The singleton boundary writer and checkpoint change had to land in one commit. A singleton response wrote no
  Candidate evidence for the old checkpoint, which then required a new root. A temporary bridge would have been
  deleted in the next commit. Three other Candidate removals needed a joint commit because each depended on the other
  two. At the unsupported in-repo boundary, Candidate attestation and selections still have callers.
- Replaying an old singleton boundary could offer an option already removed by the same build. The boundary now
  recomposes the fresh path regardless of its saved token. The wording about when older looks and approvals count
  stays with history. There was an intermediate gap staging the review copy between removing attestation and building
  the publication export. The intermediate commits were never meant to ship.
- The checkpoint reports live base, closure and verification in its ready result. Its handle pins head and lifecycle
  version. Merge rereads closure. Putting proof in the handle would clash with base-only moves that preserve approval
  and would have no corresponding merge comparison.
- Once the Candidate was removed, a rename after pre-publication would have orphaned the saved boundary on the old
  slug. The preexisting rename refusal now also recognizes that boundary. A separate older slug-reuse problem can give
  a prior unit the private plan of a live unit with the reused name. That lookup depends on plans being bound to a
  stable owner, owned by `delivery-rebuild-continuity`. A second selector or a new field here was declined.

### Merged review behavior and compatibility

The discharge reader keeps legacy applicability for a Candidate owner with no live launch. Pre-publication and respond
still differ from that reader. `delivery-rebuild-continuity` owns the difference. A singleton with no launch uses the
new path and treats unlaunched looks as history. Checking only for a launch failed two singleton tests. Checking for a
delivery plan would change the stack path. Candidate lineage alone also fails because a fan-out fixture with launches
needs the new comparison.

- The merge `6380938223` took the removal of `integrationEvidenceComplete` from manual reconcile, following #1596. A
  squash or direct push could make that fact false and hide the remedy for an ordinary conflict. It remains a reported
  fact. Both merge verbs now give the plan's recorded failure reason where available. The new-head check passed on
  retry after its runner closed early.
- #1580 made a converged default or delegated local review answer alone after open work on any source. Other plans
  keep their earlier ordering, witnessed by the delivery-position end-to-end test. It added an explicit retained
  terminal attempt and passed the unit's spec-copy path to earlier applicability.
- The import-cycle check from #1601 exposed pass counting importing local preparation, which imported status and
  circled back. `72f20422fe` moved the Candidate reader into its own module. The merge of `43e4dcda7b` took #1603's
  cross-platform fixture fixes across ten test and helper conflicts, including portable program shims and Git
  resolution.

## Publication and landing

### Publication, reopen and checkpoint continuations

A fresh review needs the remote-tracking base even if host discovery falls back to local. In merge `34976d2f24` a
baseline fixture had deleted the remote. It now retains one without a discoverable host repository. A local-base
exception would change admission for a repository that cannot publish. The merge resolved 38 regions in 23 files, took
the archive order and local-review default, and ported the empty-source tests off Candidate. The original route keeps
any pending or unanswered Errand look after its source list empties and accepts earlier attempts.

- Reuse under a draft lock opens the closed request, then converts it to draft. GitHub offers no atomic action. The
  race is accepted. Failed conversion names the request number, URL, observed state and recovery command. Leaving it
  closed strands publication, and a new draft loses the old history. The push still has its interlock.
- Eight seeded ready singletons have no launch and copy no spec because no reader received it. Copying the current
  design or refusing the fixture state was declined. A staged change beyond the review copy names a staged stash.
  Unstaging would leave dirt for the merge gate to refuse.
- Before a boundary, the task loop still loads the open verification leaf. Distinguishing private delivery there would
  enumerate every plan at session start and status. Recovering a seed across the first boundary write now opens
  verification, a drift case without a test. The mapping and unit table give the first step. Adding it to strict
  context would change about 46 exact assertions.
- Reopen alone reads meta history to recover a completed role change. An unlocked kept draft becomes ready after the
  claim, with a second lookup confirming the change. Withdrawal between claim and first request was outside the
  correction.
- The first ask shows the clean criteria result and records it only on approval. After publication the caller supplies
  the approval, whose identity with the one that ordered the read cannot be proved by the CLI. A private plan ignores
  `--criteria-result` and leaves closure unfinished.
- The first publication sets the boundary for fix answers, which survive reopen and republication. Readiness looks for
  extra evidence only until the completion section exists. Checkpoint still reports qualifying fixes for alignment. An
  early answer can only make completion notes owed.
- A regenerable reconcile plan used to print a retired flag. It now stops as a conflict. Checkpoint runs once, replans
  after a clean skip, contained head or move, and refuses a second move. It recognizes an unpushed merge on retry. It
  reports an omitted host read as unread and runs the check and review reads once each in parallel.
- The Errand uses the confirmed merge answer and a generation guard. A blocked close leaves `merged` with a retry. The
  fixture saw ten store listings for a standalone close, four for merged close and one host call on replay. Live
  identity reads raised the old bound of two. The probe ended before the close wrote.

#### Fix-round answers (Task 6.1.c)

A fix-round reference carries a design unit's answers until the next launch or accepted stop records them. There is no
durable ask record. A restart with the reference can proceed. A restart without it gets the same reference by
replaying the approving reply. [A13](#a13-errand-fix-questions) removed the unused questions on an Errand.

- Fix-head entry keeps the count and clears attempts. Scope, ceiling authority and an extra-pass grant move with the
  target because they authorize the fix's read. A criteria-only round given to respond gets the launch continuation
  with the round as input.

#### Owed hosted reads (Task 6.1.d's second half)

A code-only follow-up request at the owed head discharges the hosted read for a published singleton. Status and the
checkpoint closure use the same composer, `owed-hosted-read-request.ts`, with the observed repository and pull
request. Two walks ran every printed step in a fresh process through closure, from change-request open and from
checkpoint. Both failed before that composer.

- Re-running pre-publication from the checkpoint only replayed the saved boundary. Printing a bare hosted request also
  looped. Binding a launch inside admission was tried and reverted because it refused launch-less requests admitted by
  15 tests. Passing the owed launch's `launchId` also failed because admission requires a hosted `codeRead`. The
  code-only follow-up uses the existing launch input and carries the earlier criteria at the same head. A moved head
  gets no composed request.
- The ordinary stop is `review-closure-open / code-read-owed`. The later reservation-pending stop was seen only in
  fixtures. A pending blocker has no handle, so status supplies the await. Candidate-record status reads no closure,
  and the follow-up-at-moved-head case still falls back.
- Twenty-four inventory commands use the shared text renderer, including checkpoint and both vehicle merges, and four
  remain JSON-only. The change-request command used to reject its own JSON option. Error and success exit status agree
  between output forms. Thirteen shipped workflow and method files read the affected structures.
- A hosted wait reads live checks and host review outside the replay seal. Its deadline travels in the returned
  action, and only explicit extension moves it. The check command has no wait handle. A typed decision pause names the
  required judgment and its reference. Response approval, separation reply and ceiling override retain their carried
  inputs. Repacking them would add a second representation while the revision already rejects edits.
- Hosted settlement per finding, the next look at a head not yet named, actor mismatch or missing record,
  try-next-source, stale merged head, clean-skipped reconcile and the Candidate-only arms are among the cases where
  one command cannot advance the result. The fix-round reference supplies the input for the cases it can continue.

### Landing measurements

The merge can count a re-ask by its approved handle because the checkpoint cannot know whether an approval named the
head it changed. A refusal requiring another head counts once across retries. The earlier proposal counted base merges
only at a launch carrying a fix round. That would miss code-only pre-publication rounds and Errand rounds, so the
count is taken between successive looks, across disjoint base-tip ranges. A missing tip leaves it unavailable.

The local new-head check and hosted result can be joined on tree. The host result has a base SHA and describes the
head's tree when the head contains that base. The Errand reports trees only when its existing check read sees those
runs. A bare base merge and overlap in a hand-resolved Errand conflict remain unavailable.

### Workflow size and verification text

Private plans still load the same workflows, so the files kept their stored names. The second was 13,283 bytes over
its cap. Moving private member review and Candidate actions into `prepare-design-unit` fit the cap while leaving
entry, checkpoint, merge authority and terminal handoff in the workflow. The size estimates were about 38,300 and
32,700 bytes. `deliver-stack` shortened a passage to fit its JSON flags. At `5c6fb1aba3`, six of 30 workflow claims
held, 19 held in changed form, three were covered as written and two no longer arose.

The old output default is text. Workflows reading fields now ask for JSON and use `continuation.argv`. The design-copy
commit has its own stop. It belongs to one opt-in publication copy, replacing blanket re-export. The singleton author
check uses the in-scope route. The Errand author check keeps its approval. Chunk sizing and coverage bind the
comparison difference and each conflicted path. The Errand's merge ask reads resolve's closure and comparison before
approval. Both merge commands repeat live checks.

The approved-fix scope field and the old full-change sweep gave way to a targeted fix read and automatic check
evidence. The finding-trigger rule from #1561 (`fc3ff6405b`) and the findings rule from #1521 carry forward. The
latter changed the reviewed text after `a66eed069b`. A contrived rejected finding can be permanently closed. A valid
out-of-scope finding is deferred to its proper home. A tally of accepted findings adds no decision because the action
beside `reject` distinguishes acceptance. An exit for an exempt projection with no routing facts was declined because
no normal route produces one.

ADR-051, _Land Changes Through One Head-Bound Sequence_, is accepted. ADR-035 is amended. The task record also lists
amendments to ADR-029 and ADR-034. `strategy-integration` carries the rule for a moved head, its four limits, two
races and stop condition directly.

### The landings on an installed build

The shipped workflows and `run-errand` ran from the installed package built at `acfcc96ff2`, against a private GitHub
repository. The first walk at `9aa2d15bb5` found four gaps ([A12](#a12-publication-and-the-current-base)). Every
scenario ran again after the fixes. The vehicle matrix and 93 shipped-text test files passed. The segment through tree
`10bba3bb44` passed six checks, reused seven and had eleven with no changed input.

- **Configuration.** The runs used full protection, `review.standard_sources: [delegated-agent]`, two complete passes
  at most, `storage.track_design_docs: none`, `archive.cadence: with-integration`, no merge lock, merge commits, and
  both interlocks `manual`. The partial Errand's project differs in its protection, `partial`.

| Scenario                                        | Review decisions           | Release stops |
| ----------------------------------------------- | -------------------------- | ------------- |
| Clean singleton, resumed before the push        | publication, merge         | commit, push  |
| Clean full Errand                               | change gate, merge         | commit, push  |
| Full Errand under an accepted stop, two posts   | change gate, stop, merge   | commit, push  |
| Partial Errand                                  | change gate only           | commit, push  |

- **The clean singleton** was approved, then base took an unrelated commit from another checkout. A new session's
  stored step named `arc review pre-publication`, which fetched, carried the reads and named the push. No tracked file
  changed at verification, the head the reads covered is the head that merged, and nothing of it was left in flight.
- **The accepted stop** was given at no completed pass. A comment on the pull request before the merge approval and
  one on the changed line after it brought no new offer, and the merge ask named the accepted risk.
- **Base removing what the reads covered:** the reads started before the topic's commit, and base took that commit and
  reverted it after the approval. From a checkout that had last fetched the earlier base, the resume and the
  change-request step each refused before any push and named the exact difference. Its read reported the missing
  implementation as major and its tests as minor. The unit was left unlanded.
- **A private delivery plan's** entry, return, correction and terminal steps read complete in the installed copy.
- **Measures.** `approvalAskedAgain` was 0 on all three merges, and the base-merge measure was not applicable, since
  each had one look. The singleton took 15 commands, 69 s of command time and 51 kB of printed output. The clean
  Errand took 12 commands, 60 s and 29 kB. The Errand under a stop took 11 commands, 58 s and 19 kB. The singleton's
  one refusal is the ordinary one that asks for the criteria read's result.
- **Sizes.** The installed files measured 30,593 bytes for `verify-design-unit.md`, 36,863 for
  `integrate-design-unit.md` and 37,983 for `run-errand.md`. The fixes after the author check and the criteria read
  brought them to 31,031, 37,368 and 38,466, and the code review's fixes to 31,328, 37,713 and 38,811.

Amendment evidence from the installed walk and supporting tests:

- **A1** — `local-cancel-command-native.test.ts` (criterion 29).
- **A2** — criterion 19 stays `[~]` (A2). `errand-review-comparison.e2e.test.ts` shows no disclosure at the merge ask,
  and `respond-command-report.test.ts` keeps it in the findings ask.
- **A3** — no criterion changed and nothing was built. `review-older-history.e2e.test.ts` reads older records as
  history.
- **A4** — the [older-build tests](#older-build-and-cleanup-tests-phase-4s-entry-re-check) cover the repair advice. No
  criterion changed.
- **A5** — criterion 15, `supplemental`. Each unit that landed left no in-flight file, beside the teardown tests.
- **A6** — `cause-recurrence.test.ts` keeps a streak across fix reads that do not draw the cause (criterion 20).
- **A7** — criterion 18, `supplemental`. The merge named the archive, which followed with no further approval.
- **A8** — the tests that read the shipped text (criterion 30).
- **A9** — the repository requires no check, and status, the checkpoint and the ask each carried that note.
- **A10** — `published-head-checks.test.ts` and `checks-await.test.ts`. The repository has no required check of its
  own.
- **A11** — the two landing grids, rerun at this head (criteria 5, 10 and 11).
- **A12** — the resumed singleton, the reverted base and the release note at the end of its file.
- **A13** — `respond-command-report.test.ts` holds the Errand's ask to no question and a design unit's to both
  (criterion 31).
- **A14** — `review-continuation-inventory.test.ts` lists each result that names no command, with its reason, and fails
  when a review or landing command is missing from it. `code-review`, `run-errand` and `integrate-design-unit` state
  their steps (criterion 32).
- **A15** — `landing-grid-errand.e2e.test.ts` launches an Errand's pull-request review with its request, and
  `hosted-request-launch.e2e.test.ts` sends each printed request with only the members it asks for.

## Performance and portability

### Review read measurements

The combined clean landings dropped from 2,092 Git starts to 1,310 and from 1,530 repeats to 740, with projection on.
The initial trace counted every Git process and identical query. Here are the command counts that explain the totals.

| Command                   | Initial starts | Initial repeats | Final starts |
| ------------------------- | -------------- | --------------- | ------------ |
| Singleton local prepare   | 154            | 104             | 127          |
| Singleton attest          | 132            | 94              | 103          |
| Singleton pre-publication | 207            | 167             | 75           |
| Singleton publish         | 201            | 159             | 154          |
| Singleton resumed publish | 160            | 125             | —            |
| Singleton checkpoint      | 200            | 152             | 100          |
| Singleton merge           | 168            | 121             | 112          |
| Errand local prepare      | 155            | 104             | —            |
| Errand attest             | 142            | 104             | —            |
| Errand push ask           | 77             | 52              | —            |
| Errand merge ask          | 83             | 53              | 41           |
| Errand merge              | 156            | 118             | 91           |

The later trace also measured Errand status, 119 starts before and 53 after. The first share of repeats was 34% store
object reads, 22% ARC ref listings, 14% identity configuration, 7% the test's host double, 3% common directory, 2% Git
version and about 17% other queries. Sharing a publisher alone could remove about 40.

- `store-cross-call-sharing` (#1567, `90c0efa2ec`) provided the session. The merge alone removed zero starts, because
  review had no session open yet. Under ADR-048 rule 3, object reads inside the review lock take fresh evidence. The
  session suspends reuse there. A fact needed twice inside a locked step can be passed down from one read. Of the
  initial repeats, 946 were outside locks, 519 repeated inside the same lock, and 65 were first reads under a
  different lock. Of the 519, 117 were identity, version and common directory.
- Outside-lock repeats dropped to 259 and same-lock repeats to 432, nearly all live store reads. Identity,
  common-directory and version repeats disappeared. Several commands were reading one cached base tip across a lock.
  The resulting rereads did not increase the observed number of reads. Stack pre-publication keeps a single
  observation because its existing test requires it. A stack checkpoint can rederive the Candidate target at each of
  up to three uses while reusing Git facts.
- The full local prepare on an Errand conflict took about one second on Linux and started 215 Git processes, including
  67 object reads, 39 ref listings, 37 revision parses and 30 config reads. The preceding refusal for a coverage
  choice took 130 starts. The Windows helper's 20-second call timeout was reached both hosted and locally.

### Platform and check evidence

Broad platform selections showed fixture issues and contention that targeted command tests missed. Comparing multiple
baselines and running failed files alone separated regressions from runner load.

- The initial source-only increment selected no end-to-end tests. Eighteen integration and end-to-end files failed,
  containing 123 tests passing at the registration merge. Fixtures needed remote-tracking refs or closed Verification
  tasks, and the delivery member's fix continuation needed to avoid an unintended host lookup. Whole unit tests later
  found two inventories that read sources as text, outside changed-file selection. Those fixes landed in `f466e15a05`
  and `5232b8b212`.
- The first portability selection took 240 files after changed-file selection found 2,122 of about 3,100. Three of
  3,922 macOS cases reached 30 seconds twice. Two also did on the baseline, and the third ran natively in 16.2
  seconds. The reduced set passed 214 files on macOS and 211 of 214 on Windows. A Windows fake executable sent 41
  cases to the real host client. A command shim repaired it in `d12267242f`, and all 53 cases passed on a desktop
  runner.
- The hosted design-authority in-repo case took 31.0 seconds, versus 13.2 at baseline. Its ref cases took about 22
  seconds there. The desktop timeout was the ref case. Alone without the cap it took 26.6 seconds on baseline and 26.1
  here, versus 1.7 each on Linux. The branch added about 13 Git calls and no host call. Contention hardening owns the
  limits.
- A 325-file attempt finished 90 files on macOS and 23 on Windows before cutoff. The next batch completed the macOS
  remainder except files omitted from both platforms by a Windows-only exclusion. Thirteen Windows cases reached 30
  seconds in both attempts. Twelve also timed out on an earlier baseline. The other ranged 22.5–29.4 seconds across
  five baselines. Its file ran at 1.39 times baseline in a run with a 1.35 median slowdown. Across the two affected
  files and the Errand context file, starts were 16,074 here and 16,317 at the merge base, with each repeated timeout
  within 6% of baseline. Limits stayed with the contention-hardening unit.
- The 298-file selection omitted 11 fixture-only files already failing on the Windows baseline. A 74-file batch
  estimated at 3.9 minutes reported just 33 Windows files with 135 minutes of case time. Three branch cases exceeded
  limits of 60, 120 and 120 seconds at about 5.5 times Linux time. Repacked batches weighed about 89 minutes by
  nightly durations. The first two reruns ran one file each because the dispatcher consumed only the first input line
  while the planner counted all words. A space-separated line restored the intended selection.
- Three repacked Windows batches had 145 failures. Thirty matched the baseline text, 30 matched its failure type and
  27 were cases in baseline-failing files that baseline had never reached. The fourth added 39 baseline failures and
  five timeouts. A 12-file rerun left 70 of 99 failures consistent with baseline and 29 under load. Running
  `errand.e2e` alone had only two baseline failures, versus 18 setup failures and three timeouts in the loaded batch.
  Seven review-stop timeouts shrank to one. Its Linux time was 25 seconds, Windows took roughly three to six times
  Linux, and two other cases finished within six seconds of 60. The case limits moved to 180 seconds and three
  combined groups to 360 seconds in `c3b3a0e1ae`.
- Store tests omitted by the per-task tiers exposed two Candidate fixtures still on the old singleton route. The full
  store run covered 470 files, excluding full-run-only conformance sets. A fixture using fake Unix roots also failed
  on Windows. Those fixes landed in `00e0a1b6e5`. Twelve touched suites passed on macOS and three touched files passed
  on Linux. A separate inbound-age fixture reads UTC's date and fails evenings on baseline.
- A later changed-file selection found 2,216 of 3,173 files. The run took 342 directly related files and four macOS
  carryovers, 346 files and about 270 Windows minutes with 23 files estimated. macOS passed apart from four baseline
  store cases. A branch-only Windows fake root in `review-invocation` was fixed. All 16 binary-conflict cases passed
  on rerun. Two cancelled-dispatch cases passed at 84 and 156 seconds. A third hit the 20-second command cap under
  load, then passed alone on both platforms at that cap. Other failures tracked baseline fixtures, host calls or
  timings.
- Merge `34976d2f24` passed 1,763 unit files, end-to-end shards of 103 and 102, and integration shards of 369 and 367
  with one skip, plus typecheck and lint. The increment had one 360-second hook timeout while the tiers were loading
  the machine. Its file passed all 13 cases alone in 383 seconds and passed on both offloaded shards.
- The Windows-baseline exclusion also omitted 12 macOS files. The four carryovers were `spawn-rollback-ownership`,
  `store-lifecycle-storage`, `lifecycle-collaboration` and `store-read-consumers`.
- Git 2.56 moves a remote-tracking ref on a push that names the remote by its path; 2.55 and earlier leave it. Two tests
  that needed a stale ref passed on one runner and failed on another until they set the ref themselves.
- A one-shard heavy dispatch caused materially more contention than the nightly's seven-shard layout. The remaining
  load failures were left to the nightly after merge. A transient unchanged integration failure passed on retry.

## Amendments

### A1. Cancellation without a receipt

A failed attestation from an older build and a cancel can both write a receiptless `terminal-failure` with
`consumedPass: false`. The cancel mark decides. It came first and the failure supplies no evidence about the change,
so another source or a stop can proceed. Adding an outcome field would break the older sweep. A third write would add
a recovery path and leave an interruption after the outcome ambiguous. A result with a receipt stays attested.

### A2. Disclosure at the findings ask

Attestation already rejects a run given the author's reasoning, so the landing disclosure supplied no decision. The
findings ask keeps what its report shows. A reviewer can discover that reasoning independently. The label describes
what the caller supplied, and the receipt can show the discovery. This is accepted. Criterion 19 is partial.

### A3–A5. Older history, older readers and teardown

- **A3.** Keep readable review history. Temporary upgrade prompts for unanswered findings, pending repairs, owed
  hosted replies and earlier terms were dropped. An older approval or stop cannot authorize an unread landing.
  Promotion's list is permanent behavior. The upgrade terms go in the notice before landing.
- **A4.** An older build advises updating for a newer boundary and repairing the entry for a new choice or singleton
  evidence. This is accepted because it requires downgrading the unit below a build that already wrote its records.
- **A5.** Teardown removes current in-flight records, eligible hosted requests and associated unreferenced descriptors
  under the admission lock once termination or absence of admission is proved. The exact-owner rule leaves legacy
  formats without an owner UID alone.

### A6–A8. Cause recurrence, archive order and verification terms

- **A6.** A fix read without the cause leaves its streak standing. The old projection reset it on a clean fix read,
  allowing the cycle to repeat indefinitely. A complete pass without the cause ends it. No stored shape was added.
- **A7.** Under `with-integration`, a confirmed merge names the separate archive step without an extra approval
  (#1571, `399a47394b`). Moving the write into merge would add another failure path beside `merged-needs-archival`.
  Late fixes refresh live release notes and description. Merge already refuses unfinished criteria, so the archive
  needs no separate guard. The test-only in-repo arm kept its old order pending removal.
- **A8.** Verification terms name the role the session actually played. The author remains the accountable side. A
  smaller code check for a non-builder and a criteria read after a fresh walk belong to separate designs.

### A9

One reread can settle an empty rollup as `unreported / complete` when ARC finds no required status check. The previous
pending result stranded no-CI or path-filtered projects. The waiter, checkpoint and merge accept the new result.
`code-review` handles it and the Errand interlock shows `requiredChecksDetail`. A missing configured context stays
pending, a failed policy read stays unavailable and delivery members do not enter this state. The read covers classic
protection and rulesets' required status checks. GitHub still decides the merge under its other rules, including
workflow, scanning and deployment rules.

### A10. Required check rows

Named rows use GitHub's rollup. The pull request's own run is the fallback only for an empty rollup. Filtering all
rows to pull-request events stranded push-only checks and duplicate names across trigger types. The duplicates
appeared in four of 13 public repositories surveyed and did not affect ARC's policy. GitHub also counts
pull-request-target, review and deployment runs. A hand dispatch does not add a rollup row. Replacement is by workflow
and trigger. An Actions row without a run at the head holds the check.

### A11. Printed steps across vehicles and sources

Twelve of 17 matrix cells initially passed. Five failed on four gaps, and about ten further steps were refused as
printed or named only in prose. The design already required each path. After a hosted-only singleton fix, a launch at
the fix head and pre-publication re-entry move the claim and reservation under the approved terms. Local reader
unavailability travels through the ask and fix path, and a reader lost after approval returns the decision to the
approver. Pre-publication stores an additional-pass decision before replaying its saved result. A held pass is routed
using the sources that can run. A runnable local read or launch gets its own printed step and keeps re-entry as the
retry.

The driver runs every printed step in a fresh process and counts asks by kind and release stops. Each of the six
singleton cases asked twice. Before publication an unfinished criteria read names `--criteria-result -` with its input.
After publication it names `arc review adversarial record -` with the approval fields. The previous remedy returned the
same refusal. A settled singleton needing reconcile points to the checkpoint. Marks formerly depended on all artifact
versions, so closing Verification voided them and a hosted follow-up looped asking for full marks. They now follow
criterion identity. A clean bounded criteria read clears its fix read at publication. A checkpoint still needs the read
at the fix head and names the record remedy. The manual design-copy commit gets its own release stop and retry.

The Errand merge ask can still record another pass. The sizing call remains before the walk. The driver enters
workflow starts, sizing, judgment, status actions and facts only the session knows by hand. Publication and merge asks
still lack an Owner-decision label, so the driver keys them on the next action. The label and the 19 status arms with
no command moved to `autonomy-levels`.

### A12. Publication and the current base

The installed walk exposed a stale-base resume and a release note ending its file that was refused at checkpoint. A
bare push in the stored next step and a criteria input asking for values the reader was never told to supply were also
wrong. The stale-base fixture first moved base from the unit checkout, which hid the failure. It now restores the
last-fetched ref.

The three singleton publication commands fetch once each before comparing and refuse on a failed fetch. Resumes start
at `arc review pre-publication`, even when a claim from an earlier build still stores a bare push. The release-note
reader accepts a well-formed entry at the end of its file. The criteria input describes the three composed values as
the caller's. Errands already fetched base. Status, checkpoint and merge already fetched as well, so the missing fetch
could delay discovery until after the push but could not authorize an unread landing.

### A13. Errand fix questions

A13 was settled on December 26, 2026. A full Errand no longer asks whether an approved fix after publication changes a
shipped outcome or adds a deferral. Readiness, completion notes and alignment checks read those answers only for design
units. An Errand's round already carried neither answer, and writing either into the stop or adding it to the launch
would give it no reader. The reply now refuses unasked answers. The stop retains its optional field, and design unit
and stack member asks retain the questions.

### A14. Which steps a result prints

A14 was settled on December 26, 2026, at the independent criteria read. The design said "Every review result names its
continuation: a command line with its input", and criterion 17 said the same of every result on a singleton's or an
Errand's path. The claim drew findings in at least three looks in a row: A11, A12, the author check, and the criteria
read, which found four results without a command. Each repair had closed one gap and left the claim wider than the code.
Two of the four were deliberate and commented as such: a settled thread needs a reply the session writes, and a source
that is unavailable hands the lane back to its caller. A first draft of the amendment counted five cases, and
`review-continuation-inventory.test.ts` already listed more. The claim now rests on that test, which fails when a result
names no command and is not on its list. Printing a command for each was set aside as more repairs of one cause.

### A15. When an Errand's pull-request review is owed

A15 was settled on December 26, 2026, at the same read. D1.2 had an Errand record "a code pass that routing places on
the pull request (D2.2) as owed there" before its request. Nothing wrote that record, and only emptying the project's
source list between the opening and the request would show the difference: the Errand could then merge with no review.
Writing it would have added a launch to every Errand reviewed on its pull request, and changed how its later looks are
counted, for a choice the project itself makes in that gap.

## Accepted limits

The limits accepted on December 26, 2026 will stay as shipped. Five came from the build:

- A required check keeps waiting if GitHub lists only an older run for a shared commit. Waiting is safe, and the
  future host-policy read replaces the provisional rule.
- `arc review resolve` can suggest one extra local read when base already contains the fix.
- Asking to merge an Errand before its first hosted review names a local review.
- A base conflict between publication and the push needs a second publication answer. No command records it, so the
  workflow holds the push.
- Asking for a local review with no reviewer left does not offer the accepted stop.

The rest came from the author check and the independent criteria read over the whole change. Except where a line says
otherwise, each needs an unusual or contrived event, and none lets a change land past a review its project still asks
for.

Reviews and stops:

- A full Errand cannot request a second pull-request review at one commit after a completion there was refused, when the
  base took one of its commits during the review and a fix was read locally at that commit. A new commit, a local read
  or a stop goes on.
- A failed manual CI run at a head does not count against a required check that the pull request's own run passed,
  since GitHub's run API does not say which inputs a dispatch had.
- A fresh clone cannot compare against a base tip that was rewound after a local review.
- A stop saved just before a crash can be overtaken by a pull-request review that was still pending and then reports
  findings. Giving the stop again settles it.
- With two local passes cancelled at one commit, a retry of the first that then fails does not block another source or a
  stop.
- A pull-request review refused because the base moved is left out of the count for a recurring cause.
- A base or target change between reading the pull request and taking the lock is seen when the review completes.
- A request from an older build that was never acknowledged can hold up new reviews. The release notes say to finish or
  cancel reviews before updating.
- One stop accepts the same criteria fix in both its kept and withdrawn lists.
- A local review admitted while another checkout fetches can use the earlier base. Publication compares again.
- A retry printed before the head moved carries that head's grant for another pass, and is refused.
- `arc review status --additional-pass` saves the grant before checking it, so a grant that fails there blocks the
  override that would work. No printed step leads to it after a refused completion.
- A design unit reviewed on its pull request while small, which later grows past the size where ARC suggests splitting a
  review, has a later difference requested whole without the choice being asked again. A pull-request reviewer only ever
  reads a change whole.
- With two pull-request reviewers and no local one, `arc review status` lists both for a later change and prints no
  request until `--source` names one. Once a launch at that commit leaves the read to the pull request, it prints the
  request for the first one listed.
- A mark survives an edit that changes only spaces inside a criterion's code text.
- A corrupt reservation file for another unit blocks reviews in that clone until teardown clears it.
- A failure recorded by an older build shows its internal pass number.
- A crash between reserving a pull-request review and admitting it leaves one small file that cleanup keeps.
- Requesting a pull-request review asks Git for one merge base three times, in ordinary use, at a cost of milliseconds.
- Listing a unit's review records also loads the bytes of an old Candidate record, where it has one, and drops them.

Publication and landing:

- A launch recorded by hand after publication is claimed is not in the publication record, so its pull-request request is
  refused without naming a step. The merge stays blocked, and running `arc review pre-publication` again adds it.
- `arc publish <name>` run from another branch at the same commit, with design tracking on, commits the design copy
  there.
- A retried reopen closes a newer pull request that someone opened by hand.
- An earlier merged request on the same branch name blocks an Errand's promotion, and recovery reports it as closed.
  ARC gives each Errand's branch its own suffix.
- An old publication reply sent again after a reopen closes the verification task. Publication still refuses.
- A kept draft is marked ready without comparing the base again. The merge compares it.
- A failed conversion to draft reads as done on a retry. The first result names the repair.
- A request that closes between two host reads is reported by the earlier one.
- A printed wait retry drops timings given by hand and uses the project's.
- The release wrapper pushes the branch, so a commit made after the ask would go with it. The opening checks the exact
  commit again and refuses another.
- Two landing counts can differ on a check that failed at the merge, and two runs of one check on one tree count once.

The complete code review on December 28 added the limits below. Each needs an unusual or contrived event, and something
else already covers it.

Four of them leave the build different from the design:

- A failed pull-request request doesn't hold its commit: a new launch there, local or hosted, is admitted, while status
  still reports the commit as blocked. What gets past is a real review of the same commit (D2.8).
- When a reviewed commit no longer exists in any clone, the comparison keeps saying to fetch it. No command offers the
  new review or the stop that the design gives there (D1.3).
- A commit made between a criteria read's findings and their question blocks the question. Going back to the reviewed
  commit, or reading again, goes on (D1.2).
- When the base takes one of the branch's own commits between merge approval and merge, and an earlier finding was
  rejected or deferred, the approval is refused. A fresh checkpoint and one more approval go on (D1.7).

Reviews and their answers:

- An Errand approval recorded by an older build can allow one more review past the limit, where the count and the commit
  are the same.
- Repeating a pull-request request that failed under an older build returns the old failure. A new launch goes on.
- A criteria fix taken by a stop can't be recorded after the design is edited. A new decision on that fix settles it.
- Repeating an approval after a stop withdrew one of its criteria fixes offers that fix again. Recording it is refused.
- With review turned off after a review, the findings question names a stop nobody needs. With no reader left and only
  minor findings, it leaves out the stop's exact terms.
- The printed reply to a reviewer that saw the author's notes marks one of the fields it needs. Its text names the rest.
- When a returned result shows the reviewer worked on the change, the printed step is a new launch, which is refused
  while the first is open. Repeating the first command goes on.
- After two branches merge each other's work in opposite order, the comparison suggests a base merge that changes
  nothing. A local review or a stop goes on.
- The count of base changes between two reviews misreads file names that hold control characters.
- `git replace -d`, which the refusal over replacement refs suggests, can't delete a nested or dangling one.
  `git update-ref -d` can.
- Status prints a later review of a published design unit without its level. The level is still enforced.

Landing and Errands:

- The merge prints itself again when the base removes reviewed content after approval. Its message names the read, and
  the workflow says to finish that review first.
- Equal timeout and polling settings keep a pull request with no checks from reaching the merge question.
- The landing report can count one second approval too many when the base can't be read.
- The merge compares a repository name exactly, so one typed in another case is refused.
- Promotion leaves an Errand's pull request open where its branch has no tracking ref, and a resumed promotion can
  report a request as closed after someone merged it.
- A remote changed while an Errand's conflict is being resolved takes the printed push.
- An Errand's close keeps the old base where the project's base changed while its merge waited.
- Reopening looks up a pull request by branch name and base, so a fork's closed request with both can be reopened. ARC
  then refuses to go on.
- An automatic close doesn't say how to restore a branch another checkout switched to as it was deleted.

The fix check on December 28 and the second complete review on December 29 added the limits below, with the same
reading. One of them can let a change merge without its full review: F45, among the deferred findings.

Reviews and their answers:

- A criterion added while a criteria fix is being checked can have every mark taken as made after the check. The check
  still has to finish.
- Where a pull-request review and a criteria read run together, the printed step asks about the code findings alone.
  The merge stays closed.
- Publication is offered while the criteria are owed new marks. Its question says so, and the merge refuses until they
  exist.
- The long form of an approval, written by hand, skips the question about a recurring cause. The printed reply asks it.
- A criteria fix recorded with the direct command on a unit reopened with its draft skips the two questions about what
  ships.
- An extra review that has to run on the pull request counts as a choice to review the change whole.
- A unit published with no pull-request review booked can't start an extra one there, nor can one where a stop came
  first. The choice stays recorded and the merge waits. A new stop goes on.
- With two pull-request reviewers and the first rate-limited, the second has to be named by hand.
- A review stops counting when the base's history was rewritten and its old tip is gone. A new review or a stop goes
  on.
- After a review past the limit is cancelled, the same approval covers a different reviewer. It still buys one finished
  review.
- Two sessions preparing an extra review in the same moment can start one too many.
- A crash between recording a launch and starting it leaves that launch open at its commit once another reviewer is
  used. A new commit or a stop goes on.
- A request whose reply from the host was lost can be sent twice. The merge waits for the first until a stop or a new
  commit settles it.
- Retrying a cancelled review by hand after a newer one finished clean runs it again.
- A conflict read on an Errand's pull request takes the strictest terms, so a serious finding there costs one more
  complete review.
- Removing the project's local reviewer after a fix was approved with a local read sends that read to the pull request.
- With no reviewer able to run, a joint question asks for a stop where a question about criteria alone says that no
  code read runs. After a criteria-only approval, a lost local reviewer leads to a stop or a pull-request review
  without asking which.
- Finding names over 512 characters, or outside Unicode's composed form, are not accepted. One stop carries the answers
  of one approval.
- After a cancelled local review and review turned off, the printed step for new marks is refused each time. A full
  criteria read goes on.

Status, publication and landing:

- On an Errand, status can say settled right after saving an extra review once review was turned off, name a reviewer
  from settings changed after the launch, name a local reviewer reported missing, miss a pull-request review that
  outlives a stop and that setting, and leave out that a stop or a choice of reviewer is needed. The merge stays closed
  in each.
- A status retry for one part of a delivery plan drops the extra review it was given. A retry elsewhere can leave out
  an extra review that is already saved, which the merge still waits for.
- The active-work list doesn't say when a unit's task list is missing or in conflict. The session start refuses it.
- The checkpoint can commit its base merge before review threads are closed, or beside a review started in the seconds
  it takes to fetch the base. The next checkpoint sees both.
- A unit reopened with its draft kept before the first pull-request review prints the same step again. Closing the
  draft goes on.
- Running a finished reopen again without its option closes the draft it kept.
- A verification task edited back to open between merge approval and merge does not stop the merge. A reopen does.
- Opening can change a fork's pull request from a branch of the same name, where no request of the project's own
  exists.
- The review copy of a design is committed with plain Git, and the retry printed after that commit leaves out `--json`.
- A criteria result that isn't valid JSON gives a plain error at publication.
- A rejected publication step can leave the extra review out of its command. Its text says where to give it.

### Deferred review findings

The second complete review deferred 20 findings. Each keeps its behavior until the unit or entry named here takes it
up.

- `history-policy`, entry `f7eb0f6a`, an addition to its scope: F2, F5, F15, F16, F25, F27, F38, F39, F43 and F45. All
  need the base to take in some of the change's own content, which none of 266 merges from November 20 to December 28
  did. Building on an unmerged branch makes it ordinary, so until that unit lands, finish no pull-request review on
  such a branch before the lower one lands. F45 is the one that can merge a conflict with a file left out of its
  review, and the Owner approves the hand-made resolution first.
- `review-request-contracts`, entry `7a3ba662`: F29, F30, F37, F46, F51, F52 and F62, printed steps that their command
  refuses or that leave something out. The merge's repeated retry (F42) is with them. Its text was fixed here.
- `delivery-rebuild-continuity`, entry `16ff26ab`: F65 and F74, both about one part of a delivery plan.
- The project inbox, entry `5b2f45db`: F57, a retry that reads a failed conversion to draft as done.

## Landing and follow-up work

- Before merging, give units already in review the upgrade terms. They need to finish or cancel pending looks, settle
  shown findings, make approved fixes and answer open hosted threads before updating.
- After landing, obtain a decision on removing the older ownerless files. The 12 storage-coupling rows for changed
  records remain open. Close out the storage and import-cycle records and check the Windows load residual in the
  nightly.
- Propose retiring the seven interim working-memory rules after the design replaces them.
- For `merge-approval-carry`, collect repeated approvals after the first five landings and whenever one reaches three
  re-asks. Collect duplicate new-head check time and overlapping drift before revisiting those alternatives.
- Keep the handoff push before publication with the future `arc sync` branch-push work. Provider range evidence needs
  a binding to the result. Seeing a pending look from another clone would need synced state and a change from the
  current machine-local storage decision.
