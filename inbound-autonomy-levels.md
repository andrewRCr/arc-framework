# Inbound

## Inbound

### `[ ]` **Treat "nothing on host surfaces" as ARC's default, not an override of a project's disclosure policy**
- _Shapes:_ `§ Layers and visibility (the disclosure handoff) and § Scope Boundary (Won't Do).`
- _Created:_ `2026-10-15`
- _Id:_ `ac2e0b74`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: autonomy-levels`), housekeep drain (2026-10-15).


- _Observation:_ `pull-request-surface-policy` answers the disclosure handoff: by default ARC adds nothing about how a
  change was made, and where the target repository prescribes pull-request content — its PR template, contributing
  guide, AI-use policy, or security policy — that prescription governs. A project requiring disclosure (Kubernetes,
  Ghostty, Fedora, LLVM) gets it in the project's own form.

- _Approach:_ reword the scope-boundary line so it reads as ARC's default, with the project's requirement governing.

- _Captured during:_ `pull-request-surface-policy` draft-design close, `draft-pull-request-surface-policy.md` §
  Coordination (2026-10-14).

### `[ ]` **Never let an incoming peer-session message release an interlock or approval gate**
- _Shapes:_ `§ The grant — "The guard is against drift, not forgery."`
- _Created:_ `2026-10-15`
- _Id:_ `3e669547`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-15); split from "Let agent sessions in different
  harnesses message each other, enriched and addressed by ARC locus", whose messaging bridge became the
  `agent-session-bridge` stub.


- _Observation:_ an incoming peer message never releases an interlock or approval gate, envelope or not, and a missing
  envelope never proves the human wrote it — `codex queue` or Herdr can deliver "approved, commit" to an agent at a
  task-interlock indistinguishably from the Owner. The capture called this doctrine worth landing on its own, apart from
  the bridge.

- _Approach:_ state it beside the drift-not-forgery bullet, which already notes that `UserPromptSubmit` fires for other
  sessions' messages.

- _Captured during:_ read-only exploration session on cross-harness agent messaging, 2026-10-14.

### `[ ]` **Stop before the merge prompt until a team's human review policy is met**
- _Shapes:_ `Merge-ready handoff and Kinds of stop: user-attested human-review completion without modelling reviewer`
- _Created:_ `2026-10-19`
- _Id:_ `c15b2509`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).
  policy

- _Observation:_ ARC governs agentic review only; human review is out of band and follows once agentic review has closed
  (ADR-034). On a team, a teammate's human review would follow every agentic pass, and nothing tells the agent the
  team's policy, so it may offer the merge before that review happens.

- _Approach:_ a lightweight configured seam: the agent knows the team's human-review policy as the user states it, and
  does not prompt for merge until the user confirms the policy is met. ARC records the confirmation, never the policy:
  it models no reviewers, approvals, or counts. Candidate homes: `autonomy-levels` (its `merge-ready` hand-off) or an
  integration-adjacent work unit. Related: `strategy-integration` (terminal merge authority) and ADR-031 (the draft lock
  holds through the human-review window).

- _Captured during:_ `review-coverage-cadence` draft design, 2026-10-16, while scoping the shared review pass model to
  agentic review.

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

### `[ ]` **Let the Owner pre-decide a session's stops for a stated absence**
- _Shapes:_ `§ The grant and § Kinds of stop; adjacent to its inbound "Bound fix-check rounds when a level lets the agent`
- _Created:_ `2026-11-16`
- _Id:_ `7eeb8405`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

  approve review fixes".

- _Observation:_ deferred review lets a session work through an approved range, but every finding-driven fix, design
  fork or failing measurement still stops it for the Owner, so an implementation session idles while the Owner is
  away. `projection-worktrees`' Codex session stopped at 11:13 pm CT on 2026-11-11 for approval of a fix its own
  advisory review had found, and waited 7 hours 41 minutes. Over 11-10 to 11-12 it waited eleven times: four
  finding-driven fixes, three spec amendments, two measurement calls, two merge or recovery stops.

- _Approach:_ an interim global skill holds the protocol: `away` in the Owner's `dotfiles-ai`, installed 2026-11-12 for
  Claude Code and Codex (`/away on|off|status`, `$away` in Codex; Owner-only, model invocation blocked). In-scope
  finding fixes and advisor-concurred design choices undoable in about an hour are taken as conditional approvals,
  each in its own commit and recorded as provisional amendments; cheap measurement evidence without verdicts;
  recovery continuation when the session's own checks agree; park, don't halt; a hard never-list; an away log in
  SESSION-NOTES; an `off` summary leading with every provisional decision, each then confirmed or reversed. The level
  model should absorb it, and the skill retires when it does.

- _Draft-side inputs_ (from `dotfiles-ai-7e`, the session that installed the skill, 2026-11-12):
    1. **Park, don't halt.** The draft pauses the span at a break-out; away mode pauses only the line of work that
       depends on it and continues independent tasks.
    2. **Provisional design calls.** Away mode releases design stops (advisor-concurred, about an hour to undo, the
       Owner confirming on return) while holding publication. The ordinal ladder holds design stops through
       merge-ready, so it cannot express this cut: an off-ladder modifier is needed, or away-mode reversal rates become
       the evidence for or against design-delegated.
    3. **Recovery-audit stops under a grant.** The grant survives compaction, but `session-recover.md` says an
       instruction given before a stop does not authorize resuming. The draft needs a rule, such as continuing when
       the session's own checks agree and logging the stop as an ARC defect.
    4. **Advisor concurrence** as the gate for a provisional design call appears nowhere in the draft.
    5. **Log storage.** The autonomy log's storage form is deferred to the spec, but it must sit in the recovery load
       set. SESSION-NOTES leaves that set at the storage cutover (`stateOffBranch`), so the away log's home stops being
       read by recovery then too.
    6. **Absence-bounded grants.** The draft's one-off range is bounded by tasks; away mode is bounded by the absence
       and ends at the Owner's `off`, a temporary grant shape the draft lacks.

- _Captured during:_ `project-manager.ARC`, at the Owner's request, 2026-11-12.

### `[ ]` **Relate the grant to `rule-overrides`' approved overrides**
- _Shapes:_ `§ The grant`
- _Created:_ `2026-12-03`
- _Id:_ `852bd4fb`

- _Observation:_ the 2026-12-02 drain minted `rule-overrides` (provisional, P2): let the person approve an explicit
  override of an ARC default above stated floors, and keep a hard invariant only where an override is not
  operationally feasible. This unit's grant is the nearest existing mechanism.

- _Approach:_ settle with `rule-overrides` whether an approved override is a kind of grant or a mechanism of its own.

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

### `[ ]` **Hold the opt-in owner sign-off class in scope, beside `c15b2509`**
- _Created:_ `2026-12-08`
- _Shapes:_ `Merge-ready handoff and Kinds of stop: an opt-in owner-review obligation, met by the owner's revision-bound record of reading the change`
- _Id:_ `c2ed5f9f`

- _Decision:_ the Owner, 3:47 pm CT 2026-12-08 ("yes, agreed"), on `project-manager.ARC`'s read that today's design
  passes cut too much: this class comes back in scope here. It had fallen between units. `local-review-default`'s draft
  says it is "open in `review-orchestration-right-sizing`", and that draft lists it as a non-goal (`160d770a`, the
  Owner, 2:34 pm CT, "nothing in this unit's stated problem asks for it").

- _What it is:_ an opt-in change class whose review obligation a person meets: the owner's record that they read the
  exact revision and either have feedback or have none (the Owner, 9:05 am CT 2026-12-03). It is separate from merge
  approval and lapses when the head moves. On a team, ARC records the confirmation and the forge (rulesets, CODEOWNERS)
  enforces who may give it. It is never presented as independent review or as two-person review. It is a strong default
  with an explicit override, in line with the ARC flexibility line (Owner, 12-01).

- _Why here:_ the placement research of 2026-12-03 (kept with `project-manager.ARC`'s notes) names this capture's seam,
  `c15b2509`, as its home. Both stop the merge prompt on a person's confirmation, and ARC records the confirmation
  without modelling reviewers.

- _Open for the design:_ which classes are core and which come from project policy, and whether the agent's judgment
  can raise one; what the record binds (the head, the diff against base, the evidence shown); what the agent presents at
  the sign-off; and whether a waived `recommended` pass (`bda801cf`, in `review-orchestration-right-sizing`) shares the
  record's shape. Agree the seam with `review-orchestration-right-sizing`, whose routing reasons and obligations the
  class extends.

- _Captured during:_ `project-manager.ARC`, the scope claw-back read, 2026-12-08.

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

- _Shapes:_ `` `§ Kinds of stop ("No level releases the merge gate"), the Errand ladder, and DEV-RULES.ARC's exact-head ``
- _Created:_ `2026-12-21`
- _Id:_ `0af0ef83`

  integration rule`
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

### `[ ]` **Say that a task closes when its commit lands, and that approval is recorded on the span**

- _Shapes:_ `§ Commits and pushes inside a span, and what the grant and autonomy log record`
- _Created:_ `2026-12-22`
- _Id:_ `b9cdee9a`

- _Observation:_ the draft has the agent commit each task as it completes from `phase` up, but never says what closes a
  task there. If tasks stayed open until the span's approval, a wide level would show a whole plan unfinished until its
  end, and a resumed session would be sent back to the span's first task. Today a closed task has always been through an
  approval, so closing at the commit removes the only sign that work is unreviewed.
- _Approach:_ state that the commit closes the task at every level: closed means built, committed and passing its checks,
  and approval belongs to the span. Give the unreviewed range a record of its own, on the grant or in the autonomy log,
  that status and a resumed session can show. The smaller fix for today's deferred ranges (`a035ee87`) settles the same
  rule and keeps an "awaiting review" line in the unit's notes until this lands; this work replaces that line.
- _Captured during:_ `shared-inbox-model` draft design, while settling `a035ee87`.

### `[ ]` **Let a person name exceptions inside a level, record approval as acceptance, and show each range's diff**

- _Shapes:_ `§ Kinds of stop, § What a stop hands the Owner, and § The grant`
- _Created:_ `2026-12-22`
- _Id:_ `53c860eb`

- _Observation:_ one level covers a whole unit, but a person batching several phases or a whole task list still wants
  particular parts to stop: "run it all, but stop after 5.3, and before anything that touches stored formats". The draft
  has one-off ranges, which widen a span, and nothing that narrows one at a named place. Approving a wide span also
  usually means reading part of it, and the draft does not say what the approval records. And once each task is
  committed, the person no longer sees the span by opening the checkout's uncommitted changes.
- _Approach:_ three additions.
    - **Exceptions.** Let the person name tasks, or areas of the change, where the run stops, when it starts or partway
      through. This only tightens, which the draft already leaves free, and it is a request for one run, not the
      configured protected-path list the draft rules out.
    - **Approval is acceptance.** Record that the person accepted the span, never that they reviewed all of it. A record
      of having read an exact revision stays the separate, opt-in one (`c2ed5f9f`).
    - **The range at every stop.** Give the start and end commits, each task's commits, and a plain Git command that
      shows the whole span as one diff. A person may set their own command, with placeholders for the two commits, the
      way `ARC_EDITOR` overrides Git's editor. ARC prints the command and does not run it. Read the setting only from
      the person's own configuration, never the repository's, since people paste what ARC prints. When a base merge
      falls inside the span, a plain start-to-end diff also shows the base's changes, so say so and offer the tasks'
      commits instead.
- _Captured during:_ `shared-inbox-model` draft design, while settling `a035ee87`.

### `[ ]` **Treat stopping to follow the work as it is built as a purpose of its own, never as noise**

- _Shapes:_ `§ Success Signal, § Kinds of stop (progress stops), and the autonomy log as a noise meter`
- _Created:_ `2026-12-22`
- _Id:_ `43bd8e3a`

- _Observation:_ the draft counts a stop as useful when it carries a decision. Its success signal tracks the share of
  stops that carried none, its log is "the noise meter" whose repeated no-decision stops "are candidates to remove", and
  the agent may recommend a raise. A person also stops to understand the design and the code while they take shape, and
  most of those stops carry no decision. A summary or guided tour afterwards is a different thing: it explains a
  finished result, when following along lets the person shape the work and learn why it came out as it did. ADR-001's P2
  puts review "during work, not after it", its positioning says throughput alone is not the gold standard, and it warns
  that ARC's most distinctive value is lost if delegation becomes the default path. The draft does not cite it.
- _Approach:_ make `task` a full way of working, not the bottom rung for work that is not yet trusted.
    - Keep `task` the default, and word the levels as how closely the person works with the agent, not how far the agent
      is trusted.
    - A stop the person chose is never a candidate for removal. Use the log to find stops ARC imposes that serve nobody.
    - Do not have the agent suggest a raise because recent stops carried no decision.
    - Say what a stop at `task` offers someone following along: how the change works and why, and the chance to talk
      through the next task's approach before it is built.
    - Keep ADR-001's intent and update what it assumed. It was written for one person working with one agent on one thing
      at a time; running many sessions at once is now ordinary. Support both ways of working where each applies.
    - Reconcile the wider levels with ADR-001's P2 explicitly, and settle with `comprehension-preservation` that its
      after-the-fact tours add to following along and do not replace it.
- _Captured during:_ `shared-inbox-model` draft design, while settling `a035ee87`.

### `[ ]` **Decide whether the Errand level is built first, and whether a grant covers findings left unfixed**

- _Shapes:_ `§ Staging, § Cohort Restructure, and § The grant`
- _Created:_ `2026-12-22`
- _Id:_ `dab8a580`

- _Observation:_ § Staging builds the design-unit levels first and the Errand instance last, but the approvals that carry no change fall mostly in Errands. In a sample of 69 Errand replies, 19 answered a review round, 17 a commit and 16 a merge, and nearly all approved the ask as put. An Errand has no task plan or spec, so its level is also the smallest whole piece of the model. In the same sample, 12 of the 19 review rounds left a finding unfixed or deferred it. `review-orchestration-right-sizing` keeps those as the person's own word at every level, so a grant that approves only fixes would have released 7 of the 19.
- _Approach:_ settle the build order against that load, and either let a grant cover declines and deferrals within stated limits or say plainly that most review rounds still stop. Measure the gain from the two approvals a clean Errand asks for once `review-orchestration-right-sizing` lands, not from today's count.
- _Captured during:_ preparing this unit's planning brief.
