# Strategy: Integration

Operational doctrine for taking a change from its finished head to landed work on the protected base. It states what
must hold for every change, when an earlier review still covers a head or a base that moved, and where integration stops.
For a design unit it also owns the publication boundary, delivery topology and landing window, the terminal integration
decision, and the post-landing hand-back to ordinary lifecycle cleanup.

It is deliberately narrow. The lifecycle workflows and typed commands own execution mechanics; this document owns
the posture those mechanisms compose.

A **singleton** is a design unit delivered as one change request. A **delivery** is a design unit whose delivery plan
divides it into members that land separately.

---

## Charter

Integration begins at a change's finished head and ends when the exact authorized work has landed and its delivery and
design-unit residue has been closed out.

This strategy owns:

- what must hold for every change, the order of its steps, and who decides;
- whether a review carries when a head or the base moves, and the limits of that rule;
- where integration stops;
- the publication boundary, and the role of a delivery's Candidate attestation;
- whether one design unit lands as one change request or as an ordered delivery;
- the landing window and member order for a delivery;
- the final checkpoint, integration interlock, and terminal merge; and
- the post-landing hand-back to delivery closeout and design-unit teardown.

It does not decide which concerns become design units, how several design units run concurrently, what review
obligations exist or how findings clear, or where project checks belong. Those belong respectively to
[Work Organization], [Concurrent Work], the review contracts, and [Quality Gates].

## The Throughline

What must hold is the same for every landing. The sequence is a singleton's and an Errand's; a delivery's members keep
the order and the coverage rules of the delivery sections below. An Errand under `branch.protection: partial` has no
change request and no review step: it pushes to the base branch under the push interlock.

### What must hold

1. Review, verification and merge each bind to an exact head.
2. A reviewer is never the author, and the session verifies every finding against source.
3. Declining, deferring or regrading a finding, and stopping short of convergence, are the Owner's.
4. Landing needs the Owner's approval: a merge, of that exact head, which they may give ahead on an Errand; a push
   straight to the base branch, under the project's push interlock.
5. A red gate is never reported green.
6. The session never judges whether a check applies to its own commits.

### The sequence for one change

1. The gates, and the author's own check, at the finished head.
2. Two fresh reads of that head, locally and before publication. The criteria read checks the success criteria and runs
   by default. The code read reviews the change. A hosted code read, used where no local source can run or a hosted one
   is selected, needs the change request, so it reads the published head instead. An Errand has no criteria, so its only
   read is the code read.
3. One ask for the findings of both, then the approved fixes, then the read the comparison calls for on each fix. A
   criteria finding's fix also goes back to the criteria reader, whatever the comparison finds, wherever one can run.
4. Publication. The change request is for people and CI.
5. The checks on the published head, then the host's own verdict on the merge. Base movement is handled without the
   Owner unless it leaves a decision that is the Owner's. An Errand settles all of this before its ask.
6. The merge of the exact head, then the archive, which adds no approval of its own.

### Who decides

| Decided by | What                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------- |
| The CLI    | Which look comes next; what a recorded approval already covers; whether a review carries to a   |
|            | moved head, and what is read when it does not; the next command and the state it needs          |
| The agent  | Verifying findings and proposing dispositions; authored text; resolving a base conflict that is |
|            | not a design question, once a design unit's review has settled and the host's admission         |
|            | evidence is complete, disclosed at the stop that follows. Any other resolution, an Errand's     |
|            | included, goes to the Owner before its commit                                                   |
| The host   | On a singleton or an Errand, whether the merge meets the target branch's rules. ARC's own       |
|            | readings of its checks and reviews only explain that answer                                     |
| The Owner  | The review terms, once; each look's dispositions; leaving the terms by another complete pass or |
|            | an accepted stop; publication; the merge                                                        |

## When a Head or the Base Moves

**A moved head does not by itself void a review, and an unmoved head does not keep one.** What a review covers is the
content that would land. Just before every act that publishes or lands, ARC compares the two for a singleton or an
Errand: it re-applies the last reviewed change onto the base branch's current tip, and compares that with what the
current head would land there.

| Comparison                               | What follows                                                      |
| ---------------------------------------- | ----------------------------------------------------------------- |
| The same content                         | The review carries. Nothing is asked and nothing is stored        |
| Different content                        | A fresh read of exactly what differs                              |
| The reviewed change no longer re-applies | A fresh read, with every conflicted path named, whether or not it |
|                                          | shows as a difference                                             |
| The current head conflicts with the base | The base is reconciled first, then the comparison runs            |
| It could not run                         | Neither a carry nor a difference: a retry, or the repair it names |

- **Nobody judges a head covered,** neither the session nor the Owner. Who moved the head, and how small the difference
  looks, do not matter. A difference made only of paths ARC never reviews, such as the regenerated roadmap or a design's
  review copy, carries.
- **"The last reviewed change" is the last concluded code read or accepted stop.** A head that only passed the
  comparison never takes its place, since the comparison taken step by step can accept what it refuses end to end.
- **The read goes to a local source where one is listed and can run.** Otherwise it is a complete hosted pass on the
  change request, where one can be requested, and otherwise only an accepted stop goes past it.

### Limits of the comparison

The comparison decides four cases wrongly or cannot see them. Each is a known exposure, and how often each happens is
not measured. The guard they share is the base branch's own CI run after the landing. It tests what landed, once it has
landed, and cannot tell whether anyone read it; a project that runs no CI there goes without it.

1. **Content the base already held at the last read counts as the base's.** Say the base takes one of the change's
   commits, a read or an accepted stop follows, and the base then removes that content. The loss is carried and no reader
   is shown it. A rarer form lets unread content land: the base makes the same edit as a fix on its own, so the fix's read
   is not shown it, and the base later undoes its side. The change then lands the edit, recorded as read.
2. **Git can combine two edits cleanly and wrongly.** Both sides of the comparison then hold the same wrong result, so
   the review carries and a broken combination can reach the base branch. Examples are a line the change deleted that the
   base moved elsewhere in the file, a `merge=union` attribute, and a custom merge driver. A host rule that requires a
   current base runs the required checks on the merged content before the merge, and catches such a case where one of
   them tests for it.
3. **The host can land content local Git did not compose.** Under `merge.strategy: rebase` the host replays the commits,
   which can conflict, or give other files, where the merge is clean. A host whose Git or settings differ from the local
   ones can also merge differently. Content can then land that no read and no check before the merge saw. A project that
   lands by merge, on a host that merges as its local Git does, is not exposed.
4. **A hosted reviewer may have read against a base ARC never saw.** ARC observes the change request and its base when it
   requests the read and when it accepts the result, and gives the read no coverage where they show that the base could
   have changed what the reviewer was shown. It cannot see a change made and undone in between, such as a base rewound to
   where it was or a change request retargeted and returned, or a provider that began reading before the request. Content
   can then land counted as read that no reviewer saw. Branch protection does not rule this out: a retarget needs no
   push, and a host may allow a force push or a bypass.

### Two residual races

The merge command compares once more before it merges, then sends the host the exact head and the merge method, and no
base. In the seconds between that last observation and the host's merge:

- **The base can move.** What lands then sits on a base the comparison never saw, so a difference can land unread. The
  base branch's CI run after the landing is the guard.
- **The change request can be retargeted.** The approved head then merges into another branch. ARC sees the mismatch
  only when it confirms the merge afterwards.

Checking again closes neither, since each falls after the last check however late that check runs.

## Where Integration Stops

**The Owner's decisions.** A clean landing has two: publication and the merge for a singleton, the change gate and the
merge for an Errand with a change request, or the change gate alone where it gave the merge ahead. A look that leaves
something to decide adds one ask, which carries its dispositions and what follows the fixes.

**Conditions that stop it whenever they hold:**

- a success criterion is unmet;
- a design question is open, a base conflict with more than one defensible resolution included;
- a gate is red with no in-scope fix;
- a fix grows past what was approved; or
- one cause has drawn findings in three consecutive looks, or one after a cut-back.

**An owed read stops the act it comes before.** On a singleton or an Errand a reviewable difference can appear late:
the base moves after the merge was approved, at a head nobody touched. The merge command then refuses, names the read,
and gives the command to run again once the read has concluded. It never merges first and leaves the read for
afterwards. The base's move alone does not undo the merge approval. A comparison that could not run stops the act
the same way, with its retry or repair.

**An accepted stop** is the Owner's decision to end review short of its bar, recorded as accepted risk and never as a
clean result. It lets the change past the reads it declines, holds while what would land is what it accepted, and ends
where that differs. [Code review § Stop line][stop-line] carries its procedure.

**The host's own blockers stay the host's.** A failing required check, or a review that blocks the merge there, holds
the merge whatever ARC's review says, and an accepted stop does not clear it. On a singleton or an Errand the host's
verdict on the merge settles what holds it, and ARC reads that verdict last. The checks ARC reads itself decide only
where the branch requires none. A required review that is missing holds the ask as well as the merge.

**What a merge approval covers.** On a singleton or an Errand it covers the pull request and its target branch, the
exact head and the merge method, with a design unit's record and saved settlement, or an Errand's claim and lane. It is
asked for again when one of those changes or the branch forbids the method. A failed check, a read that failed or a
merge the host refused keeps it, and the same command goes through once the cause is cleared.

**An Errand's merge can be approved ahead,** where the base branch's `merge.given_ahead` is on. The Owner gives it in
words at the change gate, a findings ask or the author check's ask, and a plain yes to that ask never does. It covers
the one head the answer leaves, in the clone that answer was given in, and names no pull request, since none may exist
yet. A later commit leaves it behind, and any other ask, or a result that stops for the Owner, ends it.

`arc errand merge` goes by it only once it has read all of this at that head: the settings, the base branch and the
merge method are the ones shown; no changed path is excluded, and the size is within the limit; a complete review covers
the head, with no accepted stop; every required check passed, and one ran; no review on the host blocks; and no other
work in flight touches the same files. Where one fails, the Owner is asked for the merge. Where one can't be read, the
approval stands, and the same command goes through once the cause is cleared. Since nobody has looked at the pull
request in between, a failed check, a missing review or a changed host policy ends in an ask here, though it keeps an
approval given at the merge ask.

**A release is not a review decision.** Under a `manual` commit or push interlock each commit or push keeps its own
stop, and a landing's review decisions are counted apart from those.

## Publication Boundary

For a singleton, publication records the durable `Active` to `Integrating` transition on the Owner's approval. The
review owed before it is closed by then: its reads have concluded, their findings are settled, and each fix has been
read, carries, or is covered by an accepted stop. A code read that needs the change request is owed at the merge
instead, and the publication ask says so. Publication carries any hosted-review reservation into the public integration
lifecycle before the first push. Its command reads closure, the comparison and the merge gate's result for the head
again when it runs, so an interrupted publication resumes at that command and never at a bare push.

The [Verify Design Unit] workflow carries a singleton up to and through the publication act. The [Integrate Design Unit]
workflow starts from a claimed publication.

A private delivery plan keeps a Candidate. Verification establishes a Candidate attestation over the exact design-unit
subject, and private review and convergence settle against that Candidate before publication. The attestation anchors
what passed verification; it is neither a review verdict nor merge authority. If the public head changes, the typed
integration boundary determines whether the Candidate remains applicable, needs a new attestation root, or must return
to pre-publication work. Workflow prose does not infer that relation. The [Prepare Design Unit] workflow owns the
private side of that boundary.

## Delivery Shape and Landing Window

The ordinary shape is one design-unit branch and one terminal change request. A delivery plan may divide the same design
unit into independently landable members without creating new design units or per-member session loci.

For an ordered delivery:

- every code-bearing member participates in one predecessor chain;
- the originating design-unit branch is the top member and its ordinary change request is the terminal integration
  vehicle;
- provider-native registration, when selected, covers only the non-terminal member set; and
- members land bottom-up while the top remains outside provider rewrites and absorbs the landed chain.

Review and checks gate members incrementally, but merges run in one post-publication landing window. The design unit
enters that window in `Integrating`, and the top member's merge is the terminal instant. Protected-base
movement outside the delivery does not by itself force a refresh; the delivery reobserves and reconciles at the
landing boundaries that actually need it.

The [Deliver Stack] workflow owns the typed execution path. A project that does not select delivery keeps the ordinary
single-request path unchanged.

## Delivery Review and Head Movement

Each merge boundary is reviewed at an exact head. In a delivery, every member uses the existing review vehicle and
the design-unit obligation settles only as the conjunction of the retained member bindings. Delivery records current
review targets only where execution needs them; they do not copy review verdicts or clearance.

Evidence applicability follows the content an earlier result covers, never head movement by itself. For a member, the
review contracts and typed applicability projections decide whether that evidence carries, whether a bounded residual
enters [`assess-evidence-applicability`][assess-evidence-applicability], or whether fresh evidence is required. The
comparison above does not decide a member's coverage.

An approved delivery-member review fix follows the presentation that currently exists. One fresh observation through
the native-stack provider port selects only an exact registered or exact unregistered route. A registered remainder
publishes the selected member alone, then invokes a provider-neutral refresh capability for the exact dependent
suffix. The provider adapter prepares native rewritten commits in an isolated repository, while ARC retains
reservation, contribution-proof, lease-publication, terminal-top, and recovery authority. An unregistered remainder
recuts the complete suffix from top content that already carries the fix. External operator refresh followed by
fresh structural adoption remains the fallback. Partial, incoherent, ambiguous, malformed, unsupported, or
unavailable presentation stops. Provider-specific commands and UI stay behind adapters or operator procedure;
delivery plan, state, operation, and core-service contracts retain only provider-neutral member and suffix identities.

## Terminal Integration Authority

Immediately before merge, the integration checkpoint composes publication settlement, review closure with the
comparison's verdict, quality evidence, and target coordinates. For a delivery it composes fresh Candidate applicability
and a terminal claim: the exact landed member heads, the terminal residual, the top target, and the member-review
conjunction.

The checkpoint is evidence offered to the integration interlock, not authority by itself. Merge authorization remains
the always-loaded integration-interlock invariant in [Development Rules]; approval applies to the exact checkpointed
head and plan, and the merge verb revalidates them before acting. A changed head or invalidated checkpoint returns to
composition rather than inheriting the prior authorization. An Errand has no checkpoint. Its merge verb makes these
reads itself, and where the approval was given ahead it acts only once every one of them holds.

Disjoint protected-base movement proceeds without a reconcile commit when Git feasibility is exact and the configured
host policy admits the current head into the named target. A host test merge that covers the exact head on an earlier
base still admits that head: exact Git feasibility already answers the conflict question the host has yet to recompute,
so integration does not wait for it. Movement also counts as disjoint when a project check vouches for every file both
sides changed and passes on the result Git makes of them ([Quality Gates] § Let a check settle a file both sides
change). Overlapping movement enters one typed base reconcile and then a fresh checkpoint and approval. Complete
exact-coordinate evidence may offer local repair before final host admission when Git proves only generated conflicts
and the host reports non-mergeability, or when the host test merge covers the exact head but a stale base, and the head
lacks the requested current base. Repair grants no merge authority: fresh host admission, any read owed, and exact-head
approval still follow. Unknown movement, substantive conflict, and other unresolved or refused host admission stop. A
substantive conflict is then resolved by hand on the terms of the review-increment invariant in [Development Rules].
Strict current-base requirements come only from authoritative host-policy evidence, never distance or provider
guesswork. On a singleton the checkpoint then reads the host's verdict, and offers no approval for a merge the host
would refuse.

Authorization binds the exact head and change request into the named target ref, not a base object ID. The approval
surface discloses the last observed base and the residual race between observation and merge. Required-check
evidence is head-bound unless the host proves stronger currency: before merge, the host's current test-merge result is
the integration evidence; after merge, base CI is the backstop and should run the same legs that gate a change request.
A project that omits those base legs knowingly accepts the resulting coverage gap.

## Draft-State Merge Lock

Set `merge.lock: draft` in project config to enable the lock. The default is `none`. With the lock enabled, the
creation procedure opens design-unit pull requests locked (draft), installing a per-pull-request structural hold on host
mergeability. The lock releases only at the lifecycle-ready exact-head interlock, or on an Errand that lacks a required
review, when the Owner directs it so that a reviewer can be asked.

Use `arc merge lock resolve` to determine how a pull request should open, `arc merge lock hold` to lock an open pull
request at its exact head, and `arc merge lock release` to unlock it after the lifecycle-readiness check at that head.
The integration interlock remains the merge authority. Never infer merge safety from agent-layer discipline alone.

## Post-Landing Hand-Back

A confirmed terminal merge runs delivery closeout itself: it reaps completed delivery residue and retires the exact
delivery records, and does nothing for a design unit with no delivery plan. Its result reports the closeout and any
remedy, so run `arc delivery closeout` by hand only where that result is missing. `arc teardown` then cleans up the
merged design-unit branch and checkout once archival and any required cohort closeout are complete.

Under `archive.cadence: with-integration` (the default), integration archives the design unit once its merge is
confirmed, so a refused or failed merge leaves the unit `Integrating`. Under `manual`, the checkout stays in place after
delivery closeout until the separate archive workflow runs after landing and any required cohort closeout is complete.
That workflow resumes the integration tail at teardown.

Closeout and teardown can each be rerun after an interruption using the exact lifecycle evidence described in the
[Integrate Design Unit] workflow.

---

[Concurrent Work]: strategy-concurrent-work.md
[assess-evidence-applicability]: ../../../system/methods/assess-evidence-applicability.md
[Development Rules]: ../../../system/rules/DEV-RULES.ARC.md
[Deliver Stack]: ../../../system/workflows/arc/supplemental/deliver-stack.md
[Integrate Design Unit]: ../../../system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md
[Prepare Design Unit]: ../../../system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md
[Quality Gates]: strategy-quality-gates.md
[stop-line]: ../../../system/methods/code-review.md#stop-line
[Verify Design Unit]: ../../../system/workflows/arc/design-unit-lifecycle/verify-design-unit.md
[Work Organization]: strategy-work-organization.md
