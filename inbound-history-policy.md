# Inbound

## Inbound

### `[ ]` **Remap task commit captures in the lease-guarded catch-up with base**
- _Created:_ `2026-09-30`
- _Id:_ `3d211ce5`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: history-policy`), housekeep drain (2026-09-30); captured during
  `storage-contract` draft-design, adversarial pass 4 (2026-09-30).
- _Observation:_ `storage-contract`'s close verb (C5) records each task's commits as captures holding the SHA and its
  patch-id. ARC's own rewrites remap them from the rewrite's old-to-new mapping, and the catch-up with base is one of
  those rewrites. This draft owns the lease-guarded catch-up, but neither its Settled inputs nor its Open list names
  the remap. A catch-up rebase that resolves conflicts changes patch-ids, so lookup's patch-id fallback misses it and
  the capture dangles.
- _Approach:_ Add to Settled inputs that the catch-up remaps captures from its old-to-new mapping (C5), and to Open how
  it obtains that mapping for a conflict-resolving rebase. Captures start at the flip, so the remap is needed only
  from then.

### `[ ]` **Have `carry` lease a rewritten branch on the state push, and keep store history immutable**
- _Shapes:_ `its § Open, "The lease" and "The pre-push backstop".`
- _Created:_ `2026-10-11`
- _Id:_ `560411d8`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: history-policy`), housekeep drain (2026-10-11).


- _Observation:_ `storage-ref-backend`'s `push({ carry? })` names a code ref that rides the state push, and may name the
  remote tip it expects, pushed as `--force-with-lease=<ref>:<tip>`, so a branch rewritten under `rewrite-with-lease`
  rides it too; a carried ref's own rejection ends the code leg and the state leg pushes alone. Store history stays
  immutable (A4), and the pre-push hook treats state refs apart from code (`draft-storage-ref-backend.md` § Decisions,
  Sync).

- _Approach:_ settle the lease against `carry`'s expected tip, and the backstop's state-ref rule with it.

- _Captured during:_ `storage-ref-backend` draft close, 2026-10-10.

### `[ ]` **Remap each branch link's exclusions in the lease-guarded catch-up with base, beside the task captures**

- _Shapes:_ `§ Settled inputs, beside the inbound entry "Remap task commit captures in the lease-guarded catch-up with base".`
- _Created:_ `2026-10-13`
- _Id:_ `3b1cde3c`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: history-policy`), housekeep drain (2026-10-13).

- _Observation:_ from the flip a branch link (A3) records exclusions, the commits on its branch that are no task's work
  — an adopted branch's from before its activation, a kept branch's from its time back in Planning, and a carried
  branch's from before the flip's move — each its SHA with its copy key (`spec-seam-lifecycle.md` § 5.2).
  `arc task close`'s default capture and `seam-locus`'s listing of commits not yet closed leave out every commit that
  matches an exclusion by SHA or copy key (§ 9.2). A rewrite that keeps a commit's author line and diff still matches by
  copy key; one that changes either reads as new, and the next close captures it to the task it closes. ARC's own
  rewrites therefore remap exclusions from the rewrite's exact old-to-new mapping as they remap captures
  (`spec-storage-contract.md` D16, D20), each remap adding the new commit's SHA and copy key beside the old entry, which
  stays, so a checkout that has not taken the rewrite still matches its old copy by SHA.

- _Approach:_ the lease-guarded catch-up remaps every branch link's exclusions from the same mapping it uses for
  captures, adding beside the old entry and adding nothing where an entry already holds the new SHA, so a rerun changes
  nothing; links start at the flip, so the remap is needed only from then (`spec-seam-lifecycle.md` § 19, "The history
  policy").

- _Captured during:_ `seam-lifecycle` draft-design, fourth adversarial pass, 2026-10-12; restated against its approved
  spec, 2026-10-13.

### `[ ]` **Give `arc base merge` an arm for ordinary catch-up with base, not only the integration checkpoint**
- _Shapes:_ `` § Settled inputs (`arc base merge`'s lease-guarded rewrite path), and § Open, "The lease". ``
- _Created:_ `2026-10-13`
- _Id:_ `5da076c5`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: history-policy`), housekeep drain (2026-10-13).


- _Observation:_ `arc base merge` serves only the integration checkpoint (`mergeExpectedBase`), yet agents reach for it
  whenever a branch needs base, then abandon it for a raw `git merge` (Owner, 2026-10-12). `draft-seam-lifecycle.md`
  routes a Planning branch's catch-up to its own merge for that reason (§ Lifecycle, "Catching up while in Planning").
  The name promises the common case and serves the rare one.

- _Approach:_ an unbound arm that merges the configured base into the current branch, with the checkpoint's binding
  kept for its own caller; under `rewrite-with-lease` the same verb becomes the lease-guarded catch-up.

- _Captured during:_ `seam-lifecycle` draft-design, 2026-10-12.

- _Drain note:_ an unbound catch-up arm would also serve today under append-only; only its lease-guarded form waits on
  the policy.

### `[ ]` **Remap task captures and exclusions from Git's `post-rewrite` hook, so hand rewrites keep their tasks**
- _Shapes:_ `§ Open, "Each consumer's change".`
- _Created:_ `2026-10-13`
- _Id:_ `81eba7e1`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: history-policy`), housekeep drain (2026-10-13).


- _Observation:_ from the flip, `seam-lifecycle`'s close matches a branch's commits to task captures and branch-link
  exclusions by SHA or by a copy key — a SHA-256 over the raw author line and a pinned patch-id, replacing A6's patch-id
  (`spec-seam-lifecycle.md` § 5.2, § 9.2). ARC's own rewrites remap captures and exclusions from their exact old-to-new
  mapping. A hand rewrite that changes a commit's diff (an amend that edits content, a rebase over an edit beside its
  change) or its author line (`--reset-author`, `rebase --ignore-date`) reads as new, and the next close captures it to
  the task it closes — a named residual. Git hands a `post-rewrite` hook that exact mapping for `commit --amend` and
  `git rebase`; probed on Git 2.55 it fires for both rebase backends, `pull --rebase`, autosquash, `--rebase-merges`,
  and `--update-refs`, and not for cherry-pick or `git replay`. A hook running ARC's additive remap would close the
  residual wherever ARC's hooks are installed. Under `history.policy`'s rewrite-with-lease default, hand rewrites of a
  pushed branch become ordinary, which is why this is the candidate home.

- _Approach:_ ARC ships `pre-commit`, `commit-msg`, and `pre-push` hooks; add `post-rewrite` under the standard profile,
  writing the remap through the store best-effort, since its exit status cannot stop the rewrite, with a recoverable
  route when the write fails. Under the ghost profile it follows `ghost-mode`'s answer for Git hook installation (its
  footprint inventory). The routed-in remap entry's "patch-id" wording predates the copy key.

- _Captured during:_ `seam-lifecycle` create-spec, adversarial Pass 5, 2026-10-13.

- _Drain note:_ narrower since `spec-seam-lifecycle.md` § 9.2 attributes a hand rewrite that keeps the commit's author
  line to its original task; what remains is rewrites that write a new author line.

### `[ ]` **Re-pin an open pull request's design link in the lease-guarded catch-up with base**

- _Shapes:_ `§ Settled inputs, beside the inbound entries remapping task captures and branch-link exclusions in the same catch-up.`
- _Created:_ `2026-10-15`
- _Id:_ `d9253c78`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: history-policy`), housekeep drain (2026-10-15).

- _Observation:_ `pull-request-surface-policy` links the design document from the pull-request body by a commit-pinned
  permalink. A rewrite moves the pinned commit out of reach, so the rewrites ARC performs re-pin it. A review fix that
  rewrites the branch re-pins through the review-fix keep-current step; the catch-up with base under the default
  `rewrite-with-lease` is this work unit's.

- _Approach:_ after the catch-up rewrites an open pull request's branch, update the body's pinned link to the design
  document's commit on the new head.

- _Captured during:_ `pull-request-surface-policy` draft-design close, `draft-pull-request-surface-policy.md` §
  Coordination (2026-10-14).

### `[ ]` **Give the integration checkpoint a typed continuation for a base merge with substantive conflicts**
- _Shapes:_ `` "Give `arc base merge` an arm for ordinary catch-up with base", and § Settled inputs. ``
- _Created:_ `2026-11-10`
- _Id:_ `90907993`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ when base and the Candidate conflict in more than ROADMAP, `arc integrate checkpoint` returns
  `blocked / stop` (reason `conflict`) with the remedy "Resolve the reported conflict paths before retrying: `arc base
  drift --json`". That remedy is an advisory read: it reports `verdict: reconcile` and the overlap, and names no command
  that advances. `arc base merge` covers only a clean merge or a ROADMAP-only conflict, and `integrate-work-unit.md`
  Step 10 has no arm for this case. The agent has to hand-roll the merge (`git merge --no-commit`), decide on its own
  that it is a merge commit rather than a rebase, and infer the gates after it (`arc check new-head --from <pre-merge
  head>`, push, re-checkpoint). It also has to work out that DEV-RULES.ARC's provisional-candidate exception, which
  names only a typed base reconcile, does not cover a hand-resolved merge, so an approval gate is owed before the
  commit. Separately, `arc hook-remedy-roadmap-conflict` exits 0 silently while other paths are still unresolved; it
  acts only once every other conflict is staged, and says nothing about why it skipped.

- _Approach:_ a typed arm such as `arc base merge --expected-base --expected-head` that, on substantive conflict,
  leaves the merge in progress and returns the conflicted paths and an exact continuation: resolve, stage, approval
  gate, commit, new-head check, push, re-checkpoint. Add the matching Step 10 arm, and state whether the
  provisional-candidate exception covers it. Make the ROADMAP remedy say why it skipped. Neighbor: `history-policy`
  already holds "Give `arc base merge` an arm for ordinary catch-up with base", which is a different case; check whether
  one verb arm serves both.

- _Captured during:_ `cohort-identity-verbs` integration Step 10, checkpoint at head `295c27b6ae` against `main`
  `2538476f80` (13 conflicting paths), 2026-11-10 (Owner-directed capture).

### `[ ]` **Offer an opt-in confirm step in the force-push advisory**
- _Shapes:_ `§ Open, "The pre-push backstop".`
- _Created:_ `2026-11-10`
- _Id:_ `d1d47afa`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ the force-push pre-push hook warns and exits 0 when a pushed ref would overwrite a non-ancestor
  remote tip (ADR-025's advisory default). A pre-push hook runs before data reaches the remote, so it could offer a
  real abort, but confirming by default is high-friction and can break GUI and non-TTY clients. Under
  `rewrite-with-lease`, a lease-guarded rewrite is expected, so the warning's trigger is the policy's to set.

- _Approach:_ an opt-in setting such as `push.force_confirm: warn | confirm`, default `warn`. Under `confirm`, prompt
  `[y/N]` only on a TTY, with a non-interactive proceed-with-warning fallback so CI and agent pushes never hang.

- _Captured during:_ `quality-gate-hooks` draft close, 2026-10-07 (first captured during `merge-safety-mechanism`).

### `[ ]` **Correct `history-policy`'s statement that the cutover flips the append-only rule**
- _Shapes:_ `the Planning posture, § Problem / Motivation, § Scope boundary (Won't Do) and § Coordination`
- _Created:_ `2026-12-03`
- _Id:_ `3eb769a0`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ the draft says in all four places that the cutover flips the rule's text or rewrites the rule. At the flip, `DEV-RULES.ARC.md` drops the notes
  rationale and keeps the pushed-branch invariant, and `spec-cutover-flip.md` § 8.16 keeps append-only until the policy
  lands, so the rule's change is `history-policy`'s own.
- _Captured during:_ `cutover-documentation` draft planning review, fix check round 1.

### `[ ]` **Constraints for `90907993`'s typed route: integration evidence, host admission, and the hand-merge commit rule**
- _Created:_ `2026-12-08`
- _Id:_ `6998e8af`

- _Amends:_ `90907993` (give the integration checkpoint a typed continuation for a base merge with substantive
  conflicts)

- _Observation:_ #1480 (merge commit `2de9a195fd`, 2026-12-08) added a hand-resolve arm to `integrate-work-unit.md`
  Step 10, entered only from the base-merge remedy's `conflict / stop`. Review cut it back from the checkpoint's own
  result: `arc integrate checkpoint` returns `blocked / stop` with reason `conflict` before it checks integration
  evidence and host admission, so routing that result into the arm skipped both. The Owner took the cutback at the third
  look on the arm's entry. Working memory `3edf4733` now carries the checkpoint case by hand until this unit's typed
  route lands.

- _Constraints for the typed route:_
  - It checks complete integration evidence before it proceeds, and host admission settled, or refused only as
    `not-mergeable`.
  - It carries #1480's commit rule (`DEV-RULES.ARC` § Review-Increment Invariant): a hand-resolved base reconcile
    commits with no prior approval unless the resolution is a design question, and the commit body names each
    alternative set aside.

- _Captured during:_ `project-manager.ARC`, from `guidance.ARC`'s report on #1480, 2026-12-08.

### `[ ]` **Settle whether a merge approval carries when a branch is rewritten onto its base**

- _Shapes:_ `§ Open, "Each consumer's change"`
- _Created:_ `2026-12-22`
- _Id:_ `92bb23b7`

- _Observation:_ `merge-approval-carry`, a planned unit split from `host-policy-evidence`, would let a merge approval
  carry to a new head that only a clean base merge produced. Its proof has two halves: the new head is a merge commit
  whose first parent is the approved head and whose second parent is on the fetched base, and redoing that merge gives
  the identical tree. Under `rewrite-with-lease` the catch-up with base rewrites the branch, so the new head is not a
  merge commit, the first half fails, and the person is asked again after every base move that needs one. If rewriting
  becomes the default, the carry stops helping where it is used most.
- _Approach:_ settle with `merge-approval-carry`, in one rule for both forms, what replaces the first half for a
  rewritten head. The second half applies unchanged: merge the approved head with the base commit the branch now sits
  on, and compare that tree with the new head's. Decide whether the rewritten commits' own content or messages need a
  check too, since under `merge.strategy: merge` they land one by one.
- _Captured during:_ `host-policy-evidence` draft

### `[ ]` **Make squash merging a fully supported choice, with merge commits still the default**

- _Shapes:_ `§ Purpose and § Scope boundary: how a branch's commits reach base joins how a pushed branch may be rewritten`
- _Created:_ `2026-12-22`
- _Id:_ `16414271`

- _Decision:_ `merge.strategy: squash` becomes a supported convention instead of ADR-003's "escape hatch". `merge` stays
  the default, and this repository keeps merge commits. The reason given for the lower tier was that commits on base
  were the traceability record; tasks, specs and archives now live in the store, so much of that no longer depends on
  them. Many projects allow only squash merges, so this is an ordinary way to use ARC, not an edge case.
- _Known gaps:_
    - Cleanup cannot prove that a squash of several commits has landed (`branch-containment.ts`), so it needs `--force`
      or the pull request's state from the host. The same check serves a branch rewritten onto its base.
    - A task close names commit IDs, which a squash leaves reachable only through the pull request's ref.
    - `arc log` finds Errand commits by their `Context:` footer, which survives a squash only if the host keeps the
      commit messages.
    - A base holding a squashed Errand can stop a base merge. `26d7facd` removes that check separately.
- _Approach:_ amend ADR-003, and replace "escape hatch" in `strategy-configurability-architecture.md` and the config
  comments. Decide what proves a landing under each method, once for squash and for a rewritten branch. Test the whole
  path, from pull request to cleanup, on a repository that allows only squash.
- _Captured during:_ project planning, on re-reading the merge method after state left the branch.

### `[ ]` **What else a squash-only project meets, from an audit of the whole path**

- _Shapes:_ `the squash support entry (16414271): this is its list of remaining gaps`
- _Created:_ `2026-12-22`
- _Id:_ `e7831c69`

- _Decision:_ two gaps leave this unit and become Errands of their own: the base-merge refusal (`26d7facd`) and the
  landing check behind teardown and cleanup (the project inbox entry "Decide correctly whether a branch has landed").
  What stays here for squash:
    - **History.** Both merge commands leave the squash commit's body to the host. Without a `Context:` footer in it,
      `arc log standalone` misses the Errand. Settle who writes the footer: ARC, by sending the commit message, or the
      host's own setting. ADR-003 also wants task references in a squashed pull request, which the shipped
      pull-request method leaves out.
    - **Task links.** A task close records the branch's commits. A fresh clone lacks them once the branch is deleted.
      Settle whether a finished unit shows those, the pull request or the landing commit.
    - **Paused work whose branch was squashed anyway.** A second machine is told to push the branch from an old clone,
      and a paused Errand can neither resume nor close. Settle what evidence lets ARC finish it.
    - **One text line.** The quick reference's example is `gh pr merge {pr-number} --merge`.
- _What held up:_ opening, merging and archiving a design unit or an Errand on a squash-only host; closing an Errand
  after its branch is gone; bringing base into a second branch; `arc sync` on another machine. Read or run with local
  repositories and supplied host answers, never against live GitHub.
- _Captured during:_ project planning, from an audit of ARC on a repository that allows only squash merges.

### `[ ]` **Recognize an Errand squashed on GitHub as landed before it is closed**

- _Shapes:_ `§ Purpose and § Scope boundary: what proves a landing under each merge method`
- _Created:_ `2026-12-23`
- _Id:_ `36d472ea`

- _Observation:_ session start shows an Errand of several commits as still in progress after GitHub squashes it, until
  someone closes it. A squash matches none of the Errand's patches, and its record gets the landing commit only at close.
  Losing work isn't the risk here; the label is wrong.
- _Settled since `16414271`:_ #1605 decided what proves a recorded landing. A branch counts as landed when base holds
  every patch and no missing merge holds work of its own, or when the recorded landing commit already holds everything
  the branch would add. That covers a squash or a rewritten branch whose record names its landing commit, so that part of
  `16414271` is done, and cleanup no longer needs `--force` or the host for it.
- _Approach:_ for an open Errand whose branch isn't proven landed, take the landing commit from the merged pull
  request's state on the host and give it to the same check (`isLandedInBase` in `branch-containment.ts`). Decide when
  session start may ask the host, since it makes no network call for this today, and what it says offline.
- _Captured during:_ "Decide correctly whether a branch has landed", which left this out (Owner-approved).

### `[ ]` **Keep a review standing when the base takes in some of the branch's own content**

- _Shapes:_ `§ Open, "Each consumer's change", and what review evidence binds to once content is compared`
- _Created:_ `2026-12-29`
- _Id:_ `f7eb0f6a`

- _Observation:_ ten cases reach a review of a design unit or an Errand only when its base gains commits or content the
  branch already holds. None of 266 merges to `main` from November 20 to December 28 did that. A squash merge of a lower
  branch does it, and so does ordinary work built on an unmerged branch. Found in `review-orchestration-right-sizing`'s
  second complete review (F numbers are that review's):
    - Something merges with less review than it should: F45, a file that conflicted in a hand-resolved merge can be
      missing from the reviewer's instructions; F16, a large later difference skips the question of splitting its
      review; F2, a hand-written launch drops the duty to mark the criteria again. Take these first.
    - A finished review or an approval stops counting: F25; F39, which `merge-approval-carry`'s open question about a
      rewritten branch also touches.
    - A result says the wrong thing: F27, status says settled after a stop ended; F5, an Errand's merge no longer names
      a failed review; F15, a scope choice is kept for a smaller change.
    - A base merge is made too early or not at all: F38, F43.
- _Scope:_ an addition. The draft covers a branch that was rewritten or squashed, not one whose base took in part of it
  by an ordinary merge.
- _Approach:_ settle the rule for shared content once, for a design unit and an Errand, then test the ten cases against
  it.
- _Until then:_ finish no pull-request review on a branch built on an unmerged one before that one lands and `main` is
  merged in.
- _Captured during:_ `review-orchestration-right-sizing`'s verification.
