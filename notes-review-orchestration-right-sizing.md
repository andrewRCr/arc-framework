# Notes: review-orchestration-right-sizing

- [Design and evidence](#design-and-evidence)
    - [Planning and delivery boundaries](#planning-and-delivery-boundaries)
    - [Comparison and coverage evidence](#comparison-and-coverage-evidence)
    - [Hosted observations and accepted stops](#hosted-observations-and-accepted-stops)
    - [Planning review evidence and limits](#planning-review-evidence-and-limits)
- [Execution](#execution)
    - [Build references](#build-references)
        - [Standing authorizations for the build (2026-12-16)](#standing-authorizations-for-the-build-2026-12-16)
        - [Proposed answers](#proposed-answers)
    - [Task 2.1.b's re-audit](#task-21bs-re-audit)
    - [Review commands and build ordering](#review-commands-and-build-ordering)
        - [Task 5.1 as built](#task-51-as-built)
        - [Task 5.2, first round](#task-52-first-round)
        - [Task 5.4.b as built](#task-54b-as-built)
        - [Task 5.5 as built](#task-55-as-built)
    - [Fix evidence and promotion](#fix-evidence-and-promotion)
    - [Phase 4's entry re-check](#phase-4s-entry-re-check)
    - [Review read measurements](#review-read-measurements)
    - [Platform and check evidence](#platform-and-check-evidence)
    - [Publication, reopen and checkpoint continuations](#publication-reopen-and-checkpoint-continuations)
        - [Task 6.1.c](#task-61c)
        - [Task 6.1.d's second half](#task-61ds-second-half)
    - [Landing measurements](#landing-measurements)
    - [Merged review behavior and compatibility](#merged-review-behavior-and-compatibility)
- [Design changes and remaining work](#design-changes-and-remaining-work)
    - [Amendments](#amendments)
        - [A1](#a1--a-cancels-mark-decides-a-receiptless-failure-beside-it)
        - [A2 — the landing asks show no disclosure line](#a2--the-landing-asks-show-no-disclosure-line)
        - [A3](#a3--no-list-of-what-an-older-builds-review-left-open)
        - [A4](#a4--an-older-builds-advice-on-a-new-decision-or-evidence)
        - [A5 — a terminal act removes in-flight state only](#a5--a-terminal-act-removes-in-flight-state-only)
        - [A6](#a6--a-fixs-read-that-does-not-draw-a-cause-leaves-its-streak-standing)
        - [A7 — the archive follows the confirmed merge](#a7--the-archive-follows-the-confirmed-merge)
        - [A8 — each check named by what the session did](#a8--each-check-named-by-what-the-session-did)
        - [A9](#a9)
        - [A10](#a10--a-required-check-counts-each-row-the-host-lists-for-it)
        - [A11](#a11--a-landings-printed-steps-run-on-every-vehicle-and-source-setting-2026-12-24)
        - [A13](#a13--an-errands-fix-is-asked-no-question-nothing-reads-2026-12-26)
    - [Left for later](#left-for-later)
        - [Held for the re-audit](#held-for-the-re-audit)
        - [Phase 7's entry re-check](#phase-7s-entry-re-check)
        - [Phase 7's entry re-check (2026-12-24)](#phase-7s-entry-re-check-2026-12-24)
        - [Task 6.1.c: an Errand's answers after publication][contents-40]
        - [Task 6.6's walks, and the gaps they found (2026-12-24)](#task-66s-walks-and-the-gaps-they-found-2026-12-24)
        - [Shipped workflow and method edits](#shipped-workflow-and-method-edits)
        - [Build review and verification](#build-review-and-verification)
        - [Landing and follow-up work](#landing-and-follow-up-work)

## Design and evidence

### Planning and delivery boundaries

The head-bound model and landing sequence ship together. Splitting them would have required interim publication
guidance and two edits to the same workflows. The initial forecast was 10,000–20,000 changed lines. The inventory
raised the estimate to 12,000–25,000 for the model and 20,000–35,000 for the unit. Those are estimates of edits,
distinct from the roughly 6,100 existing lines that name Candidate state.

- The test inventory counted identifiers and behavior, including `candidateId`, Candidate types and fixtures, stored
  selections, attestation, `--new-root` and authorization refresh. Of 744 files mentioning Candidate, 410 named no
  Candidate state. Of the rest, 164 named state without delivery terms (35,057 lines, 1,358 naming state), 68 were
  Candidate-heavy with delivery terms (41,227 lines, 1,588 naming state), 57 were delivery-heavy, 37 were delivery
  tests, and eight tested the Candidate modules. In the first two groups, 109 files had at least 5% Candidate lines
  and totaled 21,236 lines. Of 157 source files importing Candidate code or naming `candidateId`, 32 were Candidate
  modules (5,964 lines), 16 were delivery-only (13,048 lines), and 109 were singleton, Errand or shared files
  (46,031 lines). An earlier inventory left 740 of 752 files unclassified and was discarded.
- Planning pass records were the clean split because they share no decision with the model or sequence. Their unit
  depends on `frontline-lane-removal` and has no dependency on this one. The launch binding for verification and
  criteria records stayed here. Writing an immutable record at first approval could never add later fix-check rounds.
- Advance approval went to `autonomy-levels`. In a 75-finding replay, a complete look had 37 eligible local fixes out
  of 62 findings; the two follow-up reads had three of eight and one of five. The complete look's other findings were
  11 deferrals, three rejections, ten design fixes and one regrade. All three asks would still have been necessary.
- The launch kind registered separately in #1554. A unit lands in one pull request, so registration inside the build
  could never put the kind on `main` ahead of its use. Only the Git comparison avoided files that the frontline
  removal was rewriting. The removals and registration joined the branch in `f45e768a37` and `337420f130`; the
  intervening task audited the merged removal and wrote no launch. Its new-head check passed 11 checks and left nine
  unselected.
- The pre-release default remains partial protection. Review before a partial Errand's push belongs to
  `partial-errand-review`, along with commit-bound checks for the merge gate. An exact-commit push could still
  succeed after a concurrent remote advance. A fast-forward probe with an explicit lease on the observed tip refused
  that race. A fresh remote-tip check before the push would have narrowed the window without a force flag.
- The decisive check probe removed the working checkout's declaration and got exit zero with no checks declared.
  A live edit during a gate, or an edit hidden by `assume-unchanged`, also passed with the selected commit's tree in
  the result. `executeNativeSelectedCheck` reads the live checkout, so the tree in the result attests to selection.
  Until commit-bound checks arrive, the merge gate retains that window. With no required pull-request checks, the
  run on base is the remaining guard.
- A stack member keeps its Candidate machinery through the delivery rebuild, including the shared applicability
  command and historical projections. Neither fix continuation nor suffix rematerialization reads a Candidate
  record. The rebuild inherits member admission, correction admission, the correction loop, continuation stops and
  bound-delivery ordering. A Git probe showed an unrelated advance on a predecessor leaves the merge base alone;
  absorbing a member's commit moves it. Admission may use either the configured base or the member's predecessor,
  and terminal delivery may retarget a pull request or delete the predecessor branch. The rebuild owns those cases.
- The shipped precondition for changing the shape of stored review data is readability across builds. Branch-held
  state is already refused by the supported CLI. Expanding that path or requiring a format boundary here would have
  added migration work for behavior the project is removing.

### Comparison and coverage evidence

A read of a difference needs the whole two-tree difference. Git probes exposed defects in narrower inputs even with a
clean merge. The comparison establishes review coverage under local Git's merge, with the spec's stated limits on
content absorbed by base, local merges, host landing trees and hosted observation.

- Recomputing the old pair's base lost a reviewed change when base absorbed its first commit and reverted it. In a
  second history the two-tree comparison found two paths, the branch's own commits touched one and both remerge diffs
  were empty. A reader given commits plus merge departures never saw the deletion, and the range was nonempty.
- A probe scored 40 histories and 42 decisions. The earlier recorded-base restatement was wrong on 15. The
  would-land comparison was wrong on five histories where Git's own clean merge chose the wrong composition.
  The wider local corpus later held on all 64 rows with whole-difference input. In the chain example the earlier
  read already bounds the loss and the later read needs only `A finalfix`. With no read in between, narrowing a
  fix read gave it `A correction` and lost `D required` from the next comparison. The restored input includes both.
- The older recomputation arrived in `34fd9d06c7` for stack rewrites. Its test's recomputed base equals the
  recorded base, so it cannot discriminate between the rules. The investigation found no separate singleton or
  Errand case. The spec records the production frequency for the review proof.
- A kept composite change, accumulated on an original base, failed on a hand-resolved conflict, a path restored to
  the original value and a base move during the read. Treating every carried head as a new starting point accepted
  a succession of moves the end-to-end comparison refused. The comparison alone cannot establish who moved a head.
- Giving a reader both the difference and the branch's commits still credited a base merge's own resolution unread.
  A rebase could force a complete pass that the lane did not count. Replaying for the configured merge method also
  failed when a rebase conflicted, or when local Git's driver and the host composed different trees. A green
  pull-request run can lag a base-only move even at the same head. Under these limits, an error can first be caught
  on base.
- An approved fix followed by a disjoint base merge differed by the fix file when measured from the acceptance head
  and by nothing when measured from the fix head. This falsified an earlier rule using either starting point
  interchangeably. A local read receives its pair at launch, so a base move while the read runs can be measured
  afterwards. A hosted reader receives only the pull request, which makes an equivalent exact proof impossible.

### Hosted observations and accepted stops

An accepted stop uses the merge base observed for its ask. A hosted result has four observable coverage conditions.
Even where they pass, the provider may have read against a base never observed by ARC.

- The stop probes compared the local branch, the remote tip at response confirmation and the base observed for the
  ask. If base absorbed a change during the response, only the ask-based pair exposed the lost path. With a lagging
  local branch, the local pair ordered an unnecessary read. If a hand resolution came after the ask, the
  confirmation-time pair absorbed it and the ask-based pair exposed it. An earlier read's base could even end a stop
  at the head that accepted it, after a prior hand resolution or prefix revision.
- If base already held the topic prefix when the stop was offered and removes it later, the new pair treats the
  content as base's and the stop can carry. An earlier read could have exposed that loss. If the same absorption and
  removal occur after a stop following a refused pass, the stop ends. The stop probes also refused ambiguous and
  unrelated bases. A crisscross can be repaired by merging base; ordinary merging is no general repair for unrelated
  histories.
- Endpoint-only hosted proposals failed in both directions. Using the request's merge base credits content already
  absorbed before the provider read. Using the completion's merge base credits an unseen deletion when base takes
  the commit that added a path and the topic later removes it. Equal observations still cannot detect a rewind and
  return, a retarget and return, or automatic review begun earlier. Deleting and recreating a base can also break
  descent without a force push. The pull request's base at completion must match the admitted one: a retarget left
  in place otherwise passed the two Git observations.
- The fourth condition was tested against nine histories. Reapplying the last-read head on the tip refused the four
  with a loss or conflict in reviewed content and passed the other five. Broadly refusing all subsequent hosted
  passes after base moves would leave hosted-only projects with almost no second pass. A hand resolution is compared
  by content; some can satisfy the narrower condition.
- Of 701 first-parent merges sampled on `main`, none had multiple merge bases or a merge base off the first-parent
  line. This is a lower bound for movement that a topic branch later merged away. The first count of 700 was capped by
  the script. A failed observation at completion supplies no coverage; a refused completion can charge the ceiling
  once across a reload without clearing the bar or discharging a held pass.
- Timeline events would cover only some of the hidden histories. A provider's stated range would need to be bound
  to the credited result and is available from only one result path today. Request admission using a target with a
  diff base does not supply that base to the provider. A completion replay observes nothing new.
- A stop that has ended can hold again if the landing comparison returns to the accepted content before a later
  starting point replaces it. Binding the exact fix commit would need a separate witness on both the criteria and
  code paths. Where unrelated work is committed between the approved fix and its first witnessing launch, the
  accepted stop can carry that unread commit. The same gap already exists for a code fix that records the current
  checkout head.

### Planning review evidence and limits

The review kept the planned capability and moved unresolved implementation details to the build. Several review
gates ended with unresolved findings, so later checks were evidence about the replacement paths and their seams.

- The draft's detailed moved-head and hosted-base repairs kept producing defects. Formalization advanced with the
  host and stop question isolated, both readings still open, and task generation held until a narrow check.
  The alternative of returning to shaping would have reopened only that locus. Consolidating draft text would have
  created a new unreviewed version, and shortening the draft by cutting capability would miss the design's purpose.
- The narrow checks upheld the observed hosted conditions and the principle of a pinned stop. They did not clear
  their gate. The one-rule stop base and the property-based statement of the hidden hosted window entered the spec
  without another independent check. The stop rule had the author's full set of stop-history probes.
- The spec review closed with build answers marked unreviewed after targeted repairs, including fixes for cases
  that could fail silently. Another whole pass was considered. The continuing issues were the partial landing push
  check, crediting unread content and criteria rereads after a fix. The chosen response limited mechanisms to
  refusals or split work where the fixes could not supply the witness. One probe failed to create its temporary
  index; a separate probe reproduced the claim.
- The task-list review accepted early checks that had received the author's reasoning. Their reported runner
  labels differed, but reasoning in the input is the relevant exposure. Subsequent briefs supplied only the
  grounding items, proposed answers and coordination requirements from the notes. Later briefs kept working reports
  inside the disposable clone and returned the result in the final message; the caller handles host operations.
- The task review closed after a focused check whose repairs had no further independent read. Another whole pass
  was considered. The remaining gaps largely had observable code paths, and chunked build review and the split
  check provided a later gate. The phase-entry audit checked remaining findings against current code as each area
  started. Folding all of them against the earlier tree would have given later builders obsolete assumptions.
- The spec initially treated the host-policy read as a prerequisite. Taking its required-check distinction alone
  would have separated one host-read design, so the unit proceeded with a provisional unknown-check policy. A9 and
  A10 settle its current behavior. The host-policy unit later owns the replacement.
- The review bar measures a wrong claim about current code by whether correcting it changes a decision. It counts
  distinct causes and distinguishes existing decisions, newly introduced design, local corrections and detail
  that belongs to the next stage. A count alone cannot show convergence. Repeated findings should prompt a
  narrower account of the cause; consolidating text does not substitute for addressing new design defects.
- The original evidence includes one unusual timed landing associated with a window day. The gateway and merge
  refusals already carried runnable continuations; the missing commands were ordinary status actions. The spec's
  evidence gives the ask, dispatch and guidance measurements. A minor-only fix under the old Candidate path could
  still return `decided-at-fixed-head`; meeting the bar had no automatic effect there.

## Execution

The two merges that admitted the build were `f45e768a37` (frontline removal) and `337420f130` (launch-kind
registration). The [planning boundary](#planning-and-delivery-boundaries) explains why they were separate.

### Build references

#### Standing authorizations for the build (2026-12-16)

- **Deferred review over Phases 1 to 7** (the Owner, 2:27 pm CT): "batch all non-verification phases under deferred
  review, as per the protocol, with atomic commits as you go". Each task commits and closes on completion (`arc release
  commit --close=<id>`); the range stops early only on a stop condition (a design question, a gate failure with no
  in-scope fix, a blocking dependency, or scope well past the task's).
- **The review boundaries replace that range** (the Owner, 2026-12-17, 7:50 am CT): "replace my 2:27 pm deferred
  review over Phases 1–7 with one review after 3.6 and one after 7.6". Tasks still commit and close as they finish;
  the range stops for review after Task 3.6 and after Task 7.6, and earlier only on a stop condition.
- **Push and platform dispatch at each phase close** (the Owner, 2:35 pm CT, "yes, that's fine"): push the branch and
  dispatch the phase's `portability_files` run without stopping, and report the result at the next report.
- **Tasks 7.1 to 7.5 run as one range,** each committed and pushed as it finishes, with Task 7.R's wording applied as
  Tasks 7.1 to 7.3 are written. If one item fails, it is set aside, work that doesn't depend on it goes on, and it is
  reported first; a design question is treated the same way. Tasks 7.R and 7.6 and Phase 8 are outside the range.
- **Builds are delegated** under the project's execution relaxation ("use /delegate wherever applicable"); every
  judgment, gate and commit stays with the session.

#### Proposed answers

The spec carries these to the build as proposed answers (§ Open Questions): each is checked against the code before
its task builds on it, and a correction that changes the design goes through `amend-design`. Task 2.1.b checks those
of Phases 2 to 7 against the merged code.

| Proposed answer                                         | Decision           | Task           |
| ------------------------------------------------------- | ------------------ | -------------- |
| A plain forward base edit that spends a hosted pass     | D1.6               | 1.4.c          |
| A stop whose head can no longer be recovered            | D1.3, D1.11        | 1.3.b          |
| The fourth condition's exempt paths                     | D1.6               | 1.4.a          |
| A launch interrupted before its local attempt exists    | D1.2               | 2.3.c          |
| The Errand in D1.15's inventory                         | D1.15              | 4.1.f          |
| A private delivery plan and D2.4's changed default      | Delivery boundary  | 6.2.a          |
| A criteria fix with no reader after its approval        | D1.2, D1.7         | 5.1.b          |
| Which reader reads a fix on a hosted-first project      | D1.13, D2.2        | 5.1.b          |
| Reuse of the merge gate's pass                          | Performance        | 5.3.b          |
| The throughline's fix read                              | Throughline        | 7.4.b, 7.5.a   |
| ADR-029's item 5                                        | ADRs               | 7.5.b          |
| A promoted full Errand's pull request                   | D2.6, D2.12        | 5.3.c, 6.2.a   |
| A fix after publication beyond an erratum (cut by A7)   | D2.11              | 6.3.c          |
| The minutes of a duplicate new-head check               | D2.14              | 6.5            |
| SC5's fixture                                           | Testing            | 6.6.b          |
| A hosted finding that repeats a local one               | D2.6               | 5.3.a          |
| § Disposition-Approval Release, scoped to the vehicle   | Shipped text       | 7.1.c          |
| What the verification task holds                        | D2.1, D2.2         | 7.1.a          |
| How often an approved reader is lost (not measured)     | D2.5               | 5.2.c          |
| The lifecycle references                                | Shipped text       | 7.1.c          |
| A cancel's two steps                                    | D2.8               | 5.5            |
| The ask after an amendment at a fixed head              | D1.2, D2.2         | 5.2.a          |
| `code-review` § Stop line and § Errand stop             | Shipped text       | 7.3.a          |

Task 2.1.b checked Phases 2 to 7's answers against the merged code (2026-12-17). It refined "A launch interrupted before
its local attempt exists": only an admitting command admits the named request, and only where the base tip and head the
launch recorded are unchanged; otherwise a new launch supersedes it, never admitted. The request ID cannot show that,
since its target holds the merge base and not the tip.

### Task 2.1.b's re-audit

The audit took the merged frontline removal as its baseline. It settled changes to shared stored shapes and their
producers first. Other findings went to each entry re-check, since the code they depended on was still moving.

- The first comparison modules had no live callers. The old base validator `assertLocalReviewTargetBase` disappeared
  with the frontline lane in `2c2d5ff917`. Its remaining callers needed to honor recorded delivery coordinates,
  observed remote tips and explicit admission coordinates on the routes that had them.
- Keeping singleton fixes on Candidate lineage until the publication boundary switched avoided a gap where Candidate
  readiness could no longer find approved evidence. Moving the lineage with the first launch writer would have
  exposed it. The correction proof still needed the tip observed at admission, and replay needed to read its admitted
  target before any fresh fetch.
- The request ID names the merge base rather than the base tip. Admission of a previously named request therefore
  needs the launch's recorded head and tip. A launch is immutable, and two launches at the same head can be distinct,
  so launches identical except for time cannot be collapsed. A publication-to-launch link would add a stored field;
  the post-publication answer on a launch already establishes that ordering.
- A stop at a pending attempt's own head retires the exact attempt as `stale-target` under the lane lock. A timestamp
  inference could hide a failure attested after the stop. Bringing the cancel mark into this path would widen A1's
  compatibility window. A hosted attempt that already ended ambiguous cannot take that transition because the
  admission outcome is create-only. It retires by head, with no write. An exact retry replays it without dispatch.
- Returning to the exact head makes an ambiguous attempt current and keeps closure open. A local receipt whose
  last check saw movement can likewise be confirmed after a return to the commit it read. Making either retirement
  permanent would require a stored move record outside the design. Closure needs the confirmation record to distinguish
  a completed receipt from one whose final head check failed; building held-pass consumption first could not do that.
- An interrupted criteria launch can leave an orphan until a rerun replaces it. A stop and read recorded at the same
  instant are ordered by key. Replay, closure and retirement tests must exercise the command entries, since stored
  IDs alone do not show whether the callers distinguish stale responses, retries, new passes and carried evidence.
- A segment check could not take the two-phase range. Its successful scope is the later commits; the earlier commits
  took the pre-push check. A second explicit-range check was set aside. The combined exit exercises closure before the
  acts, and the whole shipped sequence is mandatory on that build only if it is to land separately.
- Phase 6 later moved archiving after merge (A7). The entry audit's proposed workarounds for a pre-merge archive
  therefore fell away. Under the old order, a checkpoint could reject incomplete lifecycle evidence before
  displaying the erratum choice it was supposed to offer.

### Review commands and build ordering

Typed facts were built before the asks that display them. The criteria recorder could be built by itself, but the
approval ask, retry across recording and task close, and publication needed commands that did not yet exist.
The same dependency applied to fourteen more behaviors. Preparing those facts first let command-entry tests prove
the behavior without composing a temporary ask.

- Approval scopes changed in one sweep because tolerance on old readers while all writers still wrote the old
  field would add a rollout the repository does not need. The inventory covered 18 files and the numbering change
  about 20 sites. Scope remains part of an older approval's integrity digest, even where live policy ignores it.
- The criteria read needed the launch's observed tip as well as its merge base, because the criteria-only launch
  lacks lane admission to supply those coordinates. A performed-response record for a criteria fix would supply
  no other consumer. One witness binds the transition once per approval, with the exact-fix assertion still shared
  with the code path.
- Criteria-fix proof needed a link from the criteria pass back to its launch. Matching head and artifact versions
  could select the wrong launch when multiple reads share a head. Hosted completion in turn needed the admitted
  request at the launch, including the tip from request time. Building completion ahead of admission could not
  supply that tip. The starting-point reader first covered local launches, then sealed hosted completions and stops.
- Combining parallel patches by hand kept three duplicate imports and took a hosted end-to-end file to 1,622 counted
  lines against a 1,500-line limit. The fixture and Errand conflict cases moved out in `07a649d233`. A dependent
  build had to stop because its base already exceeded the limit. Another patch conflicted in four shared modules.
  From there, overlapping builders resumed on the latest committed tree instead of composing patches by hand.
- A stop withdraws an approved code-fix set whole. The first build accepted a split, then respond could still
  record performance of the withdrawn fix. Performance proves the entire authorized set. Re-disposing an
  unperformed set and offering the stop on its successor worked both before and after a stop, on both vehicles.
  Allowing partial execution would need narrower performance authority and weaken that invariant.
- A held pass can follow the stop itself when no complete producer precedes it, including a zero-pass stop or a
  stop that retired the only request. An outstanding hold coalesces a repeat. Once released, the newer basis permits
  a new generation. A separate recording action would create a second path to the same authorization.
- The closure scenarios exposed separate gates. On a singleton, closure cleared after an ordered read of a base
  deletion, yet Candidate readiness still needed refresh and `full-final` still required a complete pass. Under
  `incremental`, prepare said `pass-complete` while pre-publication said `coverage-required`; publication
  succeeded only after the Owner chose another pass. Errand asks and merge needed no complete pass after that read.
  The lane bar later took the comparison evidence under both policies. The checkpoint and merge could also refuse
  on stale Candidate state before reading closure. A bare pre-publication remedy lacked the change-set facts.
- Hosting operations do not all use the same head check. Settlement already checks the pull request's reported
  head and consults local ancestry for registration lag. A local approval conveys no authority for that host action.
- Adding hosted terminal failure to the stop's reachable routes does not make a later same-head request reliable.
  One request can credit a later report from a retired request, or fail on overlap; even a later generation can
  fail. Attribution by time and head cannot promise a second evaluation. An attribution repair belongs with the
  provider. An attempt to read late findings without a request had no posting times and could lose an earlier
  finding behind the latest clean result. It also had no findings attempt for respond to bind. A thread may still
  block the host, while a finding in the review body can land unread.

#### Task 5.1 as built

The ask reads the following typed fields. It does not infer review state from a rendered message.

- Launch `payload.launch.criteriaRead`, `codeRead`, `binding` and `payload.criteriaMarks` give the reads, binding,
  skips and walk. `payload.launch.owedCodeRead` gives the hosted read owed.
- `payload.chunkedCodeRead` gives the whole-target hosted sources, recovered local reader and accepted-stop options.
  `criteria-read-unfinished` waits for the recorder. `payload.launch.criteriaFixWitness` includes the skip.
- Resolve, closure blockers and local prepare supply `laterRead`; lane read supplies `nextLooks`; status supplies
  `routedObligation`, including `openLook` for an Errand with sources emptied.
- Hosted request returns `reason` and `exits`; hosted await returns `nextAction: await` or a sealed
  `completion.kind: refused-completion`. Await supplies `reviewCopyInDiff`, as does the criteria recorder's
  `earlierCodePasses[]`.
- A published singleton whose first read was local derives fallback hosted terms from the credited producer: it has
  no hosted reservation. Resolve binds a stored complete-pass grant once the hosted route is typed. Existing replay
  tests caught the missing grant.

#### Task 5.2, first round

The ask's `reference`, `revision` and `groups` identify the current offer and findings. The revision is derived from
the offer. An answer sent with the old draft can release that draft's approval because there is no durable ask
record. Adding a record was rejected. A code-only reply cannot bypass an unfinished criteria record.

- The joint reply records criteria first, code approval second, and releases fixes once across either interruption.
  A criteria-only result is also a respond source. A mixed ask previews the unconfirmed criteria before a pass
  number exists, and records the same criteria after resume.
- No command initially returned review terms together. Resolve gained `reviewTerms` and its result schema while
  `passBudget` kept the ceiling. A separation failure returns through respond and did not require a new record.
- Subtask snapshots could not pass independently because closure and correction-path repairs came later. The ask
  landed together. Its first build moved the schema used by the later cancellation change, requiring a rebase
  conflict to be resolved.

#### Task 5.4.b as built

The display counts launched complete passes. It shows the ordinal of a charged hosted refusal without crediting it
as an adequate look, and shows fix reads beneath their passes. Older unlaunched looks contribute no display count.

- Reusing the displayed count in the policy driver changed an older Errand from approval-required to ready. An
  existing test caught it. The driver keeps its own count; `pass` and respond's `approvalPolicyBinding` still supply
  the inputs the workflows used.
- One optional `restartCause` restarts one cause. Two simultaneous causes take separate asks. A complete look with
  no keyed cause ends a streak just as a complete look without that key does; an initial build counted keyed looks
  with a keyless look between them. A lone finding normally has no key, and the session counts what it recognizes.
  A fix read without the cause leaves the streak standing (A6).

#### Task 5.5 as built

A cancel mark belongs to the exact operation, repository, request and launch, under the local review lock. Release
of the source has its own result and retry. A sweep leaves a marked source pinned while the outcome is pending.

- A replay of an ended cancel now returns `cancelled / rerun-review`. Three existing tests expected
  `terminal-operation`. Prepare, reduction, resume, status and hosted admission go back to finish the marked cancel.
  An unmarked failed local look blocks another source and names the local retry on either vehicle.
- After two cancels, a repeated approval replays a spent content key. A renewal field was built and removed: it
  would require an extra stored member for an unusual case. The refusal offers a stop at this head or a new head
  with its own approval key. Withdrawing a mark by hand was left out as contrived.
- A neighbor checkout on the older build replayed its control results beside cancelled looks and released a
  cancelled pin beside a pending look. The older build also left its neighbor's behavior unchanged beside a
  hosted completion's observations and a criteria pass record's launch, though it refused both records when read
  directly. Those neighbor fixtures could neither prepare nor save in the control or treatment. A hosted seal is
  stored under the lane owner digest, outside the older sweep's local pin lookup.
- A hosted failure leaves a reachable stop; only a project with no local source faces that route as its sole exit
  at the head. The stop is offered beside the new-head remedy, and it can name a held pass by its key.

### Fix evidence and promotion

The review bar reads a clean difference under either routing mode. A verified major that was deferred or rejected
does not satisfy `full-final`. Six existing tests moved to the further-pass or stop result and three unrelated
fan-out tests switched their setup to minor findings.

- A fix proof refuses an automatic check result with nothing selected. A post-commit `increment` reproduces
  that. `new-head` reads all matching files, regardless of the range, so the remaining case requires a project
  whose declarations have no files to check. It was left as built because that case is contrived.
- Promotion reads the current vehicle from the primary record, or the newest retained role if the primary is gone.
  Exact replay, late-result recovery and cleanup use the original binding. A late Errand result changes nothing
  for the promoted unit. A role change never goes back to Errand, so it needs no new marker to restore old looks.
- Before the role write, the command lists pending approved fixes for keep or withdraw. IDs may contain punctuation,
  so the options take JSON arrays. Kept fixes become work in the next action without transferring approval. A
  list printed only after promotion would arrive too late for that choice.
- Promotion names the close and its own retry before writing. Putting the host write inside promotion would create
  a half-finished state. The role and re-entry commits identify the closed request with `Arc-Promotion-Pull`,
  which older builds skip. A rerun can finish after someone has reopened and merged that already-closed request:
  it is no longer a second live request, and the promoted owner cannot be closed as an Errand.
- If growth is noticed after performance was stored, the approved response stands. Declined growth comes out in
  a further commit; the next read covers it; approving the wider fix at that point records no second performance.
- The promotion fixture once put a projection warning before its JSON because the anchored shell merges stderr.
  Zero bounds reproduced it on every run, and the forced-warning case passed after filtering `projection:` lines.
  The warning uses a nine-sample median. Other anchored JSON tests have the same exposure. The new change-request
  verb uses piped test transport for that reason.

### Phase 4's entry re-check

Compatibility tests ran the older `main` build against records produced by real commands on the new build. Each case
used a separate repository with a neighboring checkout holding its own unit and a control with no new records.

- The cases covered a pending launch, a confirmed local result, first singleton approval evidence, an accepted stop,
  a held additional pass, and ready and published boundaries. The neighbor's session start, project and unit status,
  save, sync, Errand list, own attestation and local preparation matched the control. Named status for the upgraded
  unit refused on the new boundary and gave the CLI update remedy. The sweep left a valid new in-flight record
  alone and this branch then attested it; adding an unknown field made the older sweep refuse.
- In the upgraded unit's own checkout, the older build read a launch and projected the unit. It refused new choices
  or singleton evidence in prepare and pre-publication with the entry-repair remedy (A4). An older pending local
  look can be attested or cancelled. An older hosted look can await a provider answer or head move. If the process
  died after admission but before the provider supplied a handle, await cannot run and a repeated request returns
  `ambiguous-delivery`. The remaining case needs a crash in that window and an upgrade of an already reviewing
  unit, so it was left open.
- Two gaps appeared beyond the fixture list: a prior additional-pass decision with the same head and count still
  authorized the new path, and hosted settlement with an old approval could post a reply and resolve its thread.
  Both were gated. Attest is offered before cancel for a pending local result so a reviewer still running can finish.
- Teardown ran on a copy of the clone's actual state mounted at the original checkout location, because the
  source descriptor checks its location. It removed 359 of 370 in-flight records, 133 hosted-request entries and
  177 sources in 24 seconds. The second run removed nothing in 0.2 seconds. It kept the three live units' records,
  an archived unit's pending look and associated record, and the historical directories.
- An earlier snapshot held 243 in-flight records from 96 owners, 94 of them closed. In the later cleanup
  inventory, 361 records belonged to archived or removed owners. Hosted-request entries included 134 with an
  owner and 695 without one. Of 483 source descriptors, 299 had no in-flight reference. A descriptor belongs to its
  last referencing in-flight record for cleanup purposes; entries without ownership proof remain. About 3,100
  historical files across operations, evidence, outcomes, retired and quarantine have no UID. Automatic cleanup
  cannot prove their ownership.
- Abandon and decompose retire the unit before teardown, after which the store rejects a new outcome. Its pending
  look and source remain with a notice; ended ones can go, and later expiry frees the checkout pin. A special
  post-retirement write rule was set aside because these leftovers block nothing and require abandoning a live read.
- The singleton boundary writer and checkpoint change had to land in one commit. A singleton response wrote no
  Candidate evidence for the old checkpoint, which then required a new root. A temporary bridge would have been
  deleted in the next commit. Three other Candidate removals needed a joint commit because each depended on the
  other two. At the unsupported in-repo boundary, Candidate attestation and selections still have callers.
- Replaying an old singleton boundary could offer an option already removed by the same build. The boundary now
  recomposes the fresh path regardless of its saved token; the wording about when older looks and approvals count
  stays with history. There was an intermediate gap staging the review copy between removing attestation and
  building the publication export. The intermediate commits were never meant to ship.
- The checkpoint ready result, rather than a new field on its handle, states live base, closure and verification.
  The handle still pins head and lifecycle version; merge rereads closure. A proof in the handle would have no
  corresponding comparison at merge and conflict with base-only moves that preserve approval.
- Once the Candidate was removed, a rename after pre-publication would have orphaned the saved boundary on the old
  slug. The preexisting rename refusal now also recognizes that boundary. A separate older slug-reuse problem
  can give a prior unit the private plan of a live unit with the reused name. That lookup depends on plans being
  bound to a stable owner, owned by `delivery-rebuild-continuity`. A second selector or a new field here was declined.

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
object reads, 22% ARC ref listings, 14% identity configuration, 7% the test's host double, 3% common directory, 2%
Git version and about 17% other queries. Sharing a publisher alone could remove about 40.

- `store-cross-call-sharing` (#1567, `90c0efa2ec`) provided the session. The merge alone removed zero starts,
  because review had no session open yet. Under ADR-048 rule 3, object reads inside the review lock take fresh
  evidence. The session suspends reuse there. A fact needed twice inside a locked step can be passed down from one
  read. Of the initial repeats, 946 were outside locks, 519 repeated inside the same lock, and 65 were first reads
  under a different lock. Of the 519, 117 were identity, version and common directory.
- Outside-lock repeats dropped to 259 and same-lock repeats to 432, nearly all live store reads. Identity,
  common-directory and version repeats disappeared. Several commands were reading one cached base tip across a
  lock. The resulting rereads did not increase the observed number of reads. Stack pre-publication keeps a single
  observation because its existing test requires it. A stack checkpoint can rederive the Candidate target at each
  of up to three uses while reusing Git facts.
- The full local prepare on an Errand conflict took about one second on Linux and started 215 Git processes,
  including 67 object reads, 39 ref listings, 37 revision parses and 30 config reads. The preceding refusal for
  a coverage choice took 130 starts. The Windows helper's 20-second call timeout was reached both hosted and locally.

### Platform and check evidence

Broad platform selections showed fixture issues and contention that targeted command tests missed. Comparing multiple
baselines and running failed files alone separated regressions from runner load.

- The initial source-only increment selected no end-to-end tests. Eighteen integration and end-to-end files failed,
  containing 123 tests passing at the registration merge. Fixtures needed remote-tracking refs or closed Verification
  tasks, and the delivery member's fix continuation needed to avoid an unintended host lookup. Whole unit tests
  later found two inventories that read sources as text, outside changed-file selection. Those fixes landed in
  `f466e15a05` and `5232b8b212`.
- The first portability selection took 240 files after changed-file selection found 2,122 of about 3,100. Three of
  3,922 macOS cases reached 30 seconds twice; two also did on the baseline, and the third ran natively in 16.2
  seconds. The reduced set passed 214 files on macOS and 211 of 214 on Windows. A Windows fake executable sent
  41 cases to the real host client; a command shim repaired it in `d12267242f`, and all 53 cases passed on a
  desktop runner.
- The two design-authority timeouts were different cases. In-repo took 31.0 seconds on the hosted run, versus
  13.2 on baseline; its ref cases took about 22 seconds there. The desktop timeout was the ref case. Alone with
  the cap lifted it took 26.6 seconds on baseline and 26.1 here, versus 1.7 seconds each on Linux. The branch
  added about 13 Git calls and no host call. Contention hardening owns the measured limits.
- A 325-file attempt finished 90 files on macOS and 23 on Windows before cutoff. The next batch completed the
  macOS remainder except files omitted from both platforms by a Windows-only exclusion. Thirteen Windows cases
  reached 30 seconds in both attempts; 12 also timed out on an earlier baseline. The other ranged 22.5–29.4 seconds
  across five baselines. Its file ran at 1.39 times baseline in a run with a 1.35 median slowdown. Across the
  two affected files and the Errand context file, starts were 16,074 here and 16,317 at the merge base, with each
  repeated timeout within 6% of baseline. Limits stayed with the contention-hardening unit.
- The 298-file selection omitted 11 fixture-only files already failing on the Windows baseline. A 74-file batch
  estimated at 3.9 minutes reported just 33 Windows files with 135 minutes of case time. Three branch cases exceeded
  limits of 60, 120 and 120 seconds at about 5.5 times Linux time. Repacked batches weighed about 89 minutes by
  nightly durations. The first two reruns ran one file each because the dispatcher consumed only the first input
  line while the planner counted all words. A space-separated line restored the intended selection.
- Three repacked Windows batches had 145 failures. Thirty matched the baseline text, 30 matched its failure type
  and 27 were cases in baseline-failing files that baseline had never reached. The fourth added 39 baseline
  failures and five timeouts. A 12-file rerun left 70 of 99 failures consistent with baseline and 29 under load.
  Running `errand.e2e` alone had only two baseline failures, versus 18 setup failures and three timeouts in the
  loaded batch. Seven review-stop timeouts shrank to one; its Linux time was 25 seconds, Windows took roughly
  three to six times Linux, and two other cases finished within six seconds of 60. The case limits moved to
  180 seconds and three combined groups to 360 seconds in `c3b3a0e1ae`.
- Store tests omitted by the per-task tiers exposed two Candidate fixtures still on the old singleton route.
  The full store run covered 470 files, excluding full-run-only conformance sets. A fixture using fake Unix roots
  also failed on Windows. Those fixes landed in `00e0a1b6e5`; 12 touched suites passed on macOS, and the three
  touched files on Linux. A separate inbound-age fixture reads UTC's date and fails evenings on baseline.
- A later selection found 2,216 of 3,173 files by changed-file reach and took 342 directly related files plus four
  outstanding macOS files. The 346 files represented about 270 Windows minutes, with 23 files estimated. macOS
  was clean apart from four baseline store cases. Windows's branch-only fake root in `review-invocation` was fixed.
  The binary-conflict file passed all 16 cases on rerun. Two cancelled-dispatch cases passed at 84 and 156 seconds;
  a third case hit a 20-second command cap in the aggregate run, but its file passed alone on both platforms with
  that limit intact. The remaining failures tracked baseline fixtures, host calls or timings.
- Merge `34976d2f24` passed 1,763 unit files, end-to-end shards of 103 and 102, and integration shards of 369 and
  367 with one skip, plus typecheck and lint. The increment had one 360-second hook timeout while the tiers were
  loading the machine. Its file passed all 13 cases alone in 383 seconds and passed on both offloaded shards.
- Platform checks missed twelve macOS files in an earlier Windows-baseline exclusion. The last outstanding
  macOS rerun comprised `spawn-rollback-ownership`, `store-lifecycle-storage`, `lifecycle-collaboration` and
  `store-read-consumers`. This explains why the 346-file selection exceeded the 342 directly related files.
- A one-shard heavy dispatch caused materially more contention than the nightly's seven-shard layout. The remaining
  load failures were left to the nightly after merge. A transient unchanged integration failure passed on retry.

### Publication, reopen and checkpoint continuations

A fresh review needs the remote-tracking base even when host repository discovery falls back to local. During the
`main` merge at `34976d2f24`, a baseline test had removed the remote itself. It now retains a remote with no
discoverable host repository, testing the intended fallback. A local-base exception was rejected because it would
amend admission for a repository that cannot publish a pull request.

- The same merge took the archive order and local-review default. It resolved 38 regions across 23 files. An
  Errand's pending or unanswered review stays open when the source list empties, old attempts on that empty list
  are accepted, and the host lookup refusal uses the upstream typed code and this unit's advice. Empty-source tests
  were ported off the Candidate path. Routing still owns the original obligation and retrigger.
- Reusing a closed request under a draft lock requires reopening and then converting it to draft. The host offers
  no atomic reopen-as-draft operation. The interval is an accepted race. On a failed conversion the result names
  the request's number, URL, observed state and recovery command. Leaving it closed would strand publication;
  opening another draft would leave its history behind. The verb itself leaves the push to the push interlock.
- Eight seeded cases create a ready singleton without a launch. Publication in that state copies no spec because
  no read got a design. Copying the currently stored design or refusing the artificial fixture state was set aside.
  A staged change beyond the review copy gets a named staged stash remedy; merely unstaging would leave dirt for
  the merge gate to refuse.
- The open verification leaf remains in the task loop before any boundary exists. Distinguishing private delivery
  there would require enumerating every plan, contrary to the cost rule for session start and status. The loop
  still loads verification. Recovering a seed across the first boundary write now opens verification; there is
  no test of that drift. The route's first step is in the mapping and its unit table. Putting it in strict context
  output would change roughly 46 exact test assertions.
- A replayed reopen finds its completed role change in the meta history. Only reopen performs that history
  read. A kept draft under the default unlocked setting is marked ready only once the new claim holds, with a
  second lookup checking the result. Withdrawal between claim and first request was outside the correction.
- The first ask displays a clean criteria result as returned. Its approved act writes the criteria record.
  Composing the ask must not record an approval before it exists. After publication, the caller supplies the
  approval; the CLI cannot establish that it is the approval that ordered the read. A private plan ignores
  `--criteria-result`, leaving closure unfinished.
- Completion readiness reads extra evidence only while the completion section is absent. The checkpoint reports
  qualifying fixes even if the section exists, so the alignment check can still refresh it. The launches and stops
  keep answers across reopen and republication, and the first publication is the time boundary. An early follow-up
  carrying an answer can only make completion notes owed.
- A regenerable reconcile plan formerly printed a retired flag. It now stops as a conflict. The checkpoint runs
  the plan once and replans on a clean skip, contained head or move; a second move refuses. A merge left unpushed
  is recognized on rerun. A host read skipped by an earlier exit is reported as unread. Checks and hosted review
  are read in parallel, once each at the checkpoint.
- The Errand's close uses the merge's confirmed answer with a generation guard. A blocked close leaves
  `merged` and supplies the merge retry. The fixture measured ten store listings for a standalone close, four
  for merged close, and one host call to confirm the merge in a replay. The old listing bound of two grew by
  the live sync reads for identity. The fixture stops before the close's own writes, so the bound ends there.

#### Task 6.1.c

A fix-round reference carries a design unit's answers until the next launch or accepted stop records them. There is
no durable ask record. A restart with the reference can proceed; a restart without it gets the same reference by
replaying the approving reply. An Errand's round carries neither answer. See the
[held decision on Errand questions](#task-61c-an-errands-answers-after-publication-held-for-the-owner-2026-12-23).

- Fix-head entry keeps the count and clears attempts; scope, ceiling authority and an extra-pass grant move with
  the target because they authorize the fix's read. A criteria-only round given to respond gets the launch
  continuation with the round as input.

#### Task 6.1.d's second half

A code-only follow-up request at the owed head discharges the hosted read for a published singleton. Status and the
checkpoint closure use the same composer, `owed-hosted-read-request.ts`, with the observed repository and pull request.
Two walks ran every printed step in a fresh process through closure, from change-request open and from checkpoint.
Both failed before that composer.

- Re-running pre-publication from the checkpoint only replayed the saved boundary. Printing a bare hosted request
  also looped. Binding a launch inside admission was tried and reverted because it refused launch-less requests
  admitted by 15 tests. Passing the owed launch's `launchId` also failed because admission requires a hosted
  `codeRead`. The code-only follow-up uses the existing launch input and carries the earlier criteria at the same
  head. A moved head gets no composed request.
- The ordinary stop is `review-closure-open / code-read-owed`. The later reservation-pending stop was seen only in
  fixtures. A pending blocker has no handle, so status supplies the await. Candidate-record status reads no
  closure, and the follow-up-at-moved-head case still falls back.
- Twenty-four inventory commands use the shared text renderer, including checkpoint and both vehicle merges, and
  four remain JSON-only. The change-request command used to reject its own JSON option. Error and success exit
  status agree between output forms. Thirteen shipped workflow and method files read the affected structures.
- A hosted wait reads live checks and host review outside the replay seal. Its deadline travels in the returned
  action, and only explicit extension moves it. The check command has no wait handle. A typed decision pause
  names the required judgment and its reference. Response approval, separation reply and ceiling override retain
  their carried inputs; repacking them would add a second representation while the revision already rejects edits.
- Hosted settlement per finding, the next look at a head not yet named, actor mismatch or missing record,
  try-next-source, stale merged head, clean-skipped reconcile and the Candidate-only arms are among the cases where
  one command cannot advance the result. The fix-round reference supplies the input for the cases it can continue.

### Landing measurements

The merge can count a re-ask by its approved handle because the checkpoint cannot know whether an approval named the
head it changed. A refusal requiring another head counts once across retries. The earlier proposal counted base
merges only at a launch carrying a fix round. That would miss code-only pre-publication rounds and Errand rounds,
so the count is taken between successive looks, across disjoint base-tip ranges. A missing tip leaves it unavailable.

The local new-head check and hosted result can be joined on tree. The host result has a base SHA and describes the
head's tree when the head contains that base. The Errand reports trees only when its existing check read sees those
runs. A bare base merge and overlap in a hand-resolved Errand conflict remain unavailable.

### The landings on an installed build (Task 7.6)

The two workflows and `run-errand` were followed as shipped, from the package installed in a scratch project whose
remote was a private repository on GitHub. The package was built at `acfcc96ff2` (its SHA-256 starts `52c58c09d34dcf63`);
the one later commit in this task's range changes a test only. The first walk, at `9aa2d15bb5`, found the four gaps of
[A12](#a12--publication-compares-with-the-base-the-remote-holds-now-2026-12-26), and every scenario below was run again
after the fixes.

- **Effective configuration:** full protection, `review.standard_sources: [delegated-agent]`, two complete passes at
  most, `storage.track_design_docs: none`, `archive.cadence: with-integration`, no merge lock, merge commits, and both
  interlocks `manual`. The partial Errand's project differs in its protection, `partial`.

| Scenario                                        | Review decisions           | Release stops |
| ----------------------------------------------- | -------------------------- | ------------- |
| Clean singleton, resumed before the push        | publication, merge         | commit, push  |
| Clean full Errand                               | change gate, merge         | commit, push  |
| Full Errand under an accepted stop, two posts   | change gate, stop, merge   | commit, push  |
| Partial Errand                                  | change gate only           | commit, push  |

- **The clean singleton** was approved, then base took an unrelated commit from another checkout. A new session's stored
  step named `arc review pre-publication`, which fetched, carried the reads and named the push. No tracked file changed
  at verification, the head the reads covered is the head that merged, and nothing of it was left in flight.
- **The accepted stop** was given at no completed pass. A comment on the pull request before the merge approval and one
  on the changed line after it brought no new offer, and the merge ask named the accepted risk.
- **Base removing what the reads covered:** the reads started before the topic's commit, and base took that commit and
  reverted it after the approval. From a checkout that had last fetched the earlier base, the resume and the
  change-request step each refused before any push and named the exact difference. Its read reported the missing
  implementation as major and its tests as minor. The unit was left unlanded.
- **A private delivery plan's** entry, return, correction and terminal steps read complete in the installed copy.
- **Measures:** `approvalAskedAgain` was observed at 0 on all three merges, and the base-merge measure was not
  applicable, since each had one look. The singleton took 15 commands, 69 s of command time and 51 kB of printed output;
  the clean Errand 12 commands, 60 s and 29 kB; the Errand under a stop 11 commands, 58 s and 19 kB. The singleton's one
  refusal is the ordinary one that asks for the criteria read's result.
- **Sizes in the installed copy:** `verify-design-unit.md` 30,593 bytes, `integrate-design-unit.md` 36,863 and
  `run-errand.md` 37,983.

The amendments this verifier closes, by their evidence:

- **A1** — `local-cancel-command-native.test.ts` (criterion 29).
- **A2** — criterion 19 stays `[~]` (A2). `errand-review-comparison.e2e.test.ts` shows no disclosure at the merge ask, and
  `respond-command-report.test.ts` keeps it in the findings ask.
- **A3** — no criterion changed and nothing was built. `review-older-history.e2e.test.ts` reads older records as history.
- **A4** — no criterion changed. The older build's advice was read in Phase 4's entry re-check.
- **A5** — criterion 15, `supplemental`: each unit that landed left no in-flight file, beside the teardown tests.
- **A6** — `cause-recurrence.test.ts` keeps a streak across fix reads that do not draw the cause (criterion 20).
- **A7** — criterion 18, `supplemental`: the merge named the archive, which followed with no further approval.
- **A8** — the tests that read the shipped text (criterion 30).
- **A9** — the repository requires no check, and status, the checkpoint and the ask each carried that note.
- **A10** — `published-head-checks.test.ts` and `checks-await.test.ts`; the repository has no required check of its own.
- **A11** — the two landing grids, rerun at this head (criteria 5, 10 and 11).
- **A12** — the resumed singleton, the reverted base and the release note above.

### Merged review behavior and compatibility

A Candidate owner with no live launch keeps the earlier applicability projection. A singleton with no launch still
uses the new review path and treats unlaunched looks as history. Checking just for a launch failed two singleton
tests. Checking for a delivery plan would have changed the stack path. A Candidate fan-out fixture seeded with
launches needs the new comparison, so Candidate lineage alone is also insufficient.

- The merge `6380938223` took the removal of `integrationEvidenceComplete` from manual reconcile, following
  #1596. A squash or direct push could make that fact false and hide the remedy for an ordinary conflict. It
  remains a reported fact. Both merge verbs now give the plan's recorded failure reason where available. The
  new-head check passed on retry after its runner closed early.
- #1580 made a converged default or delegated local review answer alone after open work on any source. Other
  plans keep their earlier ordering, witnessed by the delivery-position end-to-end test. It added an explicit
  retained terminal attempt and passed the unit's spec-copy path to earlier applicability.
- The import-cycle check from #1601 exposed pass counting importing local preparation, which imported status and
  circled back. `72f20422fe` moved the Candidate reader into its own module. The merge of `43e4dcda7b` took
  #1603's cross-platform fixture fixes across ten test and helper conflicts, including portable program shims
  and Git resolution.

## Design changes and remaining work

### Amendments

[A1 through A12](#a1--a-cancels-mark-decides-a-receiptless-failure-beside-it) record the changes to the spec and build.

#### A1 — a cancel's mark decides a receiptless failure beside it

Both an older failed attestation and a cancel write a receiptless `terminal-failure` with `consumedPass: false`.
They look identical. The mark decides, so a failure written in that compatibility window can allow another
source or a stop at the same head. The failure provides no evidence about the change and the cancel came first.
A new outcome field would break an older sweep. A third write would cost a new recovery path and leave an
interruption after writing the outcome ambiguous. A result with a receipt is untouched by the cancel replay.

#### A2 — the landing asks show no disclosure line

The landing line added no decision once attestation already refused a run supplied with the author's reasoning.
A reviewer can discover that reasoning independently of the caller; the label counts what the caller passed and
the receipt alone can show the discovery. That residual is accepted. Criterion 19 remains recorded for verification
with the amendment's partial status. The findings ask keeps the report's disclosure.

#### A3 — no list of what an older build's review left open

Pre-release compatibility preserves readable history without building temporary migration prompts. The first ask
drops the list of old unanswered findings, pending repairs, owed hosted replies and prior terms. An older approval
or stop still cannot let a change land unread. The Errand promotion list is permanent product behavior and stays.

#### A4 — an older build's advice on a new decision or evidence

The older build advises updating for a newer boundary. For choices or singleton evidence it advises repairing the
entry. The behavior was accepted because it requires putting the unit back on a build older than the records it
already wrote. The compatibility method and the neighbor-checkout results are under
[Phase 4's entry re-check](#phase-4s-entry-re-check).

#### A5 — a terminal act removes in-flight state only

The legacy formats lack the owner UID and cannot satisfy the exact-owner rule. Current in-flight records, eligible
hosted-request entries and unreferenced associated descriptors can be removed under the admission lock once their
ending or absence of admission is proved. See [the cleanup measurements](#phase-4s-entry-re-check) and
[the post-landing cleanup decision](#left-for-later).

#### A6 — a fix's read that does not draw a cause leaves its streak standing

The original projection let a clean fix read end the streak. Repeating a complete pass, fix and clean fix read could
therefore continue indefinitely. Keeping the streak through the fix read implements the spec's across-fixes rule
while preserving the stored shape. A complete pass without that cause ends the streak.

#### A7 — the archive follows the confirmed merge

After #1571 (`399a47394b`), the merge names a separate archive continuation under `with-integration`. Running the
store write inside merge would add a failure path alongside recovery's `merged-needs-archival`. There is no extra
archive approval after a recorded merge. The late fix now refreshes the live release notes and description; the
merge already refuses unfinished criteria, so the archive needs no separate criteria guard. The test-only in-repo
arm keeps its earlier order until it is removed.

#### A8 — each check named by what the session did

The terms identify actual participation in verification. This keeps a session that checked someone else's work
from being described as the implementer. The author remains the accountable side. A smaller code check for a
non-builder and criteria read after a fresh walk belong to their separate designs.

#### A9

An empty rollup can reach the ask after one reread when ARC finds no required status check. The statement is
limited to classic protection and rulesets' required status checks. Workflow, scanning, deployment and other
host rules are outside that read, and the host still decides the merge. The earlier pending refusal gave a
no-CI or path-filtered project no exit.

Tasks 7.2 and 7.3 must dispatch on `unreported / complete` in the waiter, merge step and `code-review`
state list. The Errand interlock shows status's `requiredChecksDetail`. Configured but missing contexts
stay pending, a failed policy read stays unavailable, and delivery members never reach this state.

#### A10 — a required check counts each row the host lists for it

Named rows use the host's rollup; the pull request's own run supplies the empty-rollup fallback. Filtering
every row to that event stranded required push-only checks and duplicate names across trigger types. The latter
appeared in four of 13 public repositories examined and did not affect ARC's own policy. The host also counts
pull-request-target, review and deployment runs. A hand dispatch does not add a rollup row.

Replacement is by workflow and trigger. A commit shared by multiple pull requests or branches can leave a listed
older row pending. An Actions row without a run at the head also holds its check. The unusual residual is held
for build review because it fails safe by waiting and the future host-policy read replaces this stopgap.

#### A11 — a landing's printed steps run on every vehicle and source setting (2026-12-24)

- **What the matrix showed.** 12 of its 17 cells pass. Five fail on four gaps, and about ten more printed steps are
  refused as printed or named only in prose. Each was traced to its cause in the source before any fix was proposed.
- **The gate's read: step 2, the task arm.** D2.12 (a command line with its input), D2.2's rows, D1.7, D1.11, D1.12,
  SC5, SC10, SC11 and § Testing's vehicle matrix already require each outcome, and the settled design would have
  produced it. Tasks 6.1 to 6.3 did not derive these paths. No statement in the spec changes.
- **The four that change what a command accepts, stores or holds:** a hosted-only singleton's fix after publication (its
  claim and reservation still name the old head); an unavailable local reader beside a hosted one at pre-publication; an
  additional pass chosen at a singleton's publication ask, replayed over before it is stored; and an Errand's held pass
  sent to a reader that cannot run. The first one's order is read from the source, not run, so the build probes it first
  and stops if it needs a new record or field.
- **The printed steps** are listed in the task. Naming a singleton's local read or launch was first left for the review
  after Task 7.6, since it changes what the re-entry means; it is taken now, with the re-entry kept as the return.
- **Left as they are:** another pass at an Errand's merge ask, which `run-errand` names and which records; one sizing
  call before the walk; and a bounded criteria read returned at an older head, which can clear its fix read at the
  publication ask but not at the checkpoint, which still wants a read at the fix head.
- **Still held:** whether an Errand is asked the two answers after publication at all (§ Task 6.1.c). Until then the
  printed reply names what the command requires.
- **Phase 7.** Its entry re-check took Task 6.6 to add tests only. The design copy, the owed read and the list of what
  each command now returns are re-checked at the head after Task 6.6.R.

#### A12 — publication compares with the base the remote holds now (2026-12-26)

- **What the walk showed.** Task 7.6 ran the two workflows from an installed copy against a private repository on GitHub.
  Two of its scenarios failed as shipped. A resume after base reverted the reviewed commit said to push, because no
  command on that path fetched the base. A clean unit whose release note ended its file was refused at the checkpoint,
  after publication. Two printed texts were also wrong: the stored next step was a bare push, and the criteria result's
  input asked for values no reader is told to return.
- **The gate's read: step 2, the task arm.** D1.7 (the base tip observed then), D1.17 (a read after the command's own
  fetch), D2.11 and D2.12 already require each outcome. No statement in the spec changes.
- **What could have landed unread: nothing.** `arc review status`, the checkpoint and the merge each fetch before they
  compare. What failed is that the difference is read before the push.
- **An Errand was right already,** since its base check fetches.
- **Left as it is:** a publication claimed by an earlier build keeps its stored push step. The resume route starts from
  `arc review pre-publication` whatever the stored step says.

#### A13 — an Errand's fix is asked no question nothing reads (2026-12-26)

- **What it supersedes.** D1.11: "One command and one record, for every vehicle. … Its record holds the pair (D1.5), the
  fixes it was given with, and for fixes made after publication whether they change a shipped outcome or add a deferral
  (D2.11)".
- **Why.** The answers' readers are a design unit's: readiness, completion notes and the alignment checks. An Errand has
  none of them, its launch has no field for the answers, and its fix round already carried none. Every fix after
  publication on a full Errand still put both questions to the Owner.
- **What stays.** The stop's record keeps its optional field, and a design unit's and a stack member's asks are
  unchanged.

### Left for later

#### Held for the re-audit

- **Task 2.4's recorder.** `recordApprovedAdversarialPass` discovers ownership, `HEAD` and artifact versions on each
  call and assigns the next global pass number. Layered parts live in `work-item/companion`, and today's criteria pass
  takes the strict single-spec shape. Define the launch lookup, the single-spec and paired-companion selectors, keep
  legacy and stack shapes, and refuse a cross-owner or wrong-launch reference.
- **Task 2.6.a's reuse.** The declared check runner skips the lookup for a null key or a forced run and returns the
  invocation's own `tree` and verification summary (`handlers/check/run.ts`). A fresh, unforced merge-gate request may
  reuse eligible matching passes, and the returned verification passes and names the approved head's tree.
- **Phase 7 against the removal and `main`.** The removal rewrites `run-errand`, `code-review`, `review-chunking`,
  `review-model`, `review-triage`, `review-response`, `disposition-report` and `adversarial-review`, deletes
  `code-review-frontline`, its registry entry and `coderabbit-cli`, and changes `prepare-design-unit`,
  `integrate-design-unit`, `process-task-loop.template.md` and `strategy-session-operations`. Both `arc-config.yml`
  copies lose `review.frontline_sources` and `review.frontline_max_passes`. #1521 changed `review-triage`,
  `planning-review` and `adversarial-review` after `a66eed069b`, so `adversarial-review`'s recorded size is read again.

#### Phase 7's entry re-check

Tasks 7.1 to 7.6 use the [verbatim workflow re-check](#phase-7s-entry-re-check-2026-12-24). In particular,
the design copy, the owed hosted read and the return shapes are rechecked after the printed-path task lands.

#### Phase 7's entry re-check (2026-12-24)

- **What it was.** A headless Codex reviewer re-checked Phase 7's 30 findings against the code with Phase 6 built
  through Task 6.5, at `5c6fb1aba3`: 6 hold, 19 hold in a changed form, 3 are covered as written and 2 no longer arise.
  The author read each fix's deciding claim at its source.
- **Taken as task text in 7.1 to 7.6,** none of it an amendment, since the spec already states each outcome:
    - results print text, so a step that reads fields asks for `--json`;
    - `integrate-design-unit` is the second workflow, since Task 6.4 kept the files. It is 13,283 bytes over the limit
      and carries the private route as well, so its size is the phase's hardest limit;
    - both workflows are rewritten in place, because a private delivery plan still runs through the same files;
    - verification's commits, captures and completion facts, the landing's measures, and the merge's own closeout;
    - which failure needs a new decision, the hosted-only setup text, and what the segment check must record;
    - smaller fixes for rare cases: judging ordinary movement, a late criteria read with findings, a partial scope, the
      order around a hand-resolved merge, chunk coverage, the list rule's second home, and the deletion case.
- **Not taken.** A handoff's push before publication is deferred, with `arc sync`'s branch push, to its own capture. An
  exempt projection with no routing facts is won't fix: nothing produces it.
- **Re-checked after Task 6.6.R,** at the head that holds it and `main`: the design copy's commit stop, the code read
  owed on the pull request, and what each command now returns. The first two are task text in 7.1 to 7.4. No decision was
  left open.
- **The size limits can be met** without cutting anything the design requires. The private plan's detail in
  `integrate-design-unit` moves to `prepare-design-unit` under headings called only from its private branch; the entry,
  checkpoint, merge authority and terminal handoff stay. The estimate is about 38,300 bytes and 32,700. `run-errand`
  shrinks a little, and `deliver-stack` pays for its `--json` flags with one shorter passage.
- **Order.** Tasks 7.1 to 7.3 share the stop inventory, taken before any text moves. `code-review`, `review-triage`,
  `adversarial-review` and `prepare-design-unit` each take one editor. Task 7.4.a lands with the workflows, before Task
  7.6 first runs them, and Task 7.R's wording is applied as Tasks 7.1 to 7.3 are written.

#### Task 6.1.c: an Errand's answers after publication (held for the Owner, 2026-12-23)

- **What the build found.** The respond ask puts the two questions after publication (does the fix change a shipped
  outcome, does it add a deferral) to any vehicle with a pull request (`postPublicationFixQuestions` in
  `response-report.ts`), an Errand's included. The answers' readers are a design unit's (D2.11: readiness, completion
  notes, the alignment check), and an Errand's launch record has no field for them, so an Errand's round carries none
  and its answers are written nowhere, as before this task. D1.11's stop record holds them "for every vehicle".
- **Trigger and class.** Every fix after publication on a full Errand: normal use. The harm is an ask carrying two
  questions whose answers nothing reads, not a wrong result.
- **Proposed:** ask the two questions only of a design unit, so an Errand's ask drops them; set aside writing them into
  an Errand's stop, which no reader consumes, and into its launch, which needs a stored field D1.16 does not list.

#### Task 6.6's walks, and the gaps they found (2026-12-24)

- **Run as printed, end to end.** The landing driver runs every printed step in a fresh process and counts each ask
  by kind and each release stop. Where no result names a step, the driver enters it by hand, and each such entry is
  named. 6.6.a's six cases each ask twice, publication and merge.
- **Fixed in 6.6.b, each settled by the design:**
    - the `criteria-read-unfinished` remedy reran `arc review pre-publication` and returned the same refusal. Before
      publication it now names `--criteria-result -` with what the caller supplies; after publication, `arc review
      adversarial record -` with the approval fields;
    - status's `settled / continue-reconcile` names `arc integrate checkpoint` on a design unit's own branch;
    - the marks: `markLaunches` kept a launch's marks only while every artifact version matched, so closing the
      verification task voided them all, and a hosted-only singleton's follow-up request looped on "marks must cover
      every criterion". Marks now stand by criterion identity (locus, heading path, ordinal, text digest), as the spec
      identifies a criterion;
    - a clean returned bounded criteria read clears its fix read at publication with no further ask (SC3, D1.7), and
      the checkpoint names the same record remedy;
    - under a `manual` commit interlock, publication's design-copy commit keeps its own release stop (D2.4, SC1),
      returned as the commit with a retry, as the opening's push is.
- **Left as they are, for the review after Task 7.6:** the publication and merge asks are not typed as Owner decisions
  (`awaits`), so the driver keys them on the next action; status's payload actions name no argv, and status is outside
  the continuation inventory (19 of its arms would class as uncontinued). Local preparation, first left here too, is
  named by Task 6.6.R.

#### Shipped workflow and method edits

- Use JSON when reading command fields. The renderer defaults to text, and singleton continuations use
  `continuation.argv` in place of the old `nextAction.command` and `nextAction.kind` fields. Status remains
  outside the continuation inventory. The current output inventory and the owed hosted request need a read at
  the head after the printed-path corrections because the entry re-check assumed only tests would change.
- Rewrite the two existing workflow files in place because private plans still load them. Retain their stored
  workflow names. The second file was 13,283 bytes over its cap at entry and also carries the private route.
- Settle the publication wording after a reconcile before the push. Once the ordered read returns, pre-publication
  claims the new head without a second publish because the unit is already Integrating. The workflow must say
  whether the Owner is asked again before pushing or the resolution appears at the next stop.
- Recheck the design copy after its commit stop was added. Configuration text and `strategy-state-storage` should
  describe one publication copy when a project opts in. The blanket re-export instruction goes. Tasks 7.4 and
  7.5 own the throughline, rules and ADR text; this unit makes the rule edits because no active rewrite owns them.
- Remove the unreachable Errand `applicability-judgment-required` prose. Preserve host restrictions and the
  Owner's merge authority. Both merge commands already repeat live checks. The Errand ask needs closure and
  comparison from resolve before approval because the merge verb runs after the ask. Update the waiter and
  interlock for [A9](#a9), and follow the printed owed-code request with its input when rechecking it.
- Keep the author check on the in-scope path across `code-review-author`, `code-review` and `review-triage`
  for singletons. An Errand's author check keeps its approval. The chunk gate sizes and binds chunk coverage from
  the comparison difference and each conflicted path, since a numeric scope from the previous candidate is gone.
- Use the source-grounding runner labels for the verification text in Tasks 7.1 to 7.3 (A8). Preserve the
  finding-trigger rule shipped in #1561 (`fc3ff6405b`), and #1521's findings rule. A contrived rejected finding
  may be permanently closed; a valid finding outside the change is deferred to its proper home. A machine tally
  of accepted findings adds no decision because the action accompanying `reject` distinguishes acceptance.
- Remove approved-fix verification scope from `disposition-report`, `review-response`, `review-model`,
  `review-triage`, `code-review` and the three lifecycle workflows. The fixes now carry a targeted read and
  automatic check evidence. Include the standalone rule, the proposal and performance inputs, fix checks and
  the old full-change sweep and original-locus prompts.
- Defer a handoff push before publication to the work on the branch push in `arc sync`. A special exit for
  an exempt projection with no routing facts was declined because no normal path produces it.

#### Build review and verification

- Revalidate amendments A1 to A11 at the workflow exit. For A2, record criterion 19 as partial after the landing
  disclosure line was removed. Keep Task 7.6's full Errand with late non-blocking posts, because the accepted stop
  changes which findings trigger new review. The final verification should use the named build, the segment result
  and the installed workflows, since the scripted runs alone cannot prove the prose.
- Bring the printed publication and merge asks and status actions to the review after Task 7.6. The driver infers
  the Owner's decision from the action, and 19 status arms would lack a continuation. Local preparation already
  got a printed route in Task 6.6.R. Do not reopen the recorded sizing call, Errand merge-ask pass or criteria case
  merely because the matrix had an entry by hand.
- Resolve the Errand's post-publication questions using the verbatim held decision above. Their answers affect no
  Errand reader, and they are currently discarded. The proposed cut avoids a stored field and removes two unused
  questions. Until settled, the printed reply supplies what the CLI requires.
- Recheck the divergent no-launch Candidate paths. The discharge reader keeps legacy applicability when the
  Candidate owner lacks a live launch. Pre-publication and respond still answer differently. Unifying the test
  was left for the review after Task 7.6 because the Candidate fan-out and singleton paths differ.
- Decide A10's replacement-key residual at the review stop. The check waits if the rollup exposes only the
  older run for a shared commit; the host-policy design will replace the read and the proposed outcome is to
  leave it.
- Repeat the older-build compatibility observations if the stored format changes before landing, since the
  stability of a neighboring checkout is the promise. When building verification briefs, the independent
  runner needs the changed artifacts and evidence from its own clone; giving it the author's reasoning would
  reproduce the earlier separation failure.

#### Landing and follow-up work

- Give live reviewing units the upgrade terms before merging. Finish or cancel pending looks, settle findings
  already shown, make approved fixes, and answer open hosted threads before they update. A3 dropped temporary
  upgrade prompts, so the notice is their route to that guidance.
- Clear the older ownerless files only after landing and on the Owner's decision. Their formats lack the UID used
  to prove automatic cleanup. The changed records' 12 rows were added to the storage-coupling register and are open.
- Propose retirement of the seven interim working-memory rules once the design has replaced them. The storage
  and import-cycle records also have a post-merge cleanup, and the Windows load residual goes to the nightly.
- Keep the repeated-approval counts for `merge-approval-carry`, which owns the later change to the
  Review-Increment Invariant. The spec calls for counts after the first five landings and whenever one reaches
  three re-asks. Collect time for duplicate new-head checks and overlapping drift before reopening those alternatives.
- Future provider work may check the observed range only if it can tie it to the result. A pending look seen from
  another clone needs synced state, reversing the current machine-local storage decision, so it remains a separate
  change. A crashed historic hosted request with no handle remains subject to the compatibility limit above.

[contents-40]: #task-61c-an-errands-answers-after-publication-held-for-the-owner-2026-12-23
