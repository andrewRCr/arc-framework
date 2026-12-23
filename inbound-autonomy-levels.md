# Inbound

## Inbound

### `[ ]` **Bound fix-check rounds when a level lets the agent approve review fixes**
- _Shapes:_ `Kinds of stop and recorded spend envelope: fix-check rounds when agent approves fixes`
- _Created:_ `2026-10-19`
- _Id:_ `232b0d07`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ `review-coverage-cadence` D4 counts only complete passes against the pass ceiling. Fix checks sit
  outside it, bounded as adversarial review bounds its rounds: no round cap, each round approved, the approval riding
  the fix round's complete-set disposition approval. D5's next-pass recommendation rides the same approval. Today the
  Owner approves every disposition set, so every fix-check round passes an Owner stop; at a level where the agent
  approves fixes, fix-check rounds would run with no stop and no ceiling.

- _Approach:_ when grooming the grant, decide whether such a level needs a lever on fix-check rounds — a round cap, or
  rounds counted as spend — so a long fix loop still reaches the Owner.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Let a person's decision be taken provisionally during an absence and confirmed on return**
- _Shapes:_ `§ The grant and § Kinds of stop, with the question of findings left unfixed (dab8a580)`
- _Created:_ `2026-11-16`
- _Id:_ `7eeb8405`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

- _Observation:_ deferred review lets a session work through an approved range, but every finding-driven fix, design
  fork or failing measurement still stops it for the person, so an implementation session idles while they are away.
  `projection-worktrees`' Codex session stopped at 11:13 pm CT on 2026-11-11 for approval of a fix its own advisory
  review had found, and waited 7 hours 41 minutes. Over 11-10 to 11-12 it waited eleven times: four finding-driven
  fixes, three spec amendments, two measurement calls, two merge or recovery stops.

- _Approach:_ the interim `away` skill (installed 2026-11-12 for Claude Code and Codex) takes in-scope finding fixes
  and small design choices as conditional approvals while the person is away: the advisor concurs, undoing one takes
  about an hour or less, each lands in its own commit as a provisional amendment, and the person confirms or reverses
  each on return, with publication held throughout. The ordinal ladder holds design stops through `merge-ready`, so
  it cannot express this cut. Decide it with the question of findings left unfixed (`dab8a580`), as one mechanism: a
  decision that stays the person's, taken provisionally where it is cheap to undo and confirmed at the next stop. Say
  whether advisor concurrence is its gate, what bounds the undo cost, and whether away-mode reversal rates are the
  evidence for or against `design-delegated`. The skill retires when the model covers it.

- _Folded already:_ park, don't halt; recovery under a grant; the grant and the open span's log in the recovery load
  set; and a temporary level that ends at the person's word.

- _Captured during:_ `project-manager.ARC`, 2026-11-12, with draft-side inputs from the session that installed the
  skill.

### `[ ]` **Re-read the `implementation` and `merge-ready` rows now that review and in-scope fixes precede publication**
- _Shapes:_ `The level names where the agent next stops for the Owner (the two rows), and Staging: After the review chain`
- _Created:_ `2026-12-08`
- _Id:_ `7a040e87`

- _Observation:_ `review-orchestration-right-sizing` decided on 2026-12-08 that agent review runs locally and before
  publication (`local-review-default`), that the verification task widens to include the two fresh reads and closes
  at the ask that ends the first look, and that the Owner may approve in advance, once per unit, fixes that agree
  with the reviewer's grade and stay inside the design. The ladder here was drawn with review after publication:
  `merge-ready` hands over "publication, review, in-scope fixes". Review and its fixes now fall before the change
  request, inside what `implementation` describes as "built and verified, before the change request".

- _Approach:_ decide which row hands over review and in-scope fixes; `merge-ready` may add little beyond publication
  and hosted review spend where a project opts in. The advance word is the first use of the "policy-authorized arm in
  the finding mutation guard" that Staging names: the arm states what authorizes it (the Owner's word for the unit
  now, a grant later), and that unit mints no record or setting for the word, so the grant stays this unit's to
  create. Until a level carries it, the word is a standing per-unit choice beside the ladder.

- _Staging:_ the Owner-accepted stop that `merge-ready` waits on is designed in `review-orchestration-right-sizing`
  now, not `review-source-authority`, and the guard's arm comes from there too, so "After the review chain" names the
  wrong predecessor.

- _Captured during:_ `review-orchestration-right-sizing` draft-design, 2026-12-08 (the Owner, 11:33 am CT: "yes").

### `[ ]` **Decide whether fixes may be approved in advance (the advance word), moved from `review-orchestration-right-sizing`**
- _Shapes:_ `The grant`
- _Created:_ `2026-12-09`
- _Id:_ `796c4af3`

- _Observation:_ `review-orchestration-right-sizing`'s spec (D2.6) designed an advance word: once per unit, at the gate
  where review terms are shown, the Owner may approve in advance the fixes that agree with the reviewer's grade and stay
  inside the design. It releases applying and committing them ahead of the look's ask, only where `arc.commitInterlock`
  already releases at an approval; a decline, deferral, regrade, new design or scope growth still reaches the Owner, and
  a look whose findings were all fixed under it, with no critical or major, has no ask before publication. It would add
  an arm to `DEV-RULES.ARC` § Review finding mutation guard and § Review-Increment Invariant and to `review-triage`,
  naming the Owner's word now and a level's grant once this unit defines one. That spec's first review (2026-12-08)
  found three defects in it: S4, an advance-approved subset has no recoverable binding to the eventual whole disposition
  set; B9, advance-approved commits can precede the verification task's mandatory close; B5, a success criterion
  requires the one ask the advance word removes. The replay in that spec's Evidence: 75 findings in one landing's three
  disposition sets, and every look held at least one deferral, so approval by exception removes no ask; it only lets
  fixes start sooner.

- _Approach:_ a grant that releases the fix-approval stop is this unit's subject. Design it here with those three
  findings as inputs, or decline it on the replay's measure. `review-orchestration-right-sizing` keeps approval before a
  fix as the rule and adds no advance word.

- _Captured during:_ `review-orchestration-right-sizing` `create-spec`, after its first spec review (the Owner,
  2026-12-09, 7:10 am CT, "ok, agreed - A, with the PM's refinements"; the route, 7:42 am CT).

### `[ ]` **Let a grant release the merge for a named class of Errands, under hard conditions**

- _Shapes:_ `§ Kinds of stop (the merge approval, which no level releases), § Errands, and DEV-RULES.ARC's exact-head integration rule`
- _Created:_ `2026-12-21`
- _Id:_ `0af0ef83`

- _Observation:_ the stops do not vary with the kind of work, which is a weak point today. Determinate Errands of the
  kind the Codex runner takes are approved without real feedback by design: the person reads nothing at the merge that
  would change it. The person would set hard conditions and let a runner carry such Errands through unattended, merge
  included. The draft holds the merge gate at every level, and `DEV-RULES.ARC` § Review-Increment Invariant forbids
  prospective merge authority over a head that does not yet exist, so neither allows it.
- _Approach:_ decide whether a grant may release the merge for a named class of work. A plausible shape is "merge
  unless": the grant names the class (an Errand from a named queue, for example) and the conditions that stop it (CI
  not green, a review finding left open, a file outside a stated set, a diff over a stated size, anything touching
  stored formats or concurrency), and each merge records the grant it relied on. This turns one invariant into a strong
  default with an explicit, person-approved override, the rule for new designs in this repository. It needs an ADR, and
  `errand-autonomous-advance` holds the Errand instance of the ladder. Pick a first class narrow enough to land before
  the first public release.
- _Captured during:_ the review of the release plan's scope, 2026-12-21.

### `[ ]` **Decide whether a grant covers findings left unfixed**
- _Shapes:_ `§ The grant and § Errands`
- _Created:_ `2026-12-22`
- _Id:_ `dab8a580`

- _Observation:_ in a two-day sample of 19 Errand review rounds, 12 left a finding unfixed: 18 findings rejected and 1
  deferred. In 5 of the 12 the session had first lowered the reviewer's major to minor, and 4 held a finding that
  repeated one already declined. `review-orchestration-right-sizing` keeps rejecting, deferring and regrading a
  finding as the person's own word at every level, so a grant that approves only fixes would have released 7 of the
  19.

- _Approach:_ either let those decisions ride to the merge ask as proposals the person decides there, or say plainly
  that most review rounds still stop. Measure the gain from the two approvals a clean Errand asks for once
  `review-orchestration-right-sizing` lands, not from today's count. This entry's build-order half is folded into the
  draft's § Staging.

- _Captured during:_ preparing this unit's planning brief.

### `[ ]` **Don't let a granted Errand reach its merge on the session's own word that no review was owed**

- _Shapes:_ `§ Errands (what a grant covers) and part 1's merge ask`
- _Created:_ `2026-12-23`
- _Id:_ `d2498c84`

- _Observation:_ `arc errand merge` doesn't refuse an Errand that was never reviewed. The session declares the
  obligation in its own request to `arc review resolve`, an `exempt` one gets `no-op`, and nothing in the merge derives
  it again. `review-orchestration-right-sizing` keeps this: its merge treats a missing code read as a blocker only when
  the session's request says `lane: "reviewed"`, so `lane: "auto"` merges with nothing read. Today the person's look at
  the finished change, before its commit, covers the gap. A grant removes that look.
- _Approach:_ the full answer is an obligation ARC derives for itself, which `review-request-contracts` owns and which
  isn't planned before this part. A narrower rule needs none of it: `arc review status` already reports an Errand's
  unsettled review lane as `review-required`. Under a grant, have the merge read that. If no code review has settled on
  the head, the run stops, or the merge ask opens by saying so, and only the person can answer that none is needed.
- _Captured during:_ a read-through of the review commands, with the review unit's answer on its own branch.
