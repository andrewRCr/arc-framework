# Draft: Interlock & Release Routing Refinement

**Purpose:** Strip the release wrappers to the commit boundary an autonomy level consults: `arc release commit` and
`arc release push` always on, with a fixed grammar, and without the opt-in, the setup marker, the routing tags, the
interlock check, the audit entries and the pass-through of Git flags. Where a commit waits on a person's approval, the
command refuses it until the call carries their answer.

- **Direction:** the purpose was rewritten on 2026-12-23, when the release wrappers were kept and streamlined. The
  design this unit starts from is § The release wrappers, streamlined. The sections from § Problem / Motivation on
  predate it and describe routing this unit no longer refines; § The earlier sections, placed says where each goes, and
  this unit's planning reworks them.

- **State:** Draft — captured 2026-05-16. Pre-PRD.
- **Created:** 2026-05-16
- **Origin:** Mid-WOR (2026-05-16) interlock-prompt-shape audit surfaced two structural concerns:
  (a) the implied-approval-scope rule landed yesterday for prompt shape but not for routing;
  (b) interlock-mode lookup was 3 doc-hops from the prompt-composition decision point. Fixing
  the visibility half (today's `b2d8162d`) surfaced the navigability cost of interlock work
  being split across 4+ surfaces (atomic companion, project-shared atomic inbox, three different
  backlog plan docs). Consolidation into a dedicated plan keeps the cross-cutting cross-references
  to the other plans while making "where does interlock work stand" answerable from one place.

---

## Planning Continuity

- **Readiness:** rough. The purpose and the starting design are settled, and the earlier sections are not yet rewritten
  around them.
- **Resolved,** decided in `autonomy-levels`' draft-design and moved here as decided: the wrappers are kept and
  streamlined into two always-on commands with a fixed grammar; the opt-in, the marker, the routing tags, the interlock
  check, the audit entries and the pass-through of Git flags go, each as a cut with what is lost; dropping the wrappers
  whole and leaving them as they are were both set aside, on the comparison below; the check that a person approved
  before a commit stays with this unit; an amend of an unpushed commit is admitted where state is in the store, on the
  two conditions the comparison states (Amends), which this unit builds (inbound entry `8d5686fc`); and the record
  written with this unit's build supersedes ADR-017 and ADR-018. What the commit boundary owes a level stays with the
  model (`draft-autonomy-levels.md`, § The commit boundary). This unit's planning reopens none of these without new
  evidence.
- **Open:** the questions this unit's inbound list holds. One came from the review of the design below: what an amend
  reads to know a commit is pushed (`3674f3ef`).
- **Next:** draft-design for this unit. The change itself follows `review-orchestration-right-sizing`, which rewrites
  the workflows that hold most of the routing tags (Order and the interim).

## The release wrappers, streamlined

The release wrappers are kept and stripped to the commit boundary an autonomy level consults. `arc release commit` and
`arc release push` become always on with a fixed grammar, and the machinery that made them optional goes. The first lean
was to drop the wrappers whole, as an artifact of harnesses that prompted on every call. The comparison below, which an
independent reader checked against the code, found that dropping them needs more machinery than keeping two plain
commands.

- **The streamlined commands.** A commit takes a message and the task IDs to close, and no Git flag; a push takes no
  arguments. So `--no-verify` and a forced push cannot be passed. The message may be given with `-m`, as a file or on
  standard input: 1,048 and 423 of the 2,028 commits in this project's log used the first and the last. The commit
  command takes an amend of an unpushed commit and refuses one of a pushed commit (`readPushedHead`). That reading is of
  the checkout's remote-tracking refs, so a clone that tracks only some branches can take a pushed head for an unpushed
  one; whether an amend reads the remote itself is this unit's to settle (inbound entry `3674f3ef`). Where state is in
  the store the command refuses every amend today, and admitting one is part of this change (Amends, below). What the
  commands check before Git runs stays: the message, the protected base, the hooks directory, more than one active unit,
  the close the commit would make, and the push prechecks. They answer continue-or-stop before the commit, close the
  tasks in the same call, write the generation an act ran under, and refuse when a grant is missing, stale or suspended.
  Where a commit waits on a person's approval, at `task` and for an Errand with no grant, the command refuses it until
  the call carries their answer, which it records as the stop's acceptance (`draft-autonomy-levels.md`, § What a stop
  hands the Owner). The answer is an argument of the commit call, not a step before it. This unit builds that refusal
  with the always-on command.
- **What goes, each a cut.**
    - **The opt-in and the per-machine marker** (`arc.releaseOptedIn`). Lost: a project's choice of plain `git` for a
      workflow's commits. Whether a call prompts stays the person's choice, by the rule they allow in their harness.
    - **The three routing tags and `releaseRouting`** (`resolveReleaseRouting`). Lost: the three resolved routes. A
      session looks them up at each tagged site, from the session-init result or the recovery probe
      (`createSessionInitAgenda`, `releaseRoutingFromSettings`); session-init status shows them with their rationale
      (`buildReleaseRoutingSummary`); and `arc release status` lists them, in its JSON too
      (`ReleaseStatusJsonEnvelope`). With one command there is nothing left to route, and no reader is kept for the
      field, since unpublished contracts change in place before the first public release. If this removal lands after
      that release, the field is a published contract by then, and its removal follows the compatibility rule in force,
      which this unit sizes with its build.
    - **The interlock check** (`checkInterlock`). Lost: the wrapper's refusal under `manual`, which read configuration
      and never whether a person approved. A grant takes its place, and with no grant the command's refusal of a commit
      that still waits on the person's answer does.
    - **The wrappers' audit entries** (`appendAuditEntry`). Lost: the log of each wrapped call, which holds the commit
      or push it made, a hook that failed and each refusal, and which no command reads. The autonomy log records what
      ran under a grant, the commit command records the answer a commit outside a grant carried, and a refusal is not
      recorded. `arc sync` appends its own entries to the same log (`sync-audit.ts`); whether those stay is this unit's
      to settle with the cut.
    - **The pass-through of Git flags.** Lost: every flag, the two that bypass checks being the point. A commit that
      needs one is made with plain `git`, outside a workflow.
    - **Most of first-time setup.** The verify command and the marker go. The rule a harness allows and one call the
      person watches stay.
- **Order and the interim.** One Errand ahead of the prerelease takes the wrapper step out of first-time setup
  (`01_verify-and-configure.md`): workflows call the wrappers only where a person opted in, so an allow rule alone would
  admit a command nothing calls. The streamlining change puts the rule and its watched call back. The change itself
  follows `review-orchestration-right-sizing`, which rewrites the workflows holding most of the routing tags. The
  always-on commit command lands before the first public release: `autonomy-levels`' part 1 may land ahead of it on that
  condition, and until it lands a grant releases a commit only on the wrapper's route, where a person chose both the
  opt-in and a commit setting that releases it (`draft-autonomy-levels.md`, § The commit boundary). Whether the command
  can land alone, ahead of the push command and the removals, is open (inbound entry `35dda44c`); if it cannot, the
  whole change lands before that release.
- **The three answers considered.** If the wrappers stay as they are, the level is consulted in two places, the wrapper
  where a person opted in and `arc task close` where not, or a level above `task` requires the opt-in; ADR-017 is
  amended. If they are streamlined, the two commands are always on and take a fixed grammar (a commit takes a message
  and the task IDs to close and no Git flag, and a push takes no arguments), so `--no-verify` and a forced push cannot
  be passed, and what they check before Git runs stays. The opt-in, the marker, class-tag routing, `checkInterlock`, the
  wrappers' audit entries and the pass-through flag parsing go; of the setup, the rule a harness allows and its one
  observed call stay. If none stays, every commit and push a session makes is plain `git`. Under the last two, ADR-017
  is superseded. Every conditional middle (the wrapper where opted in, only above `task`, or only where a harness
  prompts) keeps the opt-in and the routing, which is most of the machinery. The streamlined answer is the one taken.
- **Who holds each need, and whether before or after the commit.**
    - **Continue or stop.** With the wrappers or the streamlined command, that call answers before the commit. With
      none, a design unit's answer comes from `arc task close`, after the commit and before the next task. An Errand has
      no task to close and no verb of its own between its checks and its commit (`run-errand.md`), so the grant's own
      verb would be asked there, as `draft-autonomy-levels.md`, § The grant, already has a resumed run ask it: one more
      call for each round of commits.
    - **A task closing as its commit lands.** One call with the wrappers or the streamlined command, which also admits
      the close before the commit; two with none.
    - **A named exception's paths.** Checked before the commit by a command that makes it. `arc task close` has no path
      check today, and the commits it takes by default can include earlier ones no task holds, so a check there is new
      work and needs the increment's own commits. Part 1 builds the field and checks nothing: exceptions are part 2's.
    - **The generation an act ran under.** Written by the command that commits, or afterwards from the commits a close
      or the grant's verb finds, which needs something recorded beforehand to tie them to the grant. Replay safety is
      owed to acts that cannot be repeated or undone (a review pass, a reply, a publication, a merge). Each is prepared
      or admitted by a verb that can re-read the grant first, though the act may then run outside it: `gh pr create`
      follows `arc review change-request resolve`, and a local reviewer runs after `arc review local prepare`, a window
      `draft-autonomy-levels.md`, § The grant, states as a limit. A commit on the unit's own branch is not such an act.
    - **A setting that withholds commits or pushes.** Stated in the boundary result under every answer. Without a grant
      no answer can tell an approved commit from another: `checkInterlock` reads configuration only, and under `manual`
      it refuses a wrapped commit a person did approve. With a grant, a command that commits can refuse before the
      commit when the grant is missing, stale or suspended, where a close after a plain commit can only stop what
      follows.
    - **No stall at a commit.** No answer lets the raise pre-flight verify it. The setup marker records that setup ran,
      and `arc release setup verify` reports that it ran no behavioral test; what shows a call runs unprompted is the
      one call a person watches during setup. The pre-flight names what the harness must run unprompted: `arc`, or `git
      commit` and `git push`.
- **What none staying would have needed, and where each piece could have lived.** The hooks still run under plain `git`:
  base-branch protection and the declared commit checks in `pre-commit`, the message check in `commit-msg`, and the
  declared push checks in `pre-push`. What follows does not.
    - **Admission before the commit.** The commit wrapper stops before Git runs when the checkout has more than one
      active unit or occupancy it cannot resolve (`ambiguous-active-wu`), when the hooks directory is missing or cannot
      be probed (`resolveHooksPathVerdict`), and, with `--close`, when the tasks, a pause, the store or the capture base
      would refuse the close (`close-precheck-failed`). With none, a refusal comes from `arc task close` once the commit
      exists. Session start still names a missing hooks directory before any commit (`hooks-path-advisory.ts`), but not
      one lost later.
    - **Commit and close in one call:** `arc task close` after a plain commit, as two calls, without the wrapper's
      report of a commit that landed while its close failed.
    - **The message.** `arc check commit-msg` takes a message file and can run before the commit, as a line of the
      commit method, but the wrapper also hands Git the bytes it validated. Today an over-long `-m` body is rewrapped
      silently, and a file or stdin message that fails only on width is refused with a corrected copy for the retry
      (`wrapCommitMessageBody`). Git lets a `commit-msg` hook rewrite the file, so the hook could rewrap, for every
      person's commits. Without either, a bad message fails after `pre-commit` has run and is fixed by hand.
    - **The refusal to rewrite pushed history.** `pre-push` already finds a push that would drop commits from the
      remote, by its `git merge-base --is-ancestor` test, and only warns. A refusal there would reach pushes the wrapper
      never sees, and would bind every person's push, a deliberate one after an amend included. The hook can be turned
      off (`hooks.pre_push`), skips new and deleted refs, and is skipped by `git push --no-verify`, which the push
      wrapper does not refuse today (`PUSH_DESTRUCTIVE_FLAGS`).
    - **Amends.** Where state is in the store the wrapper refuses every amend (`stateOffBranch`, since `d6be6d57c5`).
      The spec that added the refusal keeps it until the wrapper can add the amended commit's new SHA and copy key
      beside every matching capture and exclusion, keeping each old entry, and can recover a failed record write without
      amending again (`spec-seam-lifecycle.md` § 5.2, A4). Neither exists yet. What exists is recognition: the next
      default `arc task close` attributes a commit rewritten with new content to its original task by its author line
      (`planTaskCaptures`), and a message-only amend or a clean rebase is recognized as the same commit by its copy key.
      But a commit whose key matches a stored capture is left out of the default capture set
      (`computeDefaultCaptureSet`), so its new SHA is never recorded, and an amend with no close writes nothing.
      `DEV-RULES.ARC` § Amend scope permits a same-concern fixup of an unpushed commit, and the refusal sends a session
      to plain `git commit --amend` for it, 21 times in the wrapper's log for the five months before 2026-10-13. So
      admitting an amend of an unpushed commit is this change's to build, with those two conditions (inbound entry
      `8d5686fc`). Cases the attribution misses are part 2's (`unit-scoped-review`'s entry `e965717d`), among them a
      rewrite that writes a new author line (`history-policy`'s inbound entry `81eba7e1`), an amend after the unit's
      last task has closed, an amend in the same second as its commit, commits of two tasks that share an author line,
      and a commit whose copy key could not be computed.
    - **Push checks and target.** The push wrapper refuses a push from the protected base (`checkBranchProtection`), a
      detached `HEAD`, a rebase in progress and a branch behind or diverged from its remote, each with a remedy, and
      supplies `origin`, the branch and `-u` on a first push. Git rejects some of these later; the workflow spells out
      the rest.
    - **An allow rule that admits no bypass flag:** no home. No hook can refuse `--no-verify`, which skips the hooks
      themselves, and a harness's prefix rule on `git commit` admits the flag. It rests on the rule against it, on a
      harness's own review where one is on, and on the merge gate only where a project's required checks cover what the
      commit skipped: an Errand's merge proceeds when no check is required (`run-errand.md`).
- **Which is proportionate.** The wrappers as they are do not pass: nothing reads the audit log, the interlock check has
  never refused and cannot witness an approval, and the opt-in means a level is consulted somewhere else anyway. None
  staying looked like the least machinery and is not. The handlers stay under every answer, because delivery's
  review-fix code commits and pushes through them (`runReleaseCommit`, with a path-limited commit, and
  `runReleasePush`). What goes is their command-line face, and in exchange the model needs a call before an Errand's
  commit, a path check and a proof of the increment's commits in `arc task close`, and changes to two hooks that would
  bind every person's commits and pushes, with the allow rule and the admission before the commit left without a home.
  The streamlined command keeps those in one place, before the act, binding only a session's path, and is the only
  answer under which a harness with no automatic approval runs a level above `task` unprompted on a rule that admits no
  bypass. Its cost is a command that still runs Git and a rule a person allows once.
- **What the wrappers do today.** Where a person has allowed them in the harness they run without its per-call prompt: a
  setup workflow installs that rule and has the person watch one call, a per-machine marker records it, and an opt-in
  with the interlock settings routes a workflow's commits and pushes to them (`resolveReleaseRouting`). They check that
  the configured interlock covers the call (`checkInterlock`), which reads configuration and not whether a person
  approved. They refuse flags (`COMMIT_DESTRUCTIVE_FLAGS`, `PUSH_DESTRUCTIVE_FLAGS`), check the message before Git runs,
  refuse a commit on the protected base, and refuse when the configured hooks directory is missing
  (`resolveHooksPathVerdict`). With `--close` they admit a task close before the commit and close the tasks once it
  lands. They write an audit log that no production code reads, one file per identity in each checkout
  (`resolveAuditLogPath`), so a worktree's log goes when the worktree does; `arc sync` writes to the same file
  (`sync-audit.ts`).
- **What the refusals caught,** in this project's own use since May: 70 refusals in about 3,100 wrapped commits and
  pushes in the primary checkout's log. A hook or Git itself would have caught 59: 34 messages the `commit-msg` hook
  also refuses, later, after `pre-commit` has run; 4 commits on the protected base, which `pre-commit` refuses; and 21
  `--amend`, which Git rejects at the next push once the commit was pushed. All 21 date from before the wrapper stopped
  refusing every amend (`11698042d6`, 2026-10-13), and the log shows no amend since, refused or made. Ten were the
  wrapper's own admission checks: 5 for more than one active unit, 4 push prechecks and 1 argument mismatch. One, a
  `--force-with-lease`, came a minute after one of those amends, on a branch pushed ten minutes earlier: the log's one
  attempt to rewrite pushed history. No hook would have stopped it, since `pre-push` only warns, and GitHub's branch
  rules for this repository cover the base branch alone; whether a harness's own review would have is not known. The
  interlock check never refused, and could not have, since every call ran at the widest setting; `--no-verify` and
  `--force` were never passed; and the missing-hooks refusal writes no log entry, so its count is unknown. The log is
  one person's, on one machine, already opted in: it says nothing about a new install on a harness's default settings.
- **Harness defaults, from each vendor's documentation.** Automatic approval is the default in two of these, one of them
  only by report, and a setting a person turns on in two more, so the premise that it is now standard is partly
  confirmed. Claude Code starts a new session in a mode where a classifier approves routine commands, and Cursor's
  desktop agent is reported to for new users (not re-verified). Copilot CLI asks by default and has a model-assisted
  mode a person turns on. Codex has automatic review as a setting; its page says the default sandbox keeps `.git`
  read-only and the network off, which could not be tested here. Gemini CLI asked by default, and its page says the
  product has been replaced. Where no classifier is on, what replaces the wrapper's allow rule is a prefix rule on `git
  commit` and `git push`, which also admits `--no-verify` and `--force`.
- **Size and records.** By literal mention of the two commands, their three class tags and `releaseRouting`, the
  wrappers are in 20 shipped Markdown files, 31 source files and 46 test files, and delivery's review-fix code calls the
  handlers directly (`runReleaseCommit`, `runReleasePush`), which `review-orchestration-right-sizing` leaves as they
  are. Streamlining the wrappers reverses ADR-017's decision, so that record is superseded, and ADR-018 with it, its
  trigger-set values carried forward into the record that replaces both (`draft-autonomy-levels.md`, § Interlock
  composition).

## The earlier sections, placed

This unit is kept under a rewritten purpose (`cohort-approval-flow-refinement.md`). The sections from § Problem /
Motivation on predate it and describe routing this unit no longer refines. This table places each of them, so that
nothing the unit held is dropped unsaid; the inbound entries it held then are placed in `draft-autonomy-levels.md`, §
Inbound Dispositions. In the table the old draft means this draft as it stood before the rewrite: its header and those
sections. An independent reader compared the table with it twice. The first read found ten items unplaced and eight rows
incomplete or wrong, and led to a scope call. The second, after it, found six items unplaced and seven rows incomplete,
nearly all a statement about today's code, or about what a cut loses, put too widely or too narrowly. The rows below
carry both sets of corrections.

| Section                                                               | Outcome                                         | Where it is now, or what is lost                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose, state and origin                                             | rewritten; the single home is not kept          | The purpose is the one approved for the streamlining, with the check of approval before a commit. The origin's aim, one place that answers where interlock work stands, is not kept: the commit boundary is § The release wrappers, streamlined, with `draft-autonomy-levels.md`, § The commit boundary, and this unit's inbound entries `35dda44c` and `9473b395`; the level and where it shows are `draft-autonomy-levels.md`'s, and the settings' values are `customization-arch-realign`'s. This table is the map                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Problem / Motivation                                                  | reworked here; in part folded into the model    | One approval for a unit of work, covering the work and its commit, is `draft-autonomy-levels.md`, § What a stop hands the Owner (the ask names the work, the commit action and where the run goes next); how much work a unit is, is the level. Routing by the opt-in and the interlock mode goes with the opt-in and the tags. Its two shipped commits are in Shipped Landscape, and its three remaining items are the rows on wrapper routing, the tag sweep and the provenance gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Shipped Landscape                                                     | reworked here                                   | A history of the wrappers. This unit's planning rewrites it, and its build rewrites `strategy-interlock-release-wrappers.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Extend wrapper routing to off-workflow incidental commits             | reworked here; one part a cut                   | With one always-on command the question becomes which commits use it: a workflow's, an off-workflow incidental one, a person's own fixup. This unit settles it, and its inbound entry `b9b19a51` asks it whole. This unit's rewrite of `strategy-interlock-release-wrappers.md` carries the cross-reference to the invariant and the statement of what a harness's bypass mode changes, and the task loop's incidental-commit text, with its worked example, is rewritten with it. The old draft meant to keep the wrappers' audit and to keep the tags as documentation; neither is kept, and both are cuts in § The release wrappers, streamlined, with what each loses. `releaseRouting` is cut, so folding its three keys into two, or adding a fourth, is moot, and so is a migration path while the streamlining lands before the first public release: no reader is kept for it, since unpublished contracts change in place until then, and after that release its removal follows the compatibility rule in force (§ The release wrappers, streamlined). That the wrapper leaves the person's approval in force has shipped as rule text (`DEV-RULES.ARC` § Review-Increment Invariant). The old draft's order, the approval check with or before wider use of the wrapper, is met: this unit builds the check with the always-on command. The audit that prompted the section, of one commit made with plain `git` where the rules allowed it, is history, and the migration it led to is replaced by the one command                                                                                                                                                                                                                                                       |
| Approval-provenance gap on direct `arc-commit` invocations            | stays here; folded into the model under a grant | The check stays with this unit and is in its purpose: where a commit waits on a person's approval, the commit command refuses it until the call carries their answer (inbound entry `9473b395`; § The release wrappers, streamlined). It is built with the always-on command and reaches the commits made through it; which commits must use the command is inbound entry `b9b19a51`, and one made with plain `git` is outside the check. Nothing checks it today, since `checkInterlock` reads configuration only. The autonomy-levels model says where a commit waits and what records the answer, and under a grant the command refuses when the grant is missing, stale or suspended and each act records the grant it ran under (`draft-autonomy-levels.md`, § The grant). Which evidence counts: the acceptance of the stop for a task's or an Errand's commit, and the answer to its own ask for an off-workflow commit (`DEV-RULES.ARC` § Commit Discipline, implied-approval scope), while a ceremony's commit follows from the decision that started it. Of the three text fixes the old draft asked for, the always-loaded brief and rules now say that an approval gate precedes a commit, wrapped or raw, with one bounded exception at integration (`AGENT-BRIEF.ARC`, `DEV-RULES.ARC` § Review-Increment Invariant). The task loop's line that the commit waits for the person's answer, and the commit skill's naming of the slip, go to an Errand (project inbox `5f092303`); staging is not part of the slip, since it commits nothing and is undone in one command. The third, a guardrail in the harness instruction files, is not added: its sentence, that the wrapper does not bypass the person's approval gate, has shipped in the rules every session loads |
| Class-tag fire-site admonition sweep                                  | moot, a cut                                     | The tags go, so no fire site is left to mark. What the admonition told the agent at a fire site, which approval releases this commit or push and what to do there, comes from the command once the streamlining lands: it answers continue or stop before the commit and refuses one that still waits on the person (§ The release wrappers, streamlined). Until then the workflows not yet swept keep the unmarked form, as now, and no interim sweep is made                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Pre-report checklist prefix verification                              | folded into the model; the interim to an Errand | `draft-autonomy-levels.md`, § What a stop hands the Owner: the CLI composes the ask to fit the recommendation, so no prefix is chosen by hand, and part 2 builds that for the task loop (`draft-autonomy-levels.md`, § Staging). Until then the prefix is chosen by hand, and the checklist item the old draft asked for is in the Errand (project inbox `5f092303`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Commit-interlock inclusive semantic; push and commit naming asymmetry | shipped; one line to an Errand                  | ADR-018 answers both halves: the three interlocks share one ladder of trigger sets, each value widening the one before it, so `on-workflow` extends `on-task-approval` and the push values, `manual`, `on-sync` and `on-workflow`, follow the same pattern (`PushInterlock`). `strategy-session-operations.md` says so where it lists the values. Its § Commit-Interlock Release, the subsection the agent had read, still opens with `on-task-approval` alone; a defining opener there and the cross-reference from `DEV-RULES.ARC` are in the Errand (project inbox `5f092303`). The one-line comparison with the push setting that the old draft also asked for is moot, since there is no asymmetry left to name. How many values the settings need, and what they are called, stay `customization-arch-realign`'s (its open question (e))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Orientation surface for non-`manual` interlock modes                  | not built                                       | It would add a line at session start naming the active commit and push settings when they are not `manual`, the most visible reminder at the moment an ask is composed. The old draft held it as a maybe, to decide once the settings' place in the session-init result had settled in use. The agent receives both settings there already (`commit.interlock` and `push.interlock`), which was the old draft's starting point, and `DEV-RULES.ARC` § Commit Discipline tells it to pick the prompt's prefix from them. Lost: that reminder, for the agent and for a person. The slip it guarded against, a prefix chosen by hand, is covered by the checklist item in the Errand (project inbox `5f092303`) until part 2, when the CLI composes the ask. At orientation the autonomy-levels model shows the level (`draft-autonomy-levels.md`, § Layers and visibility), which is a different signal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Cross-Plan Coordination                                               | placed; one pointer to repoint                  | How many values the settings need, and their names, stay with `customization-arch-realign`, and the agreement between the two units holds as that draft records it: whichever lands first, the other takes up the result. First-class approval provenance is the grant, for what a person decides in advance (`draft-autonomy-levels.md`, § The grant), and the stop's acceptance the commit command records, for an approval with no grant. The deduplication principle is `instruction-optimization`'s own; its bearing here, the operating rule in the always-loaded files and the rationale in the strategy, applies to this unit's rewrite as to any change that places guidance (`strategy-session-operations`). `documentation-surface-routing`'s draft still leaves the task-interlock bypass concern, and a joint decision on a guardrail in the harness instruction files, with this unit. The concern stays with it, as the check above; no guardrail is added to the harness files, so the joint decision falls away; and the pointer is repointed with the others (`cohort-approval-flow-refinement.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Sequencing, Status and Provenance                                     | reworked here                                   | Replaced by `cohort-approval-flow-refinement.md`'s order and by this unit's planning. The agreement with `customization-arch-realign` on order is in the row above. The old draft's account of where its items came from stays in this draft until its planning rewrites it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## Repaired in review, not read again

`autonomy-levels`' draft review repaired these passages after its last independent read of them, so this unit's
readiness review is the first to read the repairs.

- **Lifting the amend refusal** (major). The text held that the remapping the refusal waits for exists. It does not. The
  bullet on amends now states the two conditions, and admitting an amend is this unit's to build (inbound entry
  `8d5686fc`).
- **A pushed head a clone does not track** (major). The reassurance that a later push would refuse the branch was false
  and is deleted. Whether an amend reads the remote is the fifth gap in inbound entry `3674f3ef`.
- **`releaseRouting`'s removal after the first public release** (major). The table's row now carries the condition the
  design states.
- **The amend cases attribution misses** (minor). They are named as examples and no longer counted.

## Problem / Motivation

The core simplification ARC is reaching for: **one approval per unit of work; routing follows
`releaseOptedIn` plus interlock mode.** Two recent commits moved meaningful pieces of this in:

- `4d98a1ce` (2026-05-15) codified the _approval/prompt-shape_ half — DEV-RULES.ARC §
  Implied-approval scope rule, `process-task-loop` § Incidental Commit Discipline, class-tag
  admonition pattern in `strategy-workflow-authoring.md`. Applied across 5 Phase 3 boundary
  workflows.
- `b2d8162d` (2026-05-16) closed the _prompt-composition visibility_ gap — `commit.interlock` /
  `push.interlock` surfaced in the session-init envelope's `config.settings`; DEV-RULES.ARC
  § Implied-approval scope gains the prompt-prefix mapping inline.

What remains is mostly _routing-half_ work:

- **Wrapper invocation is documented as "trigger-bounded"** — off-workflow incidentals route to
  raw `git` regardless of opt-in. Under the implied-approval-scope rule, that constraint no
  longer earns its weight: approval provenance IS the trigger. The wrapper's interlock-state
  validation still fires (refuses if no fresh approval); the trust shift becomes "wrapper
  carries any valid approval-provenance to git" rather than "wrapper only at codified fire
  sites."
- **Class-tag admonition coverage is partial** — the convention adopted in 5 Phase 3 boundary
  workflows; remaining class-tag-using workflows (session-handoff, prepare-commits, the
  arc-commit skill, others) carry the legacy unmarked shape, leaving inconsistent visual cues
  for wrapper-routed fire sites.
- **Approval-provenance is reconstructed** at every commit site rather than carried as session
  state. Composes with this plan and with `plan-commit-increments.md`'s deferred-review framing.

## Shipped Landscape

- **`strategy-interlock-release-wrappers.md`** — canonical strategy for the wrapper layer and
  interlock model (architecture: gate-vs-fire ontology, opt-in trust shift, audit umbrella).
  This plan's work flows into edits to that strategy doc plus DEV-RULES.ARC § Commit Discipline.
- **`4d98a1ce` (2026-05-15) "codify implied-approval scope + class-tag admonition"** — see
  Problem / Motivation above for what landed.
- **`b2d8162d` (2026-05-16) "surface interlock modes at prompt-composition decision point"** —
  envelope payload + DEV-RULES rule mapping; closes today's interlock-prompt-shape miss.
- **Earlier interlock/wrapper history:** Release Wrappers Foundation (shipped, archived; see
  `prd-release-wrappers-foundation.md` + `tasks-release-wrappers-foundation.md`) plus the
  Release Wrappers Ergonomics PRD (archived; `prd-release-wrappers-ergonomics.md`).

## In-Flight / Planned

### Extend wrapper routing to off-workflow incidental commits under release-mode interlocks

- _Premise:_ Once an incidental commit has approval provenance (per implied-approval-scope), the
  wrapper's binding to "codified trigger points" is satisfied by the structured-prompt approval —
  the approval gate IS the trigger point. The wrapper's interlock-state validation still fires
  (refuses if no fresh approval provenance), preserving the audit/trust properties without the
  workflow-vs-incidental routing axis.

- _Proposed changes:_
    - **DEV-RULES.ARC § Release-wrapper invocation:** retire the "Off-workflow commits ... use
      raw `git`" clause. Replace with: under `releaseOptedIn: true` + non-`manual`
      `commitInterlock`, all commits with structured approval provenance route through wrapper
      (workflow-emitted and incidental alike); under `manual` or `!releaseOptedIn`, raw `git`.
      Class tags retain their documentary role; routing consolidates around opt-in + interlock
      mode.
    - **`strategy-interlock-release-wrappers.md` § Scope:** rewrite the "Triggered Commits Only"
      subsection around approval-provenance rather than fire-site-binding. The trust shift
      becomes "wrapper carries approval provenance to git" — provenance can originate from task
      interlock, workflow interlock, or structured implicit-approval prompt. Harness bypass
      mode framing carries forward but for a different boundary (commits without ARC
      approval-provenance at all — e.g., direct shell-driven fixups outside an agent session).
      Fold a § Review-Increment Invariant cross-ref into § Overview and/or § Trust Model during
      this rewrite — the Layer 1 codification (DEV-RULES.ARC § Review-Increment Invariant)
      landed inline 2026-05-16 and this strategy is the operating-mechanics home that should
      explicitly cite it. Cite, don't re-derive — the rewrite leans on Layer 1 as foundation;
      § Trust Model describes the wrapper mechanics that operate against it. One additional
      sharpening: state explicitly that bypass mode changes the wrapper's _conditional value
      layer_ (harness-prompt bypass is N/A) but does **not** change the Layer 1 invariant
      (user approval gate still required). Today's text leaves this implicit and the agent is
      demonstrably susceptible to confusing the two.
    - **`process-task-loop` § Incidental Commit Discipline:** flip "routing follows existing
      rules" to a concrete statement aligned with the new DEV-RULES rule. Add a worked example.
    - **`releaseRouting` envelope payload:** today carries `taskCommit` / `workflowCommit` /
      `workflowPush` as three separate routes. Layer 1 framing favors folding to single
      `commit` / `push` routing keys parameterized by (opt-in × interlock-mode) — one decision,
      not three — with the class-tag axis preserved as documentary only. The alternative
      (`incidentalCommit` key alongside the existing three) keeps the workflow-vs-incidental
      axis in the data shape after the rule retires it; that's a backward-compat tax not
      worth carrying under the new framing. Migration concern at PRD time: any current
      consumers reading the three keys need a stated migration path.

- _Sequencing with approval-provenance guard:_ Under Layer 1 (DEV-RULES.ARC § Review-Increment
  Invariant) the wrapper cannot bypass the user approval gate, so the wrapper (or `arc-commit`)
  must verify fresh provenance — not assume it. The Approval-provenance Watch item below (now
  act-pending-design) is therefore a hard dependency of this migration, not a follow-up. Co-land
  the guard in the same WU, or land the guard first. Migration-first sequencing leaves a window
  where the routing change makes the observed failure mode (agent-invoked wrapper without prior
  structured approval) easier to hit, not harder — see that item's _Composition_ note for the
  full reasoning.

- _Scope:_ Quick-tier minimum — touches DEV-RULES.ARC (constitutional), a flagship strategy doc,
  a load-bearing workflow, and likely the session-init envelope CLI code. Scope grows to absorb
  the approval-provenance guard per _Sequencing_ above. ADR-light treatment warranted since this
  reverses the explicit "trigger-bounded" framing in `strategy-interlock-release-wrappers.md`.

- _Captured during:_ 2026-05-16 commit-routing audit (`93b50a4a`'s raw-`git` use matched current
  docs but not user intent — the gap this migration explicitly closes). User confirmed the
  routing migration as the originally-intended companion to yesterday's implied-approval-scope
  codification.

## Watch / Provisional

### Approval-provenance gap on direct `arc-commit` invocations

- _Observation_ (2026-05-11 wrapper-vs-raw audit): release wrappers are execution mechanics, not
  approval mechanics. They should only remove redundant commit/push prompts after the user has
  already approved the relevant work through a task, workflow, or explicit self-review interlock.
  A possible risk remains: an agent may invoke `arc-commit` directly after completing
  substantive changes that the user has not yet reviewed, and release routing could then turn
  that into a wrapper commit without the intended work-approval provenance.

- _Watch-and-wait posture (superseded):_ Originally captured for visibility only — first watch
  whether the gap actually manifests. If observed, consider adding an approval-provenance clause
  to `arc-commit` / commit discipline so the skill verifies one of: task approval,
  workflow-interlock approval, explicit commit approval, or a routine ceremony surface before
  invoking release-routed commits.

- _Trigger fired (2026-05-16):_ Observed in WOR session — agent invoked `arc release commit` for
  off-task incidental work after user correction on wrapper usage, without prior structured
  approval gate. Meets the documented escalation criterion. Posture flips watch → act-pending-design.
  Layer 1 codification landed inline same-session (DEV-RULES.ARC § Review-Increment Invariant +
  AGENT-BRIEF.ARC vocabulary + process-task-loop cross-ref retarget) raises the constitutional
  floor; the mechanism work here implements against it. Under Layer 1, the guard becomes a hard
  dependency of the wrapper-routing migration above rather than a follow-up — see _Composition_
  below.

- _Recurrence (2026-05-20):_ Third occurrence in WOR execution session — agent fired
  `arc release commit` for Tasks 6.7.i, 6.7.j, 6.7.q, 6.7.l after task completion BEFORE the
  structured task-interlock approval gate released (only 6.7.h followed protocol). Agent's own
  post-incident diagnostic named three contributing confusions: (1) conflating "wrapper bypasses
  harness per-invocation prompt" with "wrapper bypasses user-approval gate"; (2) treating commit
  as part of task execution rather than as gated interlock release; (3) self-invoking
  deferred-review-like behavior on a single-transition approval. Diagnostic-recommended doc-side
  fixes: `process-task-loop.md` step 4 bright-line ("commit fires AFTER affirmative response, not
  before; staging or invoking arc-commit before user response is a protocol violation even under
  on-task-approval / on-workflow"); `arc-commit/SKILL.md` antipattern naming ("firing commit as
  part of post-task verification sequence"); CLAUDE.md / AGENTS.md wrapper-vs-approval guardrail
  ("`arc release commit` bypasses the harness per-invocation prompt — it does NOT bypass the
  user's task-interlock approval gate. Invoke only after structured-prompt user approval").
  Third datapoint hardens act-pending-design posture and confirms doc-side intervention is
  warranted alongside any mechanism guard. Doc-side surface coordination with
  `plan-documentation-surface-routing.md` per § Cross-Plan Coordination.

- _Composition (Layer 1 update):_ The wrapper-routing migration raises the stakes on this item —
  off-task incidentals now route through wrapper, expanding the surface where agent-invoked
  `arc-commit` without prior approval could fire. Layer 1 makes this a hard dependency, not a
  follow-up: the wrapper cannot bypass the user approval gate, so the wrapper (or `arc-commit`)
  must actively verify provenance — not assume it. Sequencing: co-land the guard in the routing
  migration's WU, or land the guard first. Migration-first leaves a regression window where the
  routing change makes the observed failure mode easier to hit, not harder.

- _Scope if promoted:_ Small-to-medium documentation/skill hardening. Likely touches
  `.codex/skills/arc-commit/SKILL.md`, shipped `system/.internal/skills/arc-commit/SKILL.md`, and possibly
  DEV-RULES.ARC / `strategy-interlock-release-wrappers.md` depending on where the invariant
  belongs.

### Class-tag fire-site admonition sweep across remaining workflows

- _Observation_ (2026-05-13 WOR planning iteration handoff): agent invoked raw `git commit` for
  a `chore(status): handoff` commit instead of `arc release commit`. `session-handoff.md` Step 3's
  class-tagged fire site (`workflowCommit` + message body in `text` codeblock) should have routed
  to wrapper given `releaseRouting.value.workflowCommit: "wrapper"`. The convention IS specified
  correctly in DEV-RULES.ARC; what tripped the agent was that the in-workflow cue was implicit.
  Four mitigation options considered; option (4) admonition variant adopted.

- _Status_ (2026-05-15): option (4) admonition variant adopted in 5 Phase 3 boundary workflows
  (`init-work-unit.md`, `activate-work-unit.md`, `integrate-work-unit.md`, `archive-work-unit.md`, `1_create-prd.md`)
  alongside the implied-approval-scope rule. Options (1) inline cue, (2) frontmatter declaration, and (3) DEV-RULES
  procedural emphasis all superseded — option (4) solves the underlying agent-attention concern at the fire site itself.

- _Remaining sweep:_ Apply option (4) admonition across other class-tag-using workflows —
  `session-handoff.md`, `prepare-commits.md`, the `arc-commit` skill, and any others identified
  during the sweep. Mechanical edit; ~1-3 lines per fire site.

- _Sequencing:_ Defer until post-WOR — WOR is currently mid-restructure of several adjacent
  workflows (Phase 3 + 3.11). Folding in mid-WOR would tangle with the restructure scope.
  Post-WOR (and post-arc-plan-conductor + worktree-trio if they touch the same workflows) is the
  right sequencing.

### Pre-report checklist prefix verification

- _Observation_ (2026-05-09 + 2026-05-14): agent twice emitted `Proceed to <next>?` instead of
  `Commit and proceed to <next>?` after task completion under releasing interlock settings
  (`on-task-approval` once, `on-workflow` once). `process-task-loop` § Completion protocol
  documents the prefix mapping one section above the Pre-Report Checklist, but the checklist
  itself (4 items) doesn't name prefix selection — the verification step where the prompt
  is actually constructed.

- _Recurrence flipped posture_ from watch to act-on: two-occurrence pattern spans both
  releasing settings; drift is not config-specific. Same root mechanism as the class-tag
  fire-site cue concern above — procedural-rule elision at the moment of action.

- _Proposed fix:_ Add a fifth item to the Pre-Report Checklist in `3_process-task-loop.md`
  § Completion protocol naming prefix selection against the resolved interlock mode (now
  surfaced in `commit.interlock` from today's `b2d8162d`). Package source primary; `.arc/`
  mirror byte-identical. Atomic-tier edit (~3 lines in each copy). Session-init's
  structured-prompt shape stays untouched per ADR-016.

- _Composition:_ A3 (orientation surface) and this checklist item both increase prefix-selection
  salience — different points in the construction flow (init-time orientation surface vs
  completion-time checklist gate). Could land together or separately.

### Commit-interlock inclusive semantic under-documented; push/commit naming asymmetry as possible design smell

- _Observation_ (2026-05-18 WOR Task 5.5 commit cascade): agent verified on-workflow's release
  behavior in `strategy-session-operations.md` § Commit-Interlock Release before invoking commits.
  The section explicitly names on-task-approval's release event but is silent on on-workflow's.
  Agent inferred on-workflow as exclusive (fires only at workflow ceremonies) by analogy to
  push-interlock's `on-handoff` ("fires push at handoff only — never per commit"). Used raw `git`
  for 4 task-execution commits (`45bad377` / `cb582bcc` / `d5176bd7` / `78905584`) where design
  intent was wrapped routing — audit-log entries the wrapper would have produced are missing.

- _Documentation-half:_ The inclusive intent IS documented — but only in `process-task-loop.md`
  step 4 as the parenthetical "(or on-workflow, which subsumes it)". The strategy doc that should
  be authoritative on interlock release semantics is silent; the deferred-review × commit-interlock
  release section treats both modes equivalently in safe-accumulate scope (a weak hint); prefix
  mapping in DEV-RULES.ARC uses "Commit and proceed" for both modes (another hint). None of these
  is a definitional statement. An agent verifying behavior from the strategy lands on silence and
  falls back to cross-type analogy.

- _Design-smell half (user-raised 2026-05-18):_ push-interlock's named modes are **exclusive**
  ("on-handoff fires push at handoff only — never per commit"); commit-interlock's named modes
  are **inclusive** (each higher setting subsumes the previous). Same `on-X` naming pattern,
  opposite semantic. Surface symmetry invites wrong inferences via cross-type analogy — the exact
  failure mode this entry documents. The model may want reconsideration for intuitive consistency:
  pick one direction uniformly across both interlock types (inclusive ladder where each setting
  subsumes the previous, vs. exclusive named-event where the setting names the specific event
  class that fires the release).

- _Composition:_ With **wrapper-routing migration** above: the migration produces more
  wrapper-invocation sites, raising the cost of leaving the inclusive-semantic ambiguous. With
  **Pre-report checklist prefix verification** above: prefix selection is the prompt-side surface
  of the same release-mode-resolution decision an agent has to make at every task completion —
  both touch the same agent-attention concern at the release-decision point.

- _Resolution paths if promoted:_
    - **Doc-only minimum:** restate the inclusive semantic in `strategy-session-operations.md`
      § Commit-Interlock Release as a definitional opener; cross-reference from DEV-RULES.ARC
      § Commit Discipline; disambiguate from push-interlock's exclusive model with a one-liner
      naming the asymmetry explicitly.
    - **Model-level:** reconcile the asymmetry — pick inclusive or exclusive uniformly across
      both interlock types. Touches enum design, prompt mappings, strategy text, DEV-RULES,
      possibly probe envelope shape. Composes with `plan-customization-arch-realign.md` § Open
      Questions (e) on interlock enum granularity. ADR warranted.

- _Scope if promoted:_ Doc-only fix is atomic-tier (~3-5 line edits, single strategy doc plus a
  cross-ref). Model-level fix is quick-tier minimum (multi-surface, ADR-light).

### Orientation surface for non-`manual` interlock modes (A3 from interlock-visibility atomic)

- _Premise:_ Today's `b2d8162d` puts `commit.interlock` / `push.interlock` in the envelope and
  inlines the prefix mapping in DEV-RULES.ARC. A3 (the deferred third change in the original
  atomic) would additionally surface the active modes at orientation when not `manual` —
  analogous to worktree non-clean-state surfacing in session-init Step 6.

- _Trade-off:_ Highest-salience signal at prompt-composition time, but adds steady-state
  orientation overhead in every session where wrappers are active. Decide after A1+A2 settle in
  use — if the inline mapping plus envelope visibility prove sufficient, A3 is over-engineering.

- _Scope:_ Small workflow-doc change in session-init.md Step 6 (canonical + package-source
  mirror). No CLI code change required — value is already in the envelope payload.

## Cross-Plan Coordination

Three sibling plan docs carry observations that compose with this plan's scope but belong in
their respective domains:

- **`plan-customization-arch-realign.md` § Open Questions (e)** — interlock enum granularity
  (`manual` / `on-task-approval` / `on-workflow` simplification). The enum design lives in
  the customization architecture's territory (affects all of ARC's interlock-shaped configs); this
  plan consumes whichever decision lands. Cross-reference both ways.
- **`plan-commit-increments.md` § Unknowns** — first-class approval-provenance state. Genuinely
  cross-cutting: composes with deferred-review's scope-declaration framing AND with this plan's
  wrapper-routing migration. Living in commit-increments because the deferred-review framing is
  the concrete demonstration; this plan's watch-item above re-surfaces the approval-provenance
  question from the wrapper angle.
- **`plan-instruction-optimization.md` § Pillar 1 Cross-file de-duplication** — tier-aware
  deduplication principle. Not an interlock concern per se, but surfaced during this plan's
  rule-spread audit. The principle governs how interlock work gets documented (operational
  decision tree at tier-0/1; rationale at tier-2).
- **`plan-documentation-surface-routing.md`** — new sibling in `instruction-discipline`. Shares edit surfaces with this
  plan: DEV-RULES.ARC § Commit Discipline, `process-task-loop.md`, `arc-commit/SKILL.md`, CLAUDE.md / AGENTS.md. The
  doc-side fixes for the approval-provenance gap recurrence (process-task-loop bright-line, arc-commit antipattern
  naming, CLAUDE.md guardrail) coordinate with that WU's salience-callout lobe. CLAUDE.md / AGENTS.md guardrail
  composition (single combined vs two separate) resolved jointly at PRD time.

## Sequencing

No firm upstream blockers. Soft preferences:

- **Wait until post-WOR** for the class-tag admonition sweep (avoid tangling with WOR's
  remaining workflow restructures).
- **Wrapper-routing migration can ship any time post-WOR** — independent of the visibility fix
  already shipped; doesn't depend on the enum-granularity decision in `plan-customization-arch-realign.md` (the
  migration works under any of the candidate enum shapes). If the customization arch-realign decision lands first, the
  migration absorbs the resulting enum; if this plan lands first, the customization plan's text adjusts to the retired
  routing axis.
- **A3 (orientation surface)** — decide after the visibility fix settles in use; could ride
  the wrapper-routing migration or stay deferred indefinitely.

## Status / Next Action

**Status:** Draft. Pre-PRD exploration; no PRD yet.

**Next action:** When picked up, start with the wrapper-routing migration (the In-Flight item).
ADR-light decision record probably wanted since it reverses documented "trigger-bounded" framing.
After that, decide whether A3 and the class-tag-admonition sweep ride this same WU or get
separate atomic handling.

## Provenance

Originally captured 2026-05-16 mid-WOR. Two atomic entries (WU-scoped: B routing migration;
project-shared: approval-provenance watch; project-shared: class-tag fire-site cue sweep) plus
A3 from today's interlock-visibility atomic consolidated here as the authoritative home. The
three sibling plans (customization-architecture, commit-increments, instruction-optimization)
retain their cross-cutting items with bidirectional cross-references.
