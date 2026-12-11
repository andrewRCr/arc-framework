# Draft: partial-errand-review

- **Origin:** [internal] — split from `review-orchestration-right-sizing` at its `create-spec` (the Owner, 2026-12-11,
  11:23 am CT, "yes, agreed", after project-manager.ARC's read). The fix check after that spec's third review pass found
  a critical in the partial Errand's landing, the fourth look in a row to find one there, and its root is a capability
  no local gate has.
- **Purpose:** Review a partial-protection Errand's commit before it lands on the base branch, so what lands, and what
  its checks ran on, is what was read; declared checks run on a named commit's tree, read with that commit's own
  declaration, and the merge gate adopts them.
- **State:** Draft — seeded (2026-12-11). Not yet shaped: the sections below are the seed and the inputs to shape from.
- **Created:** 2026-12-11

## Problem / Motivation

Under `branch.protection: partial`, the shipped default, `arc errand open` occupies the primary checkout on the base
branch with no branch and no stored record, and `run-errand` § Ship — partial protection pushes and closes with no
review step. `resolveLocalReviewVehicle` refuses there ("No single work unit or Errand is active at this checkout to
review for"), because `readStoredLiveContext` finds an Errand only through a stored record with a branch (`c968060e`).
The cohort's review posture puts fresh-context code review on by default, and this gap is not intended (the Owner,
2026-12-08, 12:37 pm CT). The prerelease keeps `partial` as its default (the Owner, 2026-12-11, 11:23 am CT), so from
the prerelease until this unit lands, a new install's Errands reach base unreviewed, as `arc init` states.

Reviewing the commit is not enough by itself: what lands must also be what the push gate's checks ran on, and no local
gate checks a commit today. `executeNativeSelectedCheck` runs a native check in the live checkout (its working directory
is the checkout's check root) and reads the check declaration from the checkout. The result's `tree` names the content
the run selected, not what the check read. The snapshot `checkedContent` takes is seeded from the index, so an edit an
index flag hides (`assume-unchanged`) is not seen, and a `divergent` input is reported but does not stop the run. A
probe at `5e2698accd` showed a push check passing on working files while the pinned commit failed, and a working
declaration deleted from the checkout giving "none declared" and exit 0. The installed pre-push hook is the only other
route, and `hooks.pre_push: disabled` skips it in the hook script; `classifyPushRef` selects a push line only for the
checked-out branch, so a detached checkout selects nothing.

The same root leaves `review-orchestration-right-sizing`'s merge gate with a stated limit (its D1.2): an edit made while
the gate runs, or hidden by an index flag, is not seen, and where a project requires no pull-request checks the failure
is found after the merge. Declared checks run on a named commit's tree close both: this unit's landing and that gate.

## Design

### Inputs from `review-orchestration-right-sizing`

The text below is that spec's D1.16 as it stood at its third review pass and the fix check after it, with that spec's
decision numbers as they were then. It is the starting point to shape from, not a settled design: the fix check found
its second term wrong at the root above, and that the push URL it compares can change between the check and Git's push.
Each look's findings on it are in `notes-review-orchestration-right-sizing.md`.

#### A partial Errand is reviewed before its push

A partial Errand's fresh read runs locally on the unpushed commit, and the push to base is the landing. Routing sets the
obligation as for any Errand. No branch and no pull request are added.

Three terms bind the read to what lands:

- **The read's range starts at the head's merge base with the remote base's tip**, as `pinRemoteBaseHead` fetches it. It
  never starts at that tip itself, which can hold commits the Errand lacks and would show them as deletions. It never
  starts at the local base branch, which is the branch being worked on. The author check reads the same range, since
  `code-review-author` diffs from the parent branch, which here is the branch being worked on.
- **The landing pushes exactly the commit the read covered or the comparison carried, to the observed base branch, after
  running the push gate on it.** `arc release push` sends whatever the branch holds today, to wherever the remote's
  configured push destination sends it, and the push gate's checks run only from the pre-push hook, which
  `hooks.pre_push: disabled` turns off and which skips a push of a bare commit ID (`classifyPushRef` selects only the
  checked-out branch or `HEAD`). The landing command checks the branch's head against that commit, runs the push gate's
  checks on it itself in the pre-push event's form (`arc check pre-push`), and pushes that commit by its ID to the
  remote base branch's full name. It hands the checks one push line: the checked-out base branch as the local ref, the
  pinned commit, the remote base branch's full name and the remote tip it observed. That form selects what changed from
  the observed tip to the commit and checks the commit's tree; a named gate checks the checkout's files against its own
  `HEAD` and can select nothing for the commit (`checkedContent`, `classifyPushRef`). `hooks.pre_push: disabled` turns
  off only the installed hook, so the command's own run is unaffected. A partial Errand works on the base branch in the
  primary checkout, and the landing refuses a detached checkout or one on another branch. It also refuses where the
  remote's push URLs, with Git's rewrites applied (`git remote get-url --push --all`), are anything but the one URL it
  fetched from (`git remote get-url`), so the commit lands in the repository whose base was compared. A commit made
  during the push, a disabled hook and a push destination set elsewhere then change neither what lands, nor where, nor
  whether the checks ran. Where no read is owed, because code review is off or routing owes none, the landing pins the
  head it finds and does the same. A head that moved after the read re-enters D1.3. The close path keeps the term: where
  the local head and the remote base differ, the remedy returns to the read and this landing, and no other continuation
  pushes the branch.
- **Every ARC push of that branch is the landing.** While the Errand's marker is live, `arc release push` refuses the
  branch, and `arc sync` skips the base-branch push and names the landing command; under `arc.pushInterlock: on-sync`,
  sync runs the landing command itself, with its checks. Today `arc sync` pushes an attached branch that is ahead unless
  the push interlock is `manual` (`decideWorktree`), which would send an unread commit.

**What approves the landing.** No stop is added: the push keeps the project's push interlock. Where the interlock
releases at the change gate (`arc.pushInterlock: on-workflow`), a clean read lands under the gate already given. Where
it is `on-sync`, the landing is the push that `arc sync` releases. Where it is `manual`, the shipped default, the push
is the Owner's explicit word, as now. On a read with findings, that look's ask also covers landing the fixed head once
its fixes' reads conclude clean, under the same interlock.

**Where the push is refused because base moved** to a commit that is not an ancestor of the pushed one, the session
rebases the unpushed commit and D1.3 decides: where the rebased commit would land what the reviewed one would, it
pushes, and a difference gets a read and an ask. The cost is a rebase and a comparison, and with a difference a read,
the gates and an ask; how often base advances between a partial Errand's read and its push is not measured.

**Its records.** A partial Errand has no stored work-item record, and the store's review ports need one
(`requireReviewWorkItem`), so its review records, the outcome, the decisions and the stop included, sit in the Git
common directory under its checkout marker's identity. Every checkout of the clone reads them there, the sweep included
(D1.19), and they are removed at close.

Today a partial Errand pushes and closes with no review step (`run-errand` § Ship — partial protection), and
`resolveLocalReviewVehicle` refuses there because it finds an Errand only through a stored record with a branch.

#### The push's window

**One window stays open, and is stated as a residual race.** Between the last observation and a partial Errand's push,
the push still fast-forwards where the remote tip has moved to an ancestor of the pushed commit, and where the base
branch was deleted in those seconds, the push creates it again at the pushed commit. What the project goes without: a
base push or a deletion in those seconds is not compared. How often it is hit is not measured; it needs a base push or a
deletion within seconds of the push. A pre-push check of the remote tip against the observed one would close it with no
force flag: the installed pre-push hook reads the advertised old object ID, and receive-pack refuses a change after
advertisement. It is not taken, since it adds a mechanism to the push path for a window of seconds (the Owner,
2026-12-09).

#### Turned down or not taken there

- **A stored work-item record for a partial Errand.** Turned down: it reverses the rule that a partial Errand has none,
  for a side effect. Its review's records are the checkout marker's.
- **Shipping `branch.protection: full` as the default.** Turned down as a route to reviewing every Errand: it is a
  decision about protection modes, and it would leave `partial` unreviewed.
- **An exact-head ask before every partial push.** Turned down: it adds a stop no partial Errand has today. The push
  interlock already decides who approves a push.
- **A pre-push check of the remote tip.** Not taken (the Owner, 2026-12-09): it would close a partial push's window with
  no force flag, through the installed pre-push hook and receive-pack's check of the advertised tip, but it adds a
  mechanism to the push path for a window of seconds. The window is stated as a residual race.

#### What that spec held for it

- **Refusals:** a partial Errand's branch pushed outside its landing, with the landing command as the remedy; its push
  refused because base moved, with a rebase and then the comparison; its landing from a detached checkout or another
  branch, with checking out the base branch; and a remote that pushes elsewhere than it fetches from, with pushing and
  fetching through one URL.
- **Acceptance rows:** base advances to an ancestor of the pushed commit just before a partial push, and it lands (a
  stated race); the base branch is deleted just before a partial push, and it is recreated (a stated race); base
  advances to a commit that is not an ancestor of the pushed commit, and the push is refused, then a rebase and the
  comparison.
- **A named test:** a partial Errand's landing with `hooks.pre_push: disabled` selects the push checks from the observed
  tip to the pinned commit and runs them on its tree while a checkout file differs, and only that commit lands, on the
  observed base branch; a remote that pushes elsewhere than it fetches from is refused. The fix check showed the first
  half cannot pass on today's `arc check`.
- **Success criteria:** a clean partial Errand lands with no ask beyond its project's push interlock: none under
  `on-workflow`, the push that `arc sync` releases under `on-sync`, and the push word under `manual`. A commit made on a
  partial Errand after its read lands, by any ARC push, `arc sync` included, only where the comparison carries it, a
  read covers it, or no read is owed for it; the push gate's checks run on the pinned commit's tree whatever
  `hooks.pre_push` says, and only that commit lands, on the observed base branch of the repository it was fetched from.
- **Proposed answers no reviewer checked:** on a partial Errand the read goes to the first local source that can run, a
  hosted source being passed over since the vehicle has no pull request, and an accepted stop only where none can; close
  removes the review records before it releases the checkout, and what a crash between the two leaves is stated as
  best-effort residue; a partial Errand reports a stop that carried in its landing result, with no approval added.

## Dependencies

- Depends On `review-orchestration-right-sizing`: the Errand's head-bound review records, the comparison that decides
  whether a review carries, the accepted stop and the launch.
- `local-review-default` states this gap in its draft and in `arc init`'s text.

---
