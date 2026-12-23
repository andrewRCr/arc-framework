# Inbound

## Inbound

### `[ ]` **Streamline the release wrappers into the level's commit boundary: the decision and the starting design**

- _Shapes:_ `Purpose and the whole direction: the streamlined commands, what goes, the order and the interim`
- _Created:_ `2026-12-23`
- _Id:_ `35dda44c`

- _Observation:_ the release wrappers are kept and streamlined, decided on 2026-12-23 in `autonomy-levels`'
  draft-design after a comparison of three answers (stay as they are, streamline, none) that an independent reader
  checked against the code. `arc release commit` and `arc release push` become always on with a fixed grammar: a commit
  takes a message (`-m`, a file or standard input) and the task IDs to close, takes an amend of an unpushed commit and
  refuses one of a pushed commit; a push takes no arguments; no Git flag passes through. What they check before Git runs
  stays. Six things go, each recorded as a cut with what is lost: the opt-in and the per-machine marker, the three
  routing tags and `releaseRouting`, the interlock check (`checkInterlock`), the wrappers' audit entries, the
  pass-through of Git flags, and most of first-time setup (the allow rule and one watched call stay). The decision, the
  cuts, the comparison of who holds each need, what dropping them whole would have needed, and the evidence (70 refusals
  in about 3,100 wrapped calls, each harness's approval default, the files that name the wrappers) are in
  `draft-autonomy-levels.md` § The commit boundary and the release wrappers.
- _Approach:_ start this unit's design from that section. This unit owns the change to the two commands, to setup and to
  the workflows and rules that carry the routing tags, and the record that supersedes ADR-017 and ADR-018, carrying
  ADR-018's trigger-set values forward (ask for the number first). `autonomy-levels` owns what the boundary owes a
  level: the continue-or-stop answer before the commit, the close in the same call, the generation written by the
  command, and the refusal when a grant is missing, stale or suspended. Order: after
  `review-orchestration-right-sizing`, which rewrites the workflows holding most of the routing tags; admitting an amend
  of an unpushed commit is part of this change (entry `8d5686fc`); one Errand ahead of the prerelease takes the wrapper
  step out of first-time setup, and this change puts the allow rule and its watched call back. If this has not landed at
  the first public release, the wrappers ship as they are and a grant releases a commit only where it routes to the
  wrapper until it does. First size: 6 to 10 of the person's hours, in no plan yet.
- _Captured during:_ `autonomy-levels` draft-design, the release-wrappers decision, 2026-12-23

### `[ ]` **Settle whether the complex-commit path is workflow-emitted or off-workflow**

- _Shapes:_ `Which commits use the command once the routing tags go`
- _Created:_ `2026-12-23`
- _Id:_ `b9b19a51`
- _Routed from:_ project § Inbox

- _First captured:_ `2026-07-30`

- _Observation:_ `prepare-commits.md` is the only committing workflow with no release-routing class tag, so it defaults
  to raw Git even when wrappers are enabled. It is skill-owned and workflow-shaped, leaving two defensible but
  mechanically different readings of the off-workflow exemption.

- _Approach:_ settle the classification for skill-owned workflow bodies, then either add the class tag and approval
  callout or state the raw-routing exemption at the commit step. The always-loaded review invariant already supplies
  the gate; this is routing authority, not a missing approval rule.

- _Scope:_ once the routing tags go, the class tag this approach offers goes with them, and the question is which
  commits use the one command: an off-workflow incidental commit and a person's own fixup, beside this complex-commit
  path.

- _Captured during:_ `judgment-authority-model` Task 4.3.

### `[ ]` **Refuse a commit that waits on a person's approval until the call carries their answer**

- _Shapes:_ `Purpose and the commit command: the refusal of a commit that waits on a person's approval`
- _Created:_ `2026-12-23`
- _Id:_ `9473b395`

- _Observation:_ this unit's old draft meant to build an approval-provenance guard, after what it records as three
  occurrences in May 2026 of a commit ahead of the approval, and wanted it with or before wider use of the wrapper. It
  stays here, in the purpose: the unit that makes the commit command always on is the one place the check reaches every
  commit, and the check then arrives with the wider use. Nothing checks it today, since `checkInterlock` reads
  configuration only. Recent evidence is thin: no later occurrence is recorded, and the guard stops an agent that forgot
  the stop, not one that wrongly believes it has approval.
- _Approach:_ where a commit waits on a person's approval, the commit command refuses unless the call carries their
  answer, as an argument of the commit call and not a step before it, and records it. `autonomy-levels` says where a
  commit waits (at `task`, and for an Errand with no grant; from `phase` up commits precede the span's gate, and a
  ceremony's commit follows from the decision that started the ceremony) and what the record is (the stop entry of its
  autonomy log, in `draft-autonomy-levels.md` § What a stop hands the Owner). Settle with that unit where the answer is
  recorded if this lands before its log exists. It adds a little to this unit's first size of 6 to 10 hours.
- _Captured during:_ `autonomy-levels` draft-design, placing this unit's old draft

### `[ ]` **Settle five gaps beside the always-on commands**

- _Shapes:_ `What the streamlined commands owe beside a commit and a push`
- _Created:_ `2026-12-23`
- _Id:_ `3674f3ef`

- _Observation:_ four paths reach a commit or a push without what the wrappers check, and each is a question for the
  record that supersedes ADR-017 and ADR-018. `arc rename` pushes the new branch and can delete the old remote one with
  no interlock or documented exemption (`reconcileRenameRemoteBranch`). `arc release push` and `arc sync` don't notice a
  checkout whose hooks directory is missing, where `arc release commit` refuses, so that push runs no gate. `ARC_SKIP`
  and `HUSKY=0` pass through both wrappers unseen, and `DEV-RULES.ARC` names only the first. Exit code 10's remedy, "Run
  session-init to disambiguate", also answers an unbound checkout, a store conflict and a failed store read. A fifth gap
  is in the amend check: `arc release commit` reads whether a commit is pushed from the checkout's remote-tracking refs
  alone (`readPushedHead`), so a clone that tracks only some branches can amend a commit pushed to a branch it does not
  track. The first four were read in the code and not reproduced; the fifth was reproduced in a scratch repository.
- _Approach:_ decide each with the fixed grammar. Leanings: rename stays exempt, since a person runs it by name and it
  proves the old head is preserved before deleting; the push takes the commit's hooks check; each cause of code 10 gets
  its own remedy; whether an amend reads the remote itself is decided with the amend admission (entry `8d5686fc`).
- _Captured during:_ a read-through of the checks and interlocks.

### `[ ]` **Lift `arc release commit`'s refusal of every amend where state is in the store**

- _Created:_ `2026-12-23`
- _Id:_ `8d5686fc`
- _Routed from:_ project § Inbox

- _Kind:_ Fix
- _Area:_ Checks and hooks
- _In the personal inbox since:_ `2026-12-22`

- _Observation:_ `arc release commit` refuses every `--amend` where state is in the store (`stateOffBranch` in
  `runReleaseCommit`, since `d6be6d57c5`), saying it awaits additive capture remapping. That remapping landed about ten
  hours earlier the same day (`7c118a01bf`): the next default `arc task close` attributes a commit rewritten with new
  content to its original task by its author line (`planTaskCaptures`), and a message-only amend or a clean rebase keeps
  its copy key. The wrapper's own close after a commit takes that default path: `createTaskCloseOperations` passes task
  IDs and the pre-commit snapshot, and names no commit. So the refusal stops what `DEV-RULES.ARC` § Amend scope allows,
  a same-concern fixup to the latest unpushed commit, and sends a session to a raw `git commit --amend`. The wrapper's
  log shows 21 amend attempts in the five months before 2026-10-13. Open before lifting it: why the review that added
  the refusal still found wrapper amends losing capture identity after the attribution had landed.
- _Approach:_ Find what `d6be6d57c5`'s finding saw, then let the command amend an unpushed commit on the store and keep
  its refusal for a pushed one (`readPushedHead`). The wrappers are to be streamlined, not dropped, and their fixed
  grammar keeps an amend of an unpushed commit, so this change stands under it. Not part of this: a rewrite that writes
  a new author line (`history-policy`'s inbound entry `81eba7e1`), and an amend after a unit's last task closes, which
  `autonomy-levels` holds for part 2's spec.
- _Sequencing:_ before launch, and before `interlock-release-refinement` starts, since that unit rewrites this command.
- _Captured during:_ `autonomy-levels` draft-design, the release-wrappers comparison, 2026-12-22
