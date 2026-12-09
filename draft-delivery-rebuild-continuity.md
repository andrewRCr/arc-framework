# Draft: Delivery Rebuild Continuity

- **Origin:** `USER-INBOX § Work Unit`, minted from the routing close-out of
  `concurrent-integration-characterization` (2026-09-14). It consolidates two capture targets that were cut by
  lifecycle position — the former `delivery-authoring-rebuild` and `delivery-prepublication-evidence-applicability`
  — into the one mechanism they share, plus the ceremony-repetition doctrine row routed at that work unit's
  close-out re-read (2026-09-15).
- **Purpose:** Make stacked delivery work on the store and the head-bound review model: Git builds each member from the
  work unit's own commits through a thin driver and ARC verifies it, each member is reviewed as any change, base
  movement repeats only the steps whose covered inputs it changed, and the stack's Candidate record goes (the Owner,
  2026-12-09, 8:44 am CT, "yes, agreed"). It replaces the purpose of 2026-09-14: "Make a private delivery chain
  rebuildable when the base moves under it, and make justified Candidate evidence survive that rebuild, so neither
  initial authoring nor a correction-time recut forces a ceremony the covered inputs did not change."
- **Planning posture:** `Class: Heavy`, `P1`. The failures are proven from captured field incidents; the mechanism
  needs design across authoring, reconstruction, and evidence applicability.
- **Held (2026-09-24), released (2026-12-09):** at Planning, for the storage-substrate program, which moves planning
  and operational state off tracked branch files; the cutover landed on 2026-11-30 (#1410). On resume, D4 and D6,
  which depends on it, are re-scoped against that storage contract and the observe-and-attest direction in
  `analysis-stacked-delivery-build-vs-compose.md` and `analysis-storage-substrate-direction.md`; D1–D3, D8, and D9
  are expected to survive. The draft stays the governing design record, unretired, with the spec unapproved.

---

## Re-scope (opened 2026-12-09)

**State:** rough. A proposed disposition map with open forks, under discussion; nothing below is settled until it says
so. The sections after this one are the design as held on 2026-09-24 and are read through this map. Inputs:
`review-orchestration-right-sizing`'s draft (§ Delivery Boundary, § Design, The head-bound model), `ffb58c84`;
`frontline-lane-removal`'s version boundary (rules 1–7, Delivery shape), now `store-format-boundary`; the
build-versus-compose analysis § 8–10; the planned `delivery-observe-attest` and `history-policy` drafts.

**What changed under the design.**

- Lifecycle state is off the code branch (#1410). The shipped store always keeps it there: the in-repo backend is an
  environment override, and the ref backend refuses a `HEAD` that tracks ARC state (`selectStore`). One opt-in still
  commits a lifecycle file to the branch: `storage.track_design_docs: specs`, today's default and `none` under
  right-sizing, exports the spec copy (`exportWorkUnitSpec`), which no member carries (`be3bf08d`). So a member can be
  an ordinary commit. The top stays append-only: `DEV-RULES.ARC` § Commit Discipline still forbids rewriting a pushed
  branch, and nothing in source reads a history policy. `history-policy` (planned, `P2`) owns that change.
- ARC authors no member commit. A first cut observes members as cuts of the top's own history
  (`deriveDeliveryMaterialization` copies each member's head and tree from the eligibility snapshot). A rebuild — after
  base movement that overlaps a member, a top that moved past the chain, or an approved correction on the
  rematerialize route — is authored by hand in the candidate checkouts, and ARC binds the private refs
  (`rebindDeliveryCandidateRef`) and proves them. ARC writes commits only for the top's absorption and adoption merges
  (`chain-absorption.ts`, `chain-adoption.ts`) and, after publication, through the provider's restack
  (`gh stack rebase --upstack` in `github-refresh.ts`). D4's constructor was to automate the hand rebuild and to
  reconstruct members free of the lifecycle content that rode the top's history.
- The Candidate record leaves every vehicle (the Owner, 2026-12-08). Right-sizing moves the Errand and the singleton
  onto one head-bound model; this unit moves the stack and deletes the record's kind, which takes the boundary's
  retired-kind arm and so waits for `store-format-boundary` in base. Additions may land before it.

**The stack's use of the record, read at source (2026-12-09, at `0d68965f6e`).** Delivery reads the record at nine sites
in five modules and three handlers, for five things: the attested identity threaded through publication, the terminal
rebind and claim, and the boundary carry (`readCandidate` in `repository-entry.ts`, `composeDeliveryTerminalClaim`,
`rebindDeliveryTerminalCoordinates`, `executeDeliveryCommand`'s `carryBoundary`); the recognized and durable-baseline
heads (`projectGitDeliveryTerminalCoordinateAdvance`); the `verification-response` transition a member fix appends, with
its replay and record-effect reconstruction (`recordDeliveryReviewFixCandidateVerification`,
`isDeliveryReviewFixVerificationResponseAppend`); the effective target and applicability; and convergence at
publication and terminal reconcile (`publishCandidate`). The two modules right-sizing left unread hold no record access:
`review-fix-continuation.ts` imports the applicability type and routes on entry data already projected, and
`suffix-rematerialization.ts` works on private refs and Delivery State alone. So right-sizing's "narrow" read holds,
and the replacement list is: identity by the work unit and head; the recognized head by the last concluded read's pair;
the acknowledgement into Delivery State beside `pendingReviewFixVerification` (an addition); applicability by
right-sizing's moved-head comparison; convergence by the fix's fresh read and its checks.

**Disposition, proposed.**

- **Purpose:** restated around the store and the head-bound model (the Owner, 8:44 am CT; above).
- **D1, the covered-input rule:** survives as this unit's. Right-sizing's spec puts only review's moved-head form in
  `strategy-integration` § Review Admission and Head Movement, and its ADR-029 amendment covers review alone
  (`create-spec.RORS`, 2026-12-09, 8:31 am CT). The general sentence must agree with review's form on base-only
  movement: either it treats what would land as review's covered input, or it leaves review's test to that rule.
  Right-sizing sees the wording before either spec fixes it; whichever lands second re-reads the section.
- **D2, the per-member eligibility close:** survives, with no Candidate dependency; re-grounded at the spec.
- **D3, the anchor and completeness refusals:** the prepare-side anchor and the stale arm's payload survive; the
  pre-publication request's three type sites move with right-sizing's pre-publication model.
- **D4, the member constructor:** dissolves as an ARC-authored constructor; its replacement is fork 1.
- **D6, publication reads the attestation:** the projection half dissolves with the record. The read survives as
  publication reading the head-bound verification of the top's current head, and the after-publication ADR survives.
- **D8, the correction continuation:** narrows. Record-only pushed advances end off the branch, and a top that merged
  `main` stays. The boundary carry and the fix response's diff base wait on right-sizing's records (the last part).
- **D9, a conflicting restack under consent:** survives; its review-carry clause takes right-sizing's moved-head rule
  (the last part).
- **New, the stack on the head-bound model:** a member is reviewed as any change (`9bc698b3`, `7e76ab20`, `3437fad3`,
  `c0af2980`, `71f74dd2`); the hosted-read and stop parts come last, after right-sizing's spec review.
- **New, Candidate removal for the stack:** the last deliverable, a retired kind, gated on `store-format-boundary` in
  base.
- **New, no review copy on any member:** `be3bf08d`, by right-sizing's `cb1a25b2` answer.
- **The `delivery-gates/` rename:** dropped as cosmetic once gates go. An older reaper meeting it blocks rather than
  releases (`candidate-gate-mismatch`), so it was safe either way.
- **The `--refmap=` seam:** no planned change to `observeGitDeliveryLandingResult`; whichever lands second re-reads.

Success criteria 3, 4, 5, 12 and 13 rest on the record and are rewritten with D6 and the head-bound move; 10, 11, 14,
18 and 19 go with the constructor unless fork 1 keeps a driver. Criteria are pre-commitment text: each change is
recorded beside the original, never edited into agreement.

**Open forks.**

1. **D4's replacement under an append-only top.** Decided (the Owner, 8:38 am CT, "ok, yes", on `project-manager.ARC`'s
   read and two conditions): no ARC constructor. Members are authored with Git (`rebase --update-refs` or cherry-pick of
   the top's commits onto the base) through the thin driver of fork 2, which stops on conflict and continues typed, and
   ARC verifies through D2 and D3. Turned down: waiting for `history-policy` (planned, `P2`, no session, a stub with
   three open questions and ten inbound entries), which gives the first stack no date; and a narrowed constructor,
   which rebuilds the mechanism fifteen passes did not converge on, on the layer `delivery-observe-attest` deletes, and
   reverses `delivery-native-stack-composition`'s non-goal. Conditions:
    - **`rerere` on by default** in the member checkout, so a resolution recorded once replays; the override is the
      project's or the operator's. Whether to seed it from the top's base merges (`rerere-train`) is the spec's.
    - **Each conflict counted.** The driver records, per member, whether a conflict replayed from `rerere` or took a new
      resolution. `project-manager.ARC` reads the count at each drain and brings `history-policy` forward to the Owner
      when new resolutions per stack are more than occasional. Members go through the driver by default; a member
      built by hand with Git is not observed and not counted.

   What the project loses: a conflict the top's base merge already resolved is resolved again per member where
   `rerere` holds no match (about a third of recorded refresh and absorption merges carried a resolution) — reduced,
   not gone. It comes back when `history-policy` makes the top rewritable, so members become interior refs, on the
   trigger above.

2. **Where the driver and the inert projection layer go.** Decided (the Owner, 8:33 am CT, "yes, ok, agreed", relayed by
   `project-manager.ARC`): this unit takes a thin member-authoring driver, which runs Git, stops on conflict and
   continues typed; `delivery-observe-attest` keeps the inert projection layer's deletion and host-authoritative stack
   order, and holds both through an inbound entry `project-manager.ARC` routed there. It presumes fork 1(a).
3. **Three scope admissions.** Decided (the Owner, 8:36 am CT, "yes to the 3 admissions"): `b082df4c` (whole-target
   review scope for a member), `fc876e9d` (a cross-file fix at the authoring rebind) and `71f74dd2` (a member's
   disclosure line; a rebuilt member's stale route) are in scope, since a member is reviewed as any change.
4. **The first stack.** Decided (the Owner, 8:35 am CT, "yes", relayed by `project-manager.ARC`): the first delivery
   after this unit's move to the head-bound model, which lands after right-sizing. `frontline-lane-removal`'s deletion
   and right-sizing land single-branch, with chunked review for their size, and this unit is not split by landing.
   Prerequisites: `store-format-boundary` in base, `cb29dc56` (CI on member pull requests, the verification witness
   under the head-bound model), `440a242b` (likely dissolving with the pre-publication rework; verify), and `be3bf08d`
   (above). `project-manager.ARC` names the unit when the order is clearer. What the project loses: stacked delivery's
   first run on the store waits for this unit's move, after right-sizing's build.

**Inbound, proposed.** Fold: `5317dd5d`, `49d45483` (the first stack's run plan), `64e10f25` (a plan field, an
addition), `e0d8ddaa` (the bound-reopen end-to-end case on the store), `be3bf08d`, `efacf5ba` and `34b2d81e` (D8),
`ffb58c84` (this re-scope), `7e76ab20`, `3437fad3`, `9bc698b3`, `c0af2980`. Dissolves with the stack's move: `1042abaa`
(the applicability stop goes) and `24b22b95` (the Candidate response's index read goes; verify). Admitted and folded:
`b082df4c`, `fc876e9d`, `71f74dd2` (fork 3).

**Next:** consolidate the draft around the map, re-derive the spec from it, and run a full adversarial pass. The
hosted-read and stop parts of the head-bound move wait for right-sizing's spec review.

---

## Readiness

**State:** consolidated 2026-09-21; re-entered 2026-09-22 from `create-spec` finalization. That stage's third
adversarial pass found that D3's direction read — whether the final candidate is contained in the top — cannot
work on any chain the constructor builds, since a constructed member is a fresh object the top never contains. That
one decision is re-derived here (§ Decisions, 3); the same pass's other findings are folded into the sections they
bear on (the bound route's wiring, adoption's up-front checkout observation, the publication read's refusal shape,
and the candidate-checkout rename).

Re-entered a second time the same day, from the fifth pass. It found two decisions the design had not made: how
construct clears a per-member overlap on a member below the terminal, which no route did, and which member sources
construct reads after the first cut, where each natural reading broke a claimed property. Both are settled here on
a second build (§ The constructor), and so are the pass's two relocations: the anchor refusal moves to eligibility
prepare (§ Decisions, 3), and the absorption check becomes an authored-commit check.

Re-entered again the same day, from the sixth pass, which found that the refresh arms the published-side remedies named
refuse any top that merged `main`, and that construct's stops named no remedy. A field case then reversed the overlap
rule: `4ae7872f35` resolved paths the bound middle member of its stack authored, and departed from the mechanical merge
where conflict-only attribution loses the departure. Settled on a third build (§ The constructor): the first cut anchors
every member on the newest base the top absorbed; overlap re-anchors the whole unlanded chain on both routes, the bound
one advancing its target append-only; attribution carries the base's recorded resolution, departures included; the
refresh arms admit the top's append-only movement (D9); the fix response follows a moved member base (D8); and the bound
stop for a correction a later member's content blocks stays a stop, its remedy completed by `review-signal-convergence`.

Re-entered a fourth time on 2026-09-23, from the tenth pass. It found that a rewrite loop stopped partway on an
unregistered stack has no way back: the continuation reads the break the loop leaves as a pending provider refresh and
dispatches `refresh execute`, which refuses there, and the ninth pass's rule that construct read the stopped loop's
private candidates refused construct's own rebinding, so that rule is reverted. Settled on a fourth build, a scratch
model of the Git algebra run over concrete topologies (§ Member boundaries are an operand, not a derivation): the
interception applies only on the provider-refresh route, so re-entry reaches the rematerialize route's projection; a
chain the loop left mixed is constructed as the chain it was becoming, each range carried across the first break by a
three-way merge on its recorded predecessor, bounded by the base the members below the break absorbed, while the source
top advances past what the member below the break already carries; a loop starting over a mixed chain adds every member
below the break to verification; and a rebuilding re-entry asks once more. Reading the loop's candidates, completing the
loop before any rebuild, and a typed stop setting a second correction aside were rejected. The same pass's other
findings are folded where they bear: what counts as a mixed chain at a partial landing and a pending tail in the same
section, and verdict accumulation as a union rule (§ How the bound correction route reaches the constructor). The
eleventh pass found two gaps in those rules, settled here as well: the advance read a removal of content above the break
as already carried, so what a change it passes never reached below the break is now still owed, and the delta folds at
every member from the placement up, since folding at the placed member alone never reached content only a later member
holds (§ Member boundaries are an operand, not a derivation); and a loop stopped past the selected member's first
dependent failed the pending review response's currency check, which now admits a mixed chain whose break lies above
that member (§ How the bound correction route reaches the constructor). A first reading of the advance's gap, applying
what it passes to each range above the break, was replaced before the twelfth pass, having ignored placement. The
twelfth pass found the reading that replaced it lost a removal sharing a file with the fix it rode on, and put a stopped
run's uncarried part wherever the next run was placed: the record is now read hunk by hunk, and an uncarried part goes
from the break up when the member below carries part of its commit and with the delta when it carries none. Verifying
those found that on the bound route the contribution proof refuses a fold that changes a later member, so there the fold
stops as the exact-member stop does. Re-packaging the model then found that the stop's re-placement carried a fix to the
placed member into the later member whenever one commit held both, as it does wherever a partial removal rides on a fix:
such a mixed correction was then split on the top instead.

The thirteenth pass found both of the twelfth's settlements wrong in the same way: each was a rule standing in for
something only a run or a person knows. Splitting an uncarried part by whether the member below carries the rest of its
commit fails the same correction committed as two commits, and nothing recorded the placement that decides it; and the
mixed check read Git's conflict regions, which report a change beside another as one region, so it read "not mixed"
where the correction also fixed the placed member, and re-placing moved that fix. Settled with the Owner on the scratch
model (§ Member boundaries are an operand, not a derivation): every uncarried part folds at the placement, and a stopped
binding is continued with the operands construct recorded before binding rather than re-run; every conflict composing a
member stops for its resolution in that member's workspace, as a restack does, and the continue carries the chain on,
the resolution replacing re-placement and the split; above the placed member each member folds only on its own paths,
and a member above a fold that waits for absorption is first reapplied on the folded member; on the bound route a later
member's resolved reapplication is admitted as the registered route admits a resolved dependent, and a fold that would
change a later member still stops. The stops were then routed by who can resolve each (§ Readiness, Settled at the
consolidation).

The fourteenth pass found the thirteenth's continuation wrong at its root. Constructing a stopped binding again over the
mixed chain it left, the advance first passing every commit up to the recorded top, dropped a correction the stopped run
had placed above the member below the break, or on no member, and carried one on a path a later member shares into the
middle member; limited to placements at or below that member it still left a correction fixing the placed member while
removing the next member's adjacent line incomplete, since the next member's recorded resolution had carried that
removal and no reading of the passed commits sees a resolution. The stopped run had built the whole chain before binding
any of it, so the record now keeps that chain and the continue binds it. The same pass found that nothing confines a
later member's resolution on the bound route to its reapplication, since Git offers no clean reapplication to compare a
conflicted resolution against, so keeping to it is the agent's obligation, backstopped at landing; that construct's
resolution workspace could outlive publication where the registered route reads, so construct's workspaces take their
own sub-path; and that the Owner's example of consent contradicted the registered route's rerun, so it became the bound
attribution proposal's acceptance. Settled with the Owner on the scratch model (§ Readiness, Settled at the
consolidation).

The fifteenth pass found the fourteenth's record reaching past the route it serves. A plan revised under a stopped
binding started over from a chain nothing said how to read, and the member-source rule would have recomposed it; the
record's refusal of another placement left the bound route stuck when a supersession selected another member, and
verifying that found the bound route had no dispatched continue at all. On the bound route construct reads the member
records, which binding never writes, so a binding stopped there is simply constructed again, and the record is the
pre-publication route's alone, continued by an explicit `construct --continue` and, under a revised plan, replaced by
the recut from its cut list. The same pass found the mixed-chain evidence and obligations still described placements the
bound route never gives: they are re-scoped to the selected member, where a correction reaching a member carried across
the break takes the later-member stop, now modelled, and the hunk read is kept for turning such a correction from a
no-progress dead end into that stop. One of its probes then found a second correction reaching the published terminal
unstopped: removing the terminal's line from a path the base merge resolved, it cherry-picked empty onto the member
below the break, the hunk read's record, on its older base, conflicted beside the base's movement and counted it
carried, and attribution carried the removal into the terminal from the top. Attribution now reverts a correction at
every member, so it reaches a member only through the fold, which follows the chain's composition; a correction placed
on a member makes it no resolved path's author; and the hunk read's record is re-anchored on the base the members below
the break absorbed. Settled with the Owner on the scratch model (§ Readiness, Settled at the consolidation).

**Formalization readiness: `ready` (2026-09-23), re-assessed after the fourth re-entry.**

- _All settle-able design is settled._ The two reasons the second re-entry named are closed with their alternatives
  retired — a rebuilt member's commit shape is a function of five named inputs, and member boundaries are a
  caller-supplied operand rather than a derivation. The divergence test was run explicitly on the two decisions settled
  last: the guard's placement at both eligibility sites, and the single new dependency carrying the per-member
  measurement, whose inputs, result union, composed internals, and one new primitive are all named, leaving module
  placement and parameter naming as local calls. The seam carrying the boundary operand across both planning-storage
  modes was checked the same way. No decision is deferred to the spec; the one place the draft says "rather than left to
  the spec" is settling a sub-case, not passing one on. The third re-entry's decisions carry their built evidence, and
  the one remedy it leaves incomplete — the bound later-member stop's, where the selected member is unchanged — is a
  named dependency on `review-signal-convergence` rather than a deferred decision.
- _A stateable success signal exists._ Twenty criteria, each naming an observable outcome.
- _The inbound buffer is drained._ No `## Inbound Buffer — Pending Integration` section remains.

The re-derived discriminator was walked against a representative delivery sequence before it settled — initial
construct, pre-publication review fixes, a base merge into the top, publication, and each of the correction routes
— and against the two probes and the incident it must classify (§ Decisions, 3).

`spec-delivery-rebuild-continuity.md` carries D1 through D4, D6, D8, and D9. The re-entry's decision and folds land in
both artifacts together, the draft first, so the spec re-crystallizes from this document rather than running ahead of
it. D7 routes out (§ The deliverable stack).

**Resolved**

- Boundary: one work unit with an authored delivery plan. `Class: Heavy`, on the derivation axis — every piece
  composes existing substrate, so `Heavy` rather than `Novel` (§ Boundary and Class).
- Per-member verification runs **after** publication, as each published change request's own checks. Publication
  reads the work-unit Candidate attestation rather than running gates. D5 and the gate-result record go with the
  window they served (§ Where member verification runs).
- Publication's evidence read is the predicate the work-unit publication verb already computes — projected
  currentness plus convergence — reused at the delivery seam rather than designed again (§ Where member verification
  runs).
- The effective-target projection routes by the `nextAction` its own arms carry: one undecided fork reaches the
  operator with choices, one names a decision already taken, and the rest stay conservative refusals naming their own
  remedy. Five delivery read sites, three dispositions — the fifth is the read this work unit adds at delivery
  publication, which explains its refusal the way `readCandidate` does (§ Where member verification runs).
- One constructor, parameterized by the predecessor relation rather than split into two direction-specific builders
  (§ The constructor).
- Constructed members are bound into the **existing** private candidate namespace with their paired candidate
  checkouts, because the pre-publication review gate reads both across processes. No namespace is minted, and the
  garbage-collection exposure that an unreferenced chain would have carried does not arise (§ The constructor).
- The pair's checkout half is renamed from "gate" to **candidate checkout** — its path, its directory, its refusal
  reasons, and its coordinator functions. With no Tier 2 run in it, "gate" names a role it no longer has and
  collides with both the quality gates and the pre-publication review gate that reads it (§ The constructor).
- Construct is an **authoring** step: a new plan-scoped verb beside `authoring locate`, reusing the
  route-agnostic pair primitives and carrying its own authority predicate. The sequence is construct, private
  review, publish. Construct changes nothing about publish's operand or machinery; the publication read separately
  removes two of its operands (§ The constructor, § What publication reads).
- On the bound `rematerialize` correction route, the correction controller dispatches construct as its own action ahead
  of `arc delivery rematerialize`, which stays a binding verb, placing the correction on the record's selected member
  and deciding which action is owed from D3's stale-arm read, or from the per-member guard (§ How the bound correction
  route reaches the constructor).
- On that route the overlap clearing applies as before publication: disjoint movement goes to the terminal alone, and
  overlap re-anchors the unlanded chain, the first member's rewrite advancing the target append-only; a published member
  whose attributed content changed is proposed, and the acceptance — the stop's resume action, which carries the
  proposal's digest, resubmitted unchanged — is its consent. The terminal's carry proof compares lifecycle-normalized —
  a defect today, hit and hot-patched on 2026-09-09 — and takes its absorption merge as after-predecessor under a
  structural check; every member's proof admits a divergence confined to the base's recorded resolution where the
  content equals the attribution it recomputes. An entangled chain clears through the operator refresh around the
  set-aside correction, which with D9 observes the moved top and admits a restack that conflicts; and after a partial
  landing the chain base is the first unlanded member's recorded base (§ How the bound correction route reaches the
  constructor).
- D8 — the correction continuation reaches its rebuild: its landed-prefix read skips the terminal-movement refusal
  public `position` keeps, the first acknowledgement's boundary carry accepts `publication-pending`, and the fix
  response the acknowledgement records follows the selected member's moved base (§ The correction continuation).
- D9 — a conflicting restack onto a moved base is admitted under consent. On a registered stack the whole-stack refresh
  admits a resolution authored in ARC's workspace on the exact parents ARC named; on adoption, one exact resubmission of
  the existing consent input under a new scope arm admits it. Each admission discloses every path the resolution changed
  beyond the conflicts, as the selected review fix's and the native post-landing consents now do too; the reservation
  carries admitted members in a field of its own; no verification obligation is written, and review readiness at landing
  re-admits the member. The refresh arms without a selection admit a top's append-only movement, split as construct
  splits a delta, and refuse when an authored remainder rides on it while a non-terminal member is outstanding; delivery
  entry reads the top the same way (§ Conflicting restacks onto a moved base).
- Adoption observes every member's candidate pair **before binding any**, so a dirty or foreign checkout refuses with
  nothing adopted; a failure partway through binding stops and is continued rather than rolled back — before publication
  by `construct --continue`, which binds the chain construct recorded before binding, and on the bound route by
  constructing again from the member records, which binding never writes (§ Required behavior).
- A rebuilt member carries its net contribution in **one authored commit**, under the derived-presentation principle —
  the work-unit branch is the shared working history, a member request is a derived presentation of it. The first cut
  anchors every member on the newest base the top absorbed, so absorbed base content never reads as authored and only
  the terminal ever carries an **absorption merge**, when a later rebuild gives it a base; a provider restack keeps
  every member's content; construct verifies that each authored commit changes only paths its member authored (§ The
  constructor). Chosen over single-commit members on their old predecessors, a two-parent single commit, and absorption
  merges below the terminal, on built evidence rather than argument.
- **Overlap clearing:** base movement an unlanded member below the terminal authored against, or a recorded resolution
  touching that member's paths, re-anchors the whole unlanded chain on the newest base the top absorbed; movement no
  such member overlaps goes to the terminal alone. A path in the base's **recorded resolution** — the conflicts and
  departures of the top's own merges of that base — takes the member's **attributed** version, the top's with every
  later member's own commits to that path reverted and a correction's with them, since a correction reaches a member
  only through the fold, and an entangled revert stops naming the member, the path, and its route's remedy. An
  attributed version the member's source does not already carry is **proposed** rather than adopted: one stop, one
  digest-bound continuation, never asked again for content it reproduces. Movement the top has not absorbed refuses,
  naming the base merge that clears it (§ The constructor).
- A correction's content goes where a **placement** operand says — the member it belongs to — and not where the
  boundaries put it, which is always past the last cut; with no placement it goes to the terminal. A correction that
  conflicts with a later member's version at the placed member stops there for its resolution, which places it — the
  member's own version, its own version plus its part, or both sides — and the fold carries the rest to the later
  member. It reaches a member only through the fold — attribution reads every member with the correction reverted, and
  placing it on a member makes that member no resolved path's author — so the fold sees every change it makes to a later
  member. On the bound route a fold that would change a later member takes the later-member stop: split on the top where
  the selected member changed, and otherwise waiting on the Owner's direction until `review-signal-convergence` supplies
  disposition supersession (§ The constructor). Settled 2026-09-24 after the fifteenth pass, over reading the correction
  into attribution above its placement and counting it as the placed member's authorship, which carried a removal into a
  published member past that stop.
- **Member sources:** the operator's cut list at the first cut and for the authoring-side recut; afterwards the chain as
  it stands — the private candidates before publication, the Delivery State member records on the bound route — with
  each member's range running from the predecessor it was built on, never from its list neighbour, and carried across
  the break by attribution where a stopped rewrite loop left the chain mixed (§ The constructor).
- Anchor selection: at the first cut, the newest base the top absorbed, for every member; afterwards the base the chain
  was built on, retained under disjoint movement and re-anchored only by the overlap clearing. A newer base OID alone
  never triggers a recut, and newer base-only bytes are never silently imported (§ The constructor).
- Refusal direction comes from one `readAncestry` call — whether the chain's **base** is contained in the top —
  placed at eligibility prepare, so a chain on a base the top lacks refuses before any window opens, and repeated at
  the close; a completeness failure the close reaches is then the stale chain by construction. D3 is that
  prepare-side refusal, the stale arm's payload, and the pre-publication request's three type sites that drop it
  today; it lands before D4, which upgrades the stale arm to `rebuild-required` (§ Decisions, 3; § The deliverable
  stack).
- D1's destination: `strategy-integration.md` § Review Admission and Head Movement, generalizing the sentence already
  there, with the restrictive half placed at its fire site (§ Decisions, 1).
- D2's shape: six coordinated parts, not a check removal (§ What the source shows, 4; § Decisions, 2).
- The publication window: later review gates are the authority boundary, with no bounded in-call recheck
  (§ Decisions, 4).
- Framework content changes go through `packages/arc-framework/arc/**` and sync outward, never the reverse. The new
  decision record is project-internal and unmirrored, so the shipped strategy cannot reference it.
- The rebuilt member's message, authorship, and credit: the request title's identity without the stack position,
  no derived body, byte-exact author and committer from the boundary commit, and the range's `Co-authored-by:`
  trailers carried forward (§ The constructor).
- The `completeness-*` refusal carries direction, remedy, and reason, and not the path partitions — carrying those
  would reinstate the port widening the same decision removed from scope (§ Decisions, 3).
- The widened `non-current` arm carries the projection's `state` and `nextAction`, with `reason` and `detail`
  optional because only the first two are on every arm, flattened rather than re-exported (§ Which projection arms
  reach the operator, and where).
- Snapshot integrity survives the loop narrowing through a pinned protected-base check that runs **ahead of** the
  narrowed loop rather than as an entry in it: it observes the recorded **head** rather than the ref, so it cannot
  refuse on base movement, and it carries its own dispositions rather than the loop's reprepare remedy
  (§ Decisions, 5).
- The overlap guard is measured **per member**, not over any chain-wide pair: member _k_'s authored commit set
  against the movement _k_ has not absorbed. Members land bottom-up and independently, so a chain-wide operand
  cannot express the question the refusal asks, and its attribution would name a member it cannot establish. The
  guard moves out of the relation into the per-member walk prepare and close already run
  (§ What the source shows, 4).

**What this consolidation dropped**

The superseded leans in the member-shape thread — an initial lean on squash-recut, a revision to true replay on an
industry-idiom reading, and the correction of that reading — are gone; § The constructor carries the settled decision
and the grounds that survived. The retired D5 design (its configuration read, its environment predicate, its cost
measurements) and the retired `delivery/gate-results` namespace design (its four eliminated homes, its extraction
constraints, its row addressing, its run-attribute field group) are gone with the deliverables they served;
§ Where member verification runs states why they went. The eight-question re-entry agenda is gone, its answers folded
into the sections they bear on. No settled decision was dropped.

**Settled at the consolidation**

- An operator-resolved restack of a published member is this work unit's, as D9. Settled 2026-09-22 over routing it to a
  work unit of its own: that lean rested on a frequency read that was wrong, the case wedges a published stack in either
  shape, and the admission reuses a consent protocol that already exists (§ Conflicting restacks onto a moved base).
- A resolution's edits beyond its conflicts are disclosed and bound by the consent rather than refused, on every consent
  arm, the native post-landing one included. Settled 2026-09-22 over refusing them, which would send every semantic
  conflict through a separate member correction (§ Conflicting restacks onto a moved base, decisions 2 and 6).
- The public `position` probe "resumes the bound chain at a terminal top that advanced by an append-only commit" stays
  pinned with `delivery-correction-convergence`'s record-only scope. D8 fixes the continuation through an internal
  landed-prefix read and leaves public `position`'s refusal as it stands; what the public verb should say after a
  record-only advance is ceremony, not reachability. Settled 2026-09-22 over the alternative of changing the public
  verb here, which would flip the ordinary assertion that pins the refusal as the review-fix planning entry. The
  capture that moved that work unit's items here said the probe moved with them, and is amended to match.
- D7 routes out of this work unit. Its justification was that the construct/publish split is what D4 needs
  regardless, and D4's route reaches a different module entirely (§ The deliverable stack). What remained was
  de-duplicating two provider-refresh call sites, on a path § Scope boundary already disclaims.
- Overlap re-anchors the whole unlanded chain, on both routes. Settled 2026-09-22 over absorbing at the lowest
  overlapped member, which `4ae7872f35` would have left showing `main`'s movement in its bound middle request, and over
  refusing on the bound route and naming the operator refresh, which would have refused that ordinary correction. The
  cost — every unlanded request force-updated on overlap — is stated where the rule is (§ The constructor).
- The first cut anchors every member on the newest base the top absorbed. Settled 2026-09-22: nothing is published then,
  so re-anchoring costs nothing, and only the terminal is left to carry an absorption merge.
- The bound later-member stop stays a typed stop, its remedy where the selected member is unchanged completed by
  `review-signal-convergence`'s disposition supersession. Settled 2026-09-22 over forward-slicing that supersession
  here, and over building placement across members, which needs a Delivery State carrier and a fix response answering
  one request with another's head. Where the selected member changed, the stop names a split on the top and waits on
  nothing. Settled 2026-09-23 after the thirteenth pass, over taking the top's version at a conflicted bound terminal,
  which admits a removal of the terminal's content past the stop: the finding tells that conflict's two answers apart,
  and the agent holds it where the CLI does not.
- The refresh arms without a selection admit the top's append-only movement. Settled 2026-09-22, superseding
  `delivery-native-stack-composition`'s "remain exact" for those arms; without it the entangled chain's remedy and every
  published-side refresh are unreachable once the top merges `main`.
- A delta's split point is read by attribution, so a base merge need not sit directly on the source top, and a
  correction sharing a hunk with the resolution is an entangled correction, set aside and re-applied on the top. Settled
  2026-09-22 after the seventh adversarial pass, over the earlier split, which stopped any fix committed before a merge
  whose absorption conflicted, and over the refresh arms reading resolved paths as disclosed, which would let a
  correction confined to them reach the terminal binding unplaced (§ The constructor).
- A chain a stopped rewrite loop left mixed is constructed as the chain it was becoming: construct carries each range
  across the break by attribution, the source top advancing past what the member below the break already carries while
  what it passes that the member never held — read against that member's record re-anchored on the base it now sits on —
  stays in the delta, folded at the placement, which on that chain is the selected member, so it takes the later-member
  stop at the member above the break that holds it, and a stopped loop re-enters through the rematerialize route rather
  than the provider refresh. Settled 2026-09-23 after the tenth adversarial pass, over reading the loop's candidates,
  completing the loop before any rebuild, and setting a second correction aside, and after the eleventh over testing
  each passed commit whole against the member's earlier record, over applying what it passes to each range above the
  break, and over rebuilding the chain from before the stopped run, after the twelfth over reading that record path by
  path, over folding every uncarried part at the break, and over folding it at whatever placement a re-run is given,
  which the continuation now rules out, and after the thirteenth over splitting an uncarried part by whether the member
  below carries the rest of its commit, which fails the same correction committed in two, and over carrying the
  continuation in the typed result alone; since the fourteenth a stopped binding's mixed chain is not constructed over,
  and since the fifteenth this chain is read only on the bound route, placed on the selected member, its record
  re-anchored, over reading it on its older base, which read a change beside the base's movement as carried (§ Member
  boundaries are an operand, not a derivation).
- **Stops route by who can resolve them.** ARC sits between an agent, its Owner, and the repository; the tools this
  design takes idiom from send every stop to a person. The design follows their mechanics — when to stop, what to
  record, how a continue resumes — and routes each stop to the lowest layer that can resolve it safely: the CLI takes
  what recorded state determines, with no stop; the agent takes what one reasonable answer it can check against the
  repository settles, from a typed stop that hands it the facts and the continuation; the Owner takes only what changes
  something a person approved or owns, or has more than one defensible outcome with product consequences — accepting the
  bound route's attribution proposal, and a published member whose approval does not carry, at landing. The design's
  operator is whoever runs ARC, agent or Owner, and the registered route's consents are the resolver's continuation, the
  Owner's floor there being landing. It extends ADR-016's graduated autonomy with fixed human endpoints from session
  operations to delivery's stops, and takes no control from an Owner who wants more. Settled 2026-09-23 with the Owner
  after the thirteenth adversarial pass, whose findings read as layer errors: a CLI inferring what it should have
  carried, and a CLI deciding what belonged to the agent. The resolver of each stop is tabled with the conflict stops
  (§ Member boundaries are an operand, not a derivation).
- Every conflict composing a member stops for its resolution, as a restack does. Construct prepares the member's
  resolution workspace under its own sub-path of the plan's resolution path family, the agent resolves there, and the
  continue imports the resolution, records it there against the composition's three input trees, and carries the chain
  on, taking it again only for the identical composition; the terminal before publication takes the corrected top's
  version. Above the placed member each member folds only on its own paths, the fold following the chain's composition
  without it, each member above the placed one first reapplied on the folded member below. On the bound route a later
  member's resolution is admitted as the registered route admits a resolved dependent, disclosed, and verified, its
  prior approval not carrying at landing; keeping it to the reapplication alone is the agent's obligation, which no
  check can confirm. Settled 2026-09-23 after the thirteenth pass, over reading a correction's mixedness from Git's
  conflict regions, which report a change beside another as one region, over re-placing a correction or splitting it
  before publication, which the resolution subsumes, and over taking the member's version at every conflict; and after
  the fourteenth over a workspace path shared with the registered route, which an abandoned stop leaves where that route
  reads, and over confining a later member's resolution by a check, which Git gives no clean reapplication to compare
  against (§ Member boundaries are an operand, not a derivation).
- Before publication a stopped binding is continued, not re-run: before binding, construct records the binding — one ref
  in the plan's candidate namespace, at a record commit whose parent is the constructed chain's terminal, carrying the
  placement and the plan's digest, written only by compare-and-swap through primitives of its own — and `construct
  --continue` binds that chain's remaining members, composing nothing; any other run refuses naming it, a revised plan's
  recut from its cut list replaces the record, a correction committed after the stop is the next construct's, and the
  last bind deletes the record. There is no abort, and the reaper reaps an abandoned record with the resolutions. On the
  bound route construct reads the member records, which binding never writes, so a binding stopped there is constructed
  again, dispatched on the member walk's `wrong-predecessor`, and nothing is recorded. Settled 2026-09-23 after the
  thirteenth pass, over carrying the continuation in the typed result alone, which leaves a run given other operands to
  place an uncarried part silently, and after the fourteenth over constructing the stopped binding again from the mixed
  chain with its recorded operands, which dropped a correction placed above the member below the break and left one
  fixing the placed member while removing the next member's adjacent line incomplete, and after the fifteenth over
  recording the binding on the bound route too, whose refusal left a supersession no route, over continuing on any run,
  which departs from git's refuse-and-name idiom for no gain, and over starting a revised plan from the chain as it
  stands, which recomposes the mixed chain (§ Required behavior).

**Next**

Return to `create-spec` with the fifteenth pass's folds landed in the spec, run a narrow sixteenth pass over them, then
the post-settle coherence re-read, and surface the spec for Gate 1.

---

## Problem / Motivation

Initial and correction-time private-chain recuts remain manual or unproven. When the protected base moves under a
bound plan, the chain has to be rebuilt, and everything already justified against the old chain — verification
evidence, Candidate evidence, applicability — has to be re-established or carried. The captured incidents show both
halves failing independently, and the second consuming the first.

Once the stack is published, a base that moves with a change overlapping an unlanded member leaves that member unable to
land until it is restacked, and a restack that needs a hand resolution has no typed route in either stack shape —
`evidence-applicability` crossed it by hand (§ Conflicting restacks onto a moved base).

The capture quoted below predates the decision to move per-member verification after publication
(§ Where member verification runs), so it speaks of member gates the design no longer runs. Its target shape
survives the move: what must not repeat is a ceremony whose covered inputs are unchanged.

The evidence-applicability capture states the target shape directly: disjoint protected-base movement should
re-observe eligibility **without repeating member gates whose covered inputs remain unchanged**, while changed gate
definitions or other actual covered inputs continue to prevent unsupported reuse.

## Boundary and Class

**Boundary outcome: `stays one WU + delivery-plan candidate`.** The concern stays cohesive — every deliverable
below is the same mechanism (a private chain moving under a plan) observed at a different lifecycle position — and
its deliverables are each independently landable on `main`, which is the delivery-plan test rather than the
decomposition test. Evidence basis: the consolidation's own two grounds (prepublication evidence applicability
consumes verified rebuild endpoints, and its implementation must coordinate with authoring), plus the source read
in § What the source shows, which establishes that D1, D2, and D3 land without the constructor. Sticky planning
judgment; re-raise only on a material new-evidence delta.

**Boundary widened past the successor's original scope, deliberately.** The completed `evidence-applicability`
planning close cut this successor to the overlapping and interrupted-authoring cases: that work unit says _when_ a
rebuild is owed (the predecessor-relation predicate), and the successor says _how_. The consolidation widened it to
disjoint movement and initial authoring as well, on the grounds recorded above. That widening supersedes the
narrower successor boundary rather than diverging from it.

**`Class: Heavy`**, confirmed rather than ratcheted. The derivation trigger fires — a real design must be authored
across three lifecycle positions before a competent engineer can start. The invent-versus-compose scan lands on
**compose**: every piece composes existing primitives (the locator, materialization, lifecycle normalization, the
private candidate pair, leases, eligibility, the applicability reducer), and nothing requires a concept the problem
domain lacks. So `Heavy`, not `Novel`. The capture's provisional `Heavy` signal — "planning may reduce the class
only if the existing records and reducer make the work a mechanical extension with no new authority design" — is
not met: the constructor is new authority design.

Planning depth for this stage: **`high`**.

## What the source shows

Read against `eligibility.ts`, `review-fix-candidate-gate.ts`, the delivery materialization and chain modules, and
the `delivery authoring` verb surface. Six findings the captures did not have, and that move the design.

**1. Two of the three primitives the authoring capture asks for already exist.**
`createDeliveryReviewFixCandidatePair` in `review-fix-candidate-gate.ts` performs the ARC-private `update-ref` and
the detached `git worktree add` for the gate. It takes `{head, tree}` as input and is reachable only from the bound
`authoring-rematerialize` path. Object construction already exists in the same library too: `chain-absorption.ts`
runs `merge-tree --write-tree` for a real three-way merge, then `commit-tree` on the merged tree and a leased
`update-ref`; `chain-adoption.ts` runs `commit-tree` plus a compare-and-swap `update-ref`. That is the shape a recut
member needs. So the missing piece is narrower still than "own commit and tree construction, refs, and gate
placement": it is **coordinate production**, plus a route from the unbound initial-authoring path to primitives that
already exist — and the constructor composes those primitives rather than writing object construction from scratch.

**2. The eligibility-close refusal needs no constructor.** `source-moved` is the last check in
`closeDeliveryEligibility` — a flat loop over `[protectedBase, top, ...members]` comparing head and tree. Every
check above it has already passed: predecessor relation, chain base, lifecycle paths, normalized completeness, plan
revision, member bindings. The loop conflates two purposes. `top` and `members` must not move, because the
snapshot's per-member coordinates are what the close validated the chain against. `protectedBase` moving
invalidates nothing, because every consumer of it already matched against the snapshot's recorded value.

The genuinely unsafe case is caught upstream and carries a named remedy: a `diverged` relation with non-empty
`overlap.substantivePaths` refuses `wrong-predecessor` with `remedy: delivery-authoring-rebuild-required`.

One subtlety makes this a fix rather than a deletion. `predecessorRelation` is recomputed at close, but against
`observedTip: snapshot.protectedBase.head` — the snapshot's recorded base, not the live one. The close therefore
proves the chain against a stale tip and then rejects because the live ref moved. The correction is to re-observe
the relation against the **live** tip and let the existing overlap guard decide, not to drop the final check.

**3. The direction-blind refusal is one return statement, and the direction is already in scope.** The
`completeness-*` refusal returns `{ status, reason }` and nothing else, while the richer sibling refusals in the same
function — `ambiguous-predecessor-base`, `unrelated-predecessor`, and the three `wrong-predecessor` arms — carry
`deliverableId` and `detail`, and often `relation` and `remedy`. The remaining two named refusals are partial:
`head-already-bound` carries only `deliverableId`, and `source-moved` carries `source` and `nextAction`. About half
return bare, so the asymmetry that matters is between refusals that could name a direction and one that holds the
operands to do it and does not. `snapshot.top`, `finalCandidate`, and
both base trees are all in scope at that line. This is why the authoring and rematerialization cells produce
byte-identical typed results for opposite conditions with opposite remedies.

**4. Inside the mechanical close, the final ref loop is the only live read of the protected base — which makes
narrowing it a six-part change, not a deletion.** Every read of `snapshot.protectedBase` inside
`closeMechanicalDeliveryEligibility` takes the **recorded** value; the final ref loop is the only live read:

- The `predecessorRelation` recomputation passes `observedTip: snapshot.protectedBase.head` — a recorded value,
  which is why the recomputation is deterministic (below).
- `compareNormalizedCompleteness` receives `snapshot.protectedBase` and uses only its `tree`, forwarded as
  `protectedBaseTree` to the normalized-tree comparison.
- The `currentChainBase` resolution uses `snapshot.protectedBase` as a value shortcut when the chain-base head
  equals it.
- The `source-moved` refusal payload carries `protectedBaseRef: snapshot.protectedBase.ref`, which is inert — it
  is narration on a refusal the narrowing removes.

So nothing inside the mechanical close depends on the live base being unchanged, which is the answer the narrowing
needs. (`suffix-rematerialization.ts` also compares `{ ref: snapshot.protectedBase.ref, ...snapshot.chainBase }`
value-against-value, but it is reached from the handler rather than from inside this function, so it is not one of
these consumers.)

**The enclosing verb is a different matter.** `closeDeliveryEligibilityForPublication` runs two live protected-base
reads _above_ the mechanical close: it resolves the lifecycle path set from `refs/heads/<base>` and refuses
`lifecycle-paths-moved` on drift, and it revalidates each member's lifecycle contribution, where
`deriveDeliveryMemberLifecycleRevalidation` passes `snapshot.protectedBase.ref` — a ref _name_, resolved live at
`ls-tree` time — while passing the chain base beside it as a recorded OID.

That asymmetry is the finding: the derivation already knows how to pin, pins one operand and not the other, and
leaves `snapshot.protectedBase.head` unused in the same snapshot. The exposure is narrow. On genuinely disjoint
movement the entries at this work unit's lifecycle paths do not change, so the comparison matches and nothing
refuses; it reaches only movement at this work unit's _own_ lifecycle paths — which includes the Candidate record
`review-fix-record-effects.ts` writes, so the reachable case sits inside this work unit's territory rather than off
to one side. It refuses identically today, so D2 neither narrows it away nor regresses it. Pinning it is a one-token
change, and it rides the D1+D2 member: that member already edits the enclosing function, removing the gate-result
operand beside this derivation, and no other deliverable touches it. Verification must widen the fixture
regardless: the pinned probes stub `resolveLifecyclePaths` to a constant that is the single regenerable path, so
neither live read is observable today.

But two further facts make the naive narrowing wrong:

**The close cannot currently see base movement at all.** `predecessorRelation` is recomputed at close from
`memberHead: firstMember.head` and `observedTip: snapshot.protectedBase.head` — both snapshot values over
immutable commits — so the recomputation is deterministic and can never differ from the stored relation. Its
purpose is snapshot integrity (catching a snapshot whose relation was fabricated), not fresh observation. Remove
the final loop's `protectedBase` entry and the close stops observing the live base entirely, so genuinely
_overlapping_ movement would pass unseen.

**And switching `observedTip` to the live tip trades one refusal for another.** `samePredecessorRelation` compares
`observedTip` before anything else, so any base movement — disjoint included — fails it and refuses
`wrong-predecessor` with "The reobserved predecessor relation does not match the prepared snapshot." The relation
_kind_ moves legitimately too: a member cut from the old base reads `advanced` against it and `diverged` against
the advanced one.

**What survives as the invariant is `chainBase`, not the base tip.** At prepare, `chainBase` is recorded by value
— for an `unchanged` or `advanced` relation it is copied from the protected base's coordinates, otherwise it is a
separately observed ref — so it stays pinned even as `refs/heads/main` moves past it. That pin is what actually
protects the members: it is what they were cut from.

**And the guard that survives is scoped to the first member alone.** The close computes its relation from
`firstMember = snapshot.members[0]`, and `predecessorRelation` passes that head straight into
`readOverlap(memberHead, observedTip)`, which intersects the paths changed between the merge base and _that member_
with the paths the base changed. Prepare requires every later member to be a descendant of its predecessor, so
members 2..n contribute nothing to the left-hand set. Base movement that overlaps a later member but not the first
therefore yields an empty intersection and passes the guard.

**No chain-wide pair can express what the guard measures.** `predecessorRelation` makes one
`readOverlap(memberHead, observedTip)` call and takes `chainBase` from that same call's merge base, so handing it
`finalCandidate` as the left operand moves the chain base with it. Whenever a base merge sits inside members 2..n
but not member 1 — structural rather than incidental, because the rebase rule requires merging the base in rather
than rebasing onto it — `merge-base(finalCandidate, tip)` is that merge rather than the base the chain was cut
from, and the close's own `snapshot.chainBase.head` equality then refuses exactly the disjoint movement D2 exists
to admit.

Widening only the left **diff** revision fails by the other route. The changed-path read is a two-endpoint tree
diff, so a left set read from the chain base to the final candidate contains every path the base itself touched
between that chain base and any base merge the chain absorbed. Those paths are in the right-hand set by
construction, the intersection is non-empty on content the work unit never authored, and the close refuses
`wrong-predecessor` with a rebuild remedy before the chain-base check runs at all.

**And a chain-wide pair cannot answer the question the refusal asks.** Members land bottom-up, and materialization
gives member 1 the protected base's **ref** as its request base, resolved live — so member 1 merges first and
alone, against a tip that may have moved. The refusal's own detail says the movement "overlaps this delivery
member", and a whole-chain measurement cannot mean that: absorption by a _later_ member never reaches an _earlier_
member's merge boundary, so `(finalCandidate, tip)` would pass a chain whose member 1 must still reconcile content
it does not contain. `(firstMember, tip)` misses later members, `(finalCandidate, tip)` misses earlier ones, and
their union still misses a middle member that absorbed one base step, authored a path, and collides with a later
step only the terminal absorbed. The subject is per member, so the measurement is too.

**Measure each member against the movement that member has not absorbed.** For member _k_, intersect the paths _k_
authored with `diff(merge-base(m_k, tip)..tip)`, and refuse naming _k_. That right-hand merge base is per member
and moves forward as members absorb the base, so a later member measures against less movement than an earlier
one — which is precisely the mechanism a chain-wide pair destroys: member 1 still measures against the step member
2 absorbed, because member 1 does not contain that absorption.

The three topologies that defeated the rejected shapes were built and measured rather than argued. A base merge
inside a member's own range puts base content in that member's tree diff and none in its commit set. An earlier
member that authored a contested path is refused by its own measurement while a chain-wide right set never
contains that path at all. A middle member that authored a path a later base step moved is refused and named,
where a chain-wide operand refuses on the same path but attributes it to the first member. A terminal that only
absorbed authors nothing and passes.

**Authored means a commit set, not a tree diff.** This is the operand both rejected shapes got wrong, in different
places. `diff(predecessor_k..m_k)` is itself a two-endpoint tree diff, so a base merge inside member _k_'s own
range puts base content into _k_'s left set and rebuilds the same false refusal one member down. Member _k_'s
authored paths are the paths touched by the commits in `m_k ^predecessor_k ^tip` — the commits the base does not
already contain — which excludes base content wherever the merge sits. Both halves of that read have precedent
and neither is the read itself: `branch-containment` takes an ahead-set with `rev-list`, but reads commits rather
than paths, and per-commit `diff-tree --name-only` has ten call sites. This composes those two shapes into one new
read rather than reusing an existing one — a small new primitive, named as such.

One sub-case is settled here rather than left to the spec: a merge commit's authored content is its conflict
resolution, which exists only in the merge, so the read takes the **combined** diff — the paths differing from
every parent. Measured rather than reasoned: on a constructed merge whose resolution is a member's only touch of a
contested path, the combined diff reports that path while both the default walk and `--no-merges` report nothing.
A no-merges walk would therefore pass a member that authored the very reconciliation the guard exists to weigh,
and combined diff has no call site in this repository today, so it is new surface rather than a reused flag.

**The guard leaves the relation, and the measurement needs a port of its own.** The relation stops reading an
overlap: it derives its variant from ancestry and `chainBase` from a merge base, and `overlap` leaves the relation
type once `samePredecessorRelation` compares `chainBase` alone. Its dependency pair is exactly `readAncestry` and
`readOverlap`, so the merge base still needs a supplier — but `readOverlap` is the wrong one to keep. It resolves
a merge base and then computes and classifies two tree diffs the re-scoped relation would discard, and the routing
that argues for keeping it is already factored out: `resolveSoleMergeBase` is exported, returns exactly the
`resolved`, `ambiguous`, `unrelated`, and `unavailable` arms both callers dispose, and has three callers outside
its module today. The relation therefore takes `readMergeBase` over that resolver, and its dependency pair becomes
`readAncestry` and `readMergeBase`. The pin stays the _k_=1 per-member merge base, which is the chain base.

The measurement cannot reuse `readOverlap` either, for a stronger reason than waste: it cannot supply the
operands. Its successful result exposes only `mergeBase` and the classified intersection, never the base-side path
set on its own, and its left set is the two-endpoint tree diff this section rejects. So for every member past the
first the guard would have no supplier for its merge base, its base-side paths, or its path-treatment context.
D2 adds **one** eligibility dependency rather than a scatter of thin ones: it takes the member, its predecessor,
the live tip, and the work-unit id, and returns `readOverlap`'s own result union so the non-resolved arms keep
their existing dispositions. Inside, it composes pieces that already exist — `resolveSoleMergeBase`, a base-side
changed-path read from that merge base, and `classifyPathTreatment` under `workUnitPathTreatmentContext` — around
the one new primitive named above. One method is one test-double obligation per implementer, against two
production implementers and six test and helper files, and it keeps the intersection and its classification
testable against Git rather than assembled in `eligibility.ts`. Net dependency count across both types is **+1**.

**At both sites the guard takes the place today's first-member guard holds.** It stays inside the function that
computes the relation, so it consumes that function's own live base read and no tip is threaded across a call
boundary. At the close that position is the current `diverged` plus substantive-paths check, widened from one
member to a loop over the snapshot's members and left **above** the relation comparison and the chain-base check.
Position is load-bearing there, and the source records why: admissibility is decided before those comparisons
because a snapshot carrying content it may not proceed over reobserves identically and compares equal, so
consistency with it establishes nothing. Placing the loop lower — beside the member-binding walk that runs after
completeness — would invert that ordering for no gain.

One difference between the sites survives, and it is structural rather than a policy choice. Prepare derives each
predecessor as it goes, the chain base for the first member and the previous member afterwards, so its guard
cannot precede the loop that builds them; it rides that loop, after the empty-candidate check, which also means a
candidate that is not a member is never measured. The close receives every member whole in the snapshot, so it
needs a loop in place rather than a loop to ride. Both remain one guard in one position, not a guard split across
two.

Each site binds its own tip, and binds it once: prepare measures against the base it observes when the window
opens, the close against the base part 1 has it re-observe when the window closes. That is part 1 working rather
than a divergence — movement between the two is exactly what the close exists to catch — and it is why no rule is
owed for two live base reads disagreeing inside one close, because there is only ever one. Because both sites run
the same measurement, a base already overlapping a member when the window opens refuses at **prepare** rather
than surviving to the close. The guard also lands below the mechanical close's single entry point, so the
non-publication close carries it by construction rather than by its callers happening to run prepare first.

**The intersection partitions the way the existing overlap does.** The analyzer classifies every shared path into
reviewable, evidence-neutral, and regenerable, and the refusal reads only the reviewable set; the per-member
intersection classifies identically. Without that step a base regenerating a lifecycle document would collide with
every member that touched it. The walk also runs on every variant rather than only `diverged`: a member the tip
already contains has an empty commit set by construction, since `^tip` excludes it, so the rewound case is a
no-op rather than a special case. The cost per member is one merge base, one base-side tree diff, and one
commit-set walk whose own cost scales with the commits in the member rather than with a pair of endpoints — the
two live members measured here carry 25 and 22 commits. That is real and stated rather than absorbed: it buys
attribution the chain-wide operand cannot produce at any price.

Two consequences stated here rather than left for the spec to discover. The ambiguity count goes from one to _n_,
since each `merge-base(m_k, tip)` can be criss-cross; all of them take the existing `ambiguous-predecessor-base`
refusal and its `git merge` remedy, with `detail` naming the member. And a single-member chain keeps today's
_base_ but not today's _measurement_: `predecessor_1` is the chain base and `merge-base(m_1, tip)` is the merge
base today's call already resolves, so the right operand is untouched — but the left operand changes at _k_=1
exactly as it does everywhere else, from a two-endpoint tree diff to the member's authored commit set. The two
diverge precisely when a base merge sits inside the single member's own range, which is the case the fix exists
for rather than an exception to it. The narrow chain is therefore a case the verification set must carry, not one
it may skip as unchanged.

Per-member measurement also settles what any widened chain-wide operand could not. Both readers report the **first**
member's `deliverableId` beside paths drawn from the overlap, under a detail string claiming the movement overlaps
"this delivery member". Once the operand spans the chain those paths may belong to a member the refusal does not
name — a refusal misidentifying its own subject, inside the work unit whose own criterion is that a refusal names
which side moved. Measuring per member makes the attribution fall out of the measurement instead of costing a
separate derivation.

The fix is six coordinated parts, and deliberately not the same six an earlier shape listed: the prepare-side
change now sits **inside** part 2 rather than standing as a part of its own, and part 3 is new. Re-observe the
relation against a **live** protected-base read; move the substantive-overlap guard out of the relation into the
per-member walk at **both** prepare and close, measuring each member's authored commit set against the movement it
has not absorbed, through one new eligibility dependency that owns the whole measurement; reduce the relation to
variant plus `chainBase`, dropping its overlap read for a merge-base supplier over the exported resolver; re-scope
`samePredecessorRelation` to compare `chainBase` and drop `observedTip` and kind equality; retain the protected
base through a pinned check ahead of the final loop, observing the recorded **head** rather than its ref
(§ Decisions, 5); and only then narrow that loop to `[top, ...members]`. The snapshot's `predecessorRelation`
field becomes provenance rather than a close-time equality target.

Residual to carry into the spec: dropping `observedTip` and kind equality weakens the snapshot-integrity check that
comparison currently performs, and what survives of it is thinner than its five compared fields suggest.
The close already refuses independently when `snapshot.chainBase.head` disagrees with the freshly reobserved
relation's chain base, and prepare already binds those two together, so a `chainBase`-only comparison adds one
intra-snapshot consistency check rather than a second binding. The fresh overlap guard plus that independent
chain-base refusal are the real replacement; verification must show they cover the fabricated-snapshot case the old
comparison caught, and the spec must not re-derive a duplicate comparison from the six-part list.

**5. Delivery constructs no member commits today, and every object-construction site builds the top.**
`deriveDeliveryMaterialization` copies each member's head and tree straight out of the eligibility snapshot and sets
`coordinates.base` to the predecessor's head; materialization points a ref at that existing commit and publication
pushes it. Members are observed cuts of the work-unit branch's own history. The three sites that do construct objects
— one in `chain-adoption.ts` and two in `chain-absorption.ts` — all emit `commit-tree <tree> -p <top> -p
<highestMember>` under a fixed message, and all three move the top ref. Two consequences follow. D4's claim of "no
new object-construction path" is false, because the primitives it names to compose build tops rather than members.
And no absorption half can serve a member unparameterized: a rebuilt member needs its own parent and its own
message, so a success criterion pinning both to the absorption shape pins the wrong thing.

What does already exist is the tree computation a recut needs. `proveGitDeliveryContribution` calls
`readMergeTreeComposition` with the old predecessor as merge base, the new predecessor as one side, and the member
head as the other, and accepts `mechanical-reapply` when that reapplied tree equals the member's tree. Today it runs
only to verify what an external provider's rebase produced. **ARC's contribution contract is therefore tree-level
rather than commit-level** — the proof never inspects commit count or ancestry shape — which is what makes a
one-commit-per-member constructor satisfy it exactly as a provider's multi-commit rebase does.

**6. There is no private pre-publication member namespace, and the two that exist are not general staging.**
`refs/heads/delivery/*` is the _published_ namespace: `publishDeliveryMemberRef` creates the local branch and pushes
the matching remote ref as one act, and `rewriteDeliveryMemberRef` advances remote then local under one retained
operation. No path writes a delivery member ref locally without touching the remote, so writing there _is_
publishing. Before publication a plan owns no member heads at all.

The complete inventory of `refs/arc/delivery*` is two namespaces under structurally different contracts. The
plan-derived `delivery-candidates` set is gate-paired: `residue-reaping.ts` refuses `candidate-gate-mismatch` unless
both halves are observed at the same head, `closeout.ts` turns that into a blocking `reap-` failure before record
retirement, and the correction routing and the pair coordinator refuse `authoring-candidate-pair-split` and
`candidate-pair-split` on a half-present pair. Nothing deletes the private candidates earlier —
`deleteDeliveryCandidateRef` has one caller, the reaper — so an unpaired state persists to closeout.
`delivery-refresh-candidates` is ref-only and carries no gate, but the refresh host enumerates the whole namespace by
`planId` and deletes every ref it finds without discriminating by member, so anything parked there is reaped by the
next provider refresh.

This falsifies a premise the spec states as fact. Its opening characterization reads "Before publication the stack
lives on ARC-private refs." It does not, and that sentence is what makes a private candidate chain sound like
existing substrate this design can lean on. Correcting it is owed, because it changes what reconstruction is allowed
to assume it has.

One measurement bounds the pair's cost, since restoring it was a live option. Nothing in the delivery library, its
handler, or the refresh host runs `npm ci` or `npm install`: ARC never provisions a gate, and the dependency tree in
a live gate is deposited by the Tier 2 run inside it. Measured on one live three-member plan in this repository, the
gates total 671M; one is 235M, of which 148M is the installed dependency tree, leaving **83M of checked-out working
tree per member** held from construct until reap.

**And the raw exec port is byte-oriented, which the member constructor requires.** `RawGitExec`
takes `(args, { cwd, input: Uint8Array, objectAccess })` — no environment, so a commit written through `commit-tree`
takes the operator's configured identity and a rebuild silently reattributes every author in a member's range. The
same port carries `input` as bytes, which is exactly what writing a commit object through `hash-object -t commit -w
--stdin` needs to preserve author and committer byte-exactly. The string-oriented `GitExecInput` would risk encoding
normalization on that path, so the library's byte orientation is the correct port for this work, and the handler
already constructs a cwd-scoped `createRawGitExec` per call site. The absorption primitive does not bind its exec
either, contrary to the reading that made sharing it look blocked: it takes one as an ordinary input.

## Where member verification runs

**Two mechanisms failed against source, and their common cause was the window itself.** A gate-identity digest had
no resolution source: the Tier 2 command set is a fenced prose block in `QUICK-REFERENCE.md` reached through an
explicit passthrough method carrying an adopter override, no CLI code resolves either surface, and the delivery
workflow has the _agent_ run the commands — so a recorder running in the gate cannot attest what executed. The
project's own gate-selection rule then narrows Tier 2 by changed paths, so two members of one plan may legitimately
run different subsets and "the resolved command set" names no single value even at one instant. Separately, the
environment predicate meant to attribute a gate result refused every correct gate: gate checkouts sit under the
repository's common directory, itself nested inside the primary worktree's registered path, so "resolved under a
registered worktree other than the gate's own" matches the primary for a correctly in-gate resolution — the accept
case inverted structurally.

The second is a narrow correction. The first is not: the mechanism was asking for machine-resolvable,
machine-executed gates — a capability that does not exist and that this work unit had no mandate to build. That is a
direction problem rather than a shape problem, which is what reopened the question of whether per-member
verification belongs before publication at all.

### What the external research established

Sourced synthesis:

- **No mature stacked-PR tool verifies locally before publication.** ghstack, spr, Graphite, GitHub's native
  stacks, Sapling, and Jujutsu all verify through per-change CI after push. None carries a local pre-publication
  gate.
- **Graphite skips CI on mid-stack changes by default policy**, forcing it back on only at merge-queue time. Even
  per-member verification _server-side, after publication_ is treated as more than teams want by default. A
  per-member full suite run _locally, before_ publication is strictly more expensive than the thing the market
  leader turns off.
- **The mainstream position is explicit.** Google's presubmit is deliberately not full-suite — "too expensive" in
  their own words — and even presubmit runs only affected tests, remotely, with broader coverage post-submit.
  Fowler's staged pipeline is the canonical shape: a fast commit build, slower stages behind it.
- **Merge queues verify speculative combined states server-side** (GitHub merge queue, Zuul, Prow's Tide, bors).
  Tide _aborts_ stale speculative batches when the base moves rather than reusing any earlier result.
- **The closest precedent is Arcanist**, which can run lint and unit tests before a revision is created — but it is
  opt-in, commonly scoped to affected files, and advisory, with server-side CI authoritative at land time.
- **A deliberate search for a category that legitimately gates before publication came back negative.** The nearest
  analogues, Chromium's commit queue and remote-execution-backed presubmits, achieve thorough pre-land verification
  by making it _remote and cached_, never local.

Two findings bear on the evidence record specifically, independent of where gates run:

- **Locally-produced results are the case the closest analogue refuses to trust.** A remote build cache's action
  cache is input-addressed rather than content-verifiable, and the documented mitigation is to make it read-only,
  populated only by a trusted remote execution service, precisely because locally-produced entries cannot be
  verified. That is a direct precedent against recording local gate results as durable reusable evidence.
- **Test evidence is held to a stricter carry-forward bar than review evidence.** Gerrit carries a `Verified` label
  forward only when the parent tree, code delta, and commit message are unchanged, while it carries human review
  approval across a trivial rebase. Its designers made _test_ results harder to carry than _review_ results. A
  coordinate-based re-check sits on the looser side of that split, where practice puts the tighter test.

### The decision

**Per-member verification moves after publication.** The prepublication window stops running a full Tier 2 pass in
a provisioned checkout per member, and per-member verification becomes the published change request's own checks.
D5 and D6's evidence half exists only to carry locally-produced gate results across a window this decision removes,
so it goes with it.

**The policy change rides this work unit.** It is not routed to a successor. `RELEASE-GATES` sequences
`review-signal-convergence` — the highest-leverage ship on the board — behind this work unit precisely because RSC's
own landing is a delivery cut. The next delivery therefore rides whatever gate model this work unit ships, so
shipping the known-wrong model and deferring the correction would propagate it into the very work this unit exists
to unblock. The work unit gets smaller in mechanism and gains a doctrine change.

**An ADR is authored here.** `ADR-034` owns delivery landing timing. Its decision batches merge acts and says
member review and checks "settle incrementally" — a contrast with batching that never locates checks relative to
publication. So it decided when members _merge_ and left where their checks _run_ undecided. Nothing else records that choice
either: the per-member pre-publication gate appears to be "verify before publish" inherited from the singleton
lifecycle and generalized to every member of a stack without a recorded decision. This work unit authors that
decision rather than inheriting it further.

### The applicability obligations, traced

Criteria 2 through 5 concern review evidence and Candidate currentness rather than Tier 2 gate results, so the
decision above leaves their substance standing. Their wording did not survive it untouched: 2 carried gate
vocabulary and 5 named the eligibility close as a consumer of a result it never reads, and § Success criteria
restates both. Tracing the substrate settles them, and moves them out of construction work almost entirely.

**The mechanism the deliverable named does not exist.** Its text has an authorized reconcile or rebuild degrading to
_unexplained_ solely because of its lifecycle stage. The `unexplained` evidence-delta producer variant has no
construction site anywhere in source — the only causes ever composed are base movement, approved fix, and member
rewrite — so the reducer arm that turns it into a `fresh` verdict is unreachable. The operator-facing "unexplained"
is a different object: the integration checkpoint's `candidate-unexplained-delta`, raised when projected Candidate
currentness blocks because the current subject digest differs from the durable baseline's.

**The authority seam already exists, and delivery already reaches it.** Projecting an effective Candidate target does
not stop at a blocked currentness. It derives structural contribution endpoints and a proof, then returns either a
machine-recognized current target or a fully composed decision carrying the `covered | targeted-check | changed`
choices, its offer and prompt text, and its projection and residual digests.

**A content-preserving rebuild needs none of it.** The Candidate subject is work-unit-level: one identity, one digest
over the unit's whole reviewable contribution against the protected base. A rebuild that recuts member commits
without changing that union leaves the subject digest equal, so currentness projects as current through its
operational-only advance arm — the revision moves, the subject does not, and the evidence carries with no new
mechanism at all. The constructor's own required behavior is what makes that antecedent hold rather than merely
assume it: under disjoint movement it returns an unchanged chain, and newer base-only bytes the originating top lacks
are never silently imported. The one route that does change the union — rebuilding the suffix after an authorized top
correction — changes it by authority and takes its own lineage transition, so the digest moving there is the seam
working rather than a carry failing.

**The real gap is a result mapping, not a substrate.** The delivery read sites collapse every non-current effective
state into one opaque refusal, discarding a composed decision's choices, texts, and digests. The review gate's own
doors surface that same projection to the operator. So the degradation is genuine and is exactly lifecycle-staged,
but it lives in the delivery handler's result mapping rather than in the applicability machinery — which is why no
amount of extending that machinery would have reached it.

**What this leaves.** Criteria 2 through 5 stop being substrate extension and become one narrow correction plus
verification: surface the composed decision where an operator decision genuinely lives, and prove a rebuilt chain
reaches the seam rather than an opaque refusal. They do not warrant a deliverable of their own.

### Which projection arms reach the operator, and where

**The projection has nine non-current variants across seven states.** `CandidateEffectiveTargetProjection` is
`current`, `changed`, `staged-change`, and every non-`applicable` member of `CandidateApplicabilityResultSchema`.
That union has eight members, so seven survive the exclusion: `decision-required`; `rerun-checkpoint` twice (the
three moved-endpoint reasons, and `snapshot-invalidated` with a null observation); `classification-failed`;
`classification-unsupported`; and `classification-unavailable` twice (three reasons, and `merge-base-ambiguous`
carrying its own count and remedy).

**The discriminator is already on every arm, and it is not `state`.** Each arm carries `nextAction`, and the arms
sort by it exactly the way the routing question needs:

- `request-authority` — `decision-required` alone. It is the only arm carrying `choices`, `selectionOfferText`,
  `recommendedActionText`, and `selectionPromptText`, because it is the only arm that is an undecided fork.
- `establish-new-root` — `changed` and `staged-change`. A decision already taken, and the `changed` arm carries
  `selectedBy` recording who took it; `projectCandidateReRootContinuation` already composes the exact
  `arc attest … --new-root` argv for both.
- `rerun-checkpoint` — recoverable; the remedy is the checkpoint, and the moved-endpoint arm carries the observed
  endpoints that say why.
- `stop` and `upgrade` — `classification-failed`, `classification-unavailable`, `classification-unsupported`. Each
  carries its own `detail`, and the ambiguous arm carries an explicit remedy.

So surfacing the projection's own typed result has an exact reading: `request-authority` becomes an outcome beside
`refused`; `establish-new-root` refuses while naming its exact continuation; `rerun-checkpoint`, `stop`, and
`upgrade` stay conservative refusals carrying their own detail instead of one opaque `candidate-not-current`. It
neither turns stop-class arms into non-refusals nor promises choices for arms that have none.

**Five delivery read sites, three dispositions.** Four read the effective target today; the fifth is the read this
work unit adds at delivery publication (§ What publication reads), and it takes the same disposition as
`readCandidate` below. The typed base reconcile arm takes a port-contract change, because
it is where an operator decision genuinely lives — the same function already handles a changed effective state
further down, reading its current target to compose a projected one, so the guard short-circuits a path the function
otherwise knows how to walk, and reconcile is exactly where a rebuilt chain's subject legitimately moves. A
`decision-required` result is not a failure but a request for authority, so it becomes an outcome beside `refused`
rather than a new refusal reason; mapping it onto the refusal union would flatten a decision into a failure a second
time, one layer above the defect being corrected.

The record-effect recovery arm and the boundary-carry arm stay collapsed. The first reconstructs what a write already
did and asks a yes-or-no identity question with no operator decision available; it is one of eleven identical returns
and already carries an operator-facing remedy elsewhere. The second compares the recognized subject digest against
the digest its boundary was established at, so a decision _means_ the position moved and the refusal is accurate —
surfacing a seam there would let an operator carry a boundary across the very change the boundary exists to bound.

The fourth site is `repository-entry.ts`, which projects the same effective target inside `readCandidate` and
collapses every non-current arm to `non-current`, whose only extra field is an optional terminal delta. Its consumer
already discriminates one case — a terminal delta carrying non-lifecycle paths beside an outstanding member returns
`correction-route-ambiguous` with two named routes — and routes everything else to `candidate-verification-required`
with `verify-work-unit`.

**That remedy is heavy, not wrong, and the difference decides the fix.** `projectEffectiveCandidateTarget` consults
the durable baseline first and returns `current` without ever calling the applicability projector when the baseline
matches. A fresh attestation at the current subject establishes exactly that baseline, so re-rooting bypasses the
classification machinery entirely — `git-failure`, `merge-tree-write-tree-unsupported`, and `merge-base-ambiguous`
included. Work-unit verification therefore resolves every arm and is the universally valid route. Removing it would
leave `classification-failed`, whose own `nextAction` is `stop`, with nowhere to go — the guard-only dead end the
project's recovery-complete refusal standard forbids. The defect is the word the carried criterion actually uses:
_unexplained_. The collapse hides that `upgrade`, the ambiguous arm's rebaseline remedy, and `rerun-checkpoint` are
cheaper where they apply. The correction is to carry the arm's own disposition _beside_ the verify-work-unit route,
not in place of it — a port change that adds explanation rather than a decision surface.

**What the widened arm carries, checked against the schema rather than assumed.** Only `state` and `nextAction` are
present on all nine variants: `decision-required` and the two re-root arms carry neither `reason` nor `detail`, both
`rerun-checkpoint` variants and `classification-unsupported` carry `reason` and no `detail`, and only
`classification-failed` and the two `classification-unavailable` arms carry both. So `non-current` gains a
`projection` field holding `state` and `nextAction` with `reason` and `detail` optional, beside the `terminalDelta`
it already carries, and `candidate-verification-required` carries the same four forward while its own `nextAction`
stays `verify-work-unit`.

**The port's existing convention says flatten rather than re-export the union.** `readCandidate` is declared in
`entry-inspection.ts`, which imports no work-unit module; its `ok` arm carries `candidateId`, `subjectDigest`, and
`verificationResponseCurrent` as primitives rather than the projection they came from, and the one structured type it
carries is delivery's own `DeliveryTerminalDeltaClassification`. The work-unit dependency lives in the adapter,
`repository-entry.ts`, which already reaches `readCandidateRecord`. Carrying `CandidateEffectiveTargetProjection`
through the port would move that dependency into the classifier for no discrimination the four flattened fields do
not give.

**Content-preserving rebuilds reach none of this**, for the reason traced above: the subject digest is equal and the
projection is `current`. The five sites matter when the top truly advanced.

### What publication reads

**Publication reads the work-unit Candidate attestation; it runs nothing.** The per-member Tier 2 operand goes away
— `publish` today requires a non-empty gate-result list and reruns exact Tier 2 result admission against the
post-gate checkouts, and all of that is removed. What replaces it is not a new check but an existing one currently
produced and then ignored: Candidate currentness and convergence, read from the record `verify-work-unit` already
wrote.

**The signal is already unconditional.** `verify-work-unit` completes every project-designated gate and attests the
result as a durable Candidate; `prepare-work-unit` starts from that attestation and refuses to proceed without one.
A full work-unit gate run therefore already precedes every publication. Declining to read it would discard a result
ARC required, paid for, and already trusts at the integration checkpoint, which refuses `candidate-missing` with
"Integration requires a managed Candidate attestation."

**This is the idiom rather than a departure from it.** The research argues against _running_ per-member verification
locally before publication, which is what this work unit removes. It does not argue against reading a completed
work-unit verification: the staged-pipeline shape is a fast commit build with slower stages behind it, and the
work-unit gate run is that commit build. Gerrit gates submit by reading a `Verified` label a prior run produced.
Reading prior verification at a gate is ordinary.

**The predicate already exists one seam over, and is reused rather than designed.** The work-unit publication verb
projects the effective target and derives `candidateCurrent` as `state === "current" && convergenceVerification ===
"satisfied"` — both halves — then refuses with "the Candidate lineage is not current," and re-reads it after
reconcile before any mutation. It is even delivery-aware, handling the `delivery-status-required` boundary locus. The
seam that does **not** read it is `arc delivery publish`, its own command, which enters fresh eligibility directly
and consults neither the Candidate record nor the submission boundary. So this deliverable gives the delivery
publication seam the predicate the singleton seam already computes; composing the existing derivation is the
proportionate shape, and it carries the convergence half for free.

**Reuse means extraction, and the delivery seam does not inherit the boolean.** The derivation lives today as a
closure local to the work-unit publication handler, and it reduces the projection to one `candidateCurrent`
boolean whose single refusal names one remedy — re-attest. Composed at delivery publication as it stands, that
would re-create at a fifth read site the very collapse this deliverable removes at the reconcile seam. So the
derivation is extracted into a function both seams call, and delivery publication's refusal follows the
`readCandidate` pattern (§ Which projection arms reach the operator, and where): a non-current Candidate refuses
carrying the arm's own disposition — `state` and `nextAction`, with `reason` and `detail` where the arm has them —
**beside** the re-attest route rather than in place of it, and a pending convergence refuses naming the response
awaiting it and the required scope. That is explanation, not a decision surface: the undecided arm's choices
belong at reconcile, where an operator decision genuinely lives, not at a publication gate. The work-unit
publication verb keeps its own refusal as it stands.

**What the read uniquely catches, stated so a test can falsify it.** Delivery publication re-derives everything from
live refs: `executeWithFreshDeliveryEligibility` reads the current plan, resolves the originating top, re-prepares over
the live candidate refs, and runs the complete close, which ends in `compareNormalizedCompleteness` against the freshly
observed top. A chain prepared against a superseded subject and left unrebuilt therefore fails the close's completeness
comparison before any attestation read could speak — so that state needs no new mechanism. The state only this read sees
is the **complement**: the top advances _and_ the chain is rebuilt to match it, with attestation not re-run.
Completeness then compares equal, the plan digest is unchanged, the predecessor relation over the first member and the
protected base is untouched, and `top-ref-mismatch` compares ref _names_ — `resolveOriginatingTopRef` returns
`refs/heads/${branch}`, never a head — so an advanced top passes both the pre- and post-prepare checks. Every mechanical
check passes over content no gate ever saw. The falsifiable shape is exactly that: advance the top, rebuild the chain to
match so completeness passes, skip re-attestation, and require publication to refuse.

**Convergence is a second state, and it is not the delivery-state record it resembles.** `convergenceVerification`
reduces over approved review-fix response transitions: a response whose evidence does not carry leaves the projection
`pending` at a `focused` or `full` required scope, with `pendingResponseId` naming the response awaiting it. That is
Candidate-record-derived. Delivery state separately records `pendingReviewFixVerification`, and the terminal-rebind
arm reads the two independently, so they are related but not the same record and this design does not assert they
coincide. What matters is that the delivery close reads neither.

**Where the rebuild sits in this.** The hole is not one the constructor opens — `arc delivery publish` has never read
the attestation. What the constructor changes is the cost of standing in it: rebuilding a chain onto an advanced top
previously meant re-running preparation, which re-attests, and a reconstruction verb reaches the same state without
passing through one. The read is owed either way; the constructor is why it stops being theoretical.

**What it does not give.** The attestation is work-unit-level. It establishes that the union contribution passed,
never that a non-terminal member passed in isolation. Per-member content may reach the merge boundary without ever
having been checked alone, with the `Integrating` window, the terminal checkpoint, and the host's required checks as
the net. That is the accepted consequence, and the ADR states it rather than leaving a reader to infer that every
member was independently verified.

**Per-member checks are the project's CI policy, not ARC's requirement.** ARC publishes the stack; which published
members get checked is configuration the project owns. That is what admits the churn-reducing pattern the research
recorded — skipping checks on mid-stack members and reasserting them at merge-queue time — without ARC building any
mechanism for it. The ADR states the permission, never the policy.

### How the publication boundary restates itself

Less changes than the question assumed. § Publication Boundary never mentions per-member gates: it already says
verification establishes an attestation over the exact work-unit subject, that private review and convergence settle
against that Candidate before publication, and that the attestation "is neither a review verdict nor merge
authority." All of that survives unchanged and is already correct for the decision above.

It needs one addition — that publishing **reads** the attestation rather than merely following it in sequence. The
existing text states an order; the decision makes it a check. The added clause says publication reads the
Candidate's currentness and convergence state and refuses a subject the attestation no longer covers, so work
prepared against a superseded Candidate cannot reach a public head. The section's second paragraph already handles
the mirror case of a moving _public_ head; this closes the private side it leaves open.

**The ambiguity is one line, and it is in § Delivery Shape and Landing Window rather than § Publication Boundary:**
"Review and checks gate members incrementally, but merges run in one post-publication landing window." It conflates
two different things and leaves check placement unstated — which is exactly the gap `ADR-034` left when it decided
merge timing only. It splits: review admission keeps its incremental gating and stays owned by § Review Admission
and Head Movement; member checks run after publication, against each published change request, on whatever check
policy the project configures. Publication carries one work-unit attestation, never a per-member check result.

**The consequence is stated rather than left to inference.** A non-terminal member may reach the landing window
without having been checked in isolation; the terminal checkpoint, the integration interlock, and the base's own
required checks are what stand between the composed result and the protected base. This belongs in the strategy and
not only in the ADR: the strategy is adopter-facing and cannot reference an internal decision record, so operational
rationale a reader needs has to stand alone there. The section already carries the companion half — that after
merge, base CI is the backstop and should run the same legs that gate a change request.

**Edit target.** `strategy-integration.md` is framework content whose two copies are currently byte-identical, so
the change goes through `packages/arc-framework/arc/**` and syncs to `.arc/`, never the reverse.

### What the eligibility close validates

**The `gateResults` operand is removed and nothing replaces it.** It reaches four seams — `eligibility close`, the
prepare arm's optional revalidation, `publish`, and the public-failure composer, which derives a refusal's
`requestedHead` from the final gate result when the request carried no coordinates. The first three drop it; the
fourth is an owned public failure contract whose field value changes, so it is restated rather than merely
dropped.

Its validator refuses on five reasons, and decomposing them shows why none survives. `duplicate-gate-result`,
`missing-gate-result`, and `reordered-gate-result` are well-formedness of a caller-supplied list: they exist only
because the list exists, and are vacuous without it. `gate-result-failed` is the verification evidence this work
unit relocates. `gate-result-stale` binds each result to its member's exact head and tree, which looks structural
but is not — the snapshot and the results both arrive from the same caller, so the pair never witnessed anything a
caller could not fabricate together. Removing it costs no anti-fabrication property because it never held one, which
is consistent with what the source already shows: the snapshot is an ephemeral mechanical value, never a persisted
authorization token.

**What remains is a purely mechanical close, and it is already substantial.** The fresh plan read against the snapshot's
plan identity, revision, and digest; lifecycle-path resolution and the unchanged-paths comparison over both lifecycle
and regenerable sets; per-member lifecycle revalidation; the live protected-base re-observation and the per-member
overlap guard in the member walk that D2 adds; the independent chain-base refusal; D3's anchor read, repeated above the
completeness comparison; and normalized completeness.

That division is the right one. The close is a mechanical eligibility gate over chain structure; verification enters
once at publish by reading the work-unit attestation, and again after publication as the published requests' own
checks. The close holds no verification role at all, which is why removing its only verification operand leaves it
coherent rather than hollowed out.

**Removal scope.** `CandidateGateResultSchema`, the `DeliveryCandidateGateResult` type, the validator, and its five
refusal reasons all become unreachable and go with the operand, on the D1+D2 member. The mutation request's
`checkoutPath` and the per-candidate verification loop the mutation path runs over it go too, but on **D6**, not with
the operand: the loop is harmless once no run happens in the window, and until D4 dispatches construct on the bound
route it is that route's only checkout inspection, so it leaves on the member that lands after D4 rather than opening a
second inter-member window. What does **not** go is `verifyDeliveryCandidateCheckout` or anything it needs. It is one
function, and the pre-publication review gate calls it with the same dependency set, so `inspectCheckout`,
`checkout-dirty`, and `checkout-moved` all stay live for that caller. What the deliverable removes is the mutation
path's use of the verifier, not the verifier.

### The ADR stands alone, with a cross-reference amendment on ADR-034

**A new record rather than a supersession.** `ADR-034` decides to make agentic review the primary lane and to land
ordered delivery members in one bottom-up, post-publication window. Nothing here touches that: merge timing, the
landing window, the terminal vehicle, the integration interlock, and native stack registration all survive
unchanged. The tier table reserves supersession for reversing or significantly altering the decision, and this does
neither — it decides a different axis the original left unlocated.

**It is not silent on `ADR-034` either, which is why an amendment rides with it.** That record's Decision item 2
reads "member review and checks settle incrementally, but merge acts wait for the `Integrating` window," and its
Context repeats that the chosen window "retains incremental member review and checks; it batches only the merge
acts." The contrast being drawn is incremental-versus-batched, and neither sentence locates checks relative to
publication — which is the gap this work unit fills. Read as a guarantee that every member's checks settle, though,
it sits in tension with member checks becoming the project's configured policy. A Tier 2 amendment is the exact
instrument: the methodology lists cross-references to later records as qualifying, and this adds information
without rewriting what is already there.

**Shape.** `ADR-035: Run Delivery Member Checks After Publication`, at
`adr-035-run-delivery-member-checks-after-publication.md`. It decides check placement; records the alternatives the
external research surfaced and why local per-member gating before publication was declined; states that publication
reads the work-unit attestation instead; and states the accepted consequence that a non-terminal member may reach
the landing window without having been checked in isolation. `ADR-034` gains a dated amendment pointing at it and
noting that its check clause is located there.

### The goal set this design carries

Stated forward rather than as a delta. An earlier draft narrated this section as a transition away from a
six-goal set; that transition has since landed, so what follows is the set itself, each goal traced to the
deliverable that achieves it.

1. **A clean unbound stack reaches exact publication-ready coordinates through one typed operation**, with no per-member
   hand-authored Git steps, and the bound correction route reaches the same constructor from the other direction. — D4,
   with D8 carrying the correction continuation to it.
2. **Disjoint protected-base movement re-observes eligibility and closes eligible rather than refusing**, while
   movement that overlaps content a member actually authored still refuses and names that member. — D2.
3. **Publication refuses a chain prepared against a Candidate its attestation no longer covers**, by reading
   evidence the work unit has already produced rather than by running verification of its own. — D6.
4. **A refusal names which side moved and what would clear it, and a remedy a refusal names can actually clear
   it** — including a rebuilt chain's applicability, which reaches the operator's decision rather than dead-ending
   in an opaque refusal. — D3, with the applicability half D6.
5. **The covered-input rule is stated once**, in a surface every post-execution ceremony reaches, rather than
   re-derived per lane. — D1.
6. **A published stack whose base moved with a change overlapping an unlanded member reaches landing through one
   resolution and one consent in either stack shape**, with the resolved member's review re-admitted at its exact head
   rather than carried. — D9.

Two goals an earlier set carried are gone rather than restated, and the grounds are worth keeping because both
were retired by the same finding. **Gate evidence outliving its session** existed because the 2026-09-12 incident
lost completed gate results when the session ended; with per-member gates removed there is no gate evidence to
outlive anything, and restating it around the work-unit attestation would describe substrate behavior this work
unit does not change. **A gate result attributable to its coordinates and to a non-sibling environment** was D5's
goal, and the environment predicate it named is the one the adversarial pass falsified; with no gate provisioning
there is no execution environment left to attribute.

Goal 2 is the one whose wording moved furthest. Its earlier framing was about not repeating member gates whose
covered inputs were unchanged — a gate-reuse property. Its core was always D2, and what survives is what the
close actually does, now carrying the per-member attribution § What the source shows, 4 settles.

**One correction inside D1.** Its constraint-versus-doctrine split places the restrictive half at two fire sites —
D2's eligibility close, and "D6's added refusal reasons for the gate-result validation seam." The second no longer
exists. The restrictive half places at D2 and at `DEV-RULES.ARC` § Rule Authority's check-integrity backstop, and
the D6 placement drops.

### The CLI-executed gate verb is dropped from this work unit

It entered as a possible enabler for the gate-identity digest, and that digest is gone. Nothing in the surviving
stack needs a machine-resolvable gate command set: publication reads an attestation, the eligibility close validates
structure, and member checks run on the published requests under the project's own policy.

The friction that motivated it is real and outlives this work unit. The Tier 2 command set is a fenced prose block
reached through an explicit passthrough method carrying an override path, and no CLI resolves either surface, so
every ceremony that says "run the gates" spends agent attention rediscovering them. That is a design worth
recording, and squarely in `strategy-procedure-evolution`'s territory, which makes it a work unit rather than an
errand. It routes to the inbox rather than riding here.

## The constructor

**One constructor, parameterized by the predecessor relation.** The two directions are opposites — at initial
authoring the members are ahead of the top and the remedy is to recut on the top's base; at bound correction the top
is ahead of the members and the remedy is to rebuild the suffix from the corrected top — but the direction is decided
by the predecessor relation the preflight must read anyway. Two direction-specific builders would duplicate the
preflight and re-create the same collapse from the other side.

**One implementation is forced rather than chosen.** Provider refresh operates over members that already exist as
published requests: it reads published heads, and a host stack command needs a stack to act on. First-cut
reconstruction happens before publication, where there is nothing for the provider to rebase and
`proveGitDeliveryContribution` would have no `after.member` to compare. Routing reconstruction through the host would
therefore leave the unbound route needing an ARC-side implementation anyway — the second implementation this
deliverable exists to prevent. The provider route adds a path rather than replacing one, and its other costs are
real: it binds reconstruction to one host's stack support, leaving other hosts and any local or backend-served mode
without it, and it binds correctness to external semantics ARC does not control. That last is already evidenced in
the adapter, which seeds a ref's reflog twice to work around `gh stack rebase --upstack --no-trunk` using
`merge-base --fork-point` for the first dependent.

### A rebuilt member carries its net contribution in one authored commit

**Delivery already does not preserve a member's authored commit graph, so collapsing it introduces nothing.** The
adapter invokes `gh stack rebase --upstack` with `--no-trunk` on a dependent suffix and no merge-preserving flag, so
the provider rebase linearizes each member range and drops the base merges inside it. (Inferred from the invocation
and ordinary rebase semantics rather than observed against a live stack; the adapter's own `merge-base --fork-point`
workaround is consistent with a plain rebase. The member shape below survives both a plain and a merge-preserving
rebase, so nothing here rests on which one the provider runs.) The contribution proof agrees from the other side,
and that is the stronger evidence: it accepts when a single three-way composition equals the member's tree, so
ARC's definition of a correct rebase is already tree equality against a squash-equivalent reapplication.

**Member ranges contain base merges, which is structural rather than incidental.** Measured against the live plan
rather than reasoned about: its members span 25 and 22 commits, containing 2 and 3 merge commits respectively,
including a plain `Merge branch 'main'`. `DEV-RULES.ARC` § Rebase scope forbids rewriting a pushed branch to absorb
base changes and requires merging the base in instead, so a work unit of any duration produces member ranges
containing base merges by rule. Replaying such a range commit by commit must either drop each merge, changing what
the member contains, or recreate it against a base the rebuilt predecessor may already have moved past. A
net-contribution recut is unaffected by what a range contains internally, so the member's _authored_ content is one
commit.

**The base a member's range absorbed is not authored content, so no member's authored commit may carry it.** Collapsing
a range that merged the base into one single-parent commit on its old predecessor puts that base's content into the
commit, and § What the source shows, 4 defines a member's authored paths as exactly the paths its own commits touch. The
per-member guard then refuses the constructor's own output on content the member never wrote — with no base movement
after construct at all. This was built rather than argued, over six topologies against the uncut work-unit history as
the baseline: single-commit members on their old predecessors misfire in every topology whose range holds a base merge.
Keeping one commit per member but giving it the absorbed base as a second parent matches the baseline on the guard, and
fails the provider route: a plain rebase drops merge commits, the member's entire content sits in that merge, and a
restacked member lost all of it — the contribution proof refused rather than accepting silently, but the registered
route would break for every rebuilt member that absorbed a base.

**So the first cut anchors every member on the newest base the top absorbed, and only the terminal ever carries an
absorption merge.** Settled 2026-09-22, replacing a shape in which each member whose range absorbed a newer base took an
absorption merge of it. At the first cut nothing is published — no request, no review anchor, no provider state — so
re-anchoring a member costs nothing, and anchoring all of them on the base the top absorbed means each member's
predecessor already contains that base: a range's own base merges contribute only their recorded resolution (below), and
no authored commit can carry base content. The shape it replaces left a middle member's request showing the base's
movement for as long as the members below it were unlanded, and left a lower member on an older base that could conflict
with the protected base when it landed. The authoring-side recut reads the cut list too, so it is a first cut in this
sense. After the first cut a member's base changes only through the overlap clearing below, so the one absorption merge
left is the terminal's: a base the top absorbed that no member below the terminal overlaps goes to the terminal as a
merge of that base into the rebuilt highest member, followed by the terminal's authored commit. The merge's tree is the
three-way absorption, taking the terminal's attributed version from before its own remainder is folded on every path the
base's resolution touched (below), so a departure never reads as authored. Built over the same topologies on a third
model: every first cut closed complete with the guard passing and the authored-commit check clean, each member one
authored commit; a provider restack kept every member's content with the contribution proof accepting; the one restack
that stopped, over a resolved absorption, stops identically for the uncut history today; and rebuilding a constructed
chain over its own output, or under disjoint movement, reproduced every object id.

**What a member records as absorbed is read from the chain, never assumed.** A merge parent asserts that the member
contains all of that base's content. A first build found the hazard in that from a rule that looked right: folding a
correction into a member and giving it the base the corrected top had absorbed, when a later member was the one that
absorbed it, put base content into the member's authored commit that the guard and the completeness comparison both
passed. Two rules close it. The newest base the top absorbed goes where the overlap clearing below puts it — the whole
chain or the terminal alone — never to a member merely because a correction was placed there. And construct verifies
before adopting anything that each authored commit changes only paths its member authored — the § What the source shows,
4 read over the member's source range, plus the non-merge commits of a delta placed on it, plus, on a re-anchored first
member, the paths of the base's recorded resolution, since that commit is where the resolution lives. That check passes
a work unit that deliberately reverts a base change in its own commit, which an earlier tip-against-merge form refused,
and it catches a planted misattribution the guard and completeness both passed. A failure is a defect in the constructor
rather than in the work unit, so it refuses terminally with nothing adopted.

**Overlap clearing: base movement a member below the terminal overlaps re-anchors the whole unlanded chain.** Base
movement a member authored against refuses at the per-member guard, and the only thing that clears it is that member
carrying the base and the work unit's resolution. So construct reads the newest base the top absorbed — the merge base
of the top and the live tip — and the base's recorded resolution (below). When any unlanded member below the terminal
authored a path that the movement between the member's base and that newest one touches, or that the resolution touched
— a delta placed on a member counting as that member's authorship, as in the authored-commit check — construct
re-anchors every unlanded member on the newest base: the first member's predecessor becomes that base and each member is
reapplied on its rebuilt predecessor. A resolution path counts because a departure there is the operator adapting that
member's content to the base, which a path intersection alone would not see. Movement no member below the terminal
overlaps goes to the terminal alone, as its absorption merge, and every lower member is retained unchanged. Movement
**beyond** that newest base that intersects a member's authored paths is movement the top has not absorbed, and
construct refuses it naming the member and the remedy, on either route: merge the base into the top and resolve, then
construct. The per-member guard names the same remedy for the same movement — D2 restates its current text, which
describes a rebuild on the observed tip, a base the top may not have absorbed, and D4 names construct in it (§ The
deliverable stack).

**Re-anchoring on overlap reverses the second build's rule, and the reversal has a cost.** That build gave the newest
base to the lowest member the guard would refuse and every member above it, keeping the members below by object id; it
rejected anchoring the whole chain on the grounds that it recuts members the base never touched, each force-updated with
its review anchors discarded. The field reversed it. `evidence-applicability`'s integration merge `4ae7872f35`
conflicted on four paths and departed from the mechanical merge on two more, and five of the six were authored by its
middle member (#619), the sixth by its terminal, while the first two members were bound and unlanded: lowest-member
absorption would have left the base's movement showing in that middle request, left the first member on an older base
than the one it would land on, and — on the bound route — changed a published member beyond its fix. Stacked-change
tools answer a moved trunk the same way: a restack rebases the stack onto it. The cost is stated: on overlap every
unlanded member is rebuilt, so every unlanded request is force-updated and loses its commit-anchored review comments,
and on the bound route every unlanded published member is republished. A carried member republishes under the mechanical
contribution proof, as refresh adoption already admits; only a member whose attributed content differs from what it
published needs consent. Disjoint movement keeps the narrower rule, since there it changes nothing a lower member
contains.

**A path the base's recorded resolution touched takes its attributed version.** The top holds the work unit's resolution
of the base: the paths where its own merges of that base conflicted, and the paths where a merge departed from the
mechanical merge of its parents — an adaptation the operator made beyond the conflicts. That set is the base's
**recorded resolution**, the same set `git log --remerge-diff` shows for those merges and the one D9 discloses. It is
one computation over a window its reader chooses: construct reads it from the chain base, and across a mixed chain's
break from each carried member's recorded predecessor up to the base the members below the break absorbed; the
contribution proof from each proved member's recorded predecessor — the base movement that predecessor lacks, which for
a constructed chain reads the same merges and, unlike the chain base, moves only when that member is rebound; and the
refresh arms from the recorded terminal. The proof's window is not the per-member guard's operand, `merge-base(m_k,
tip)`: a recorded terminal carries every base the top absorbed, since adoption builds it on the top's own head
(`chain-adoption.ts:109-111`), so that operand starts past an earlier absorption and drops the paths its merge resolved
— modelled, a second correction re-anchoring after a disjoint first one, it dropped the one path where the terminal's
proof diverged. The top's version of such a path is the absorbing member's content, the base's movement, the resolution,
and every later member's own edits to that path, combined. The member's version is that with the later edits taken back
out — the top's version with every later member's own non-merge commits to that path reverted, newest first, and the
delta's own non-merge commits to it reverted with them wherever the delta is placed, so a correction reaches a member
only through the fold; on a chain a stopped rewrite loop left mixed, what the advance passes that the member below the
break never held is undone on the top first. A member takes that version on every resolved path its own range, or a
member below it, authored — a delta placed on it counting toward the authored-commit check and the overlap clearing, not
here; members below a path's owner keep the base's version; and a resolved path no member authored — a departure on
content the base added — goes with the base to the lowest member that absorbs it. The reverts apply hunk by hunk: a
later member editing a different hunk of the same path reverts cleanly, and was built so. A revert that conflicts means
the member's resolution and a later member's edit share a hunk and no version of the path belongs to the member alone;
construct stops there, naming the member and the path, with nothing adopted. That stop is an **entangled chain**, and
its remedy is structural rather than mechanical. Before publication it is a plan revision combining the two members,
which the unbound plan's supported-replacement path provides. On the bound route it is the operator refresh: set the
correction aside by reverting it on the top, restack the suffix by hand through `refresh plan` and `refresh adopt` with
the resolution admitted under D9's consent, then restore the correction and continue, which rebuilds over the restacked
chain.

**The mechanism is composed, and resolution reuse is where it departs from the tools.** It is three-way merge plus
per-commit reverts (`git merge-file`), so it adds no Git primitive, and its resolution set is what `git log
--remerge-diff` already reports. What it adds is reuse of a resolution the work unit already authored. Rebase-based
stacking tools stop at the lowest conflicting change and hand the conflict back. Reuse has precedent, and the precedent
leaves the result for review: `git rerere` replays a recorded resolution only when the same conflict recurs, is seedable
from existing merges through `contrib/rerere-train.sh`, and by default leaves what it replayed in the working tree for
the operator to stage; the absorb tools (`git absorb`, `hg absorb`, `jj absorb`) infer which earlier commit a change
belongs to from which commits own its lines; git-spice has an unreleased merge-based restack; Jujutsu propagates a
conflict into descendants rather than resolving it. None takes a resolution recorded in a **later** merge as the source
for an **earlier** member, which is what attribution does, and `rerere` replays conflicts only, where attribution also
carries a merge's departures.

**So an attributed version the member does not already carry is proposed, not adopted.** Settled 2026-09-22 against the
question of what made attribution an "always clear": nothing did — the inference is novel, the nearest precedents
default to review, and the operator's cost of one approval is small where the cost of an unseen wrong attribution is a
published member carrying content its author never wrote. Where a non-terminal member's attributed version of a path
differs from what that member's **source** carries there — its boundary commit at the first cut, its private candidate
before publication, its published head on the bound route — construct stops before adopting anything, naming each such
member and path with the attributed content, under a digest over the plan, the members, the source top's head, and each
path's attributed blob. Every proposal in the run is gathered before the stop, so one stop presents them all and one
continuation accepts them: re-running construct with the digest as an operand. On the bound route the operator never
runs construct — the controller dispatches it, and the workflow forbids a lower-level verb — so the controller maps the
proposal to a typed stop whose resume action is `arc delivery review-fix continue` with the digest already in its input,
and resubmitting that action unchanged after approval is the acceptance — the idiom of the exact continuation above and
of D9's adoption consent, an exact resubmission. The verification stop is not the precedent: its resume action carries
only the repository and remote (`review-fix-continuation.ts:432-437`), and the operator adds the result. The continue
input, a strict object today (`delivery-execution.ts:812-817`), gains an optional acceptance digest, which only this
stop's resume action carries and the controller forwards to the construct it dispatches: transient input, nothing
recorded. Construction is deterministic, so the continuation rebuilds the same objects and adopts them; a digest that no
longer matches — the top moved between stop and continue — stops again on the new proposal. Nothing new is recorded:
before publication the accepted content sits in the member's candidate from then on, and that candidate is the witness a
later rebuild compares against, so a rebuild reproducing the same content never asks again — including after a lower
member's recut gives this one a new predecessor, which is why the comparison is path content and not object id (an id
moves with its predecessor, and would re-ask on every lower recut). On the bound route the witness is the member's
published head, so a rebuild asks again whenever its attributed content differs from what the member has published —
after an interrupted drive, or when the top moves before the loop republishes it — and stops asking once the member is
republished. A rebuild whose attributed content differs asks again, since what was accepted is exact content. Declining
leaves the entangled chain's structural remedies. The terminal never proposes, since its version of every path is the
top's own, and disjoint movement goes to the terminal, so the happy path carries no stop. On the bound route the
acceptance is also the consent a changed published member needs (§ How the bound correction route reaches the
constructor). The proposal is its own typed outcome beside the refusals, carrying the exact continuation, so the
workflow surfaces one approve-and-continue prompt. Editing the attributed version in place before accepting was
considered and deferred: the structural remedies already cover a rejected proposal, and an edit surface at a member is
new machinery no field case has asked for.

Built on a third model, after the 2026-09-22 re-entry, over every earlier topology plus the new cases. Every row matched
the second model except the member shape — no absorption merge below the terminal — closing complete with the guard
passing and the authored-commit check clean: overlap on the first or a middle member re-anchors the chain with the
resolution, and a fresh first cut from the same cut points produces the identical chain; different-hunk edits by a lower
and a higher member attribute cleanly; same-hunk edits stop entangled; disjoint movement merged into the top reaches the
terminal with every lower member retained; and a provider restack of a re-anchored chain keeps its content with the
contribution proof accepting. A model of the `4ae7872f35` shape — a top merge that conflicts on the terminal's path and
departs on a lower member's path and on content the base added — lost both departures under the second model's
conflict-only attribution and closed incomplete; with the recorded resolution it closes complete, and so do a departure
on the terminal's own path and a follow-up commit on the top that edits content the base added.

**The append-only rule behind those base merges was examined rather than assumed, and it holds.** `DEV-RULES.ARC` gives
the weaker, more ARC-specific rationale — rewriting published commits orphans SHA-keyed Git notes and forces a
force-push — which would soften once operational state moves off-branch. `strategy-concurrent-work` § Append-only until
integration gives the durable one and calls it the strategy's single hard invariant: once a branch is pushed, another
machine, worktree, or teammate may hold it, so rewriting forces non-fast-forward reconciliation and can orphan commits
living only on a machine holding the old history. That is mainstream Git practice rather than a local convention, and it
is unaffected by the storage move. Pushing a work-unit branch early is the precondition that makes the branch shared,
not the reason for the rule, and it is deliberate — a shared pushed branch is what carries a work unit between machines.
The same strategy already names integration as the single sanctioned rewrite point, explicitly including squash and
final rebase: rewriting is forbidden while a branch is a shared working base, not everywhere.

**The principle that makes the recut coherent: the work-unit branch is the shared working history, and a member
request is a derived presentation of it.** Append-only governs the shared base, where mainstream practice and
`strategy-concurrent-work` both place it, while presentation branches are regenerated and force-updated — which is
what `rewriteDeliveryMemberRef` already does under `--force-with-lease`. This is the stacked-change idiom rather
than a departure from it: ghstack regenerates its requests from source commits and force-pushes them, and Graphite
force-pushes on every restack. Reading those tools as preserving commits across a restack mistakes their _source_
model for their _presentation_ model.

**The cost, stated rather than waved past:** a member's request shows one authored commit after a rebuild, so review
comments anchored to a specific commit do not survive one. That is the cost ghstack and Graphite users accept, and the full
authored history remains on the work-unit branch, which is the artifact that keeps it.

**Authorship is preserved explicitly, because the recut would otherwise destroy it.** Under `team.mode` a member's
range may carry several authors, and a `commit-tree` rebuild reattributes all of them to whoever ran it. The
constructor writes its commit objects through `hash-object -t commit -w --stdin` rather than `commit-tree`, carrying
author and committer byte-exactly through the raw port's `input` (§ What the source shows, 6). The alternative
worth naming is not the string-oriented exec port but `commit-tree` under an environment passthrough: that is
rejected because a process environment is string-typed, so an identity that is not valid UTF-8 cannot survive it
byte-exactly, which is the property the criterion asks for.

### What the rebuilt member's commit says, and whose name is on it

**Publication reads nothing from a member's commit message today.** `describeDeliveryMemberPresentation` composes the
request title as `{type}({workUnitId}): [{k}/{n}] {planned.title}` — the type parsed out of the authored terminal title,
the description taken from the **plan member's** title — and builds the body from the operator's supplied summary,
changes, and design reference. It passes `breaking: false` unconditionally, so the `!` marker is the terminal's alone
and a member inherits the type only. It also throws at the terminal index, which scopes the message rule below to
non-terminal members — the terminal's published head is the adopted top, and no request presentation is composed for it.
That is a fact about _publication_, not about construction: prepare requires one candidate per plan member including the
terminal, and every candidate after the first must descend from its predecessor, so a rebuilt chain emits **n** authored
commits, the terminal's preceded by its absorption merge when a rebuild gives it a newer base. The n-th is a
non-published eligibility vehicle descending from rebuilt member n−1 whose tree normalizes to the top's. Its role at
adoption is the containment precondition, not an input: `adoptGitDeliveryChain` commits the **top's** tree on the top's
head with the highest member as second parent, and the n-th candidate only has to contain that member. Its message is
immaterial because nothing presents it. The member's own commit message reaches neither. Its durable consumer is the
history the member lands into, which is why a recut needs a message rather than inheriting a bookkeeping one: the three
existing construction sites pass fixed strings (`Adopt delivery member ancestry`, `Absorb contained delivery
predecessor`, `Absorb refreshed delivery predecessor`) because they build tops nobody reviews.

**The subject is the request title's identity without the stack position** — `{type}({workUnitId}):
{planned.title}`. Both name the same thing from the same source, so the landed commit and the request a reviewer
approved agree by construction, and the Conventional Commits identity ARC already derives carries through to the
base branch. The `[k/n]` position is truthful about a stack and stale the moment the member lands, so it stays in
the presentation where it belongs. Today's published member head is the range's boundary commit and carries that
commit's message, which is exactly right for a one-commit member and names only the last of twenty-five for a long
one — the asymmetry the recut removes.

**No body is derived, and that is a determinism choice rather than an omission.** The operator's summary stays in the
request, where editing it costs a request update. Deriving the commit from it would rebuild the member object whenever a
description changed, force-updating a branch whose content did not move and discarding review anchors on a member nobody
touched. Each rebuilt commit is therefore a function of five inputs and nothing else: the plan-derived subject, the
composed tree, the new predecessor as parent, the author and committer lines copied byte-exactly from the member's
**boundary commit** — the commit the member is cut at, which is the identity delivery publishes for that member today —
and the unioned co-authorship trailers. When none of the five changes, the rebuild reproduces the same object id and its
push is a no-op rather than a force-update. An absorption merge is determined the same way by fewer inputs: its two
parents, its composed tree, the same boundary commit's author and committer lines, and a fixed subject in the family the
existing construction sites already use (`Absorb protected base into delivery member`), since nothing presents it and
its only consumer is history.

**Credit survives because the strategy already put it in trailers.** `strategy-team-coordination` § Ownership gives
a work unit a single owner and routes non-owner contribution through `Co-authored-by:` trailers on the relevant
commits, so several distinct _authors_ on one range come from sequential handoff rather than concurrent authorship.
The constructor unions the range's `Co-authored-by:` trailers in first-appearance order, deduplicated, and adds a
trailer for any author in the range whose identity the boundary commit does not carry. A member a correction was
placed on counts the delta's commits as part of its range for this purpose — a fix lands on the top, past every
boundary, so without that its author would reach the published member uncredited. Nobody credited on the content a
member carries is dropped by the recut.

**ARC's own commit contract does not reach these objects.** `commit-check` runs as a `commit-msg` hook over one
authored message, and the constructor writes through `hash-object`, which fires no hook. A rebuilt member is a
derived presentation of authored work, so it follows the request-title derivation above rather than the authoring
contract, and owes no `Context:` trailer.

### Where the constructed chain lives before review

**Private review reads the candidate pair, so the pair is not optional.** The pre-publication review gate composes
its per-member targets by deriving the plan's locators, preparing eligibility over the reserved candidate refs, and
verifying each candidate checkout exact — `composePreBindingDeliveryReviewTargets`, reached from the review handler and
run in its own process. It is unconditional for a delivery work unit, skipped only where a pending approved fix
retains its exact reviewed target, and a composition refusal refuses the entire pre-publication request. A
constructed member that exists only as an unreferenced object is invisible to the reviewer who has to approve it.

**So the constructor binds its output into the namespace that already exists.** Each rebuilt member is written to
`refs/arc/delivery-candidates/{planId}/{chunkKey}` with its paired detached candidate checkout, through the
coordinate-agnostic primitives the correction verbs already sit on: `prepareDeliveryReviewFixCandidateGate` over
`createDeliveryReviewFixCandidatePair` — `update-ref` at the exact head under a zero-lease, then `worktree add
--detach` — with `rewriteCandidate` and `resetGate` for a rebuild that moves a pair already there. That coordinator
is idempotent by construction: absent creates, matching returns `already-rematerialized`, half-present refuses
`candidate-pair-split`, a pair at the old coordinates is rewritten and its checkout reset, and a pair at neither
refuses `candidate-pair-moved`. Replay itself needs no new mechanism; the dirty-checkout refusal below does, and
says so.

**The checkout half is renamed from "gate" to candidate checkout.** It was named for the Tier 2 run that happened in it;
with no run in the window its role is the reviewable working tree, and "gate" now collides with both the quality gates
and the pre-publication review gate that reads it — prose like "the review gate verifies each gate checkout" is exactly
the confusion. The replacement is already the codebase's own word: `verifyDeliveryCandidateCheckout`. So the locator's
`gatePath` becomes `checkoutPath`, the `delivery-gates/` directory under the Git common directory becomes
`delivery-checkouts/`, the `candidate-gate-*` refusal reasons — the reaper's `candidate-gate-mismatch` included — become
`candidate-checkout-*`, and the coordinator's `prepare`/`observe`/`reset…CandidateGate` functions and types take
`CandidateCheckout`. The rename rides D4, which already reshapes the pair and widens its coordinator's observation port.
On the provider-refresh route that shares the coordinator it is a rename only — identifiers, reason strings, and the
checkout directory — and no behavior on that route changes, which is what keeps it inside § Scope boundary. The
`ReviewFix` prefix on the pair primitives stays — its history-rather-than-scope reading is noted below, and renaming it
is a separate concern. Pre-public-release posture governs the on-disk half: a checkout under the old directory is
development state, cleared rather than migrated — for any plan in flight when D4 lands, its old checkouts are removed
and its candidate refs deleted, and construct regenerates the pairs, since a ref without its checkout would otherwise
refuse `candidate-pair-split` and block closeout. "Candidate checkout" is a load-bearing term in shipped workflow prose
from then on, so the delivery workflow defines it once, where its authoring section first uses it, and uses it exactly
thereafter.

**No third namespace is minted, which is the alternative that was actually expensive.** The rejected shapes were a
private staging namespace of this work unit's own — one regex, one locator deriver, four thin wrappers, a sweep arm
mirroring the refresh arm, two refusal reasons, and handler wiring — and a shared staging substrate extracted now,
reconciling gate-paired against ref-only and plan-derived locators against namespace enumeration across roughly ten
thousand source lines in six files with about thirty-five hundred lines of coupled test, changing live behavior on
the path whose failure mode is a plan that cannot close out. Writing the pair that already exists costs none of
that.

**The candidate checkout is load-bearing rather than ceremony.** `verifyDeliveryCandidateCheckout` requires it
non-dirty, with head and tree equal to the member's, and re-observes the candidate ref against it — per member,
before review composes a single target. It is the reviewable working tree, not a leftover of where gates used to
run. Removing per-member gate _runs_ does not remove it.

**The terminal member gets a pair too.** `deriveDeliveryResidueLocators` maps every plan member, and the review
gate verifies a checkout for every locator it derived. The terminal candidate is a non-published eligibility
vehicle (§ A rebuilt member carries its net contribution in one authored commit), and it still needs a ref and a
checkout or review refuses at the terminal index.

**What this retires, named rather than quietly dropped.** Three earlier paragraphs assumed construct's output was
consumed inside one process: that nothing is minted and so nothing is reaped; that the durable protection is
publish's path containing no auto-gc trigger; and a hard ordering constraint requiring every fetch-bearing
observation to precede construct. All three answered a garbage-collection exposure that referenced objects do not
have. The pair is written at construct time, so the objects are reachable from the moment they exist, and the race
the constraint existed to bound cannot occur. The `gc.pruneExpire` reasoning and the concurrent-access residual go
with it.

**Partial publication is unchanged, and better supported than before.** `materializeBoundDeliveryChain` still
derives resumability from the Delivery State record and re-observation of the published ref, skipping members the
remote already carries. What changes is the retry: it no longer has to re-construct because the unpublished suffix
might have been reaped, since that suffix is still at its candidate ref.

### Where construct runs

**Construct is an authoring step, not a publication step.** Its output has to exist before private review reads it,
and review returns before delivery execution continues — `deliver-stack.md` says exactly that of the authoring
section it already owns: a pre-publication caller returns after eligibility closes, while delivery execution
continues below. So the sequence is construct, then private review, then publish, and publish re-prepares over the
same refs it does today. Construct changes nothing about publish's operand or machinery; the publication read
separately removes two of publish's operands, the gate-result list and the per-member checkout path
(§ What the eligibility close validates). The same step recurs after an approved pre-publication fix: the fix lands
on the top, and construct runs again with the member the finding was raised on as its placement before the next
composing review pass, so that pass reviews a chain carrying the fix where it belongs. The pass that reviews the
fix itself composes nothing — it reads the retained target the pending fix names — so the first composition over
the rebuilt chain is the one after it.

**It is a new verb in the authoring family rather than a mode on an existing one.** `authoring locate` is its
nearest neighbour: plan-scoped, carrying no correction authority, operating over the whole locator set, and
creating nothing. The two authoring _write_ verbs cannot host it. Both extend `ReviewFixAuthoringAuthoritySchema`,
which asserts `route: "provider-refresh"` and requires `selectedDeliverableId`, `expectedStateRevision`, and a
derivation record — none of which an unbound first cut has, and the route it names is one § Scope boundary
disclaims. They also invert the contract: they take exact caller-computed coordinates and compare-and-swap onto
them, where deriving the coordinates is what construct is for.

**The primitives beneath those verbs are route-agnostic, and are what construct reuses.**
`createDeliveryReviewFixCandidatePair` takes a ref, a path, coordinates, and a parent-directory maker; the
`ReviewFix` in the name is history rather than scope. The new surface is therefore one verb, not new machinery.

**What the verb owns that the existing ones do not is its own authority predicate.** The review-fix verbs establish
authority from a bound Delivery State revision plus a review-fix authority revalidation. A first cut has no bound
state. What it has is the plan, an active work unit matching the plan's work unit, no active operation, a state
valid against the plan where one exists, and the anchor-compatibility check § Required behavior already demands. The first
four are exactly the checks the existing arm performs before its review-fix-specific fifth, so the predicate is a
narrowing of an existing one rather than a new authority model.

**Three consequences were checked rather than assumed.** Closeout reaping observes locators and never reads candidate
provenance, so a constructed pair is indistinguishable from an authored one and needs no edit to `residue-reaping`; the
resolution path family does, since the reaper derives that path today and never reaps it, and construct's conflict stops
write there; so does a stopped binding's record, a ref beside the candidate refs under a leaf the plan-derived locators
never name and the candidate ref primitives refuse, so it takes create, replace, and delete primitives of its own; and
the reaper removes construct's workspaces by construct's forced rule, since the gate checkout's removal never forces a
dirty one (§ Required behavior). The Delivery State schema records candidate heads only inside a teardown operation,
derived at reaping time from observation, so no schema change is owed. And the review gate reads refs and checkouts, not
their producer. The constructor fits the existing shape without weakening or duplicating any part of it.

### Member boundaries are an operand, not a derivation

**Delivery derives no boundaries; it is given them.** `prepareDeliveryEligibility` takes `candidates: { deliverableId,
ref }[]` as command input, checks count, order, and uniqueness against the plan, refuses `direct-delivery-ref` if any
candidate points into `refs/heads/delivery/`, then observes each ref live. The boundary set is a caller-supplied
operand at the first window, exactly as the constructor requires at first cut.

**After the first cut, construct reads the chain as it stands, not the cut list.** Before publication that is the
private candidates; on the bound route it is the Delivery State member records, which persist each member's ref and
coordinates and are what the publish loop compares against when it decides a member is already published. The cut list
is the operator's at the first cut, and again for each recut of a chain as it stands that is wrong: the authoring-side
recut § Decisions, 3's anchor refusal names, and the recut a stopped binding owes under a plan revised since it stopped
(§ Required behavior). Read after the first cut, the cut list undoes earlier placements: its terminal is the pre-fix
top, so a second construct re-folds the first fix together with the second into the second's member. Built: the first
fix left the member it had been placed on, while reading the chain as it stands kept it there.

**Each member's range runs from the predecessor it was built on, never from its list neighbour.** For the first member
that is its authored commit's parent; for a later one, its authored commit's parent, or that parent's first parent when
the parent is its absorption merge. On the bound route it is the record's `coordinates.base`, which is exactly that
predecessor's head. A rewrite that stopped partway leaves new lower members over an old suffix, and an old suffix
member's list neighbour is a new member it was never built on. Read from the neighbour, the old member's range reverses
what the rebuild changed below it: modelled on a chain left mixed under a re-anchor, that built an incomplete chain, and
read from each member's own predecessor it rebuilt the full chain identically whether the rewrite stopped after the
first member or the second. The stacked-change tools answer the same question the same way — git-spice records each
branch's base by name and hash, Sapling keeps mutation records, git-branchless an event log — and none derives a stopped
change's range from its rebuilt neighbour. Reading the predecessor from the commit graph rather than a separate record
also means it cannot drift from the commits it describes, the recorded-state desync git-spice's own tracker shows
(#622).

**A chain a stopped rewrite loop left mixed is constructed as the chain it was becoming.** Settled 2026-09-23, after the
tenth adversarial pass. A binding or a rematerialization loop that stops partway leaves the chain **mixed**: its lower
members rebuilt, and above them a member whose recorded predecessor is not the head of the member below it — the chain's
first **break**. Construct reads only the one the bound route's rewrite loop leaves in the member records: a stopped
binding's is continued, recut under a revised plan, or on the bound route never read (§ Required behavior). Its break is
the dependent of the member `findExactPendingSelectedRefresh` finds from the landed prefix
(`suffix-reconciliation.ts:126-138`), the terminal included until the tail's rebind records it on the highest member's
head (`suffix-rematerialization.ts:441-449`). Reading each range from its own predecessor keeps the member's content,
but under a re-anchor the members below the break sit on the new base and those above it on the old, so reapplying an
old range onto a re-anchored member meets the base's movement there, and construct stopped there on a conflict no member
made, whether the base that moved next was disjoint or overlapping — modelled on pass nine's own cases. So from the
break upward construct carries each range across by a three-way merge on its recorded predecessor, taking the attributed
version on that member's share of the base's recorded resolution read from the recorded predecessor — the base movement
that predecessor lacks, the window the contribution proof already reads — up to the base the members below the break
absorbed, the merge base of the member below the break and the live tip. A conflict outside that share stops as any
reapplication conflict does. The upper bound matters: a later base the top absorbed, disjoint from every member, whose
resolution departs on a path no member authored belongs to the terminal's absorption, and without the bound the carry
wrote that departure into a middle member.

One rule serves a resume and a rebuild. With nothing moved the controller finds the loop's candidates still eligible and
dispatches rematerialization, which binds from where the loop stopped; construct over the same records carries the chain
to those candidates object for object, so either reading yields one chain. Modelled on the `4ae7872f35` shape stopped
after its first rewrite, against construct over the loop's own candidates, placed on the member the loop rewrote and on
no member, which isolates the carry from the placement: identical ids, trees, and parents with nothing moved, with a
disjoint base the top then absorbed, with an overlap on a member above the break or on the rewritten one, and with a
later disjoint base carrying a departure no member authored; and again with the correction above the break, a second
correction and a base move in either order, a lifecycle commit between two corrections, and a pending tail with and
without a second correction. A second correction spanning two members stopped identically on both. Every unmixed chain
the earlier models built reproduced its object ids with the carry disabled, so the rule changes nothing until a chain is
mixed. The bound route places on the correction record's selected member, the rewritten one in each of these, and with
the model's proof check reading a member carried across the break as the carry builds it, every row placed there
reproduced the candidates' outcome.

Two other readings were built against source and rejected. Reading the members from the loop's private candidates while
the chain is mixed fails twice over: candidates are reaped only at closeout (`closeout.ts:166`), so once a provider
refresh advances the records a candidate an earlier correction left behind regresses content; and any requirement that
the records equal the candidates is broken by construct itself, whose rebuild moves the candidates past the records with
nothing moved by hand. Completing the stopped loop before any rebuild needs a snapshot the loop cannot get: its prepare
needs eligibility to close eligible, and eligibility's overlap guard runs inside prepare on the first candidate against
the protected base (`eligibility.ts:421-431`), so completing past movement means splitting eligibility — new mechanism
for a state the carry already reads.

**The delta is read from the top's own first-parent line.** It starts after the chain's **source top** — the newest
commit on that line whose normalized tree equals the terminal's — and its commits are the ones a placement moves and
whose authors the co-authorship union counts. Only its non-merge commits are authored content; its merges are base
absorption, which the overlap clearing places. When no commit on that line matches, the chain was not built from this
top's history, and construct refuses naming the recut from the cut list. While the chain is mixed the source top is read
past what the stopped correction already carries: the terminal's record is one the stopped run never reached, so its
source top predates that correction, and a second correction for the member it rewrote would fold the first again into a
member already carrying it, stopping where the second edits beside it. So the source top advances along that line past
each commit the member below the break already carries — one whose normalized tree equals its first parent's, a base
merge whose base that member contains, or a change whose cherry-pick onto that member is empty, the test by which `git
rebase` drops a commit that has become empty — and stops at the first it does not carry. Modelled, the second correction
then rebuilt identically to construct over the loop's candidates.  Setting the second correction aside until the first
had finished was the alternative, and was rejected: it hands the operator a remedy for a state ARC left.

**A change the advance passes is still owed where the member below the break never held it.** Settled 2026-09-23, after
the eleventh adversarial pass, and refined after the twelfth, the thirteenth, and, on 2026-09-24, the fifteenth. The
members above the break are the old ones, which the stopped correction never reached, and a change can be carried below
the break yet still owed above it: a correction removing a file or a line only a member above the break holds
cherry-picks empty onto the member below, which never held that content, and one commit can fix the member below while
removing content the terminal authored — in another file, or ten lines down the file it fixes. Read as carried, either
left the terminal incomplete against the top, eligibility refused on D3's stale arm, and construct was owed again over a
chain it rebuilt identically — the no-progress refusal this rule exists to close. So the advance reads each non-merge
commit it passes against the break's recorded predecessor — the member below the break as it was before the rewrite —
hunk by hunk, by three-way merges, as attribution's reverts are read. The record is read re-anchored on the base the
members below the break absorbed, where the member below now sits: on each path the base moved between the record's own
base and that one, the record's version and that base's merged over the record's own base, since on its older base the
record conflicts with a change beside the base's movement for that movement alone. A path where that merge conflicts is
one the member below authored against the base, and keeps the record as it was: modelled, a later member's line beside
the resolution there, or beside the base's movement of another hunk of the path, stopped the construct that re-anchored
the member below as an entangled chain before any loop bound it, and a line away from both read as owed from the record
as it was. On each path the commit changes, its change merged onto that record yields the part the member below carries,
a conflict there counting the path as carried whole; that part merged onto the commit's parent leaves, between it and
the commit, the part the member below never held — the whole change where nothing reached the record — and where that
second merge conflicts the path counts as never held, whole, as where nothing reached the record, so its change folds at
the placement, where a conflict stops as any member's composition does. Every uncarried part stays in the delta and
folds with it at the placement, from which the fold reaches the members above that hold the content, and attribution
reads the top with it undone, as it reverts the delta's own commits (above), so it reaches no member but through the
fold; where undoing it conflicts — a later commit on the top sharing its hunk — construct stops there with nothing
adopted, naming the path, with the later-member stop's remedy. The mixed chain construct reads is the one the bound
route's rewrite loop leaves (above), so the placement is the correction record's selected member — at or below the
member below the break, since the pending response's currency admits no break below it (below) — and a fold that would
change any other member stops (below), a member carried across the break included. Every uncarried part therefore lies
above the placement, where its one outcome is the later-member stop: a second correction removing content only a member
above the break holds cherry-picks empty onto the member below, so the advance passes it, and read as carried it is
dropped into the dead end above; read hunk by hunk it stays owed, and the fold stops at the member that holds the
content, a typed stop naming the split where the dead end named nothing. The base merges the advance passes stay out:
their resolution is the carry's attribution's, and their clean movement arrives from the chain below. Modelled against
construct over the loop's candidates at every placement, which isolates the read from the route — removals of a whole
file and of a single line, on a member above the break and on the terminal, as the first correction and as a second;
removals the advance passes placed on no member, on the member that added the content, and on the terminal, including
one of a line a later member rewrote; one correction commit fixing the member below the break while removing the
terminal's file, or its line ten lines down the file it fixes; one fixing that member while removing a middle member's
line, as one commit and as two, at the stopped run's placement, including after only a disjoint base moved; and a
correction on a path the new base moved cleanly — identical in every case. On the bound route, with the model's proof
check reading the members carried across the break, a second correction removing a file only the terminal holds stopped
at the terminal as over the loop's candidates, with no base movement and under a re-anchor, and so did one removing the
terminal's line from a path the base merge resolved, and one removing a line the terminal added to a path the member
below the break resolved against the base.

Other readings were built and rejected. Reading the record on its older base counted a second correction removing the
terminal's line from a path the base merge resolved as carried whole, since the record conflicted with it beside the
base's movement for that movement alone, and the removal reached the published terminal through attribution unstopped.
Testing each passed commit whole also against the member's record from before the rewrite — carried only if its
cherry-pick is empty onto the rewritten member and not onto the old one — repairs the removals and fails the commit that
reaches both sides. The path-by-path reading the twelfth pass attacked was the next: reading the record path by path
fails the same commit when both changes share a file: modelled, a fix to the member's line and a removal of the
terminal's line ten lines down counted the whole file as carried, and the terminal kept the line; the adopted test reads
it hunk by hunk. Folding every uncarried part at whatever placement a re-run was given moved one the stopped run had
placed on the first member into the terminal when the re-run was placed there or on no member — after only a disjoint
base moved, too — leaving the middle member with a line the approved fix removed and the terminal complete, so nothing
refused it; folding every uncarried part at the break instead moved a later correction's removal of the middle member's
line, placed on the terminal, into the middle member. The twelfth pass's settlement split them by whether the member
below the break carries part of the commit, and the thirteenth found it fails the same correction committed in two: the
fix to the first member in one commit and the removal of the middle member's line in the next, re-run with the placement
on the terminal, left the middle member with the line. What decides is where the stopped run placed its correction,
which only that run knows. The thirteenth pass's answer recorded it and constructed the stopped binding again with it;
the fourteenth found constructing it again wrong in itself: with the advance passing every commit up to the recorded
top, a correction placed above the member below the break, or on no member, was dropped or carried into the middle
member, and limited to placements at or below that member, a correction fixing the placed member while removing the next
member's adjacent line came out incomplete, since the next member's recorded resolution had carried the removal and no
reading of the passed commits sees it; reading that conflict as not carried folded the correction into the placed member
again and stopped for a resolution already given. The stopped run had built the whole chain, so before publication a
stopped binding now binds it, and an uncarried part is read only on the chain the bound route's rewrite loop leaves,
whose placement is the selected member and where its one outcome is the later-member stop (§ Required behavior). There
the test on the whole commit would also stop a second correction making such a removal alone; the hunk read is kept
whole rather than a narrower test fitted to the shapes that route reaches today, since it also answers a commit carried
in part, which the whole-commit test fails. Carrying the continuation in the typed result alone, recording nothing, was
rejected with it: a construct run any other way places an uncarried part at its own placement, silently. Applying each
passed change by three-way merge to both ends of every range above the break whose own changes touch the path ignores
the placement: modelled, a removal of a line the middle member added, placed on no member or on the terminal, moved into
the middle member, where construct over the loop's candidates removes it at the terminal, and a removal of that line
after the terminal rewrote it stopped on a conflict the candidates never met. It was the first reading adopted here, and
was replaced before the twelfth pass. Reading a mixed chain as the chain before the stopped run, recovering the members
below the break from the commit graph and constructing the whole chain again, discards the one record of where the
stopped correction went: with the rebuild's delta placed elsewhere it republished the member below the break without the
correction that member had already published, and with it placed there it re-anchored the members below the break onto
disjoint movement the terminal alone should absorb.

**The deleted authoring snapshot is not a blocker.** A member's span is fully determined by its predecessor's head
and its own, so the commit range is recoverable from two heads.
`memberContributionSteps` records which contribution steps composed a member, which is authoring provenance rather
than the partition a rebuild needs; losing it costs the ability to explain a member's composition, not the ability to
rebuild one. That retires all three options a rebuild was thought to need: persisting the partition in the
digest-sealed plan, retaining the authoring snapshot, and deriving boundaries at construct time.

**The remaining obligation is the seam, not the source.** The terminal member sits apart from the stack because
planning artifacts ride the work unit's own history and have to be carried somewhere; that is interim, and it changes
once operational state materializes off-branch. In-repo planning Markdown stays a supported mode rather than becoming
a legacy path, so the boundary operand must reach the constructor through one seam serving both modes — the same
discipline the lifecycle exclusion set already states, and for the same reason: the storage move should be a filter
swap, not a rewrite.

**Boundaries alone cannot place a correction, so where one goes is an operand too.** Boundaries are cut points in
history, and a correction committed on the top always falls past the last of them. Under canonical boundaries a fix
approved for member _k_ therefore lands in the terminal's range, members _k_ through _n_−1 keep their ranges and
predecessors, and every one of them reproduces its old object id — reported retained unchanged, carrying none of
the fix it was rebuilt for. Built, not argued: with no placement, a rebuilt chain retained every member and left the
terminal incomplete against the corrected top. Today the operator's "cut the complete suffix" step makes that
decision by hand; dispatching construct removes the step, so the decision needs a carrier. Authoring the fix in the
member's candidate checkout is not one — the stale arm rebuilds from the top, and § Decisions, 3 discloses that
content committed only in a candidate checkout does not carry. Re-cutting the boundaries is not one either: moving a
fix into an earlier range means rewriting a pushed branch.

**So construct takes a placement — the member a correction belongs to — and folds the top's delta into it.** The delta
is the corrected top's normalized content over the chain's terminal. It is composed into the placed member and into
every later member as it is reapplied on it, exactly as any rebuilt member is reapplied on its predecessor. For content
the placed member holds the later folds change nothing, since each later member already carries the correction from its
predecessor, so a later member folds only on the paths its own range changes, where content only it holds can be: a
correction removing a whole file, or a whole hunk, a later member added has nothing to remove at the placed member, and
the later member's reapplication alone would restore it, as `git commit --fixup` with autosquash does. So the terminal's
tree equals the corrected top's. Folding at the placed member alone was the first reading; one correction commit fixing
the first member while removing the terminal's file, or its line in a shared file, left the terminal incomplete with no
break and no base merge involved, and folding at every member from the placement up closed it complete. Stopping such a
correction before publication was declined, since the change has one right answer. Removing only part of a later
member's hunk, or a line of a file only a later member holds, edits that member's version and conflicts at the placed
member, which stops for its resolution (below). On the bound route a later fold that changes a member takes the
later-member stop, before anything is adopted: rematerialization proves every member but the selected one a
reapplication of what it published (`git-contribution-proof.ts:88-124`), admitting only the base's recorded resolution,
and a member the fold changed has changed beyond its fix. The stop is construct's, read at the fold at every member
above the placement, one that absorbs the base or is carried across a break included, rather than left to the proof,
which refuses such a member off the base's recorded resolution but on it admits the attribution it recomputes, reading a
correction below the member as part of the history it sits on (below). Members below the placement are retained
unchanged unless the overlap clearing re-anchors the chain. On the bound route the correction record already names the
member — the controller supplies its selected deliverable (§ How the bound correction route reaches the constructor).
Pre-publication, the approved finding was raised on a member target, and the workflow step that constructs after a
review fix supplies that member. With no placement the delta goes to the terminal, which is where the history's own tail
belongs: further work on the top after the chain was cut lands there, and so does a base merged into the top unless it
overlaps a lower member.

**The placement is supplied by whoever knows it, and the close does not.** A completeness refusal cannot tell a
correction from further work — both are top content the chain lacks — so the stale arm's remedy names construct
without a placement, and its detail says the top's new content goes to the terminal unless the member a correction
belongs to is named. The routine paths never reach that arm with a correction unplaced: the controller supplies the
placement on the bound route, and the workflow's step after an approved pre-publication fix supplies it there.
Deriving the placement instead — from the review response that approved the fix — was declined: construct would
read the review gate's records to answer a question the step invoking it already holds.

**A delta's base absorption and its authored content go to different members.** When the corrected range itself merged a
newer base, placing the whole delta in member _k_ would put base content into _k_'s authored commit — the hazard the
authored-commit check exists for (§ A rebuilt member carries its net contribution in one authored commit). So the delta
splits: its base absorption is the newest base the top absorbed, which the overlap clearing places exactly as it places
a base merged into the top with no correction at all — the terminal, or the whole chain when a member below the terminal
overlaps it — and its authored remainder goes to the placed member, folded after that member absorbs the base when it
does: a remainder that edits content the base added has nothing to apply to before then, and stopped untyped when folded
first. Since attribution reverts the delta at every member (above), the fold always waits: construct composes the chain
without it first — each member reapplied, or carried, on its predecessor, absorbing the base where it does — and then
folds the delta from the placement up, each member above the placed one first reapplied on the folded member below and
then folding on its own paths, so the paths its own fold skips carry the correction; modelled under a re-anchor, the
member above the placement lost the fix without it. So a conflict composing the chain without the delta stops before any
the fold meets. The split point is that base's absorption into the source top, read by attribution (below). Built with
the fix on the first member and on a later one, over a disjoint and an overlapping absorbed base: each rebuilt complete,
the guard passing, the fix in the placed member and the base where the overlap clearing put it; with no placement the
same fix was separated out of the overlapped member's attributed version into the terminal.

**The split point is read by attribution, so the base merge need not sit directly on the source top.** Settled
2026-09-22, after the seventh adversarial pass: the earlier rule took the clean three-way absorption of the base into
the source top and, where that conflicted, the range's own merge only when its first parent was the source top — so a
fix committed before the merge stopped even when it touched nothing the merge resolved. The split point is now the
three-way absorption outside the paths the delta's own base merges conflicted on or departed on, and on each such path
the top's version with the delta's own non-merge commits to that path reverted, newest first — the attribution the
recorded resolution already uses, which reverts the delta at every member, with the delta standing in for the later
members. A commit and a later commit recorded as reverting it (`This reverts commit <id>.`) drop out together, the
oldest pair first, so a revert of the revert re-applies. A revert that conflicts means the correction and the resolution
share a hunk — an **entangled correction** — and construct stops naming the placed member and the path, with nothing
adopted. Its remedy is on the top, the same on both routes and mechanical rather than structural: revert the correction
(`git revert`, resolved by hand to the resolution without it), re-apply it as a new commit after the merge, and continue
— on the bound route by re-entering `review-fix continue`, a fresh drive, since the refused construct ended the last
one; the pair drops out and the re-applied commit folds cleanly, so no refresh is needed. Committed after the merge, the
same fix reverts cleanly, since the merge already holds the resolution without it, which is why the remedy moves it
there. The pairing reads the top's own revert record, which the operator authors like everything else on the top; a
hand-resolved revert that leaves part of the correction behind moves that residue with the resolution, where on the
bound route it surfaces as a proposal. The terminal's absorption merge holds the member's version from before its own
remainder is folded, so a correction on a resolved path placed on the terminal, or left unplaced, sits in the authored
commit rather than in the merge, where a plain rebase would drop it. Built on a fourth model: a fix to another hunk of a
resolved path, a fix to a path the merge did not resolve, and a fix between two base merges each rebuilt complete where
the earlier split stopped; a fix to the resolved hunk stopped entangled before the merge and split cleanly after it; set
aside and re-applied — by a new commit, and by reverting the revert — it rebuilt complete with the fix in the placed
member; a correction placed on the terminal sat in the absorption merge until the merge took the version from before the
fold; and every earlier row reproduced its object ids.

**A conflict composing a member stops for its resolution, and the continue carries the chain on.** Settled 2026-09-23,
after the thirteenth adversarial pass. Wherever construct composes a member — reapplying or carrying its range on its
predecessor, folding the delta at the placed member or a later one — Git's three-way merge can conflict on content no
recorded resolution answers. A fix to the line beside one a later member rewrote conflicts at the placed member, since a
line merge takes touching changes as one hunk, exactly as `git rebase` replaying the same commits would; so does a fix
to the hunk a later member rewrote, and a removal of part of what a later member added. Every stacked-change tool meets
such a conflict in its restack and does one thing with it: it stops at that branch, the operator resolves, and a
continue carries the restack on. Construct does the same. It stops with nothing adopted, naming the member, the step,
and the conflicting paths, and prepares that member's resolution workspace in the plan's resolution path family
(`residue-reaping.ts:79-104`), under a sub-path of construct's own that no member's slug can take, so it never occupies
the path the registered route (§ Conflicting restacks onto a moved base) prepares its workspace at: a conflict stop
records nothing, so one abandoned before an older chain was published would otherwise sit where that route's prepare and
its protected-ref scan read it (`github-refresh.ts:279-290`, `:299-337`). The workspace holds the composition's two
sides merging over its base, with Git's conflicted result, so it is dirty from the start, and the gate checkout's
removal refuses a dirty checkout and never forces one (`residue-reaping.ts:139-145`, `:151-191`). Construct removes its
own by force, only at that sub-path and only as a detached worktree registered there, an attached checkout or an
unregistered path still refusing: one left holding another composition is replaced, and at its last bind construct
removes every one the plan's runs left, as the reaper removes one an abandoned run left, by the same rule (§ Required
behavior). The resolution is committed there on the two sides construct named, and the continue — construct again, as
the stop names it — imports it, checks both parents, records it under that sub-path against the composition's three
input trees, and removes the workspace, as the registered route imports its own (`github-refresh.ts:340-381`). The
record keeps the resolution as content rather than as an object id — every path where it differs from Git's mechanical
composition, the conflicts and any departure — as `git rerere` keeps its resolutions under `rr-cache`, so nothing it
holds depends on an object staying reachable. Construct takes a recorded resolution wherever it meets that exact
composition again, and for no other: a further correction, or a base that moved, composes differently and stops afresh.
Before publication the records go at construct's last bind; on the bound route they outlive it (below). A resolution
answers its own step: a reapplication's is the member's content before its fold, which still runs, and a fold's is the
member's content after its whole fold. That is why a later member folds only on its own paths (above): folding the whole
delta there, the first reading, re-conflicted a resolution at every member above the placed one, up to the one holding
the adjacent content. At the terminal before publication a conflict does not stop, since the terminal's content is the
corrected top's normalized tree by definition, and construct takes it. This is the hand-back declined for a base
conflict (§ A rebuilt member carries its net contribution in one authored commit), and the difference is what the top
holds: it has already resolved a base conflict, and construct reads that resolution from it, but what the placed member
should hold of a correction the top applied over every member is recorded nowhere. The resolution workspace is not a
candidate checkout, and a resolution is an input to the stop it answers, with construct writing the commit, so the
accepted consequence (§ Decisions, 3) stands. The entangled stops keep their remedies on the top: an entangled revert is
not a composition to resolve in a member but two authored changes the top has to separate.

**Resolved at the placed member, a correction is placed by its resolution.** A conflict between a correction and a later
member's version at the placed member asks what that member should hold, and three answers are defensible: its own
version, leaving the whole correction to the later member's fold — a re-placement; its own version plus its own part of
the correction — a split; or both sides, where the correction is wholly the placed member's and only touches a line the
later member changed. Which is right is read from the conflict against the finding the correction answers, which the
agent resolving it holds and can check the result against, where a rule over Git's conflict regions cannot: a fix beside
a line the later member rewrote and a fix with a removal of part of the later member's hunk each conflict as one region,
so reading the regions called both wholly the later member's, and re-placing moved the placed member's fix into the
later member (below). Whatever the resolution leaves out, the fold at the later member carries, where it applies.
Modelled on five shapes — a fix beside a line the terminal rewrote, a fix with a removal of part of the terminal's hunk,
a fix with a removal of a line the terminal inserted, a fix wholly to the terminal's rewritten hunk, and a fix with a
removal of a line of a file only the terminal holds — each completed with one resolution at the placed member and the
terminal taking the top's version, and so did the same fix under a re-anchor, whose fold waits for the absorption. A
continue over the recorded resolutions reproduced the chain object for object, and a further correction met new
compositions and stopped afresh.

**On the bound route a later member's resolution is admitted as its reapplication, and a fold that would change a later
member still stops.** Rematerialization proves every member but the selected one a reapplication of what it published
(`git-contribution-proof.ts:88-124`), admitting only the base's recorded resolution (§ How the bound correction route
reaches the constructor). The selected member's resolution needs no admission: its rewrite is the reviewed fix, and the
suffix rewrite proves nothing of it (`suffix-reconciliation.ts:707-710`). A later member's reapplication on the
corrected member can conflict as well — a fix beside a line the later member rewrote — and its resolution is admitted as
the registered route admits a locally resolved dependent (`provider-refresh-execution.ts:448-478`): every conflict the
proof finds must be one resolved, here by a resolution construct recorded for that exact composition, and the member's
content must be that resolution. What the resolution holds is the agent's to keep to the reapplication alone — the
member's published change on the corrected predecessor and nothing more, never the top's version of a hunk the
correction also changed — and no check can confirm that it does: where Git conflicts it offers no clean reapplication to
compare against, and the registered route's admission checks that each conflict was resolved by a recorded resolution,
never what that resolution holds. Kept to the reapplication, the resolution leaves the fold at that member to expose a
correction that reaches its content, which then stops as the later-member stop (below); one that takes the top's version
there passes the proof and leaves the fold nothing to change, so the correction reaches the published member unstopped.
The backstop is the registered route's: the resolution is disclosed as a consented resolution is, its conflict paths and
every path where it departs from the mechanical composition, and the member joins the verification set with the selected
one. At landing, review readiness proves its contribution from its reviewed head, the conflicted proof classifies as an
interaction, and its prior approval does not carry: it reaches the Owner as a decision, as the registered route's
(§ Conflicting restacks onto a moved base) admitted members do. The records construct keeps for it outlive its binding
here, since the proof reads them, and the rematerialization tail removes them when it completes. A fold that would
change any member but the selected one — cleanly, as the removal of a file only a later member added does, or through a
conflict — stops before anything is adopted, as the **later-member stop**, naming the member and the paths, since
admitting it would change a published member beyond its fix. Construct reads it at the fold, a member that absorbs the
base or is carried across a break included, because on the base's recorded resolution the proof would admit the change
(above). Its remedy turns on whether the selected member changed. Where it did, the correction holds a part for each,
and the stop names the split on the top in the entangled correction's idiom: revert the correction, re-apply the
selected member's part and continue, then deliver the rest as terminal work through Candidate verification. Where it did
not, the correction is wholly the later member's, and the stop names the pending review-fix authority it cannot
discharge: consuming the fix authorization requires the reviewed member's head to change, and the hosted fix target must
be the reviewed request. The route that clears it supersedes that disposition with a reply that the finding is addressed
in the later member, then delivers the change as terminal work; disposition supersession is
`review-signal-convergence`'s, which integrates after this work unit, so until it lands nothing retires a pending
delivery review-fix authority and the stop needs the Owner's direction (§ Coordination). Placement across members was
declined (below). Modelled on the bound route: a fix beside a line the terminal rewrote completed with the terminal's
resolved reapplication admitted; every shape whose correction also reached a later member's content took the
later-member stop, a later member that absorbs the base under a re-anchor included, and a second correction reaching a
member carried across a stopped loop's break took it there, as over the loop's candidates; split on the top, the
selected member's part alone completed. Taking the top's version at a conflicted terminal here, as construct does before
publication, was rejected: a fix beside the terminal's rewritten line, and the same fix with a removal of part of the
terminal's hunk beside it, present the identical conflict, and taking the top admits the removal into the published
terminal past the later-member stop. The finding the correction answers tells the two apart, and the agent holds it
where the CLI does not, so the CLI taking the top would decide what belongs to the agent; the agent resolving to the
reapplication alone lets the fold tell them apart.

Other readings were built or read and superseded. The twelfth pass's rule stopped a correction that conflicted with a
later member's version at the placed member and read whether it was mixed — whether, folded there with each conflicting
region and each path conflicting whole taken at the member's version, it still changed the member — to choose a remedy:
a correction wholly the later member's was re-placed there before publication, and a mixed one named a split on the top.
Git's conflict regions cannot carry that reading. A change beside another conflicts as one region with it, so a fix
beside a line the terminal rewrote, a fix with a removal of part of the terminal's hunk, and a fix with a removal of a
line the terminal inserted each read "not mixed", and re-placing moved the placed member's fix into the terminal; the
split, performed by hand, stopped again on its first part. Taking the member's version at every such conflict drops the
placed member's own part in the same shapes. The rule stood in for a judgement only the finding settles, and the
resolution is that judgement made where it can be checked: the member's own version is the re-placement, its own version
plus its part the split, and both sides the answer for a correction that only touches the later member's line. The first
fold reading was superseded as well: each later member folded the delta on every path, including paths its own range
never changes, where its reapplication had already carried the correction from the member below. Once the placed member
held a resolution the delta no longer applied cleanly there: modelled over five shapes, the member above the placed one
stopped again in four, and so would every member up to the one holding the adjacent content. Confined to the member's
own paths, the fold reaches the content only that member holds, and nothing else. The reading of a correction in
attribution was superseded after the fifteenth pass. Attribution reverted a delta's commits only at members below its
placement, and a delta placed on a member made that member the author of every path it touched. Above the placement the
attributed version then already held the correction, and the fold at a later member found nothing to change: modelled, a
correction on the first member removing the terminal's line from a path whose base merge departed, a path the terminal
authored, completed on the bound route with the line gone from the published terminal, past the later-member stop.
Counting the delta as the placed member's authorship moved that path's resolution into the placed member: before
publication it proposed there a departure the correction never changed, and on a chain a stopped rewrite loop left mixed
it stopped construct as an entangled chain at the middle member, which authored nothing there, with a structural remedy
where the later-member stop names a split. The contribution proof keeps the earlier reading, which is the chain as the
fold now leaves it. Keying a recorded resolution by its two parents, as the registered route's import checks one, fits
one workspace and one rerun, but construct takes a resolution across runs, where the same two sides can recur over
another base — another composition with its own answer — so the key is all three input trees; `git rerere` keys by the
conflict's text and replays across compositions whose other paths differ, which is looser than content a published
member carries should take. Placement across members needs a Delivery State carrier for the placement, a fix response
that answers one request with another's head, and a hosted reply across requests — about a dozen sites through the
correction controller and the review gate — for a case found by building rather than in the field; letting the bound
route fold as the unbound one does needs the proof to recompute that fold at each later member, a third kind of
admission over content nobody resolved or reviewed. Both were declined.

The stops construct makes, and who takes each:

| Stop                                                        | Who takes it                                                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| A conflict composing a member                               | Agent: resolves in the member's resolution workspace, then continues                                     |
| A conflict at the terminal, before publication              | CLI: takes the corrected top's version; no stop                                                          |
| A later member's conflicting reapplication, bound route     | Agent resolves the reapplication alone; the proof admits it, and at landing the Owner takes its approval |
| The later-member stop, selected member changed              | Agent: the split on the top                                                                              |
| The later-member stop, selected member unchanged            | Owner: the pending review-fix authority                                                                  |
| An attribution proposal                                     | Agent before publication; Owner on the bound route                                                       |
| An entangled correction                                     | Agent: revert it on the top, re-apply it after the merge, continue                                       |
| An entangled chain                                          | Owner before publication (a plan revision); agent on the bound route (the refresh), Owner at landing     |
| A stopped binding before publication, `wrong-predecessor`   | Agent: runs `construct --continue`, which binds the chain construct recorded                             |
| A stopped binding under a revised plan                      | Agent: the recut from the revised plan's cut list                                                        |
| A stopped binding, bound route                              | CLI: the controller dispatches construct again; no stop                                                  |
| The guard: movement beyond the newest base the top absorbed | Agent: merge the base into the top, then construct                                                       |

### How the bound correction route reaches the constructor

**The correction routing has four routes and splits on provider registration.** `review-fix.ts` returns
`provider-refresh`, `rematerialize`, `terminal-authoring`, or `terminal-rebind`. The first two are selected by the
member's provider presentation status: `registered` routes to `provider-refresh` with `nextAction:
publish-selected-member`, and `unregistered` routes to `rematerialize` with `nextAction: rematerialize`. Both
terminal routes concern corrections on the work-unit branch itself and state outright that no delivery member rewrite
is required.

**The `rematerialize` route's own recommended action is the ordering this design states:** apply the approved fix to
the top authoring locus, cut the complete suffix, then run delivery rematerialization. Reading that against `arc
delivery authoring rematerialize` — "Prepare one exact private candidate ref and detached gate pair", the
pair-preparation verb belonging to the _provider-refresh_ route's authoring step — produces an apparent reversal,
because that verb compare-and-swaps a private candidate toward the published member head. The route's `nextAction`
names `arc delivery rematerialize` instead. Two verbs, two routes; the spec owes the route name, and must state that
the registered path is provider-native and reaches no constructor.

**The candidate pair is what reconstruction writes into, on both routes.** It is the correction-authoring
mechanism on the provider-refresh route and the reviewable substrate everywhere else, so the constructor binds into
it rather than leaving it untouched. What the constructor cannot reuse is the _verb_: `arc delivery authoring
rematerialize` compare-and-swaps toward the published member head and refuses anything else, so a rebuilt
coordinate has no way in through it. The primitives beneath it accept any coordinate, which is where construct
enters; that verb's conflation of binding a coordinate with resetting to the public member is captured as its own
concern rather than widened here.

**The controller dispatches construct; rematerialization stays a binding verb.** Today, once top authoring is
ready, the correction continuation dispatches `arc delivery rematerialize` directly — there is no construct step,
and the workflow forbids the operator to invoke a lower-level delivery mutation by hand, so nothing can insert one.
That verb then rewrites member refs from the unchanged private candidates, which is exactly what refused
`completeness-mismatched` in the 2026-09-09 incident. So the continuation gains one dispatched action ahead of
it: after the authorized top correction is clean and committed, the controller dispatches construct over the
unlanded suffix with the correction record's selected deliverable as its placement, then dispatches `arc delivery
rematerialize` over the chain construct produced, then enters the existing review-fix verification. The route's
recommended text ("cut the complete suffix") becomes the controller's dispatched step rather than an operator
instruction.

**The controller's projection decides which of the two is owed, from an eligibility verdict it is given.** The
review-fix driver re-projects after every executed action and refuses `delivery-review-fix-no-progress` when an action
repeats at unchanged progress, and its progress carries the state revision, the operation, the boundary version, and
Delivery State's own heads — not the private candidate refs construct writes. A construct dispatched unconditionally
would therefore repeat at identical progress and refuse. The discriminator is the question the controller is actually
asking: construct is owed while eligibility over the private candidates refuses on § Decisions, 3's stale arm — the
chain incomplete against the corrected top — on the per-member guard, or on the member walk's `wrong-predecessor`, which
a binding stopped on this route leaves and construct clears by rebinding every pair from the member records (§ Required
behavior); `arc delivery rematerialize` is next once it closes eligible. The guard cannot say whether the top absorbed
the movement it names — it measures the private candidates against the live tip, which they lack whether or not the top
merged it — so construct, which reads the top, decides. Movement the top has absorbed it clears, by carrying that base
into the terminal, or across the chain when a member below the terminal overlaps it (below); movement the top has not
absorbed it refuses with its own typed result naming the base merge the top still owes. Either way it cannot repeat. The
projector is a pure function over state, route, branch, and authoring inputs and reads no Git, so the verdict reaches it
as an input: the handler runs eligibility prepare and close over the private candidates before projecting and passes the
result in. Any other refusal — the anchor refusal, whose `wrong-predecessor` carries its direction and remedy, a
lifecycle refusal — stops the continuation carrying that refusal and a remedy for this route, because construct here
clears none of them. A refused construct ends the drive with its typed result, and the driver's fingerprint set lives
for one drive, so the operator's repair and the re-entry after it are a fresh drive rather than a repeat. Built and
checked: the predicate reads construct before the rebuild and rematerialize after it. The controller therefore depends
on D3 landing first, which the deliverable stack's dependency column records. The alternative — rematerialization
composing construct inside itself — was declined: it would give the binding verb a second job, and hide the
constructor's typed per-member result behind it. The cost is stated: one new continuation action kind, its outcome
mapping in the review-fix driver, the projection predicate, the eligibility verdict as a new projection input the
handler computes ahead of projecting, the proposal's typed stop with its resume action, the continue input's optional
acceptance digest, the pending selected-refresh interception scoped to the provider-refresh route and the pending
response's currency admitting a stopped loop's mixed chain (below), and the continuation's text. This is also what
places the pair coordinator on the bound route at all. Today that route never reaches it — the handler observes the pair
only on `provider-refresh` — so the coordinator's dirty-checkout refusal guards the bound route only once construct is
dispatched there.

**A stopped loop re-enters through the route, not the refresh.** A rewrite loop stopped partway leaves a break the
continuation reads as a provider refresh still pending — an unlanded member whose head its dependent does not yet record
as its base — and the continuation intercepts that shape before it reads the route, dispatching the dependent-suffix
`refresh execute` (`review-fix-continuation.ts:506-520`, `:576-584`, reading `suffix-reconciliation.ts:109-138`). On an
unregistered stack that verb refuses `presentation-<status>` before any reservation (`github-refresh.ts:1064-1065`), so
today a bound-route correction whose loop stops has no way back to rematerialization or construct. That dead end
predates this work unit, and is this one's because criterion 6 owns interruption on the bound route. So the interception
applies only on the provider-refresh route, as that route's own branch already applies it
(`review-fix-continuation.ts:655-663`). The route is a live presentation observation that Delivery State does not record
— `review-fix-plan` routes `provider-refresh` on a registered stack and `rematerialize` on an unregistered one
(`review-fix.ts:374-416`) — so at correction routing the handler takes that observation before the interception and
hands the route to the projection (`delivery-execution.ts:3477-3494`). The Candidate-verification entry keeps today's
interception: it carries no selected member to observe a route for (`entry-inspection.ts:968-975`), and a loop stopped
on the rematerialize route never reaches it, since the top still carries the correction and entry reads
`correction-route-ambiguous` first (`entry-inspection.ts:941-966`). On the rematerialize route re-entry reaches the
projection above: authoring readiness there reads the top against the terminal's recorded head
(`delivery-execution.ts:3029-3031`, `:3085-3088`), which the stopped loop has not moved, and the projection dispatches
rematerialization while the loop's candidates still close eligible, or construct over the mixed chain once something has
moved (§ Member boundaries are an operand, not a derivation).

**A stopped loop's pending review response stays current.** Settled 2026-09-23, after the eleventh adversarial pass.
When no correction task is open, the controller derives the member from the pending approved review response
(`entry-inspection.ts:1047-1056`, `delivery-execution.ts:3247-3290`), and that response must still be current: its
member's head the reviewed head, or a break directly above the member with the refresh pending
(`review-fix-continuation.ts:283-297`). Otherwise it refuses `review-fix-response-stale` unless the reviewed head is an
ancestor of the member's new head, which a rebuilt member — one authored commit on its predecessor — never has. A
stopped loop that supersedes no pending correction leaves no pending verification, which the tail installs only on
completion (`suffix-rematerialization.ts:455-459`), and no operation once reconcile has settled any it left reserved, so
a loop stopped after rewriting the selected member's first dependent — a pending tail included — refused stale on that
path: the same dead end, by another refusal. A superseding loop stopped between rewrites leaves the verification it
superseded instead: each rewrite's reservation carries that pending set, and clearing the reservation reinstalls it
(`operation.ts:253-270`), so re-entry reads `review-fix-verification-required` and routes correction from that
verification (`delivery-execution.ts:3407-3446`), selecting its member. So currency also admits a mixed chain whose
first break lies above the selected member when the reviewed head is an ancestor of the break's recorded predecessor.
That predecessor is the old chain the stopped run was rewriting, which the reviewed head was part of, and today's second
clause is the case of a break directly above the member. A break below the selected member, or a reviewed head the old
chain does not contain, still refuses stale.

**On the bound route the base the top absorbed goes to the terminal, unless a published member below it overlaps.**
Settled 2026-09-22, replacing an earlier rule that construct absorb no base here and refuse any corrected top that had
absorbed one. That rule was measured against the field before it shipped and failed it: two of the five stacks delivered
so far merged `main` into the top while non-terminal members were bound and unlanded — `delivery-stack-topology` once
(`2510ed5768`), `evidence-applicability` twice (`4ae7872f35`, `d5be33aa07`), all integration reconciles — and
`evidence-applicability` took a reviewed member correction an hour after its second (`3dd11fb8fe`). Refusing that case
refuses an ordinary correction. Overlap re-anchors here as it does before publication, rather than refusing and naming
the operator refresh: `4ae7872f35` resolved paths its bound middle member authored, so the refusal would have fired on
the field case, and the refresh it named restacks by hand what construct reads from the top (§ Overlap clearing).

Suffix rematerialization proves every member but the selected one a mechanical reapplication of its published
contribution, so under disjoint movement construct keeps every non-terminal member's recorded base, folds the correction
into the placed member as everywhere else, and gives the newest base the top absorbed to the terminal alone as its
absorption merge. Built with spike 2's constructor model, then run through the **real** `proveGitDeliveryContribution`
and `adoptGitDeliveryChain` from package source: a disjoint base merged into the top with the fix on the first member
kept the chain base, shaped the terminal as absorption merge plus authored commit, closed complete with the guard
passing, proved the unselected middle member a mechanical reapplication, and adopted; the fix on a middle member
retained the first by id; two base merges across the window gave the terminal the newer; and a second correction after
the first had rebound retained the first member and proved the terminal with the previous absorption merge as its
before-predecessor. A rebuild over its own output reproduced every id.

**Overlap re-anchors the unlanded suffix, and the first member's rewrite advances the target.** When a member below the
terminal overlaps the base the top absorbed, construct re-anchors every unlanded member on it exactly as before
publication. Rematerialization must then rewrite the first unlanded member onto a base that is not the Delivery State
target, and two of its checks refuse that. Its precondition requires the snapshot's chain base to equal the target
(`suffix-rematerialization.ts:159-166`), refusing `snapshot-mismatch`; and every member rewrite it issues requests the
current target (`:206-216`), which the suffix rewrite requires to equal the current one
(`suffix-reconciliation.ts:636`), refusing `position-mismatch`. `recognizeDeliverySuffixRetarget` recognizes only a
first member moving under an unchanged target, so it is neither. So on a re-anchor the precondition accepts a snapshot
whose chain base — the re-anchored base the members are now built on — descends from the target and contains the first
unlanded member's recorded base, and the first unlanded member's rewrite requests that re-anchored base as the target —
an append-only advance, checked the way refresh adoption already checks its target (`readTargetAncestry`, refusing
`target-rewritten`). Every later rewrite then finds the target equal to the snapshot's chain base and requests it
unchanged, since the loop re-observes before each member (`:276-297`). Built at the operation layer against package
source: the suffix rewrite refused a requested advance `position-mismatch`, and beneath it a member rewrite carrying the
advance reserved, validated as the active operation, and applied; the intermediate state — target advanced, later
members still on their old predecessors — validated against the plan; and the next member's rewrite reserved and
applied. The precondition's half is read from source, not built. The newest base must contain both the target and the
first unlanded member's recorded base, which after a partial landing are different commits (below); where it does not,
the top has not absorbed the landing, and construct refuses naming the base merge into the top that clears it. What the
loop does not hold still is anything read from the chain base: after the first rewrite the target and the first unlanded
member's recorded base are both the re-anchored base, from which the recorded resolution reads empty — which is why the
proof reads its window from each member's own recorded predecessor (below).

**The contribution proof admits a re-anchored member's resolution, and recomputes it rather than trusting construct.** A
re-anchored member is not a mechanical reapplication of what it published wherever the base's recorded resolution
touched a path it or a member below it authored: there its content is the attributed version, not the three-way result,
and the real proof refuses such a member `contribution-diverged` or `contribution-conflicted` on exactly those paths. So
rematerialization's proof admits a divergence confined to the resolution paths where the rebuilt member's content equals
the attributed version, and discloses every such path. The proof computes the resolution set and the attribution itself,
from the top, the proved member's recorded predecessor, the protected base, and the published members; it never receives
them from construct, which is what it checks. Its attribution is the chain as construct's fold leaves it: the top's
version with every later member's own commits reverted, and a correction's with them only below the selected member,
since at and above it the fold carries the correction. Construct reverts the correction at every member and lets the
fold carry it back, and the two agree wherever the fold leaves a member above the selected one unchanged, since the
correction then reaches it only through its reapplication on the folded member below; where the fold would change it,
the later-member stop has stopped construct first. The model checks that agreement for a member carried across a break;
for a member that absorbs the base it rests on that argument, and on a test that runs it against the real proof. Its
window is that recorded predecessor rather than the chain base, because rematerialization re-proves every unselected
member on each pass of its loop (`suffix-rematerialization.ts:184-203`, `:276-305`) and the first member's rewrite moves
the chain base to the re-anchored one; a member's recorded predecessor moves only when that member is rebound — at its
own rewrite, or for the terminal at the tail's rebind (`suffix-rematerialization.ts:441-453`) — after which its proof is
trivial, so the window holds across the loop and across a re-entry. Modelled on the `4ae7872f35` shape: every member's
recorded predecessor read the whole resolution, the re-anchored base read none, and the terminal refused on its resolved
path without the admission. The admission applies at both proof sites: prepare's carried proof, and the suffix rewrite's
own per-member proof, which re-proves each unselected member raw after its ref moves
(`suffix-reconciliation.ts:707-710`, wired at `delivery-execution.ts:6544-6550`). A member admitted this way has
changed, so it joins the verification set with the selected one, its verdict taken from the pass before its own rewrite,
while its record is still its published state. The loop replaces its verdicts on every pass
(`suffix-rematerialization.ts:309`) and verifies the last pass's changed set (`:332`), by which point every rewritten
member's record equals its candidate and proves tree-equal, so an admitted middle member would drop out even from an
uninterrupted re-anchor; the verdicts accumulate across the loop's passes instead. A loop that starts over a mixed chain
cannot recover the verdicts the stopped loop computed, since every member it rewrote now proves tree-equal, so it adds
every unlanded member up to and including the one whose head its dependent does not yet record, found from the landed
prefix (`suffix-reconciliation.ts:126-138`) — conservative, and needing no durable record. A correction that supersedes
one still awaiting verification verifies the pending set verbatim (`suffix-rematerialization.ts:330`), so a member it
admits that the superseded correction did not would go unverified; it verifies instead the pending set unioned with its
own admitted members, and installs that union in place of the pending set it contains, which the install refuses today
(`review-fix-verification.ts:47-49`). Each rewrite's reservation still carries the pending set exactly and restores it
on completion (`operation.ts:448-453`, `:255-267`), so what the superseded correction was owed stays owed. An admitted
member's consent is construct's proposal: a published member whose attributed content differs from what it published is
exactly what construct proposes, and construct adopts nothing until the operator accepts, by resubmitting the stop's
resume action, which carries the proposal's digest. An interrupted drive needs no carrier for that consent. With nothing
moved it resumes rematerialization over the candidates the operator accepted, and the proof admits their members on
rebuilt content equal to the attribution it recomputes. With something moved it rebuilds, and construct, comparing
against what each member has published, proposes again whatever the stopped loop had not yet republished — one more ask,
accepted by resubmitting that stop's pre-filled action. Taking the accepted candidate as the witness instead was
rejected: once a provider refresh advances the records, a candidate not yet reaped is no longer the chain the operator
accepted. Built against the real proof: an unselected member re-anchored under a base that touched none of its resolved
paths proved a mechanical reapplication, and the re-anchored terminal refused only on the resolved path. The fix
response consumed at acknowledgement has to follow the member's moved base, which D8 carries (§ The correction
continuation).

**The terminal's carry proof had to change three times, and the first change is a defect today.** Rematerialization
proves every unselected suffix member, and the terminal is never selected, so it proves the terminal too — raw, through
the handler's `proveCarried`, with no lifecycle normalization. Its before-member is the terminal as Delivery State
records it, which `deriveDeliveryMaterialization` binds to the raw top, and every eligibility candidate — the terminal's
included — must carry the protected base's entry at every lifecycle path. So the proof refused `contribution-diverged`
on the lifecycle paths over a perfect chain, with no base movement at all; normalized, it accepted. That is the
2026-09-09 incident's third stop (§ Evidence base), crossed only by hot-patching `dist/cli.js`, and no test runs the
handler against real Git — handler tests mock its executor and every unit snapshot has a chain base equal to the target.
The proof now compares lifecycle-normalized. The second change is the disjoint case's: with the fix on the first member
and a disjoint base in the terminal, the terminal's proof with the rebuilt highest member as after-predecessor refused
`contribution-diverged` on the base's own path, and with the terminal's absorption merge as after-predecessor accepted.
The merge is admitted as that predecessor only when its first parent is the rebuilt highest member, its second is an
ancestor of both the protected base and the top, and its tree is the clean three-way absorption of the two outside the
base's recorded resolution and, on each resolved path, the attributed version the proof recomputes — the top's own, for
the terminal, since on this route no correction is placed on it. The constructed merge takes the member's version on the
resolved paths, so it departs from the clean merge-tree exactly there: built over disjoint movement, that merge-tree
always existed, since a conflict needs a lower member's path and that is overlap, and the constructed merge differed
from it on the resolved paths alone, each holding the top's own version. The third is the resolution: where the top's
merge of the base conflicted on a path the terminal authored, the real proof with the absorption merge as
after-predecessor refused `contribution-conflicted` on that path alone, and so did the proof over the same chain
re-anchored, whose terminal has no absorption merge; with the rebuilt highest member as after-predecessor it refused
`contribution-diverged` on that path and on the base's own path. So the proof takes the admission above, which for the
terminal reads the top's own version as the attributed one, and the structural rule stays beside it, because the base's
own path is not a resolution path. Every refusal left once the structural rule applied, on either chain, named a
resolution path and nothing else.

**The operator refresh is the route that clears an entangled chain here, and it was traced to reach an unregistered
stack.** `refresh execute` does not: it requires the `gh stack` extension and a registered native observation, refusing
`presentation-unregistered` before any reservation. But `refresh plan` falls back to operator-initiated mechanics and
returns a planned suffix, and `refresh adopt` checks no registration, tolerates external movement of open unlanded
members, proves each moved member a mechanical reapplication, and settles by rewriting the target to the observed tip
and re-chaining the recorded bases. It needs every unlanded request open on its chained base — the first on the target
ref, the rest on their predecessor's branch — which publication sets at creation and the host keeps by retargeting a
request when the member below it lands (observed as `AutomaticBaseChangeSucceededEvent` on #619, #620, and #580). Where
the restack conflicts — which an entangled chain's does by definition — nothing adopted it before this work unit:
without a selected member, adopt ran the strict proof and refused `contribution-conflicted`, and its consent interlock
was reached only through a selected review fix, which an unregistered stack's corrections never reach. D9 admits that
restack under consent, and admits the top's append-only movement the base merge left (§ Conflicting restacks onto a
moved base).

**A correction after a partial landing keeps the suffix on the base it was built on, until a re-anchor moves it.**
Traced: landing allows only the `merge` strategy and requires the landing commit's second parent to be the landed
member's head; it moves only the target, to the landing merge, and carries the members unchanged. So on an unlinked
stack the first unlanded member stays recorded on the landed member's head while the target is the merge.
Rematerialization's candidates are the private candidate refs past the landed prefix, and eligibility relates the first
to the tip: with the base unmoved, or moved disjointly, the relation is `diverged` with the merge base the landed
member's head, confirmed with `git merge-base --all` in a scratch repository. That chain base is not the target, so
rematerialization's precondition refuses a bare `snapshot-mismatch` — no remedy, no action text, passed through by the
handler and unmentioned by `deliver-stack.md`. The active-operation check refuses the same shape, since
`resolveDeliveryPredecessorHead` returns the target head for a member after a landed one, so an interrupted correction
cannot be re-observed. `recognizeDeliverySuffixRetarget` encodes the invariant both readers assume — the first unlanded
member's base is the target — and its only caller left when provider refresh adoption was split out (`1fb3f95d9`); the
native route establishes that invariant by restacking, and the unlinked route never does. So on the bound route the
chain base is the first unlanded member's recorded base, which is the target until anything lands, and both readers
accept a member after a landed one on either the target head or the landed member's own head, with the target's
containment of it checked. The chain base stays contained in the top, which adopted the highest member's ancestry at
publication, so § Decisions, 3's anchor read holds. `snapshot-mismatch` gains remedy text. The landing proof takes the
same stored base as its predecessor under the routed Errand, which makes the three readers agree. A re-anchor after a
partial landing advances the target from the landing merge to the newest base, which contains it whenever the top has
absorbed the landing.

### Required behavior

- Prepare or compare-and-swap rebuild the complete unpublished candidate chain from its member sources — the operator's
  cut list at the first cut, for the authoring-side recut, and for the recut a stopped binding owes under a revised
  plan, the chain as it stands afterwards, each member's range read from the predecessor it was built on — together with
  the placement operand and authoritative lifecycle exclusions. At the first cut the chain base is the newest base the
  top absorbed, and every member is anchored on it; afterwards it is the base the chain was built on, unless the overlap
  clearing re-anchors the chain.
- Check anchor compatibility before building anything: every base the sources carry is one the originating top contains,
  so a mechanically wrong anchor refuses — naming the member and the recut from the cut list — rather than being
  discovered at the eligibility close after a whole chain was built against it. A chain whose terminal matches no commit
  on the top's first-parent line has no source top, and refuses naming the recut too.
- Under disjoint protected-base movement, retain that chain base and return an **unchanged chain** when the existing
  cuts remain compatible, cut compatibility being § What the source shows, 4's per-member measurement, the same one
  the close applies. A newer base OID alone must not trigger recutting, and newer base-only bytes the originating top
  lacks must not be silently imported.
- When an unlanded member below the terminal authored a path that the movement to the newest base the top absorbed
  touches, or that the base's recorded resolution touched, re-anchor every unlanded member on that base; otherwise give
  it to the terminal alone, retaining every lower member. The recorded resolution is every path the top's own merges of
  that base since the chain base conflicted on or departed from the mechanical merge on, lifecycle paths excluded. Each
  such path takes the attributed version — the top's with every later member's own commits to it and the delta's
  reverted, wherever the delta is placed — at every member whose own range authored it or that sits above a member that
  did, a delta placed on a member not counting, members below its owner keep the base's version, and a resolved path no
  member authored goes to the lowest member that absorbs the base. A revert that conflicts stops as an entangled chain,
  naming the member and path, with that route's remedy: a plan revision before publication, the operator refresh around
  the set-aside correction on the bound route. Movement beyond that base that a member authored against refuses, naming
  the base merge into the top.
- Stop before adopting anything when a non-terminal member's attributed version of a path differs from what its source
  carries there, presenting every such member and path in one proposal under one digest — over the plan, the members,
  the source top's head, and each path's attributed blob — and naming the continuation that accepts it; re-running with
  that digest adopts the same objects, a stale digest stops again on the new proposal, and, before publication, a
  rebuild reproducing accepted content does not ask again, while on the bound route a rebuild asks again until the
  member is republished.
- Emit one authored commit per plan member — **n**, the terminal's eligibility vehicle included — each carrying that
  member's net contribution reapplied onto its new predecessor, with author and committer preserved and the
  co-authorship trailers of its range and of any delta placed on it carried forward, and, for the terminal alone,
  preceded by an absorption merge of the newest base the top absorbed when that base goes to the terminal. A published
  member's subject is the derived request identity without the stack position, and it derives no body, so an unchanged
  rebuild reproduces the same object ids.
- Compose the chain without the delta first, each member reapplied or carried on its predecessor and absorbing the base
  where it does, then fold the delta — the top's first-parent line after the source top — into the placed member and
  into every later member as it is reapplied on the folded member below, above the placed member only on the paths that
  member's own range changes, and on the bound route stopping instead where that would change a later member (below);
  with no placement, into the terminal. A delta that absorbed a newer base splits — the absorption where the overlap
  clearing puts it, the authored remainder to the placed member — the split point taking, on each path the delta's base
  merges conflicted or departed on, the top's version with the delta's own non-merge commits to it reverted newest
  first, a commit and its recorded revert dropping out together. A revert that conflicts stops as an entangled
  correction naming the placed member and path, whose remedy on either route is to revert the correction on the top,
  re-apply it after the merge, and continue. The terminal's absorption merge takes the member's version from before the
  remainder is folded.
- Across a chain the bound route's rewrite loop left mixed — from the first unlanded member whose recorded predecessor
  is not the head of the member below it, the terminal included until the tail's rebind — carry each range by a
  three-way merge on its recorded predecessor, taking the attributed version on the member's share of the recorded
  resolution read from that predecessor up to the base the members below the break absorbed; a conflict outside it stops
  for its resolution as any conflict composing a member does. While the chain is mixed, advance the source top past the
  top's first-parent commits the member below the break already carries — a normalized tree equal to its first parent's,
  a base merge whose base that member contains, a change whose cherry-pick onto it is empty — stopping at the first it
  does not. Read each non-merge commit it passes hunk by hunk, by three-way merges, against the break's recorded
  predecessor re-anchored on the base the members below the break absorbed — on each path the base moved in between, the
  record merged with that base over its own base, a path where that merge conflicts keeping the record as it was — and
  keep what that record never held in the delta, folded at the placement and undone on the top for attribution, counting
  a path whose carried part does not merge back onto the commit's parent as never held; where undoing it conflicts, stop
  naming the path, with the later-member stop's remedy. With nothing moved the result is the chain the stopped loop was
  building, object for object; a fold reaching a member carried across the break takes the later-member stop there.
- Stop, with nothing adopted, on any conflict composing a member — reapplying or carrying its range, folding the delta
  at the placed member or a later one — naming the member, the step, and the paths, and prepare that member's resolution
  workspace under construct's own sub-path of the plan's resolution path family, holding the composition's two sides
  merging over its base with Git's conflicted result, and replacing one that holds another composition — removing
  construct's workspaces by force, only there and only as a detached worktree registered at that path. On the continue,
  import the resolution committed there on the two named sides, check both parents, record it as content under that
  sub-path against the composition's three input trees, and remove the workspace; take a recorded resolution wherever
  the identical composition recurs — a reapplication's before the member's fold, a fold's as the member's content after
  its whole fold — and remove the records, and every workspace construct left, at the last bind. Before publication,
  take the corrected top's normalized tree at a conflicted terminal rather than stopping.
- On the bound route, admit a later member's resolved reapplication where every conflict the contribution proof finds is
  resolved by a resolution recorded for that exact composition and the member's content is that resolution, rendering
  the stop to the agent as its reapplication alone — its published change on the corrected predecessor, never the top's
  version — and disclosing its conflict paths and every path where it departs from the mechanical composition, and
  entering the member in the verification set, its prior approval left to review readiness at landing, where it does not
  carry; keep the records until the rematerialization tail completes, which removes them. Stop before adopting anything
  where a fold would change any member but the selected one, cleanly or through a conflict, a member that absorbs the
  base or is carried across a stopped loop's break included, read at the fold rather than left to the contribution proof
  — the later-member stop — naming the member and the paths, and, where the selected member changed, the split on the
  top: revert the correction, re-apply the selected member's part and continue, and deliver the rest as terminal work;
  where it did not, the pending review-fix authority it cannot discharge, which needs the Owner's direction.
- Verify before adopting anything that each authored commit changes only paths its member authored — the authored read
  over its source range, plus the non-merge commits of a delta placed on it, plus the recorded resolution's paths on a
  re-anchored first member — and refuse terminally, as a constructor defect with nothing adopted, when one does not.
- Bind each constructed member into the existing private candidate namespace with its paired candidate checkout,
  so the pre-publication review gate can read it, and so the chain is referenced from the moment it exists.
- Observe every member's candidate pair **before binding any**. A dirty, foreign, or attached checkout, or a
  half-present pair, refuses with nothing adopted — the clean-tree precondition checked up front, the way `git
  rebase` refuses to start over a dirty tree and stacked-change tools check for uncommitted changes before a
  restack. It is the same read the coordinator makes per member at bind time, repeated ahead of the first write
  rather than relocated: the bind-time read stays, since the provider-refresh route calls the coordinator unchanged
  and the stop-and-resume path below depends on it.
- Refuse a rebuild a candidate checkout cannot be reset for by naming the dirty paths observed, separating
  untracked residue from tracked modification because their remedies differ, and stating that re-running resumes.
  This is the one place the reused primitives do not suffice as they stand: the observation port collapses a
  non-empty status read to a bare `dirty`, and the coordinator carries it on a string-typed reason, so both widen to
  carry the paths. The data is already collected and discarded — the status read distinguishes untracked from
  tracked.
- On the bound review-fix route, after the authorized top correction is clean and committed, rebuild the selected member
  with the correction folded into it and every dependent member reapplied on it, a fold that would change a dependent
  taking the later-member stop, from the Delivery State member records with the first unlanded member's recorded base as
  chain base, dispatched by the correction controller while D3's stale arm, the per-member guard, or the member walk's
  `wrong-predecessor` over the pairs a binding stopped here left refuses. The overlap clearing applies there as before
  publication. A re-anchor's newest base must contain the Delivery State target and that recorded base, and construct
  refuses naming the base merge into the top when it does not; a published member whose attributed content differs from
  what it published is proposed, and the acceptance is the consent its republication needs (§ How the bound correction
  route reaches the constructor).
- At correction routing, observe the route before the continuation's pending selected-refresh interception and apply the
  interception only on the provider-refresh route, so a correction whose rewrite loop stopped on an unregistered stack
  re-enters through the rematerialize route's projection: rematerialization while the loop's candidates still close
  eligible, construct over the mixed chain once something has moved. Admit as still current a pending approved review
  response whose chain's first break lies above its selected member when the reviewed head is an ancestor of the break's
  recorded predecessor.
- On a re-anchor, accept in suffix rematerialization's precondition a snapshot whose chain base, the re-anchored base,
  descends from the Delivery State target and contains the first unlanded member's recorded base, and request that base
  as the target on the first unlanded member's rewrite; admit, on that rewrite only, a requested target that descends
  from the current one, checked as refresh adoption checks its target and refusing `target-rewritten` otherwise; every
  other requested target must still equal the current one.
- Prove the terminal's carried contribution lifecycle-normalized, taking its absorption merge as its after-predecessor
  where it carries one, admitted only when its first parent is the rebuilt highest member, its second is contained in
  the protected base and the top, and its tree is their clean three-way absorption outside the base's recorded
  resolution and the top's own version on each resolved path, no correction being placed on the terminal on this route.
- Admit in rematerialization's contribution proof, for every unselected member the terminal included, a divergence
  confined to the base's recorded resolution where the rebuilt content equals the attributed version — the top's own for
  the terminal — computing both from the top, the proved member's recorded predecessor, the protected base, and the
  published members rather than receiving them, so the window holds across the loop's re-proofs and a re-entry; apply it
  at both proof sites, prepare's carried proof and the suffix rewrite's per-member proof after the ref moves; disclose
  every admitted path and enter every admitted member in the verification set, taking each member's verdict from the
  pass before its own rewrite so the verdicts accumulate across the loop; on a correction superseding one still awaiting
  verification, verify the pending set unioned with the admitted members and install that union in place of the pending
  set it contains, each rewrite's reservation still carrying the pending set exactly; and on a loop that starts over a
  mixed chain, enter every unlanded member up to and including the one whose head its dependent does not yet record.
- After a partial landing, accept a first unlanded member recorded on the landed member's own head as well as on the
  target head — in suffix rematerialization's precondition and in the active-operation predecessor check — with the
  target's containment of it checked, and give `snapshot-mismatch` a remedy.
- Replay converges. Conflicts, dirty or foreign checkouts, moved authority or public heads, stale authorization, and
  incomplete normalization — every condition observable before the first write — stop or refuse **without a partial
  adopted chain**.
- A conflict stops with its exact member and that member's resolution workspace, and leaves the old chain usable:
  objects are constructed first, so a conflict anywhere in any member's composition stops before anything is adopted.
- A failure partway through binding — a checkout that turns dirty or a candidate ref that moves after the up-front
  observation — stops and resumes rather than rolling back, which is the stacked-change idiom: a restack that fails
  partway leaves the lower branches restacked and finishes with a continue. The pairs already bound stay bound, the
  member it stopped on binds nothing, and the unbound remainder stays reachable before publication through the binding's
  record (below), and on the bound route construct builds it again from the same inputs, object for object. The chain is
  then **mixed** — new lower members over an old suffix — and prepare refuses it `wrong-predecessor` rather than
  admitting it — the member walk's emitter, bare today, which D4 gives the remedy that clears a mixed chain on each
  route: before publication `construct --continue`, which binds the chain construct recorded before binding, and on the
  bound route construct, which the projection owes on this refusal and which rebuilds from the member records; either
  converges, the continue binding that chain as it was built, composing nothing, and construct binding the chain it
  builds over the pairs as it observes them; a pair already at its constructed coordinates returns
  `already-rematerialized`, a pair at its old coordinates is rewritten and reset, and a pair at neither refuses
  `candidate-pair-moved` for the next run to re-observe. No all-or-nothing batch is claimed: that would be more exacting
  than the idiom, and a ref transaction could not deliver it anyway, since each pair's checkout half is a worktree write
  no ref transaction covers.
- Before publication a stopped binding is continued, never re-run with other operands. There construct reads the private
  candidates it binds, so a binding that stops leaves construct's own source mixed. Every member is constructed before
  the first binds, so a binding that stops has already built the whole chain, and the continue binds what remains of it
  rather than constructing it again. Before it binds the first member construct records the binding: one ref in the
  plan's candidate namespace, under a leaf no member's slug can take, at a record commit whose parent is the constructed
  chain's terminal — so every member it built stays reachable — and whose message carries the placement and the plan's
  digest. The ref is created only where none stands and replaced or deleted only against the value read, by
  compare-and-swap like every other ARC-owned write, through primitives of its own, since the candidate ref primitives
  admit only a member's slug as the leaf and rewrite only a ref that stands (`git-materialization.ts:10`, `:89-98`,
  `:115`, `:152-160`), and construct deletes it when the last member binds; it holds the chain for the one operation, as
  `git rebase --update-refs` holds each branch's rewritten commit until it writes the refs at the end. While the record
  stands, `construct --continue` composes nothing: it binds the recorded chain's remaining members, re-observing each
  pair as binding always does, so recorded state alone decides what it binds, and the agent's part is to clear what
  stopped the binding and run it; any other construct run refuses with nothing done, naming it, as `git rebase` refuses
  while one is in progress and names its `--continue`. A correction committed on the top after the stop is the next
  construct's: the continue binds the chain as it was built, § D3's stale arm then names construct for the moved top,
  and construct over the completed chain places the new correction where it is given. A plan revised since the stop is a
  new chain, so a record under another plan digest is neither continued nor read: construct given the revised plan's cut
  list deletes the record and cuts from the list, as at the first cut, and any other run refuses with nothing done,
  naming that recut, which re-places what earlier constructs placed, as any recut from the cut list does. Constructing
  the stopped binding again over the mixed chain it left, the first reading, was rejected (§ Member boundaries are an
  operand, not a derivation). There is no abort. The pairs already bound stay bound, and dropping the record alone would
  hand the mixed chain to whatever operands came next — what git-spice's abort of one interrupted branch leaves — which
  is what the record exists to prevent; restoring every pair, as `gt abort` restores a whole restack, would need each
  pair's old coordinates and a reverse bind, for a rare race whose continue always completes. A conflict stop, which
  comes before any bind, needs none: nothing was recorded and the previous chain stands, so it is abandoned by not
  continuing, and construct's next run to complete removes the workspace it left. A stopped binding's complete outcomes
  are the continue or a revised plan's recut; the reaper removes an abandoned record with the rest of the plan's residue
  (below).
- On the bound route a stopped binding is constructed again. There construct reads the member records, which binding a
  candidate pair never writes, so a binding that stops leaves construct's source whole. Prepare's member walk refuses
  the pairs it left `wrong-predecessor`, the projection owes construct on that refusal as on D3's stale arm, and the
  controller dispatches it with the selected member, as always; construct rebuilds from the member records and binds
  over the pairs as it observes them. With nothing moved that is the stopped chain again, object for object, its unbound
  objects recreated rather than kept reachable, and nothing is recorded, refused, or handed to the agent. A selection
  that changes before rematerialization publishes a chain construct built — after a binding stopped here, or any stop
  between the two — is placed afresh, since construct reads the published members: the whole unpublished delta goes to
  the new selection, where a correction for a member below it folds in with no stop and one for a member above it stops.
  Whether one correction may supersede another still unpublished is disposition supersession,
  `review-signal-convergence`'s (§ Coordination). The rematerialization loop records nothing either and builds no chain
  ahead of its rewrites, so a construct over a chain that loop left mixed reads it by the carry and advances by the
  cherry-pick test (§ Member boundaries are an operand, not a derivation), and there the later-member stop keeps an
  uncarried part out of any member but the selected one. That leaves two boundaries, stated rather than closed: after
  such a loop stopped and something moved, a correction touching the line beside a later member's stops at the selected
  member for one more resolution; and a selection that changes before publication is placed afresh.
- Reap the plan's resolution path family — construct's workspaces, removed by construct's rule, by force only at its
  sub-path and only as a detached worktree registered there, and its recorded resolutions — and a stopped binding's
  record, through the record's own delete, with the rest of the plan's residue.

**Substrate contracts versus tracked-tier projection.** Coordinate production today normalizes trees against lifecycle
and Candidate records, because those artifacts ride the work unit's code history, and it reapplies each member's net
contribution as a fresh commit because a normalized tree is not any commit the branch already has. Both are tracked-tier
projection. The storage direction schedules their retirement (`cohort-state-storage.md` § Storage-coupling register, the
stacked-delivery terminal-top row, and ADR-035 Decision items 3 and 9): once operational state materializes off-branch,
the exclusion set empties, members become ordinary interior refs of the work-unit branch, and restacking a published
stack passes to the provider. What retires with the projection is therefore more than a filter — lifecycle
normalization, net-contribution reapplication, the absorption merges and the attributed resolution that places them, and
the commit construction built on them (the derived subject, byte-exact authorship, the co-authorship union) all go,
because an interior-ref member is an existing commit rather than a constructed one.

What survives is the verb's contract rather than its interior: the typed per-member result, degenerating to cutting and
binding refs; the member-boundary operand and its seam; the placement operand naming the member a correction belongs to;
the anchor and cut compatibility predicates eligibility applies at both of its boundaries; the member-source rule that
reads each range from the predecessor it was built on; the up-front pair observation and stop-and-resume binding with
its continue; compare-and-swap on every ARC-owned ref write; and member-boundary verification, which the storage
direction names as a substrate-independent contract alongside the delivery-typed terminal-authorization arm. The
rebuild-specific guarantees — the retained chain base under disjoint movement, the overlap clearing, the conflict stops
and their resolutions, the later-member stop, and both entangled stops — hold for as long as ARC reconstructs members,
and lapse with the reconstruction rather than migrating anywhere.

**Author the constructor so the retirement is a removal rather than a rewrite.** Two constraints carry that. The
exclusion set reaches the constructor through one resolver seam the constructor does not own, never as an inlined path
list; today's supplier is `resolveCurrentLifecyclePaths`, and the storage move is what empties it. And the constructor's
stages stay separable — cut the member boundaries, compose each member's tree, write its commits, bind the pair — so the
retirement deletes the middle two and leaves cut-and-bind behind the same verb, rather than requiring the verb to be
rewritten around a different shape.

A clean, unbound stack reaches exact publishable coordinates through one typed operation with **no per-member
hand-authored Git steps**. The constructor does not claim to make tests instantaneous or to auto-resolve a semantic
conflict — the 2026-09-13 incident's 38 minutes went largely to semantic conflict resolution after an upstream
test-file extraction, and to finding post-cut changes that belonged in specific members.

**Prior intent this restores.** The completed `delivery-native-stack-composition` design explicitly records that base
movement before materialization is an ordinary work-unit base merge followed by member verification reruns, commits
that the protected base is never frozen, and budgets **no manual recuts**. It later exposed the typed `authoring
rematerialize` and `authoring rebind` verbs, but both require an already-bound Delivery State revision and were
scoped to public review-fix replay. The unbound initial-publication case was neither implemented nor recorded as a
deferral — that work unit's own initial publication preceded its late exact-tree gate-admission amendments, so its
dogfood concentrated on bound correction and landing recovery and never exercised this final prepublication path.

## The correction continuation

Two refusals stand between an approved member fix and the rebuild, on the route's ordinary path rather than on base
movement, and every stacked delivery so far crossed them by hand. They came from `delivery-correction-convergence`'s
re-cut (§ Coordination) and are D8. Traced from source on 2026-09-22 against `main` at `1e198d444`, with the
load-bearing lines re-read. A third change rides with them, because this design makes it reachable: the fix response
across a change to the selected member's base (below).

**The landed-prefix read.** The continuation's `readLandedDeliverableIds` calls the public `position` command at three
sites: the `correction-routing-required` branch, inside correction preparation, and the verification-required branch
when a selected refresh is pending. Public position observes in `review-fix` mode and refuses
`review-fix-routing-required` whenever the observed facts carry `terminalAuthoringMovement`. In that mode no local head
is read — local heads are filled only in the `review-fix-local*` modes — so the movement is a **pushed** append-only
advance: the remote head past the bound head, the open top request's head equal to it, and the bound head its ancestor.
The continuation reads the refusal as no position at all and stops `review-fix-position-unavailable`. Its own record
effects produce that advance: record-effect settlement commits and pushes staged records on the top, the
acknowledgement's boundary carry is one such commit, the operator's applicability selection is another, and a top that
merged `main` is one too. An existing continuation case asserts exactly that stop after acknowledgement, carry, commit,
and push, as an ordinary assertion. On the rematerialize route the operator's correction is a local commit the read does
not see, so it passes until the operator pushes first.

Every downstream step already observes tolerantly — plan, publish, rematerialization, refresh — and the facts keep the
state's members under the movement, so `deriveDeliveryPosition` still derives the landed prefix exactly; the one
blocker is the explicit check in the position command. So the continuation reads through an internal landed-prefix-only
arm of the same observation, passed through the command's internal context rather than a new public field. It is
read-only; every mutation keeps its expected-state-revision check; non-append-only or ambiguous movement still yields no
facts; and substantive movement is still refused later, since reconcile without a selection requires a current
Candidate and the acknowledgement checks its target. The alternatives, declined: rebinding the terminal before the read
refuses `terminal-publication-required` when the checkout is ahead of an unmoved request head — the rematerialize
route's own legitimate unpushed correction — and a pushed operator correction draws `candidate-not-current`, so it
needs gating of its own; and restoring the `findExactPendingSelectedRefresh` gate `38bd7bc7c` removed feeds an empty
prefix and reverts that change's `review-fix-route-mismatch` for a stale landed member. Public position keeps its
refusal, and its pinned probe stays with `delivery-correction-convergence`'s record-only scope (§ Coordination).

**The first acknowledgement's boundary carry.** The first correction never consults the boundary until its
acknowledgement, whose carry (`carryDeliveryReviewFixPublicBoundary`) accepts only a `delivery-status-required` source.
Publication writes `publication-pending` — `arc publish` claims the boundary with `changeRequest: null`, before the
change request exists. The move to `delivery-status-required` is projected in two places and written by neither on this
path: attestation at `Integrating` projects it through `projectCorrectiveDeliveryStatusBoundary`, which accepts a
`publication-pending` source, but only stages its paths and refuses while verification is pending; checkpoint
composition projects it in memory, under a comment saying no writer clears the stored locus. So the acknowledgement
refuses `public-boundary-mismatch` before any write, and the driver surfaces it as a stopped effect. Every continuation
fixture writes the future locus directly, and no test pins the refusal.

The carry now also accepts a `publication-pending` source under the same reservation, Candidate, and digest checks,
emitting the corrective shape through `projectCorrectiveDeliveryStatusBoundary`. The carry already composes
`projectDeliveryPublicReviewContinuation`, which refuses unless every member holds a change request, so the locus
advances only where publication actually happened. One function serves the acknowledgement, the carry port, and
crash-recovery reconstruction, whose check requires the current locus to be `delivery-status-required` — the new output
— so recovery stays provable. The advance rides the acknowledgement's existing record commit. Dispatching attestation
first was declined: it must run before the route's mutation because of the `state-not-idle` refusal, needs the task list
closed, stages a boundary no captured expectation covers — so reconstruction yields `record-effect-recovery-unprovable`
— and adds a pushed top commit of its own, which the landed-prefix read then refuses.

**The fix response across a base transition.** Re-anchoring on the bound route moves the selected member's base (§ How
the bound correction route reaches the constructor), and a delivery-member review target pins that base as its diff base
(`composeDeliveryMemberTarget`). Acknowledgement builds the response's new target from the **reviewed** target's diff
base plus the member's current head and tree (`advanceDeliveryReviewFixResponse`), while the replay after it checks the
recorded target's diff base against the member's current recorded base, and `arc review respond` composes the target
from that base. The two agree only while the selected member's base does not move, which holds for every correction
today, so the divergence is latent; once the chain re-anchors the replay refuses `review-fix-response-replay-stale` on
every re-entry. Consumption would refuse first regardless: `consumeFixAuthorization` requires the old and new targets to
share their diff base. So acknowledgement composes the new target the way respond does, from the Delivery State member's
current base and head, and consumption admits a changed diff base for `delivery-member` targets only when the new one
equals the member base the caller supplies from Delivery State. Errand and Candidate targets keep strict equality, and
so does respond's own consumption, which records a response only where acknowledgement has not — within the drive
acknowledgement records it first and respond replays it. The hosted target names the repository, request, and head,
never a base, so hosted settlement is unchanged, and the request binding and the vehicle still carry the member's
identity. It lands in D8 because D8 already owns the acknowledgement's routing and lands before D4, whose re-anchor
makes it reachable; `review-signal-convergence` rewrote the same review-gate files and reconciles them when it
integrates (§ Coordination).

**Tests.** A record-only pushed top advance plus an approved lower-member response driven to authoring; a
non-append-only top advance still refused; a landed selected member under movement still refused; public position still
refusing under the same advance; the ordinary assertion above rewritten to the continuation proceeding; the carry from
`publication-pending`, and its refusals for a member without a change request and a mismatched reservation;
reconstruction from a `publication-pending` before-boundary; one continuation run from the boundary publication actually
writes; an acknowledgement after the selected member's base moved, recording a target on the new base that the replay
then accepts; and consumption refusing a changed diff base for an Errand or Candidate target, and for a delivery-member
target whose new base is not the one supplied.

## Conflicting restacks onto a moved base

**Settled 2026-09-22: this work unit takes it, as D9.** The earlier lean routed it out as rare. That rested on a
frequency read that counted only how often a top absorbed `main`, and it was wrong. Re-running the three-way merge of
the recorded parents of every delivery refresh and absorption merge since 2026-08-28 shows 34 of about 93 conflicting,
so each of those recorded merges carried a resolution. Most are top absorptions, which the terminal-conflict route
already handles. The unlanded-member case is `ed59db877` (`evidence-applicability`, 2026-09-13): member 2 merged member
1's landing merge, which carried `main` content member 2 never saw, conflicted on `run-errand.md` (both copies),
`scripts/review-gate/status.ts`, and `review-fan-out-lifecycle.test.ts`, and was resolved by hand outside ARC with no
`Context:` footer. In ordinary parallel operation it recurs, and the goals this work unit serves — idiom alignment, less
friction, expected wall clock — put it on the critical path. Without it, a published stack whose restack conflicts is
wedged in either shape: the routed Errand's refusal at landing names a remedy that clears only a clean restack, and on
the bound route an entangled chain has no other remedy (§ The constructor).

**What each route does today.** Traced by two independent reads; the load-bearing lines were re-read against source.

- **Registered stack, whole-stack refresh (`complete-remainder`).** `refresh execute`
  (`delivery-execution.ts:4734-4964`; `RefreshExecuteSchema` at `:763-769` has no consent field) reaches
  `executeDeliveryProviderRefresh` (`provider-refresh-execution.ts:301-684`) and the GitHub adapter's `prepare`, which
  runs `gh stack rebase --upstack` (`github-refresh.ts:1128-1131`). On the provider's conflict exit,
  `absorbProviderHistoryCollision` aborts the rebase and merges the member with its refreshed predecessor (`:684-702`);
  on conflict it prepares a detached resolution workspace (`:299-338`) and returns `content-conflict` with no remedy
  text — the only guidance is `review-fix-driver.ts:151-182`, reached only from `review-fix continue`. On the rerun,
  `adoptResolutionWorkspace` (`:340-381`) checks the resolution's parents are exactly the recorded head and the
  refreshed predecessor, rewrites the operator's local member ref, and removes the workspace. Then
  `provider-refresh-execution.ts:451` refuses `conflict-resolution-mismatch`, because a locally resolved member is
  admitted only in `dependent-suffix`. Every rerun re-imports the same resolution and refuses again.
- **Why the restriction exists.** `5f5065faf` (2026-09-01, "resume locally resolved provider conflicts") implemented
  `delivery-native-stack-composition`'s 2026-08-27 amendment, which admitted "an operator-resolved dependent" of a
  selected correction and excluded "a generalized approval record". Verification of the conflicted dependents rode the
  selected correction's continuation; base movement has no correction for it to ride.
- **Reservation and settlement.** Approvals ride only `reviewFixVerificationDeliverableIds`
  (`provider-refresh-execution.ts:534-542`), which `operation.ts:229-231` forbids without a selected member. Settlement
  re-derives the approved set from the reservation and requires the conflicts it re-finds to equal it exactly
  (`suffix-reconciliation.ts:460-470`); with none, it strict-proves (`:472`) — after the members were pushed.
- **Later-member reuse.** `conflictCandidateReuse` (`github-refresh.ts:440-530`) checks a retained refreshed predecessor
  by computing its mechanical tree over its own predecessor's recorded head — the recorded target, for the first member
  (`:483-499`). After the target moved, that tree would not match the retained candidate, and the chain fallback needs
  two-parent candidates a provider rebase does not produce. Read from source, untested.
- **Adoption, either shape.** `refresh adopt` reaches `adoptExternalDeliverySuffixRefresh`
  (`suffix-reconciliation.ts:755-905`). Its consent arm (`:765-773`, `:832-864`) requires a selected member under the
  `dependent-suffix` scope. A selected member exists only through `findExactPendingSelectedRefresh` (`:782-795`),
  written by review-fix publication on the provider-refresh route (`review-fix.ts:775,787`), which an unregistered
  stack's corrections never take (`review-fix.ts:405-415`), and otherwise left only by a rematerialization loop stopped
  partway. Without one, adopt strict-proves (`:868-870`) and the handler relabels the result `contribution-conflicted`
  (`delivery-execution.ts:4967-4984`). Adopt accepts rebase- and merge-shaped restacks alike, since the proof compares
  trees and falls back to a unique merge base (`git-contribution-proof.ts:137-157`); it requires every open request
  chained on its predecessor (`provider-refresh-observation.ts:117-128`) and binds no plan output. After a partial
  landing the subject starts at the first unlanded member (`provider-refresh-observation.ts:30-66`), whose request the
  host has retargeted to the target, and the proof takes that member's recorded base — the landed member's head — as the
  before-predecessor (`delivery-execution.ts:4507-4529`), so the `ed59db877` case reaches the consent arm once it admits
  a conflict.
- **The proof.** `proveGitDeliveryContribution` (`git-contribution-proof.ts:89-127`) accepts tree equality; otherwise it
  merges the old member onto the new predecessor, and a conflict refuses `contribution-conflicted` with the conflict
  paths (`:109-111`) before the operator's tree is read, discarding the conflicted tree `readMergeTreeComposition`
  returns. So nothing relates a resolution's edits outside the conflict paths to anything.
- **The consent input.** `RefreshConflictResolutionSchema` (`delivery-execution.ts:697-707`) carries `planId`, `scope`
  (the union `dependent-suffix | native-suffix`), `expectedStateRevision`, `observedSuffixDigest` — a canonical digest
  of the observed snapshot, every member's head and tree — and `conflicts`; the stop also returns
  `externalRefRestorations`. The post-landing work unit authored `native-suffix` as a distinct arm rather than widening
  the shared one, reasoning that relaxing a constraint the provider surface asserts, to fit a different caller, is
  protection erosion.
- **Review afterwards.** The review gate proves the member from its reviewed head
  (`git-review-contribution-applicability.ts:113-155`); a conflicted proof yields verdict `interaction`, state
  `decision-required`, next action `request-authority` (`review-contribution-applicability.ts:255-272`), and the prior
  approval does not carry. The Owner then chooses `covered` or `review-required` (`review-gate/status.ts:450-478`;
  `review-applicability-resolution.ts:295,309`). Nothing shows the resolution itself.
- **A top that moved.** A base merged into the top is append-only movement of the terminal past its bound head, and no
  refresh arm without a selected member observes through it. Only the terminal-remedy and review-fix modes pass the
  terminal an append-only allowance (`delivery-execution.ts:4433-4441`); the exact and refresh-adopt modes pass none, so
  the terminal observes inexact once its remote head moves (`delivery-position-facts.ts:205-216`, `:427-430`) and
  `refresh plan` refuses `position-mismatch` (`delivery-execution.ts:4819-4824`). `refresh adopt` refuses the movement
  without a selected member (`suffix-reconciliation.ts:795-797`), and past both, any restack leaves the terminal's
  absorption owed (`:228-236`), whose preflight compares the checked-out top with the recorded terminal (`:872-883`) and
  refuses `top-moved` (`chain-absorption.ts:276-278`). Registered complete-remainder execution refuses the movement
  outside the dependent-suffix scope (`provider-refresh-execution.ts:326-329`). The exclusion is written rather than
  accidental: `delivery-native-stack-composition`'s 2026-08-26 amendment carried the movement through the registered
  review-fix refresh alone and stated that ordinary refresh planning and adoption and complete-remainder execution
  "remain exact", giving scope as its only reason. A stack whose top merged `main` — two of the five so far — therefore
  loses every refresh arm without a selection, and an entangled chain's remedy is exactly such a restack.

**Industry idiom (external research, sourced).** Every stacked-change tool stops at the first conflicted branch, lets
the operator resolve and stage, and continues: `gh stack rebase` exits 3 and takes `--continue` or `--abort`; Graphite
`gt continue`; git-spice `gs rebase continue`, which re-runs the scoped command and skips branches already restacked;
Sapling `sl rebase --continue`. ghstack re-submits after a plain rebase, and Jujutsu records conflicts in commits and
never stops. Hosts converge on an approval surviving only an unchanged diff against the merge base: GitHub keeps
approvals across a base update that introduces no new changes and dismisses them otherwise (changelog, 2023-06-06);
Gerrit copies votes across `TRIVIAL_REBASE` and `NO_CODE_CHANGE` but not across a conflict-resolving rework; GitLab
removes approvals on new commits. The idiomatic view of a merge's resolution is `git show --remerge-diff` (Git 2.36+),
which diffs the automatic merge against the recorded one; for a rebase-shaped restack it is `git range-diff`. git-spice
issue #622 records the cost of a tool not recognizing a restack the operator finished outside it.

**Decisions.**

1. **Consent follows who made the move.** On a registered stack ARC made it: the resolution is authored in ARC's
   workspace on the exact parents ARC named, and the rerun is the continue, so the whole-stack scope admits a locally
   resolved member on the selected scope's terms, with no digest stop. On adoption the operator made it: the existing
   digest-bound stop runs under a third `ConflictResolutionScopeSchema` arm with no selected member, following the
   post-landing precedent.
2. **Disclose rather than confine.** Keep the composed tree; each admitted member's disclosure lists its conflict paths,
   separately every other path where the resolution departs from the mechanical composition, and the command that shows
   the resolution. Every consent arm's arbiter reaches the same proof, and the collector is shared, so the selected
   scope's consent and the native post-landing arm's gain it too. Refusing edits beyond the conflicts was rejected: a
   semantic conflict routinely needs one — an interface the base renamed, used elsewhere in the member — and each would
   need a separate member correction.
3. **A distinct reservation field, and no obligation.** Members admitted without a selection get a field of their own;
   settlement requires the conflicts it re-finds to equal it. No pending verification is written — the post-landing work
   unit's § D6 precedent — and review readiness on the exact head re-admits the member at landing. Neither shipped
   exclusion is crossed.
4. **Two latent defects corrected with it:** the import loop, which admission ends — reruns already re-import across
   stops, as the selected scope's cascading-conflict integration case shows (`github-provider-refresh.test.ts:1064`, two
   members resolved across two stops, both admitted) — and the later-member reuse, reproduced before it is fixed and
   fixed by checking against what the refresh observed.
5. **The whole-stack conflict stop gains remedy text**, and `deliver-stack.md` gains the matching step beside the
   adoption consent stop it already has.
6. **The native post-landing arm gains the same disclosure.** Settled 2026-09-22: folded here rather than captured
   apart. Its collector wraps the shared one (`native-landing.ts:1233-1265`) and its arbiter is the same proof
   (`delivery-execution.ts:4233`), so the disclosure reaches it with the proof change; its scope, its digest, and its
   settlement under the held reservation stay as shipped, and `deliver-stack.md` § Settle a disclosed suffix collision
   renders the disclosure.
7. **The refresh arms without a selection admit the top's append-only movement, read the way construct reads a delta.**
   `refresh plan`, registered complete-remainder `refresh execute`, and `refresh adopt` without a selected member
   observe the terminal under the append-only allowance the review-fix modes use and settle it the same way: the live
   top is the absorption baseline, and only the final suffix-plus-top write installs the terminal coordinate. What the
   movement carries is split as construct splits a delta (§ Member boundaries are an operand, not a derivation). The
   top's first-parent merges whose second parent the protected base contains are base absorption, and their recorded
   resolution — this reader's window starts at the recorded terminal — is disclosed. Commits touching only lifecycle
   paths are records. The top's content over the split point — the base's absorption into the recorded terminal, read by
   the same attribution — lifecycle paths excluded, is the authored remainder. A commit and its recorded revert net out,
   neither records nor remainder, and an entangled correction counts as remainder, its refusal naming the set-aside. The
   arms admit when that remainder is empty or no non-terminal member is outstanding; otherwise they refuse naming the
   commits, the paths, and both routes — terminal work through Candidate verification, or the member correction — as
   `correction-route-ambiguous` already does. The refusal is what keeps a refresh from installing an unfolded member
   correction into the terminal binding, where construct's delta would then start past it and never place it. A
   correction set aside by a revert on the top nets to an empty remainder, which is the shape the entangled chain's
   remedy takes. Reading the resolved paths as disclosed resolution instead was declined: a correction confined to them
   — a fix to another hunk of a resolved path, committed before the merge — would reach the terminal binding unplaced,
   where the split refuses it. The movement is disclosed rather than consented to, because the top's authoring is the
   operator's own and `delivery-native-stack-composition` already admits it. This supersedes that amendment's "remain
   exact" for these three arms; public position and every unproved movement stay exact.
8. **Delivery entry reads the top's movement the same way.** Entry inspection reports `correction-route-ambiguous` when
   the terminal delta carries non-lifecycle paths while a non-terminal member is outstanding, and it reads that delta as
   a raw tree diff from the recorded terminal to `HEAD` (`classifyGitDeliveryTerminalDelta`), so a top that only merged
   `main` reads as carrying content and stops ambiguous on an ordinary integration reconcile. It takes the shared
   authored-remainder reading instead: base absorption and records carry nothing, and only an authored remainder is
   ambiguous. A named scope expansion — the reading already exists for the refresh arms, and leaving entry on the raw
   diff would stop the ordinary base merge before either route runs.

**Tests.** On a registered stack, over real Git with the provider stubbed at its process boundary: a conflict at the
first member against a moved target and one at a later member against its refreshed predecessor, each resolved in the
workspace and rerun to settlement; two conflicting members in one refresh, resolved across two stops and both admitted;
a second, unresolved conflict still refusing; a resolution on other parents refusing; the retry loop gone; and the
later-member reuse reproduced before it is fixed. On adoption: the stop writes nothing; the exact resubmission adopts,
including on an unregistered stack whose first member has landed and whose second conflicts with the moved base; a
resubmission made stale by the state revision, a moved member, or an altered resolution refuses, and a fresh call stops
again; an unconflicted moved member is still proved. A resolution editing a path beyond its conflicts is disclosed as
such, and changing it changes the digest. A settle interrupted after the pushes recovers from the reservation. After
adoption, landing readiness reports the resolved member as needing the Owner's decision. The selected scope's and the
native post-landing arm's existing consent cases pass with the added disclosure, and the native arm discloses a path
beyond its conflicts. Over a top that merged `main` after the recorded terminal, `refresh plan`, complete-remainder
execution, and adoption without a selection admit the movement with its resolution disclosed, and admit a record commit
on the top too; an authored commit while a non-terminal member is outstanding refuses naming both routes, and the same
commit set aside by a revert admits. Entry inspection over a top that only merged `main` reports Candidate verification
rather than ambiguity. The bound route's end-to-end case gains an entangled chain cleared by setting the correction
aside, restacking under consent through `refresh adopt`, restoring the correction, and continuing.

## The deliverable stack

Each row is independently landable on `main`. The `Depends on` column carries the delivery plan's dependency
ordering, which is not a task sequence.

| ID | Deliverable                                                            | Depends on        | Retires |
| -- | ---------------------------------------------------------------------- | ----------------- | ------- |
| D1 | The covered-input rule, stated in a shared surface                     | —                 | —       |
| D2 | Eligibility close admits non-covered movement; gate operand rides it   | —                 | probe 1 |
| D3 | Anchor and completeness refusals carry direction and remedy            | —                 | probe 2 |
| D4 | Member constructor and the close-side `rebuild-required` reason        | D3, D8, D9        | probe 3 |
| D6 | Publication reads the attestation; the projection reaches the operator | D4 (verification) | —       |
| D8 | The correction continuation reaches its rebuild                        | —                 | —       |
| D9 | A conflicting restack onto a moved base is admitted under consent      | —                 | —       |

D5 is gone with the window it served, and D6 is now the evidence half only — § Where member verification runs
carries both changes and their grounds. D8 came in from `delivery-correction-convergence`'s re-cut and took the next
unused number, and D9 the one after it, so no retired ID is reused.

**D8 depends on nothing here, and D4's bound route depends on it.** D8's changes sit in the continuation's landed-prefix
read, the acknowledgement's boundary carry, and the fix response the acknowledgement records, which the constructor
never reads, and it unblocks every stacked correction whether or not D4 has landed, the provider-refresh route included
— so it is first-landable. The edge runs the other way: a top that absorbed a base and was pushed is exactly the
movement the landed-prefix read refuses at the continuation's entry, so D4's bound-route coverage over such a top cannot
run until D8 has landed, and a re-anchored member's fix response cannot be acknowledged before it either. D4 depends on
D8 for verification, as D6 depends on D4. This work unit's own corrections run the top's build, which carries every
deliverable, so landing order does not decide whether its own dogfood reaches them.

**D9 depends on nothing here, and D4's entangled-chain stop depends on it.** D9 changes the published-side refresh and
adoption paths and delivery entry's reading of a moved top, none of which the constructor reads, so it is
first-landable. On the bound route D4 re-anchors an overlapping chain itself, and only its entangled-chain stop names
the refresh — run around the set-aside correction, over a top that merged `main`. That clears only with D9: the refresh
arms then observe the moved top, and the restack that conflicts is admitted under consent. So D4 depends on D9 for the
remedy that stop names. Landing it early unblocks the other held stacks soonest.

**D3 lands before D4, and D4 upgrades the arm D3 names.** D3 places the direction read at eligibility prepare and
again at the close, where a chain on a base the top lacks refuses `wrong-predecessor` carrying the direction and the
recut-or-merge remedy — the shape pinned probe 2 awaits, so D3 retires it. The completeness refusal the close then
reaches is the stale chain by construction, and D3 enriches it in place: still `completeness-*`, now carrying
direction, detail, and today's `delivery-authoring-rebuild-required` remedy with no automated command, clearable by
hand. D4 turns that arm into the close-side `rebuild-required` reason pinned probe 3 awaits, naming construct in
`automatedCommand`; it is D4 that widens the refusal-reason union to carry it, and the three `completeness-*` reasons
leave the union with that, since the close is their only emitter. The completeness port keeps its own
classification, unchanged. D4 depends on D3 twice over: that upgrade edits D3's arm, and the correction controller's
construct-owed predicate is D3's stale arm. So D1, D2, and D3 land without the constructor, and D3's remedy is
clearable by hand until D4 lands.

**D1 and D2 land first, as one delivery member.** D2 is D1's first operationalization — the rule says a ceremony
repeats only when a covered input changed, and D2 is the boundary where a non-covered input currently forces the
repetition. They are also the safest first member of a stack this work unit intends to dogfood: neither depends on
the mechanism being repaired, so a delivery defect while landing them degrades the evidence rather than blocking the
fix that makes the rest landable.

D2 is a six-part change rather than a check removal — see § What the source shows, 4. Its verification must cover
disjoint movement closing `eligible`; overlapping movement still refusing, including movement that overlaps a **later**
member and not the first, which the current first-member operand misses, and movement that overlaps an **earlier**
member which a later one has absorbed, which no chain-wide operand catches; a base merge inside a member's own range not
being mistaken for that member's authored content, including the **single-member** chain where that merge sits inside
the only member's range and old and new operands diverge; the refusal naming the member whose paths actually intersect;
the per-member ambiguous merge base taking the existing refusal; a base already carrying a later-member overlap when the
window opens refusing at **prepare** rather than only at the close; the fabricated-snapshot case the re-scoped
comparison no longer catches by `observedTip`; and, once D4 lands, the same guard passing a **constructed** chain,
anchored on the base the top absorbed, wherever it passes the uncut history, and passing it where the uncut history
refuses only because a later member's merge resolved an earlier member's conflict with the base. The guard's refusal
text changes on this landing as well: its current remedy, "Rebuild the delivery chain against the observed tip",
describes a rebuild on a base the top may not have absorbed, so D2 restates it — merge the base into the top and resolve
it, then rebuild the chain from the top, by hand until D4 names construct as that rebuild. The fixture must stop
stubbing `resolveLifecyclePaths` to a single constant **and** carry a non-regenerable lifecycle path: its only lifecycle
path today is regenerable, and regenerable paths compare against the chain base rather than the protected base, so
un-stubbing alone leaves neither live protected-base read observable. A second, unpinned case in probe 1's own file —
which today refuses `source-moved` after a base advance and closes `eligible` afterwards — is rewritten alongside the
probe rather than retired with it.

**The gate-operand removal rides the D1+D2 member, and that is what closes the D2-before-D6 window.** The window
existed because D2 removed the blanket `source-moved` entry that stood in by accident for a gate-definition check,
and D6 was to supply the replacement. With per-member gates gone there is no gate result to reuse — but only from
the landing that removes them. Riding D6 instead would leave the interval between the two landings still running
per-member gates and still reusing their results across exactly the base movement D2 has just taught the close to
admit, which restates the window rather than closing it. The cost is named rather than hidden: it makes the
deliberately safest first member also the largest single mechanical change here, since the operand reaches four
seams (§ What the eligibility close validates), a workflow section, and two CLI request shapes.

**One transient is accepted rather than absent.** The operand removal rides the D1+D2 member while the attestation
read that replaces it is D6, which depends on D4. Between those landings `arc delivery publish` reads no
verification evidence of its own — strictly weaker than today, and not a destination this design would choose. It
is accepted as an interval because `prepare-work-unit` still refuses without a work-unit attestation upstream, so
the unit is verified even while publication does not check it, and because the gate-result list it replaces was
never an independent witness. Landing D6 earlier is not available, and holding the operand until D6 restates the
window above. It is the stack's one accepted inter-member risk, disclosed at the landing rather than discovered
there.

**D3 carries one typed-crossing rider.** `checkpointMovementCause` is stringly typed at its producer and absent from
the consumer's declared input, so neither end of that crossing is compiler-enforced while every sibling crossing
introduced alongside it is. No live defect; the hazard is that a new overlap status reaches the surface unadmitted
and silently. It rides D3 because it is the same family — a refusal payload whose typing does not carry what its
consumer must discriminate on — and it was verified against source before it was deferred from a pre-publication
review. It edits the singleton integration checkpoint, a module assigned to a sibling work unit under a sequencing
constraint the delivery shape says no member carries; § Coordination holds that seam.

**D7 routed out, and why.** Its stated justification was that "a split is what D4 needs regardless," with D4
consuming the construct half alone. D4 consumes nothing of it. The bound route reaches `adoptTop` in
`chain-adoption.ts`, while D7's duplication is on the `absorbTop` side — and D4's member construction reaches
neither, because the absorption primitives build **tops** under a fixed two-parent shape while D4 builds members
with their own parent, message, and byte-exact authorship (§ What the source shows, 5).

What survives is a real pre-existing defect: the absorption is written twice, in `chain-absorption.ts` and inline in the
GitHub refresh adapter, with byte-identical commit and reflog messages, and only the library copy carries the guard
refusing delivery-namespace tops. Both call sites are on the provider-refresh path, which § Scope boundary disclaims
apart from D9's admission, and reworking that machinery for a refactor would put this work unit's own stacked landing in
the blast radius for a benefit landing elsewhere. It routes to the inbox as a work unit, carrying the finding that the
top is constructed at **three** sites across two modules — `chain-adoption.ts`, and `chain-absorption.ts` twice — so a
future extraction considers all three rather than the pair D7 named.

**Single-branch fallback, recorded up front.** If the stacked landing cannot proceed, this work unit lands as a plain
single-branch merge. The failure mode being guarded is depending on the broken mechanism to ship its own fix.
Post-landing recovery has shipped, so the risk gate's first condition is met by evidence rather than by contingency —
re-verify the route at the specific landing.

## Decisions

1. **Settled: `strategy-integration.md` § Review Admission and Head Movement**, generalizing the sentence already
   there. That section currently reads "Evidence applicability follows the content an earlier result covers, never
   head movement by itself" — the specific form of exactly this rule, scoped to evidence applicability. The work is
   to widen it to every ceremony in the post-execution tail, not to author a new home.

   Five things make this the right surface rather than a nearest fit. The specific form already lives there, so
   this generalizes a sentence at its own home rather than burying doctrine in whichever strategy owns the domain
   — which is the distinction `strategy-knowledge-evolution` Principle 1 draws. The strategy's charter is the
   post-execution tail almost word for word: publication boundary, landing window, exact-head review admission,
   the terminal checkpoint and merge, and post-landing hand-back. Its `STRATEGY-INDEX` entry is already a
   directive firing condition naming both trigger and suppressed default ("ALWAYS load before designing or
   changing one work unit's publication boundary … do not distribute integration doctrine across lifecycle
   workflows"), so reachability is satisfied by an existing correctly-scoped trigger and the always-loaded set
   does not grow (Principles 2 and 10). It ships — `init-recipe.json` line 32 — so ceremonies in adopter projects
   reach it. And it is not delivery-scoped: the section already states that delivery and singleton integration use
   the same authority boundary, which is the capture's own constraint satisfied rather than worked around.

   **The firing condition was read rather than assumed, and it reaches.** The `STRATEGY-INDEX` entry fires
   "before designing or changing one work unit's publication boundary, delivery landing window, terminal merge
   authority, or post-landing closeout." The first and fourth clauses are work-unit-generic, not delivery-scoped, so
   a non-delivery ceremony designer working the post-execution tail is reached by the trigger as it stands and no
   widening rides D1. The reading carries one condition: it holds because the rule is scoped to that tail. Wording
   the rule to span ceremonies outside it would under-reach its own trigger, and D1 would then owe the widening.

   **The constraint-versus-doctrine split, stated so it is not lost.** Principle 1 forbids placing a hard
   invariant mid-document in an on-demand file. The permissive half of this rule — a ceremony need not repeat when
   its covered inputs are unchanged — is design doctrine, consumed by whoever designs a ceremony boundary, not by
   an executing session deciding whether to run a gate. The restrictive half — changed covered inputs prevent
   unsupported reuse — reads as a constraint, and is placed **at the fire site** rather than only in the strategy:
   D2 is that placement for the eligibility close, and `DEV-RULES.ARC` § Rule Authority already holds the
   check-integrity backstop that makes an agent-side reuse decision invariant. So the constraint half lands where
   its operation fires and the strategy carries the generalization.

   **The load-set-scoping irrelevance defect does not bite here.** That recorded defect governs _demoting_ content
   with no trigger. Nothing is demoted: this adds to an on-demand surface that already has a correctly-scoped
   trigger, so clause (a) reachability applies rather than clause (b).

   Original constraint, retained as the record: not in this draft's body, and not in a delivery-scoped document. The
   rule spans every ceremony in the post-execution tail while this work unit is one consumer of it; the
   characterization's forward-compatibility screen fired `knowledge-evolution` on exactly this point, with the
   pointer "placement of agent-facing guidance". Land it in a shared surface that non-delivery ceremonies reach and
   let this work unit cite it like any other consumer. Placement was the question, answered above; wording never
   was.

   **Why this work unit owns it.** The rule has to be settled for this surface regardless: this draft's Purpose
   states it ("neither initial authoring nor a correction-time recut forces a ceremony the covered inputs did not
   change"), the evidence-applicability capture cites the doctrine as already settled, and success criterion 1
   operationalizes it. Stating it once costs a paragraph rather than a phase. Its weight accumulated rather than
   faded: the characterization's second matrix kept routing findings back to its absence, and refusal-remedy
   accuracy reached four instances, three of them working remedies the failing result never names and one a remedy
   that is named and provably cannot clear its own refusal.

2. **Settled** — see § What the source shows, 4. No consumer _inside the mechanical close_ depends on the live
   protected base being unchanged, but the narrowing is a six-part coordinated change rather than a check removal,
   and it re-scopes `samePredecessorRelation`. Two residuals carry into the spec: the weakened snapshot-integrity
   check — partly answered by the pinned protected-base check in item 5, which runs ahead of that loop — and
   the enclosing close's two live protected-base reads, which D2 leaves exactly as they stand. The
   unpinned operand in `deriveDeliveryMemberLifecycleRevalidation` is pinned on the D1+D2 member, which already
   edits the enclosing function, and the probe fixture's stubbed `resolveLifecyclePaths` widens regardless.

3. **Settled: refusal direction comes from one ancestry call, not from a widened port (D3).** The deliverable's
   stated reason for widening the normalized-completeness port — "the eligibility dependency interface exposes no
   tree reader — from OIDs alone the close cannot say which side moved" — is true of tree readers and irrelevant,
   because direction is not a tree question.

   `compareNormalizedCompleteness` builds an expectation from the top and compares it against the final candidate, so
   a path present on both sides with different content lands in `mismatchedPaths` whichever side moved it. The
   partition is symmetric by construction, and carrying it forward reproduces the tie with more fields.

   **What names a side is whether the chain's base is contained in the top.** Two conditions reach the
   `completeness-*` refusal, and they need opposite remedies. A **stale chain** is one the top has moved past — a
   review fix, further work, or a base merge landed on the work-unit branch after the chain was cut — so the top
   holds content the chain lacks, and the remedy is to rebuild from the top. A chain **cut on a base the top has
   not absorbed** carries base-only content the top lacks — the 2026-09-13 incident's chain rebuilt directly on
   current `main`, and probe 2's recut on the moved base — and the remedy is to recut on the top's own base, or to
   merge that base into the top first when the newer base is what is wanted. The chain base separates them: a chain
   anchored on a base the top does not contain is the authoring-side condition by definition, and one anchored on a
   base the top contains is routed to the rebuild. That routing is right even where the chain is not simply stale.
   A hand-authored chain whose first member sits on the top's base while a later member absorbed a base the top
   lacks reads as stale — built, and it does — and a rebuild that takes every absorbed base from the top's own
   history clears it: the recut from the cut list. Construct reading that chain as it stands refuses it before
   building anything, naming the member whose base the top lacks and that recut, rather than importing the base
   (§ The constructor). The constructor never produces such a chain; only hand-authoring does.

   That reader is already declared and already wired. `DeliveryEligibilityDependencies` declares
   `readAncestry(ancestor, descendant)` returning `ancestor`, `not-ancestor`, or `unresolvable`, and one call —
   `readAncestry(chainBase, top)` — distinguishes the conditions: `ancestor` is a chain on a base the top contains,
   `not-ancestor` is the chain cut on a base the top lacks, and `unresolvable` takes the existing unavailable-evidence
   arm. This is **anchor compatibility**, the question construct also asks before it builds. It is not **cut
   compatibility** — § What the source shows, 4's per-member measurement of authored content against unabsorbed
   movement, which decides whether an unchanged chain survives disjoint movement. Under disjoint movement the anchor
   read is always true, so neither predicate stands in for the other.

   **The read sits at eligibility prepare, and again at the close.** Both heads it compares are in hand at prepare as
   soon as the relation yields the chain base, so a chain on a base the top lacks is decided before any window opens:
   prepare refuses it there, ahead of the per-member guard, as `wrong-predecessor` carrying the direction and the
   recut-or-merge remedy. That reason already means the chain's predecessor is wrong, so the refusal union does not
   widen, and it is the shape pinned probe 2 awaits — preparation refused, the close not reached. The direction and
   remedy attach only where the anchor read emits the reason. Its other emitters keep their own payloads — among them
   the per-member guard's restated remedy (D2), and the member walk's refusal of a member that does not descend from the
   one below it, whose remedy D4 supplies. Read at the close alone, where the refusal sits today, the probe's hand recut
   would still prepare and then refuse, and the probe would never retire. The close repeats the read above its
   completeness comparison for the reason D2 places its guard below the close's single convergence point: a snapshot
   that reaches the close without this prepare is covered by construction rather than by its caller. So a completeness
   failure the close reaches is the stale chain, always.

   **Why not ask whether the final candidate is contained in the top.** That read works only for a chain cut from
   the work-unit branch's own history, where the terminal cut is a commit the top descends from. It fails on every
   chain the constructor builds: a constructed member is a fresh object carrying its range's net contribution on a
   rebuilt predecessor, and the top never contains it, so the read would report divergence on every stale
   constructed chain and the close-side `rebuild-required` reason would never fire. Probe 3 does not catch that,
   because its fixture branches the top from the terminal candidate. Recording which top a chain was built from was
   weighed and declined, in each of its forms. An adoption-shaped terminal vehicle with the top as a parent needs
   no new port, since the ref observer resolves any commit-ish, but it makes the vehicle's ancestry carry the whole
   work-unit history, which D2's per-member guard would then read as the terminal's authored content — spurious
   refusals, misattributed. Carrying the top in the vehicle's message needs a message-reading port; carrying it as a
   caller operand threads it through publish, rematerialization, and the correction controller. Each pays to
   answer a question the chain base already answers.

   **The close-side `rebuild-required` reason needs no discriminator of its own.** With the anchor refusal ahead of
   it, a completeness mismatch at the close is always the stale-chain condition, whose remedy is a rebuild through
   the constructor; the authoring-side condition never gets that far. The read also answers the separate objection
   that the direction-decider named for the constructor carries no signal: the predecessor relation relates the
   **first member** to the **protected base** and reads no chain-to-top ancestry, and this call is that missing
   read.

   **The accepted consequence, and why it is safe in routine operation.** The stale arm rebuilds from the top, so
   anything committed **only** inside a candidate checkout does not carry. That follows from the principle § The
   constructor settles — the work-unit branch is the shared working history, and a member is a derived presentation of
   it — and it was walked against a representative delivery sequence rather than assumed. The completeness refusal is
   reached by exactly four callers: the eligibility close verb, publication, the bound rematerialization route, and the
   pre-publication review gate. On none of them does the workflow have anyone commit in a candidate checkout.
   Pre-publication review fixes land on the top: the Candidate projection reads the work-unit checkout's `HEAD`, an
   approved fix moves it, and the review gate deliberately skips member-target composition while that fix is pending,
   because the source already expects the candidates to be temporarily incomplete against the moved top. The workflow's
   step after an approved fix is construct, placed on the member the finding was raised on (§ The constructor), so the
   next composing pass reads a rebuilt chain — the pass reviewing the fix itself composes nothing, since it reviews the
   retained target the pending fix names. Where that step is skipped, the next composition reaches the stale arm, which
   names the rebuild that picks the fix up — so the stale arm is the backstop on this caller, not its routine path. A
   base merge into the top classifies the same way. The one route where an operator does author in a candidate checkout
   — provider refresh, for a registered member — runs no completeness close at all; it proves each contribution
   directly. What remains is an off-workflow hand commit into a candidate checkout on an unbound or rematerialization
   route, which is the hand-authoring D4 retires. Two disclosures cover it, and neither is a mechanism: the stale-arm
   refusal text says the rebuild is taken from the top and that content committed only in a candidate checkout does not
   carry, and D4's `deliver-stack.md` edit states that candidates are derived from the top and authored there. The first
   reaches the operator on the pre-publication review gate only once that caller stops dropping it, and the drop spans
   three type sites rather than one mapping: the composition's refusal type carries `reason`, `deliverableId`, and
   `detail` but has no remedy field; the request's composition result carries only a reason and a code on its refused
   arm; and the request sentence keeps the reason alone. D3 carries detail and remedy through all three, taken
   deliberately as an addition to its scope, because without them the direction and remedy never reach the operator
   there. The frontline run's response binding reads the same composition and throws a generic mismatch when it does not
   compose; that one stays opaque, because it is a staleness check — the binding no longer matches the current Candidate
   and plan — and its remedy, re-requesting pre-publication review, surfaces the full payload. Refusal-text accuracy
   beyond that is the routed Errand's. A detector refusing a candidate that holds content the top lacks would be more
   exacting than the idiom — stacked-change tools regenerate presentation branches from their source and force-update
   them without such a check.

   So D3 is the prepare-side anchor refusal, the stale arm's enriched payload, and the pre-publication request's three
   type sites — not the port widening, refusal-union widening, and three collapsing-site updates the deliverable
   sizes itself as. D3 lands first, naming today's remedy on the stale arm and retiring probe 2; the close-side
   `rebuild-required` reason and the construct verb in `automatedCommand` are D4's upgrade of that arm, and the
   refusal-union widening that reason needs is D4's too (§ The deliverable stack). Success criterion 9 holds at each
   landing: the remedy named is one that clears the refusal — by hand before D4, through construct after it.

   **The path partitions stay out of the payload.** They are discarded at the port by construction:
   `compareNormalizedCompleteness` is declared returning `{ status: "match" }` or `{ status, reason }`, so
   `droppedPaths` and `inventedPaths` exist only inside the git adapter that classifies the reason from them. Carrying
   them forward therefore _is_ the port widening this decision just removed from scope, across all eight sites the port
   has — one declaration, two production implementations, and five test doubles. The benefit bought is a longer message,
   since the partition is symmetric by construction and names no side; the cost is the change D3 was sized wrongly for.
   The one sibling that does carry a typed path array draws the line rather than contradicting it: `wrong-predecessor`
   carries `paths: observedRelation.overlap.substantivePaths` because that overlap _is_ the evidence making the
   predecessor wrong, and the operator must read those paths to act. The completeness partitions are not the evidence
   for direction — the chain-base ancestry call is — so they describe the refusal without deciding it. What the refusal
   owes an operator is the direction, the remedy, and the reason, all three now present. If a consumer later needs the
   paths themselves, that is the port widening, sized on its own.
4. **Settled: later review gates are the authority boundary; no bounded in-call recheck.** Once `state.target` is
   bound, `materializeBoundDeliveryChain` skips its observed-tip check. Each retry freshly closes eligibility
   before mutation, but the protected ref can move between that close and later private-ref or draft-PR effects,
   which can leave stale publication artifacts without granting merge authority. The tip guard lives inside the
   branch that binds the target, so it stops applying at exactly the moment the chain becomes publishable.

   Two independent reads settle it the same way. Industry practice at this seam is uniform: a merge queue's
   mergeability is advisory and recomputed at the merge gate, submit rules evaluate at submit time, speculative
   gating resets and rebuilds rather than preventing staleness, and stacked-PR tooling restacks on demand and
   defers to the host's merge rules. The safety property everywhere is compare-and-swap at the mutating write plus
   authority at the final gate — never a pre-check inserted mid-sequence — and the leased private-ref updates
   already hold the first half. Adding a recheck would be more exacting than the host at a host seam, which the
   project's external-seam rule declines while keeping stronger exactness in ARC-owned validation. Forward
   compatibility points the same way: the durable integration-resume surface is being typed elsewhere, and a
   bespoke in-call recheck is what that work would later have to absorb.

   The design response to the residual is legibility, not prevention: make the residual scope visible in the
   payload, keep the compare-and-swap on every ARC-owned write, and disclose the race as a recovery-complete
   refusal does. Success criterion 6 admits this outcome directly through its explicit, evidence-backed
   non-authoritative residual.

5. **What the `create-spec` pass carries into the spec's D2 half.** That half is superseded rather than corrected:
   this re-entry re-derived the guard's operand from scratch, so § What the source shows, 4 governs and the spec's
   part list, its single-pair guard operand, and its separate misattribution remedy are replaced by the
   per-member measurement. What survives unchanged is the `chainBase` invariant, both residuals, and the fixture
   obligation, which is strengthened rather than dropped. The items below ride that pass rather than reopening
   anything:

   - Narrowing the close's final ref loop removes the only integrity check on the recorded protected base, whose tree
     the close still consumes as authoritative for non-regenerable lifecycle paths. The apparent fork — pin it, or
     record the loss — dissolves, because the two halves answer different questions and both are owed. Retain the
     protected base by observing `snapshot.protectedBase.head` rather than its ref: a commit's tree is immutable, so
     that check cannot refuse on base movement, which is the whole point of the narrowing, while it still catches
     the fabricated or reaped snapshot the loop catches today, and the observer already resolves any commit-ish
     (§ The constructor). It is **not** an entry in the narrowed loop, and the spec must not write it as one. The
     loop's refusal is `source-moved`, whose payload composes a reprepare `nextAction` from the ref that moved;
     nothing has moved here and reprepare is not the remedy, so the pinned check runs ahead of the loop with its own
     disposition — an absent object is `evidence-unavailable`, and a resolved commit whose tree disagrees with the
     snapshot is snapshot fabrication, which reprepare cannot clear. The trust-boundary sentence still needs
     correcting, since what the close trusts afterwards is a pinned observation rather than the current base.
   - The list must not be written as a re-scoped relation operand at all. The relation keeps **one** pair — the
     first member and the live tip — for its variant and `chainBase`, and the overlap guard leaves the relation
     entirely for the per-member walk; every chain-wide operand fails, one by moving the chain base, another by
     admitting the base's own absorbed content, and all of them by measuring a chain where members land
     individually (§ What the source shows, 4). The recorded relation is then compared against the fresh one on
     `chainBase` alone, which is what makes the recorded field provenance rather than a close-time equality
     target. With the guard gone from the relation, `relation.overlap` and `relation.mergeBase` both lose their
     last readers and leave the relation type rather than lingering as unread fields.
   - The normalized-completeness port has seven implementers, not the three the spec names.
   - Every documentation destination names a file with two byte-identical copies and no stated edit direction.
     Framework content changes go through the package source and sync outward, never the reverse. It applies to the
     strategy and to the delivery workflow alike, and the new decision record is project-internal and unmirrored, so
     the shipped strategy cannot reference it.
   - The opening characterization's "Before publication the stack lives on ARC-private refs" is false
     (§ What the source shows, 6), and every argument built on it inherits the error.
   - The deliverable that removes the per-member gate run leaves the delivery workflow ordering the operator against
     an act that no longer happens: roughly ten instructions across authoring, gate execution, and the mutation
     verb, a `gateResults` payload block, and the operand on two CLI request shapes. That is a section rewrite
     rather than a few stale sentences, and it includes the instruction binding per-member review and disposition
     to it.
   - The correction route the constructor serves is `rematerialize`, which the spec describes without naming; the
     registered path is provider-native and reaches no constructor.
   - D6's promise that **any** non-current target reaches the operator with choices and offer texts cannot hold —
     only `decision-required` carries them, by construction. It should say that every non-current arm reaches the
     operator with its own remedy, and that the one undecided arm reaches them with choices.
   - The D7 section comes out entirely, along with its success criterion and its row in the deliverable table.

## Success criteria

Criteria 1 through 7 came from the evidence-applicability capture; 8 onward were added because this work unit's
boundary is deliberately wider than that capture's (§ Boundary and Class). Nothing is built yet, so these are the
targets the outcome will be judged against rather than frozen text — but they are not rewritten to match what gets
built.

1. Disjoint protected-base movement reobserves eligibility and closes eligible rather than refusing, while movement
   overlapping any member's own authored contribution — measured per member against the movement that member has
   not absorbed — still prevents unsupported reuse, and the refusal names the member whose paths intersect (D2).
2. Exact member and suffix transitions receive carry, bounded supplemental, or fresh treatment from verified
   before/after coordinates; ancestry or contribution similarity alone never establishes evidence applicability.
3. An authorized prepublication base reconciliation or rebuilt-chain result reaches Candidate applicability through
   verified endpoints and does not become unexplained merely because it happened before publication.
4. Bounded residuals use the existing operator-bound selection, and supplemental evidence binds to the current
   obligation; unavailable, unbounded, stale, or unrecognized transitions remain conservative.
5. Every delivery site that reads the effective candidate target consumes one coherent applicability result without
   turning it into review clearance or publication authority. The eligibility close is not such a site: it reads
   neither the Candidate record nor the convergence state, and criterion 13 carries the read sites that do.
6. Movement, interruption, and replay preserve completed valid work, reject stale selections, and reobserve all
   mutation authority. In particular, an already-bound-target retry with protected-tip movement after eligibility
   close has a tested safe disposition or an explicit, evidence-backed non-authoritative residual; no recheck is
   claimed to eliminate every external race. Terminal integration retains its own current checkpoint evidence and
   exact-head approval.
7. An end-to-end three-member case encounters disjoint movement and then overlapping reconciliation, repeating only
   the evidence justified by each delta and never forcing an unexplained full reset solely at a lifecycle seam
   (D2 + D4, jointly — one end-to-end fixture that lands with whichever of the two lands second).
8. The covered-input rule is stated once in a surface non-delivery ceremonies reach, and its firing condition
   demonstrably reaches those consumers — verified by reading the trigger, not by asserting the placement (D1).
9. A chain that does not normalize to the top names which side moved and what would clear it — at eligibility
   prepare when the chain is on a base the top lacks, at the close when the top has moved past the chain — and any
   refusal that names a remedy can have that remedy actually clear it (D3).
10. A clean unbound stack reaches reviewable candidates through one typed authoring verb with no per-member
    hand-authored Git steps; replay converges; a conflict stops with its exact member and that member's resolution
    workspace, leaving the previous chain usable, and the continue after its resolution carries the chain on; a binding
    that stops partway is continued rather than re-run; every stop names the remedy its route has; and a resolution
    attributed to a member that did not carry it is adopted only through one approval, which a rebuild reproducing it
    never asks for again (D4).
11. A rebuilt member carries its net contribution as one authored commit — the terminal alone preceded by one absorption
    merge, when it takes a base newer than its predecessor's — whose author and committer are its boundary commit's
    byte-exactly and whose trailers carry forward the co-authorship of its range and of any correction placed on it,
    under a subject derived from the same identity its request title carries. Across the topologies in the test set, the
    per-member guard passes a constructed chain wherever it passes the uncut history, and also where the uncut history
    refuses only an overlap the top has already resolved; no authored commit carries a path its member did not author; a
    correction lands in the member it was placed on and stays there through a later correction placed elsewhere, while
    its removal of a whole file or hunk only a later member added reaches that member before publication, and on the
    bound route takes the later-member stop; the contribution proof accepts a constructed member against the moved
    predecessor, including after a provider restack, a rebuilt terminal against its absorption merge, and a member whose
    content differs only on the base's recorded resolution against the attributed version it recomputes; and rebuilding
    unchanged inputs, continuing a stopped binding, or constructing over a chain a stopped rewrite loop left mixed
    reproduces the same object ids (D4).
12. Delivery publication refuses a chain that was rebuilt to match an advanced top without re-attestation — the state
    the completeness comparison cannot see — and accepts a content-preserving rebuild whose subject digest is
    unchanged (D6).
13. A non-current effective target reaches the operator with its own remedy at the delivery reconcile seam, at
    `readCandidate`, and at delivery publication; the one undecided arm reaches them with choices at reconcile
    rather than a refusal; the record-effect recovery and boundary-carry sites keep their single refusal, each
    accurate for the question it asks; and no stop-class arm is routed to a remedy that cannot clear it (D6).
14. A rebuild blocked by a candidate checkout it cannot reset names the dirty paths it observed and separates untracked
    residue from tracked modification, and re-running the same command after the repair continues rather than restarting
    — verified on both the refusal and the continuation (D4).
15. The bound correction route runs end to end over real Git on an unregistered stack whose top carries lifecycle
    content and has absorbed a base, including after a partial landing. Disjoint movement reaches the terminal alone and
    every unselected member proves a mechanical reapplication; a base a published member authored against re-anchors the
    unlanded chain, advancing the target append-only, and each member whose attributed content changed is proposed,
    admitted by the proof once accepted, and verified; and an entangled chain clears through the refresh its stop names,
    whether that restack is clean or conflicts; and an entangled correction clears once set aside and re-applied on the
    top, the continuation re-entered (D4, D9).
16. A member correction runs from its approval through its acknowledgement and record commits to the review request,
    starting from the boundary publication actually writes, with no hand step; every refusal of substantive or ambiguous
    top movement is unchanged; and a fix response is acknowledged, and its replay accepted, after the selected member's
    base moved, while a consumption whose new diff base is not the member's recorded base still refuses (D8).
17. A published, unlanded non-terminal member whose restack onto a moved base conflicts reaches landing in either stack
    shape through one resolution and one consent — resolved in ARC's workspace and rerun on a registered stack, adopted
    through one exact resubmission on an unregistered one — with every path the resolution changed beyond the conflicts
    disclosed, a stale or altered resolution refused, and the member's prior review not carried: review readiness at
    landing asks for it again at the member's exact head. The selected review fix's consent and the native post-landing
    one disclose the same way (D9).
18. A first cut anchors every member on the newest base the top absorbed, so only the terminal ever carries an
    absorption merge. A fixture shaped like `4ae7872f35` — a merge of `main` into the top that conflicts on one member's
    path and departs from the mechanical merge on a lower member's path and on content the base added — rebuilds
    complete on both routes, with every departure in the member it belongs to and none in an authored commit whose
    member did not author it (D4).
19. A conflict composing a member — a correction beside or within a later member's version, or removing part of what it
    added — stops with nothing adopted and that member's resolution workspace prepared, and the continue after one
    resolution rebuilds complete, the terminal taking the top's version before publication and a recorded resolution
    taken again only for the identical composition. On the bound route a later member's resolved reapplication is
    admitted by the contribution proof and verified, its prior approval not carrying at landing, and a fold that would
    change a later member stops with nothing adopted, naming the split on the top where the selected member changed —
    which, reverted and re-applied in its two parts, rebuilds complete with each part in its own member — and the
    pending review-fix authority where it did not (D4).
20. Over a top that merged `main`, refresh planning, complete-remainder execution, and adoption without a selection
    admit the movement, its resolution disclosed, when nothing authored rides on it or no non-terminal member is
    outstanding, and otherwise refuse naming the commits, the paths, and both routes; delivery entry reads a top that
    only merged `main` as owing Candidate verification rather than as ambiguous (D9).

**Criterion 1 restates its predecessor.** The original read "without repeating member gates whose covered inputs
remain unchanged; changed gate definitions or other actual covered inputs prevent unsupported reuse." With per-member
gates removed there are no member gates to repeat and no gate definition to cover, so the clause is restated around
what the close actually does. Its two-clause structure — permissive and restrictive — is preserved. Criteria that
bound the retired gate-result record and its execution environment are gone with it.

## Scope boundary

This work unit owns prepublication delivery authoring and recovery ergonomics, private candidate reconstruction after an
approved delivery-member fix and the correction continuation's reach from that fix to the rebuild, what publication
reads as verification evidence, the admission of a consented conflict resolution when the base moves under a published
stack, with the disclosure that also reaches the selected review fix's and the native post-landing consents, the refresh
arms' admission of a top's append-only movement and delivery entry's reading of it, preservation and reassessment of
evidence while private delivery preparation changes its observation window or exact targets, and stating the
covered-input rule and choosing its surface.

It does **not**: implement provider restacking; add a kind of public Delivery State write — the bound route's
rematerialization keeps making the writes it makes today, over a rebuilt suffix and a terminal that may carry a base the
top absorbed, widened only so that the first unlanded member's rewrite may advance the target append-only when the chain
re-anchors; change the published-side refresh path beyond D9's admissions; change review-fix authorization or
consumption beyond a fix response following the selected member's moved base; retire a pending delivery review-fix
authority; choose review policy or finding dispositions; widen the repository-wide integration lane; weaken review or
gate obligations; rewrite public history; redesign Tier 2 membership or cost, proposal-side review scope, or
host/checkpoint authorization; own general recovery orchestration; audit every ceremony against the covered-input rule;
or retrofit the boundaries the characterization found repeating.

Adjacent owners: `review-checkout-lifecycle` holds the frontline review path's ephemeral checkout; delivery's candidate
checkouts and resolution paths derive from plan identity and the residue reaper owns them — the resolution paths once D4
has it reap them — so neither is that work unit's. Refusal-remedy accuracy is execute-bound and routed as an Errand.
`review-signal-convergence` owns disposition supersession, which completes the remedy of the bound later-member stop
where the selected member is unchanged. Concurrent gate-process exhaustion remains with
`test-suite-contention-hardening`. The retired `wu-integration-target` projection and the late plan revision did not
create the plan-derived gate paths and are neither the cause nor the remedy.

## Coordination

**`evidence-applicability`** may consume this work unit's exact base and currentness result at the handoff seam,
but does not own candidate reconstruction and must not require a broad freeze across the prepublication window.

**`singleton-integration-continuity`** is the non-delivery sibling on the corrective runway. It owns the singleton
integration tail — the seam between the Candidate, the lifecycle position, and the integration checkpoint — and
explicitly disclaims delivery mechanics. Two seams to hold:

- **No implementation overlap.** Both work units write the integration checkpoint from opposite sides. Sequence one
  to land before the other starts implementing; either order works. The sibling records this; this work unit
  records it too so neither side has to infer it.
- **Shared remedy-composition surface.** This work unit's D3 and the sibling's host-admission remedy
  discrimination are the same family — a refusal whose reason carries no direction, or names a remedy that cannot
  clear it. The sibling claims spine ownership for the lifecycle-tail half of that family. D3 stays the delivery
  lane's instance and cites the spine rather than restating the obligation.

**`review-checkout-lifecycle`** owns the frontline review path's checkout registration and diagnostics, and the
gate execution-environment contract was originally captured against it. An earlier plan had this work unit author
the first concrete instance, because that work unit is paused mid-planning in a stale checkout. Removing per-member
gates removes the instance, so the contract returns to its original owner undischarged — this work unit attributes
no gate result. Nothing else routes there and no seam is shared: delivery's paired candidate checkouts are owned end
to end by the residue reaper and the pair coordinator, a different family from the frontline path's ephemeral
checkout. D4 does widen one checkout-observation port — the dirty-status read that collapses to a bare `dirty` —
but that port is the pair coordinator's, so the widening lands inside delivery's own family rather than crossing
the seam. The execution-environment seam stays recorded as a capture against that work unit, never in its
artifacts.

**`delivery-post-landing-conflict-recovery`** was the third contract the steering map held out of this consolidation, as
public-side and post-landing. It **shipped 2026-09-19**, discharging that exclusion: it is the recovery route that makes
a stacked landing safe to attempt, which is what lets this work unit record a stacked delivery as its intended shape
rather than a risk. D9 reaches one of its surfaces: its native suffix consent gains D9's disclosure through the proof
and collector the two share, and nothing else about that arm changes.

**`candidate-reroot-recovery-frame`** may preserve resumability but owns no applicability decision.

**`review-signal-convergence`** is implementation-complete and integrates after this work unit. Two seams. It rewrote
the review-gate files D8's fix-response change touches — `advanceDeliveryReviewFixResponse` now writes into a
disposition lineage, and `fix-authorization.ts`, `respond-command.ts`, `advisory-records.ts`, and the delivery handler's
review-fix continuation changed with it — while leaving the new target's composition and consumption's diff-base
equality as they are, so the two changes meet only textually and it reconciles them when it integrates. And its
disposition supersession is what completes the remedy of the bound later-member stop where the selected member is
unchanged: superseding the selected member's fix disposition with a reply that the finding is addressed in the later
member, then delivering the change as terminal work. Until it lands that stop needs the Owner's direction. Both seams
are routed as a `USER-INBOX` capture against it; its planning artifacts are not edited from here.

**`delivery-native-stack-composition`** is complete. D9 supersedes its 2026-08-26 amendment's "remain exact" for the
three refresh arms without a selection (§ Conflicting restacks onto a moved base), recorded here as a supersession
rather than an edit to the archived spec.

Keep **Make no-material Frontline follow-up effective across Candidate rerouting** independent unless source
inspection proves its blocker is the same evidence-target binding rather than merely adjacent vocabulary.

**`delivery-correction-convergence`** was re-cut on 2026-09-22 rather than left whole. The first cut kept it apart as a
convergence problem — its own record writes reopen applicability although the base did not move — and that half stays
there: the record-only convergence loop and its closeout, diagnostic, and hygiene items. But three of its items sit on
the critical path of every stacked correction, and this work unit exists to make stacked delivery work, including its
own: the terminal carry proof that compares a lifecycle-bearing top raw, which the 2026-09-09 incident hit and
hot-patched past; `position` refusing any append-only advance of the terminal top, which a top merging `main` is; and
the first correction's acknowledgement requiring a boundary status publication never writes. A constructor the route
cannot reach delivers nothing, so those three came here (§ D4's terminal proof, § D8). The public `position` probe held
over a record-only terminal advance stays there with the record-only scope, since D8 leaves the public verb as it stands
(§ Readiness). The singleton record-write stale-boundary arm, the same mechanism on the singleton tail, went to
`singleton-integration-continuity`. Both moves are routed as `USER-INBOX` captures against the two work units; neither
planning artifact is edited from here.

**Two landing-path defects are routed as Errands, not carried.** A sequential landing's carry proof takes the plan's
target as a later member's predecessor, and once an earlier member lands that target is the landing merge, carrying base
content the later member never saw — the defect `evidence-applicability` crossed by hand with `ed59db877`, which also
needed a conflict resolution (§ Conflicting restacks onto a moved base). And a conflicting member's landing reaches no
typed refusal: the host adapter maps every non-native merge failure to `unavailable`; its remedy is the refresh route,
which clears a conflicting restack once D9 lands. Both are self-evident fixes on the landing path, which this work unit
does not otherwise touch. The first sits on this work unit's own landing path, so its capture carries a reminder.

## Evidence base

### Field incidents

- **2026-09-09** · `plan-segmentation`, the first stacked delivery after `delivery-native-stack-composition`

  Initial unpublished stack authoring had no typed constructor. Recovery required manually constructing normalized
  trees, excluding lifecycle and Candidate records, creating commits, lease-updating ARC-private refs, and
  repositioning detached gate worktrees before eligibility could be prepared again.

- **2026-09-09** · `plan-segmentation`

  The correction controller authorized a fix on the top authoring locus and told the session to cut the complete
  affected suffix, but exposed no typed operation that could construct it. On re-entry it dispatched
  rematerialization against the unchanged private candidate refs, which deterministically refused
  `completeness-mismatched`. That was the first of three stops, not the last. After the suffix was recut by hand, the
  re-dispatched rematerialization failed schema validation at its carry proof (`unrecognized_keys` on the
  coordinates it passed; fixed on `main` the same day in `d09ced5b8`), and past that it refused
  `contribution-diverged` at the **terminal** on exactly the work unit's eight lifecycle paths: the terminal is
  stored as the lifecycle-bearing top while its private candidate is lifecycle-normalized, and the carry proof
  compares them raw. The operator hot-patched the built bundle's proof to normalize, and only then did
  rematerialization settle and adopt (`010a219c96`); two later adoptions were composed by hand. So the bound
  rematerialization route has run end to end exactly once, on a hot-patched bundle. The terminal-proof defect was
  captured into `delivery-correction-convergence` and moves here (§ Coordination).

- **2026-09-13 – 09-14** · `evidence-applicability`, sequential landing and a correction after a base merge

  The top absorbed `main` twice while members were bound and unlanded (`4ae7872f35`, `d5be33aa07`), the second an hour
  before a reviewed member correction was absorbed (`3dd11fb8fe`). Between them, member 1 landed, and landing member 2
  needed a hand reconcile with the landed member 1 first (`ed59db877`): the landing's carry proof takes the plan's
  target as member 2's predecessor, and after member 1 lands that target is the landing merge, which carries `main`
  content member 2 never saw. Across the five stacks delivered so far (22 member requests), two merged `main` into the
  top while non-terminal members were bound and unlanded — three such merges in all — so a correction after a base merge
  is ordinary rather than rare.

  That hand reconcile also needed a conflict resolution: re-running its three-way merge conflicts on `run-errand.md`
  (both copies), `scripts/review-gate/status.ts`, and `review-fan-out-lifecycle.test.ts`, so member 2 was an unlanded
  published member conflicting with moved `main` — the case no refresh route admits. Classified the same way, 34 of
  about 93 delivery refresh and absorption merges recorded since 2026-08-28 carried a conflict resolution, most of them
  top absorptions.

- **2026-09-12** · `test-suite-right-sizing` delivery preparation

  `worktree.post_create` provisions ARC-spawned WU worktrees, but initial delivery authoring exposes plan-derived
  gate locators without constructing or provisioning those detached checkouts. Gates lacked `node_modules` during
  Tier 2, and a gate under the primary checkout's `.git` directory can silently resolve the primary checkout's
  dependencies rather than its owning WU's, making a test failure misleading.

- **2026-09-12** · `evidence-applicability` private delivery verification and review dogfooding

  Three connected evidence losses. One narrowly verified Candidate fix changed a private suffix and made every
  descendant member owe complete Tier 2 again. Eligibility preparation and close are separate observation windows,
  so a fresh preparation can retain the same exact member heads and trees while workflow continuity discards the
  completed gate results. And an authorized base reconciliation during prepublication had no Candidate-applicability
  route at that lifecycle stage, so `arc attest` called the delta unexplained and demanded a full new root.

- **2026-09-13** · `evidence-applicability`

  A chain rebuilt directly on current `main` prepared, then refused `completeness-mismatched` at close: two newer
  disjoint base PRs were present in the final member and absent from the top. Recutting on the top's existing base
  yielded `disjoint-ahead` with no overlapping paths and closed `eligible` without moving the top branch.

- **2026-09-13** · `evidence-applicability`

  Rebuilding three members (13 commits) took about 38 minutes end to end. The clean 13-commit rebase itself took
  under a second; the time went to semantic conflict resolution after an upstream test-file extraction, to finding
  post-cut changes that belonged in specific members, and to two complete sets of three Tier 2 gates spent on the
  wrong-anchor preflight gap.

The 2026-09-13 anchor incident is the load-bearing one: anchor selection must preserve that successful path rather
than force a base merge.

### Characterization ledger rows

Four rows in `notes-concurrent-integration-characterization.md` name this work unit as owner. Read them before
designing against this surface.

- **Eligibility window, disjoint base movement.** The close refuses `source-moved` carrying
  `nextAction: reprepare-delivery-eligibility`, after the entire window has been proved intact. A third case
  establishes the gates are not what is refused: a mechanical close taking no gate results returns a result
  byte-identical to the publication close that validated two passing ones. Classified `redundant ceremony`.
- **Materialization window, disjoint base movement.** Classified `tolerates` and **deliberately unpinned** so
  neither resolution of open decision 2 is prejudged.
- **Delivery authoring, disjoint base movement.** Preparation returns `prepared`, then close refuses
  `completeness-mismatched` — on a fact preparation already held. The reason also follows what the base change
  touched rather than what the operator did: the same recut after a base advance that adds a path returns
  `completeness-invented`, because production takes dropped, then invented, then mismatched in that order.
- **Rematerialization, base movement under a bound plan.** Its typed result is identical to the authoring cell's,
  proven by a third case comparing them equal. One reason code covers two opposite conditions, carries no
  direction, and names neither remedy.

Two further observations bear on the design. The delivery shape narrows a refusal and never a tolerance, so it is
visible only where the singleton path would have stopped — the residual scope is invisible on tolerant results,
which is why the checkpoint's advisory can read "Merge the base before continuing edits on those paths" on the very
result that just admitted a reviewable path. Making the residual scope legible in the payload is the design
response; which component composes the message is the open half, and the message itself is the Errand's.

### Pinned probes

Three probes hold this boundary's behavior as it stands. They **pass today** and the suite is green; each fails the
moment the behavior changes, printing the sentence that names what the probe was waiting for and its exact
replacement. Retiring them is in scope rather than a regression — a fix here cannot merge while one is red, and
each is a single `expectPinnedObservation` call to replace. They retire independently, one per boundary, which
constrains how the stack is cut: a deliverable that changes one boundary retires that boundary's probe in the same
landing.

1. `delivery-window-base-movement.test.ts` — "discards them when the base advances on a path no member touches"
   (D2).
2. `delivery-rebuild-base-movement.test.ts` — "admits a chain recut on the moved base, then refuses it after the gates
   would have run" (D3). Its awaited shape is preparation refused and the close not reached, which D3's prepare-side
   anchor refusal produces. The gate cycle its text cites leaves with the D1+D2 member, and the shape still holds
   without it: whether the chain is on a base the top contains is decided from two heads prepare already has, so there
   is nothing for a window to observe. An ordinary assertion beside it — the same recut with the base adding a path
   rather than changing one (`delivery-rebuild-base-movement.test.ts:103`) — flips with it to preparation refused, since
   the anchor read does not depend on what kind of change the base made.
3. `delivery-rebuild-base-movement.test.ts` — "refuses the unchanged private candidates once the correction lands
   on the top" (D4). Its awaited shape is a _close_ result carrying a new `rebuild-required` reason, not the
   prepare-side refusal probe 2 awaits — the stale arm upgraded, naming the rebuild owed. A D3 that only enriches
   the `completeness-*` payload leaves this probe green and unretired.

A probe that instead reports "the held result no longer describes what happens, and the awaited one has not arrived
either" has found behavior neither shape names. That is a finding, not a retirement.

## What the characterization did not cover

Its enumerated first matrix spans **base movement only** — boundary by movement kind — and its boundary list did
not include delivery authoring or rematerialization at all. So the authoring half of this surface was never probed
by it, and head movement, merge-base cardinality, and ceremony-concurrent writes were outside the axis entirely. A
second matrix covering those axes was added after this work unit's stub was written; read its ledger rows rather
than treating the first matrix's `tolerates` verdicts as coverage of this surface.

---
