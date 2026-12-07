# Notes: Cutover Tracked-State Removal

## Contents

- **Planning:** [Task generation](#task-generation) · [Activation](#activation)
- **The census:** [Before task generation](#census-before-task-generation) ·
  [At the flip's landing](#census-at-the-flips-landing), re-run at [task 1.1](#task-11-at-96e0ee0276) and
  [task 5.6](#task-56-at-d94fab23ff)
- **Implementation:** [Removal rules](#removal-rules) · [Removal order](#removal-order) ·
  [Removal mechanics](#removal-mechanics) · [Removal decisions](#removal-decisions)
- **Cleanup and closeout:** [The window's leftovers](#the-windows-leftovers) · [After the merge](#after-the-merge) ·
  [At landing and release](#at-landing-and-release)
- **Amendments:** [A2](#amendment-a2) · [A3](#amendment-a3)

## Task generation

Each planning look before activation changed the spec; the entries below keep them in order. What lasted: the criteria
name the verified head with `main` merged in; a removed option takes its input-schema field with it; § 2.7's recovery
for a refused checkout runs in a new worktree and leaves the refused checkout untouched, its command lines settled by
task 2.1.b's tests; the hand migration moves personal files out first, commits the move and the install, and publishes
the base with `git push` and the store with `arc sync`; and § 2.9's census walks raw commit parents with replacement
objects ignored.

- The inbound items this unit held keep the numbers they had in `storage-cutover`'s buffer. Each is designed in the
  spec, moved with the internal collapse to `cutover-in-repo-removal`, or handed on by the spec's Non-Goals;
  `cohort-storage-cutover.md` names the shares of the items that span members (#1, #10, #26).
- The inbound entry "Remove `verify-integrity.sh`'s meta-shape check" was declined at the spec's review: the script's
  § 7 reads projected files a refused or unsent hand edit can still leave malformed, so it stays (the spec's
  § Non-Goals).
- Review stop rule for this unit's planning loops (Owner, 2026-11-10): stop when a pass's findings include no
  critical or major one that survives verification, and return to the Owner after three independent passes either
  way.
- Spec changes at task generation (Owner, 2026-11-17), made before activation:
    - The Success Criteria opened "On this change's merged head", but verification runs before the merge, so they
      now name the verified head with `main` merged in, and § 2.11's last census run says the same.
    - Criterion 1 read "finds no surface … that refuses on every input, acts on nothing, or passes vacuously". It
      now names what the flip made refusal-only, inert, or vacuous, matching § 1, so a surface that was idle before
      the flip, for reasons of its own, does not fail it.
    - Goal 1's carve-out reads "removes or rebuilds", and § Non-Goals keeps delivery's commands for its rebuild:
      § 2.1's rule otherwise takes much of the delivery group, since from the flip no path writes a plan.
    - The boundary stays whole with the census figures (D2), and § 2.3, § 2.5, § 2.7, and § 3 carry what the census
      found: the classifier still answers `planning` for an empty or deletion-only diff, the window's tooling imports
      the import and the remedy library, and the review mapping only the import reaches goes with it.
- Spec changes at the task list's grounding audit (2026-11-17), before activation:
    - A removed option takes its input-schema field with it (Owner, 2026-11-17). The draft rule kept the field for the
      dormant arm, but `repository-inventory.test.ts` requires every field of a command's input schema to map to a
      registered option, so it would have failed the unit tier at about fifteen fields. § 1 states the rule, and
      § Non-Goals' decompose bullet, § 2.1, and § 2.5 follow it; keeping the fields under an exemption in that test is
      the rejected alternative.
    - § 2.7: the mapping writes five review kinds, each re-seeded through its own writer, and the tracked-state refusal
      keeps its remedy without naming the option. § 2.8: the provenance field stays, as `cutover-window-tooling`'s spec
      § 13 assigns it to `cutover-in-repo-removal`.
    - § 2.9 and § 2.11: before the flip the integration checkpoint wrote under `<identity>/<work-unit>/.internal/`, and
      once the pattern narrows such a folder left on disk is projected and holds up retirement, so the census checks
      each checkout for one.
    - § 2.1 keeps the ID check `arc agenda --errand` relies on, § 2.3 drops `isIntegrationTargetPath`'s exclusion,
      and § 2.5 takes the staged render with its options and leaves the derived-readiness diagnostic without a remedy.
- Spec changes at the task list's independent review (2026-11-17), before activation: Goal 5 and criterion 2 name the
  provenance field § 2.8 keeps beside the sealing guard's reach, and criterion 7 names the E2E tier, which every E2E
  test runs on the in-repo arm and CI runs at the merge gate. § Non-Goals and § 2.7 also take the notes writers the
  import's and the window tooling's test suites seed notes with (`runUserSave` and `runUserLoad`) when
  `cutover-notes-removal` lands first: under its rule that a test whose subject survives counts as a caller, it keeps
  them for those suites, which leave here. § 2.8's seal on `arc user load` then goes with `runUserLoad`. Notes removal
  now lands after this change (its `Depends On`, set at its create-spec), so this applies only if that edge is dropped,
  and then only once the dormant in-repo backend's calls to the two writers (`pushInRepo`, `pullInRepo`) are gone.
- Spec changes at the pre-activation re-audit against the merged flip (Owner, 2026-12-01), made before activation:
    - Delivery: its rename source reads the store once state is off the branch (`createDeliveryRenameTransitionSource`),
      so "from the flip no path writes a plan" left § Non-Goals, § 2.1, and D2. Delivery's commands stay because
      delivery is paused, and D2's "no delivery plan" rests on that pause alone; the PM checks it before delivery's
      first stack.
    - `cohort.member-sections` runs as `checkCohortMemberSections`, which no longer calls
      `reportOrphanCohortMemberSections`; the reporter goes with its last caller, the hook's cohort script (§ 2.2).
    - The tracked-state refusal names the window's branch comparison and checkout steps, so it sends a branch to its
      own pre-flip build for them (§ 2.7, § 2.8). No local or `origin` branch tracked state at the re-audit.
    - The `--regenerate-roadmap` emitters are not behind the capability: ROADMAP's `regenerable` treatment
      (`classifyPathTreatment`) applies to both backends, and nothing produces the conflict after the flip. They stay
      under a named § 1 exemption, and `cutover-in-repo-removal` removes them with the treatment (its inbound
      `f5a1db39`, placed by the PM 2026-12-01).
    - D11: no stored review record carries `auto-eligible-planning`, and the store holds no record for pull request
      #932; the reason survives only in the legacy local operation record. The value stays, Criterion 5 parses that
      record separately, and `cutover-in-repo-removal` drops the value with the legacy records (its inbound
      `4e0e0cec`).
    - Inbound `858fab9d`: D10, § 2.4, and § Non-Goals take ADR-021's recipe consequence into this change as a dated
      amendment (task 5.2.b).
    - At the suite-coherence pass: § 2.5 listed `arc status --project --staged` and `--write` among what goes in the
      remedy's one change, while D6's reason, the hook's fallback to the remedy command, reaches only what installs or
      invokes the remedy. The merge driver, whose failure text names the command, joins the remedy's commit (task
      4.3.b); the staged options and the references that name them go on their own (task 4.4.a). No remedy surface names
      `--staged`: the hook text that prints the rerender command belongs to `CHECK[roadmap-regeneration-trigger]`, which
      task 4.1.a removes first.
- Spec changes at the task list's independent review, pass 1 (Owner, 2026-12-01), made before activation:
    - § 2.7 and § 2.8: the tracked-state refusal's live-branch steps named the window's branch comparison and checkout
      steps, which read the window's hold (`readWindowHold`) and refuse on any build once the window's close removed it
      (`closeWindow`), so sending a branch to its pre-flip build for them left a dead end. The steps now need none of
      the window's tooling, and a test covers the refusal and the check passing once they are followed (task 2.1.b).
    - § 2.9: the census decodes each personal document's stored path to its key, since the owner's suffix
      (`<person>/<key>.<person>`) hides a final `.internal` segment, and reads trees with Git, since a store listing
      skips a key the widened check refuses (task 1.1.c).
    - § Non-Goals: `DECOMPOSE_MODE_KEYS` is the command's input layer, in a module only `cli.ts` and
      `handlers/decompose.ts` import in production, not the old decomposition machine, so `"advanceBase"` leaves it with
      the option (task 3.5).
    - § 2.10 and Rollout: the hand-run removal runs at the end of implementation, after the census at the merged head
      and before verification, where the task list's segment verifier can hold it; the listing comes first (tasks 5.5
      and 5.6).
    - At its fix check: the new steps first clear the index flags that hide an edit from `git status` and commit
      any pending change, save untracked and ignored files under the state roots, and bind an unbound checkout, and
      the test reruns the refused command (§ 2.7, task 2.1.b); the census reads only repositories holding full history
      (§ 2.9, task 1.1.c); § 2.1's `arc activate --task` row no longer names workflow text already without the
      option.
    - At its second fix check: the census reads history with replacement refs ignored (`git --no-replace-objects`),
      since a local graft hides older commits from a repository that reports full history (§ 2.9, task 1.1.c). The
      live-branch steps drew material findings at the pass and at both fix checks, so the loop ended there,
      `re-entered`, and the steps returned to create-spec.
- That review loop: pass 1 of 2 with two fix-check rounds, recorded as the `task-generation` pass 1 with stop reason
  `re-entered` (Owner, 2:53 pm CT). Its kept prompts and reports are in the work unit's scratch `adversarial-review/`
  folder, and the pass log in its scratch `ADVERSARIAL-PASSES.md`. Its findings, not its folds, enter the next loop's
  first pass as context.
- Spec changes at the return to create-spec over § 2.7's recovery (Owner, 2026-12-01, 2:53 pm and 3:36 pm CT):
    - Who meets the refusal: no branch of this repository tracks state in the clones checked, and the one clone not
      checked is to be deleted (Owner, 2:57 pm CT); the projects that do (CineXplorer, `arc-portfolio`, `bookstore-app`,
      and a TaskFocus branch) predate the store; the two read, CineXplorer and `arc-portfolio`, carry ARC from before
      its command-line tool, and they migrate by hand. The arm for a base that still tracks state now names that hand
      migration, since no build they have could run the import. In a scratch legacy repository, `arc init` met the same
      refusal while the move of `.arc/` to `.arc-legacy/` was staged and succeeded once it was committed, so the remedy
      says to commit the move first; the refusal's opening line said the store "has been imported" there, after a fresh
      install, and now says only whether a store is present.
    - The live-branch steps are stated as four guarantees, each run in a disposable clone from the last pre-flip `main`
      and in a scratch legacy repository migrated by hand: copy the state roots and staged versions out before any Git
      command that changes the index, working tree, or `HEAD`; list committed changes from history; with pending work
      committed (a merge refuses over staged changes, and `git commit -- <roots>` aborts on a root `HEAD` does not
      track), remove and commit, then merge the host branch and the base, deleting only unmerged paths under the roots
      (the hand-migrated base reported a rename/delete at each moved path, whose file stays); then `arc sync` where no
      store is present, and rerun, where `arc status` succeeded. A branch's edit to a tracked legacy file outside the
      roots, such as its `.arc/user/` working memory, follows the move into `.arc-legacy/` as an ordinary merge.
    - The binding step and its test case left the steps: the unbound refusal names its own remedy and has its own test
      (`store-unbound-entry.test.ts`), and no checkout that meets this refusal has a stored work unit to bind. Criterion
      9 covers the refusal.
- Changes at the fresh loop's pass 1 (Owner, 4:16 pm CT), made before activation:
    - § 2.9: the census walks history through the parent lines of raw commit objects
      (`git --no-replace-objects cat-file commit`), since a graft file hides older commits even with replacement refs
      ignored; in a scratch repository the walk read all four commits under a graft file and a replacement graft, where
      `git rev-list` counted one, and stopped at the missing parent of a shallow clone. Shallow copies, replacement refs,
      and graft files had each surfaced at a separate look, so the walk replaces checks for each (task 1.1.c).
    - Task 1.1.a reads the held work's records with `arc view … --path`, which exits 1 for a missing record, where
      plain `arc view` prints "is not present." and exits 0.
    - Task 3.1.b keeps the committed-park validation cases, calling the strict validator that teardown's retirement
      authority keeps, since they are its only direct tests; the end-to-end park round trip goes with `arc park` and
      `arc teardown --force`.
    - Task 1.1.c's checkout census skips the identity root's own `.internal/`, which stays machine-local.
- § 2.7's recovery moves to a new worktree (Owner, 4:51 pm CT), made before activation:
    - Every material finding at five looks came from changing the refused checkout in place: index flags, staged
      bytes under filters and attributes, ignored files a merge replaces, sparse entries, retries after a partial
      cleanup, symbolic links under `.arc/`. A snapshot of the checkout was proposed instead, and an independent
      review of it alone found eight critical failures in the snapshot itself. Leaving the refused checkout untouched
      removes that whole class, and since an attempt in a new worktree is undone by removing it, the section guarantees
      only that the checkout is unchanged, that nothing is published, and that the tested path works.
    - Run on a scratch project migrated by hand with the dev build (`37a9701d4f`): from a refused checkout holding a
      staged-versus-working split, a hidden edit, untracked and ignored files, a legacy personal file, and pending code,
      with a host-only commit adding a state file, the steps left nothing tracked under the roots, `.arc/` and
      `.arc-legacy/` equal to the base's, both tips ancestors, and `arc status` passing in the new worktree; the refused
      checkout stayed byte-identical, index included, and no remote ref moved. `arc status --fetch --skip-projection` in
      a clone with no store pulled its refs and pushed nothing.
    - Fixed in the same change: the store is pulled with that command, since `arc sync` also pushes the branch and the
      store (`finishStoreSync`); committed changes are listed by commit range, since comparing tips hides a change a
      later commit reverts; the base is a placeholder, since a branch cut before a hand migration has no ARC
      configuration and the reader supplies `main` for an absent key; and the hand migration moves personal files out
      of the repository first, since moving `.arc/` takes the ignored `.arc/user/` files to a path no ignore rule
      covers, as CineXplorer's `.gitignore` shows. Criterion 9 follows.
- Changes at the fresh loop's fix check (Owner, 6:11 pm CT), made before activation:
    - § 2.7 and task 2.1.b: the new worktree turns off the sparse settings it takes from the refused checkout
      (`git sparse-checkout disable`, which exits 0 where there are none and leaves the refused checkout's own), since
      under them the removal leaves a state file outside the cone tracked. On a project migrated by hand, `.arc/` and
      `.arc-legacy/` take the base's content whole, since a branch's edit to a legacy file outside the roots follows
      the move without a conflict. The host tip falls back to `origin/<branch>` where no upstream is set; the store's
      pull is confirmed by resolving a known work unit, since `arc status --fetch` exits 0 on an incomplete pull; the
      commit listing shows merges (`--cc`); and the squash case configures the new branch, whose merge options Git
      reads.
    - The base branch takes the same steps, with the updated base as its host tip, since a worktree started at the
      updated base never passes the ancestry check for a commit only the checkout holds. In a scratch project migrated
      by hand, the host's merge on a stale base holding such a commit stopped on conflicts under `.arc/` and
      `.arc-legacy/`: a state file the commit added, which the move's directory rename relocated, and a legacy file the
      fresh install rewrote. `git restore --source` refused the unmerged path the base does not hold; removing both
      folders and checking them out from the base's tip resolved them, after which nothing was tracked under the roots,
      both tips were ancestors, and the folders matched the base's. So that resolution applies at either merge.
    - The steps end once a known work unit resolves and the wanted changes are carried. Running the refused command
      and publishing are separate decisions, since the refused command can be `arc sync`, which pushes.
    - Task 1.1.a reads each held record with plain `arc view`, since `--path` exits 1 for a stored record with no
      projected file.
    - Task 3.1.b: run against the strict validator, the unrelated-change case throws ("touches a path outside its
      result") where the wrapper returned a rejection, and the other six cases pass unchanged, the later commit's
      included, so that one case changes its expectation.
    - § 2.9: the census reads trees with replacement objects ignored too. Task 1.1.c's checkout census is one `find`,
      run in `.arc/user/` where it exists, which passes on an empty one.
- Changes at the fresh loop's pass 2 (Owner, 2026-12-02, 8:33 am CT), made before activation:
    - § 2.7 and task 2.1.b: the take of `.arc/` and `.arc-legacy/` is committed, on its own where the base's merge met
      no conflict and committed itself; the host and base tips are fetched by name and pinned from `FETCH_HEAD`, and
      task 2.2's check of whether the base still tracks state lists the base fetched the same way, since a single-branch
      clone resolves neither `@{upstream}` nor `origin/<branch>` and a branch started from `origin/main` has the base as
      its upstream; the removal is forced, since a squash merge leaves its result staged and `git rm` then refuses; the
      archive check compares trees with `git diff-tree`, since `git diff --quiet` takes a configured driver's exit code;
      and the listing follows every parent (`--full-history`), since a listing limited to paths drops a side branch
      whose state edit a merge discarded. Run with Git 2.55 on scratch histories: where the base's merge stopped on
      rename/delete conflicts and where it met none, the steps left nothing tracked under the roots, both tips
      ancestors, and the trees equal to the base's; with a squash configured, the removal went through and the ancestry
      check reported the host tip missing.
    - The carry reads the refused checkout's index too (`git diff --cached --name-only`, `git show :<path>`), which
      leaves that index byte for byte as it was, since a staged version can differ from both the commit and the file.
      The pull runs on every attempt and is confirmed by its warnings, since the store is the repository's and outlives
      the worktree (`readRefRepository`), and a store a hand migration has just published can hold no work unit to
      resolve; removing the worktree undoes an attempt in Git only. Publishing to the host branch's name keeps its pull
      request, where `arc sync` pushes under the new branch's name (`pushWorktreeBranch`).
    - The hand migration names `.arc-legacy/`, commits the fresh install, since `runInit` commits nothing, and pushes
      the base before other branches recover; each test builds its own base the same way.
    - The first test keeps its real sparse cone and assume-unchanged edit and drops the skip-worktree edit, since a
      sparse checkout clears that flag on every file present; the third, a full checkout, keeps it, and each test first
      shows its hidden edits hidden.
    - Task 3.1.b keeps the park round trip's teardown, `--husk` replay, and changed-bytes refusal, the only test of that
      replay against a changed base, on a planning commit built with Git.
    - Not adopted: a test that carries a staged version into a record, since what to carry is the user's choice; feeding
      task 2.2's test output into task 2.1.b's tests, since both now build the same base; and comparing the imported
      version of a held record (task 1.1.a), declined at the fix check, since `presentStoreArtifact` runs only on a
      found record.
- Changes at the fix check on pass 2 (Owner, 2026-12-02, 9:30 am CT), made before activation:
    - The recovery's command lines are settled by task 2.1.b's tests, not by further planning review. Three looks after
      the 4:51 pm decision each found printed commands meeting a setup they did not anticipate, while the refused
      checkout's guarantee held, and a failed attempt loses nothing and is retried. Task 2.1.b keeps the probed commands
      as its starting point and lists every setup found as one the steps handle; a setup found while building them is
      handled in that task. An `arc` recovery command was considered and not taken: new design for the few projects
      migrated by hand, before release.
    - The hand migration publishes the base and the store with `arc sync`, since `runInit` pushes nothing. The pull is
      confirmed by the refusal's opening line as well as its warnings, since `pullStoreStatus` says nothing where there
      was no store to pull; the refusal is thrown in `registerProjectionHooks` before the projection starts, so running
      it again writes nothing.
    - The host lookup uses `git ls-remote --exit-code` and an exact name, since a failed lookup prints nothing and a
      branch named `refs/heads/<branch>` matches the short pattern; publication uses full ref names, since a tag can
      share the branch's name; the listing shows each merge against each parent (`-m`), since `--cc` shows no hunk for a
      merge that keeps one parent's side of one hunk and the other's of another; the index read lists stages
      (`git ls-files -s`), since `git show :<path>` fails on a conflicted entry; and pins use `git branch -f`, so a
      retry re-pins.
    - Task 3.1.b also keeps the partial-protection park case's teardown, landed on the base without a merge.
- Changes at the fix check's second round on pass 2 (Owner, 2026-12-02, 10:40 am CT), made before activation:
    - The hand migration pushes the base with `git push` and publishes the store with `arc sync`, since `arc sync`
      pushes the branch only where `arc.pushInterlock` is not `manual`, its default (`decideWorktree`); task 2.2's test
      checks both from a second clone under that default.
    - The pull is confirmed by a report with no warning at all, since a store ref that failed to update reaches status
      only as a notice, and on a retry a registry an earlier attempt pulled answers the refusal's line alone; a fifth
      recovery test retries with a store ref that fails to update.
    - The exact-name lookup covers the base as well as the host branch, the fetch after it must bring the listed commit,
      and publication is confirmed by the same lookup, since a branch named like a full ref matches the short name at
      each.
    - The history listing uses `--diff-merges=separate`, since `-m` follows `log.diffMerges`, which can show one
      parent's patch or none.
    - An abandoned attempt is undone by removing the worktree, its branch, and the pins; and the spec's no-store test is
      its own case.
    - A run of this branch's build on a scratch project migrated by hand, under the default `arc.pushInterlock`,
      confirmed both: `arc sync` alone left the hosted base on its old commit, and `git push` with `arc sync` published
      both for a second clone; on a retry with the registry already pulled, a store ref that failed to update behind a
      stale lock left the pull exiting 0 with a `pull-notice` warning, and the pull came back clean once the lock went.
      Its install commit met a separate defect, a fresh install failing its own pre-commit link check, captured for
      later.

## Activation

- Folded at activation (Owner, 2026-12-02, 12:33 pm CT; project-manager.ARC agreed): personal-inbox capture `97a8500b`,
  version `v1:5029288f65d0ca03`, "Close the auto-merge classification and lifecycle hook rows after the merge, not at
  archive", into § After the merge.

## Census before task generation

Run 2026-11-17 against the flip's branch head (`9d7f885774`), before its switch to the ref backend and its help-text
rewrite were committed, so each surface was judged by its store arm. Every known member held, with the loci the task
list names. What it settled beyond the spec's lists:

- **Shares, not members:** the delivery group, `arc review status --work-unit`, and `arc review terminus accept`
  (§ Non-Goals); `ci.yml`'s `*/cutover-flip)` override arms, which `cutover-in-repo-removal` removes with the override;
  and the notes-era `arc user` verbs, which `cutover-notes-removal` removes.
- **Live, on a close call:** `platform.type`, which no code reads but agents read from the configuration; and
  `arc status --local` and `--no-fetch`, which cancel an explicit `--fetch`.
- **Not judged at that head, so task 1.1 judges them at the flip's landing:** `arc sync`'s `-y`, `--dry-run`, and
  `--json`, which had no store arm yet; the rows traced only through the flip's own tables (`arc locus`, `arc task
  defer`, `arc handoff --to`, `arc agenda`'s flags, and `arc view --current`, `--path`, and `-e`); `runUserOpen`'s reach
  (§ 2.1); and the CLI-spawning tests of removed surfaces, which ran the in-repo default before the switch.
- **Found, outside this change:** the commit check's `Context:` resolver doesn't search `active/current/`, where the
  nested layout projects the current task list. It is captured as an Errand to land before the flip merges.

## Census at the flip's landing

Run 2026-12-01 before activation, at `0a8fa1efac`: this branch with `origin/main` merged in (the flip merged as
`62ebc321b8`, followed by #1411–#1417). Classes were walked by their diff from the earlier census head (`9d7f885774`),
each surface judged at the head, with per-phase grounding of the task list's claims run from a disposable clone. The
census carries to `37a9701d4f`, which merges #1418: that change has activation and rename keep the meta's Branch cell
on the work branch (`workBranchName` and `followRenamedBranch`, `lib/store/lifecycle-branch.ts`) and touches no
surface in the inventory. Task 1.1 re-runs the census from `37a9701d4f` and records what changed since.

- **Every member held.** All are still registered. The flip relabeled several "Unsupported by the ref store"
  (`arc resume --here`, the inbox title operands, `arc user open`, `arc status --staged` and `--write`,
  `arc decompose --advance-base`) and hid `arc store migrate --import`, but removed none. The hooks, the configuration schema,
  `init-recipe.json`, the shipped scripts, CODEOWNERS, and `.gitattributes` are unchanged since `9d7f885774`.
- **Judged live at the flip:** `arc sync`'s `-y`, `--dry-run`, and `--json`, which its store arm reads; `arc locus` and
  `arc locus release`; `arc task defer`; `arc handover --to` (the earlier row's "`arc handoff --to`" names no option);
  `arc agenda`'s flags; `arc view --current`, `--path`, and `-e`; `arc status --local` and `--no-fetch`, which cancel
  `--fetch`; and the new `arc edit`.
- **Settled conditionals:** `runUserOpen` stays, since the executor's workspace effect and the worktree scaffold still
  call it. The flip removed `drain-inbox.md`'s `arc housekeep check` precondition, rewrote the inbox title help to the ID
  form, dropped the import from the help summary and `QUICK-REFERENCE`, and left no recipe link in `draft-design.md`;
  `draft-design.md`'s `plan check` preflight, the quick reference's `plan check` line, and both onboarding offers remain.
- **Not a member:** `arc errand merge`'s request field `lane: "auto" | "reviewed"` selects nothing, but it has selected
  nothing since `24af78c420` (2026-09-14), so it was idle before the flip for reasons of its own (Criterion 1).
- **New references the tasks now carry:** `arc errand close`'s help sentence on the import (task 2.2); the
  tracked-state refusal's window steps (task 2.1.b); the lane prose in `DEV-RULES.PROJECT.md`,
  `integrate-work-unit.md`, `session-handoff.template.md`, and CODEOWNERS (task 5.3).
- **Size:** the one-time machinery measures about 25,900 lines (the window's tooling about 13,700, the import about
  9,200, the review mapping about 2,900), against D2's 25,000; no material change.
- **Window:** this clone holds no `refs/arc-window/` hold and no `refs/notes/*`; task 1.1.a records the close for each
  clone.
- **Unlanded neighbours:** correction Errands for the session-start, inbox-drain, planning-ceremonies, and
  decomposition families edit the files of tasks 3.3, 3.4, and 3.5; those tasks re-ground against `main` when they
  start.

### Task 1.1, at `96e0ee0276`

- **Clones:** the owner holds one clone, this box's, with its worktrees (Owner, 2026-12-02); the runner copies
  `arc-offload` keeps are not the owner's clones.
- **The window (1.1.a):** `cutover-flip` merged as `62ebc321b8` (#1410), on `main` and in this branch. The window ran in
  that one clone; its close ran and passed with no findings, and `git for-each-ref refs/arc-window/ refs/notes/` lists
  nothing. The held delivery work's import, separately: `arc status delivery-rebuild-continuity` resolves the work unit
  from the store (Planning, create-spec), and `arc view meta|draft|spec --for delivery-rebuild-continuity` each render
  the stored record, the three planning records its branch held at the window (its compared tip `7ead3e3bf7`); `tasks`
  and `notes` print "not present", and the branch held neither.
- **The census (1.1.b):** `main` merged in with `arc base merge` at `96e0ee0276`, cleanly, bringing #1419–#1429. Of the
  census classes' files the merge changed only `commands/agenda/cleanup.ts` and `context.ts`, which register nothing,
  and no change it brought names a removed command, option, check, or key. Every member held, none joined or left, and
  the list needs no amendment. The correction Errands that edit tasks 3.3–3.5's files landed (#1421, #1424–#1426), so
  those tasks ground at this head. The inbox-title help task 1.1.b named (`errand open`'s example and note, "Remove a
  title-matched inbox entry") is already gone, so task 3.3.b gains no site. Re-measured, every test that spawns a
  removed verb or passes a removed option is named by its task or a glob it gives, or is an absence check, a pin of
  dormant text § 1 exempts (`LAST_COMPLETED_REMEDY`, `locus release`'s `arc park` remedy, `arc user close`'s
  continuation argv), or the old decomposition machine's (`decompose-v3-refusal.test.ts`).
- **The store facts (1.1.c):** one personal ref exists, `refs/arc/user/andrew/personal` at `71c3b507a4`, the same tip
  locally, as its copy under `refs/arc-remotes/origin/`, and on `origin` (`git ls-remote origin
  'refs/arc/user/*/personal*'`), in the same-repository layout, with no graft file or replacement ref. A scan that
  walks raw parent lines (`git --no-replace-objects cat-file commit`) and reads each commit's own tree
  (`git --no-replace-objects ls-tree -r`) found no stored path with a `.internal` or `.internal.<person>` segment:
  217 commits and 80,555 paths, none unreadable, locally, and the same in a disposable bare repository that fetched the
  remote ref by explicit refspec, its tip the advertised one and not shallow. The scanner flags a key planted only in
  history. No checkout holds a `.internal` folder below an identity root (the task's `find` in each of the 18
  worktrees' `.arc/user/`); the primary's empty `.arc/user/.internal/` sits at the user root, outside the rule.
  `cohort.member-sections`' unit test passes (16 cases). In a disposable clone with its push URL disabled, a hand edit
  adding an `orphan-not-a-member` section under the cohort record's Members refused at write-back, naming the slug and
  the remedy, with the cohort's ref unchanged, and a hand edit inside the completed member `cutover-flip`'s section was
  taken in, the ref advancing with it.

### Task 5.6, at `d94fab23ff`

- **The merge:** `main` at `0d8d09d32d` (#1444–#1446) merged by hand without conflicts. `pre-publication-delta.test.ts`,
  new on `main`, published through the removed `arc publish --last-completed`; the merge commit drops the option and
  gives its task list a readable completed task, as task 3.2's publish fixtures do.
- **The census:** of the census classes, `main` changed only `.gitattributes` (LF for the packaged templates and their
  installed copies) and `init-recipe.json` (`strategy-state-storage.md`), both live, since the census at `96e0ee0276`;
  no registration, hook, key, CI step, or shipped script. Every inventory member is absent at the head, and none joined.
- **The store facts:** one personal ref, `refs/arc/user/andrew/personal`, local tip `9b044961a3` (451 commits, 209,668
  paths) and `origin`'s `1e4ea5d634`, an ancestor (442 commits, 203,918 paths, scanned in the disposable bare repository
  fetched by explicit refspec, not shallow): no `.internal` or `.internal.<person>` segment at either tip or in history.
  No checkout holds a `.internal` folder below an identity root's own.
- **The gates:** `arc check segment`, `arc check gate merge --ci`, and `arc check run test:integration:content --range`
  passed. The merge gate selected every declared check but `test:retirement-release` (every changed file merged in
  unchanged): the build, both type checks, `lint:ts`, `lint:arc:links`, and the unit, integration, store (a full run of
  446 of 451 suites), contracts, E2E, and both portability checks.
- **The reference search:** 46 terms over tracked files outside `docs/`, 195 hits, each placed: point-in-time records
  (the changelog entry, ADRs, a dated analysis, a captured review body), absence tests, dormant code § Non-Goals keeps
  with its references (the in-repo arms' pre-flip steps and `arc park` remedies, `arc user close` continuations,
  `LAST_COMPLETED_REMEDY`, `runResume`'s pointer-record machinery, the staged ROADMAP renderers, `metaCohortDir`), the
  `reconcile-regenerable` argument § 1 names, the surviving `resolveInboxEntryOperand`, and name collisions
  ("merge-gate" for the merge quality gate).
- **The leftovers at the approval point:** listed again at 7:26 am CT on 2026-12-04, unchanged from task 5.5's listing
  and the 10:36 pm CT one; `origin` holds none of them.
- **Removed** with the Owner's approval (2026-12-04, 7:25 am CT), from this machine's clone, the only one in scope: the
  six residue refs, each deleted against its listed tip (`9e24d102c5`, `d782bbb59a`, `3be686876f`, `fce6bb66e3`,
  `9c7b32ec45`, `c477271760`); the `merge.arc-roadmap` configuration section; and the primary checkout's untracked
  identity-root `STATUS.USER.md`, a render from 2026-11-27. Listed again after, none of them remains, nothing joined
  their namespaces, and `spike/delivery-rebuild-continuity-model` stays (D5).
- **Platform feedback, Phases 4–5:** every Windows failure is the same on `main` or the same mechanism
  (`decompose-v3-repository-plan`'s `EPERM` cleanup), and macOS passes every file; personal-inbox capture `f5265bd8`
  holds the run IDs and the comparison. Four `pre-publication-delta` cases, new on `main`, timed out at 30 s on Windows
  in both branch runs and pass there on `main` in 17–21 s; the Owner accepted them as hosted-Windows timing variance
  (2026-12-04, 7:25 am CT). A Linux trace puts about 500 `git` process starts in each case, nearly all from ARC's own
  handlers, which went to the project's PM to route.

## Removal rules

- **An option goes with its input field.** Its registration, its field in the command's input schema, its option
  mapping (`schemaFields`), its help, every reference, and the code only that field reached go: a handler branch, a
  store-arm refusal or pass-through, a file or standard-input read, and the interaction declaration and no-input
  matrix row that covered that read. Library code a dormant arm still reaches through other inputs stays and no
  longer receives the option. Where a handler passed the option to code both arms share, it passes what the option's
  absence meant: `publishCandidate` gets no `lastCompleted`, `handleTeardown` no `mode`, and `handleErrandCheck` and
  `handleActiveInFlight` pass `localOnly: false`.
- **A dormant arm whose only input was a removed field refuses every input.** In-repo `arc activate` refuses for want of
  `--task`, in-repo `arc decompose --finish` for want of a map (`finish-map-operand`), and in-repo
  `arc user inbox-remove`, whose input now requires `--id`, through the store arm's guard; none keeps a read of the
  removed input. A CLI test that drove a removed option under the in-repo override loses that case when it tests what
  the option did, as when the arm refuses once the option is gone: the dormant machinery keeps its own library tests. A
  test that passes the option where the arm takes the same path without it drops the option and keeps the case, as the
  spec's Testing rule has it: `lifecycle-exit.e2e`'s `teardown --force` cases, whose base holds no completed record
  (task 3.6.a), and `errand.e2e`'s overlap case, which runs on the store and reads local ref observations (task 3.6.b).
  A test that used a removed option or verb only to set up its fixture keeps its case, and the fixture supplies the
  state directly: in the publication suites' task lists a completed task replaces the checkbox line, so in-repo
  `arc publish` reads its last completed work there (task 3.6.a); one helper writes the parked state `arc park` left,
  for the park-resume roundtrip and an E2E abandon case (tasks 3.1.a and 3.1.b); and `agenda-passivity.e2e`'s entry
  carries its execute-bound mark (task 3.3.a).
- **A test that uses a removed verb only as a stand-in for shared code moves to a surviving one.** It keeps what it
  tests, and the removed verb's own text and the expected values that name its states follow the surviving verb. Park's
  stand-ins move to `deactivate`, `demote`, `abandon`, or `runAbandon`, each named with its cases in task 3.1.b; a case
  about park itself goes.
- **A verb goes with its handler and what only that handler reaches.** Library code a dormant arm also reaches stays:
  `runUserOpen` through the executor's workspace effect and the worktree scaffold, and `runUserClose` through teardown.
  Park's landing half (`park-planning-landing.ts`) goes because only `arc park --land` reaches it.
- **Park leaves the lifecycle table whole.** Its rows are reached only through `runPark`, so `"park"` leaves `VERBS`
  with its `TRANSITIONS` rows, both `illegalCells("park", …)` blocks in `MARKED_ILLEGAL`, `DISPATCH_MODE.park`,
  `CONTEXT_DEFAULTING_VERBS`, and the `"park"` retirement label, and the totality test still classifies every cell.
  The three rows that name park as their inverse, resume from parked and start from planned and from parked, take
  `inverse: null`, since no other verb inverts them. The unit tests of `runResume` already seed a parked state
  directly; the roundtrip's `parkAndShip` runs `runPark`, so it becomes a helper that writes what `runPark` left:
  the worktree torn down, the branch kept, and the pointer meta committed, since `runPark` and `composePointerRecord`
  both go.
- **Dormant code keeps its text.** A pre-flip remedy or doc comment in dormant code that names a removed surface stays
  with the tests that assert it (§ 1's exemption): `arc park` in `commands/store-command-support.ts`,
  `lib/locus/release.ts`, and `pause-handover.ts`; `arc user close` in `handleArchive`, `closeWorkspaceAfterRecords`,
  and the continuation argv in `lib/work-unit/verbs/archive.ts`; the steps in `lib/store/pre-flip-steps.ts`; "Activation
  requires --task" in `runActivate`; and the `--finish <cut-map>` remedy in `handlers/decompose.ts`. The
  `reconcile-regenerable` next action is not dormant but unproduced, under its own § 1 exemption: it keeps its
  `--regenerate-roadmap` continuations and the workflows' dispatch of it (`run-errand.md`, `integrate-work-unit.md`)
  until `cutover-in-repo-removal` removes them with ROADMAP's regenerable treatment (§ 2.5). A comment in code that
  stays live and names a removed check or option is a reference, and goes. Where a surviving check reads that text as a
  live command, it takes a named exemption that goes with the dormant arm: the emitted-command scan for the three
  `arc user close` sites (task 3.2.b).
- **The write-context guard keeps no caller.** Once `arc plan check`, `arc housekeep check`, `arc park`, and
  `check-foreign-writes.ts` go, nothing calls `resolveWriteContext` or `classifyPathSurface`. The spec keeps the
  guard for `cutover-in-repo-removal`, so it isn't a miss.
- **The review mapping's test seeding.** `review-family-access.ts` and 21 surviving test files seed stored review
  records through `mapReviewRecords` or a mapping module the import alone reaches. The mapping writes five kinds. The
  seeding helpers run their review through the stored review ports instead (`bindNativeReviewPorts`,
  `helpers/store/native-review-ports.ts`), so the evidence, outcome, and decision records are the ones a store-backed
  review writes through `createReviewEvidencePort`, `createReviewOutcomePort`, and `createReviewDecisionPort`, as
  `fixtures/native-local-review.ts` (`prepareLocalReview` over the stored ports, with its `GitCommonStatePublisher`) and
  `fixtures/native-review-approval.ts` (approved dispositions composed as evidence) do. Candidate and
  integration-boundary records go through the review-kind writers, `writeCandidateRecord`
  (`lib/store/kinds/review/candidate/access.ts`) and `writeSubmissionBoundary`
  (`lib/store/kinds/review/integration-boundary/access.ts`), not the `lib/work-unit/` functions of the same names.
  `storedLocalApproval` and `storedCandidateApproval` keep the shape they return, which 13 tests read. The tests that
  call a converter (`mapReviewReplayDecisions`, `mapReviewBoundaryAction`) take a literal record. Each test keeps what
  it asserts, an assertion on a value only the mapping produced following the native record, and passes before the
  modules go.

## Removal order

- The window's tooling goes first: it imports the import transform's readers, `applyRoadmapConflictAutoRemedy`, and,
  in its test helpers, `composePointerRecord`.
- The import's wiring goes before the review mapping, whose only production importer is `arc store migrate --import`.
- The hook's remedy block, the remedy command, its library, base merge's remedy application, and the merge driver,
  whose failure text names the command, land in one commit (D6, task 4.3.b). The ROADMAP render helpers that only the
  assert check, the remedy, base merge, and the staged render reached go after all of them.
- `arc review planning-lane` and the merge-gate recipe, which calls it, land in one commit (§ 3, tasks 5.2.a and
  5.2.b).
- The planning-grooming command and the local routing input's refusal, whose remedy names it, land in one commit
  (tasks 5.1.a and 5.1.b).
- The window's tooling and the tracked-state refusal that names its `compare --branch` step land in one commit (tasks
  2.1.a and 2.1.b).
- `hooks.contributor_protected_paths` and `hooks.task_numbering` leave the schema after the hook stops reading them.
- Each subtask that changes tracked files commits on its own, except where this section joins subtasks into one commit,
  and its commit passes the commit gate and leaves the test tiers green. A subtask that changes no tracked file, such as
  tasks 1.1.a–c, 4.1.c, 5.1.c, and 5.5, closes with `arc task close <ids> --state-only`. What depends on what a subtask
  deletes or changes changes in that subtask: a production importer, a test importer, a path allowlist, and a test that
  asserts its text or reads its file. So `command-boundary.test.ts`'s allowlist leaves with the window's tooling (task
  2.1.a); the import's wiring is one task with the transform it imports (task 2.2); park's tests and references leave
  with the verb (task 3.1.b); the hook's pinning cases leave with its checks (task 4.1.a), and
  `integration/status-project.test.ts`'s hook-parity cases with the assert script (task 4.1.b); the
  `regenerable-refused` keys in `review-gate-workflows.test.ts` and the workflow text they match leave in the remedy's
  one commit (task 4.3.b); and the live-pair script's paths leave the recipe cases with the script (task 5.2.a).
- Several tasks edit the same shared files, each its own cases: `store-read-consumers.test.ts` (3.1, 3.4, 4.1),
  `fixtures/command-input/no-input-matrix.ts`, `repository-inventory.test.ts`, and the help tests (most tasks of
  Phases 3–5), and `review-gate-workflows.test.ts` (4.3, 5.2, 5.3).

## Removal mechanics

- The task list's implementation work (code, tests, and the documentation that lands with them) may be built by a
  delegated agent of another model, under a project-wide relaxation the Owner approved on 2026-12-01 at 3:35 pm CT,
  relayed by `project-manager.ARC`. Planning artifacts and every judgment step stay with the primary, which reviews
  each diff against its task and the spec, runs the checks itself, and keeps the gates and the commit. The relaxation
  ends at the prerelease, when the Owner re-reads it, or sooner if revoked; Errand `aa0b9e4e` wrote it into
  `DEV-RULES.PROJECT.md` § Engineering Standards, which governs it.
- Cite files and symbols, not line numbers: the census at the flip's landing re-reads them at a different head.
- Edit shipped files in the package source (`packages/arc-framework/arc/`), carry the same edit to `.arc/`, keep the
  two hook copies byte-identical, and refresh the changed files' hashes in `.arc/system/.internal/manifest.json`.
- A search for command strings misses the path-keyed registries: `eslint-suppressions.json`, the rows in
  `eslint.config.js` and their pinned tests, the lint rules under `packages/arc-framework/eslint/` and their tests,
  `cli-loading-boundary.test.ts`, `fixtures/command-input/no-input-matrix.ts`,
  `unit/command-input/repository-inventory.test.ts`'s command-path lists, the help tests that pin headings
  (`unit/lib/cli-help.test.ts`, `unit/lib/cli-help-coverage.test.ts`, `e2e/run-cli.e2e.test.ts`),
  `helpers/production-schema-ids.ts`, `reach/store-suites.json`, the coupling audit's corpus paths
  (`audits/coupling-blast-radius/manifest.json`), and the isolated unit-test list
  (`helpers/isolated-unit-mock-files.ts`), which a unit test leaves when it is deleted or loses its last `vi.mock`.
  Search file paths and exported names too. It also misses the emitted-command scan ("registers emitted corrective
  commands", `integration/command-surface-documentation.test.ts`), which reads every source file for the `arc` commands
  it emits and fails on one no longer registered, so every task that unregisters a command runs it.
- A list a task gives of the tests to change names its known members. At each task, search the whole test tree (`unit/`,
  `integration/`, `e2e/`, `fixtures/`, and `helpers/`) for every removed command, option, and asserted text, and trace
  the command lines kept code builds for a test to run, such as the integration checkpoint's continuations; the type
  checks find the remaining importers. The commit and push gates run neither the integration nor the E2E tier, so each
  task runs the integration and E2E files that search finds (`arc-offload npm run -s test:file -- <files>`).
- After a task's deletions, check each kept symbol the deleted code imported for a production importer left, and remove
  one with none, with its tests, unless dormant code § Non-Goals keeps reaching it, the spec keeps it for another
  change, as it keeps the write-context guard (§ Removal rules), or a later task of this change removes it, as task 2.3
  removes `mapReviewRecords` after the import's wiring leaves it no importer. Search all of `src/` for the importers,
  since a dormant arm in another handler may be the one left, as `arc start --here` is for `runResume`'s in-place arm.
  Nothing else finds such code: `noUnusedLocals` ignores exports, and the search for removed names finds references to
  them, not the code they leave behind.
- After a deletion, run the whole-project `lint:ts`; when it names an unused suppression, re-run it with
  `--prune-suppressions` and commit the smaller record.
- Before any push that carries a change to shipped ARC Markdown, run the integration content tier
  (`arc check run test:integration:content --range`), which no gate runs and the spec requires before the push; task
  5.6 runs it again at the merged head.

## Removal decisions

Calls the task list's grounding audit settled, each the one the spec allows:

- **`isIntegrationTargetPath`** drops its planning-path exclusion. `.arc/active/` artifacts and transition records
  then classify as integration targets, but from the flip they are untracked and no diff carries them, so the
  "does not target the planning record" cases for those two paths go and the `backlog/` and `completed/` cases stay
  (`PLANNING_RECORD_GLOBS`).
- **The derived-readiness diagnostic** keeps no remedy: `diagnosticRemedy`'s `markdown.derived-readiness` arm
  (`lib/markdown/contracts.ts`) goes, with its assertions in `unit/markdown/contracts.test.ts` and the `whatToDo` in
  `unit/markdown/format-plan.test.ts`.
- **The attribute writer** the spec names is `writeArcGitattributesBlock` (`lib/template/files.ts`, re-exported by
  `lib/template/index.ts`), which only the driver's installer calls; it goes with `setLocalGitConfigWithRetry`,
  `GIT_CONFIG_RETRY_DELAYS_MS`, `RoadmapConflictRemedySetupOptions`, and
  `GitIntegrationOptions.enableRoadmapConflictRemedy`.
- **The delivery eligibility tests** keep a test-local merge driver, renamed off `arc-roadmap`: they prove delivery
  lands a regeneration without a custom driver, which is delivery behavior that stays.
- **The changelog entry** carries the landing day as `date`, one line under `highlights`, and the removals under
  `breaking` (`ChangelogEntry`, `lib/changelog.ts`).
- **The review records** are read by an uncommitted script that lists the whole `review` family through a listing that
  reports what it missed and parses every record through its kind's codec; no registered command reads them all. The
  legacy local requirement for pull request #932, which no store record holds (D11), is parsed separately. Task 5.1.c
  records the script's command, the counts by kind, and the #932 result here.
- **Review records at `f80c554feb`:** the script ran as `node --import tsx parse-review-records.mts` from
  `packages/arc-framework`, calling `store.list({ family: "review" })` and parsing each record through its
  registration's parser (conflict records through `ConflictRecordSchema`; none exist). The listing returned 366 records
  across 88 owners, all parsing: `review/adversarial-pass` 23, `review/candidate` 46, `review/decision` 11,
  `review/evidence` 102, `review/integration-boundary` 51, and `review/outcome` 133. It reports `missed: true` for five
  archived 2026-q3 `review/candidate` records it refuses as malformed, which `main`'s code at `2586256be3` refuses
  identically, so they predate this change (personal-inbox capture `ffd94f46`). The #932 operation record parses under
  `ReviewOperationStoreRecordSchema` with its `auto-eligible-planning` reasons.

## Amendment A2

A2 (2026-12-07, design arm) supersedes the spec's Success Criterion 5 and its task-list copy, which read:
"`SurfaceAuthoritySchema` has no `planning-grooming`, no routing path produces `auto-eligible-planning`, every review
record in this repository's store parses under the changed schemas, and so does the legacy local requirement for pull
request #932 (D11)."

Five archived 2026-q3 Candidates (`integration-boundary-accuracy`, `decompose-extraction`,
`delivery-native-stack-composition`, `plan-segmentation`, `test-suite-right-sizing`) carry path treatments and response
fields older than this change, and the merge base's reader refuses them identically, so the clause could not hold until
they are cleared, which capture `ffd94f46` owns. The verification companion's pass 1 reported it (F3); the replacement
criterion excepts those five and keeps every other clause. Approved with that pass's dispositions on 2026-12-07.

## Amendment A3

A3 (2026-12-07, design arm, depth `low`, `Class` unchanged) cuts the tracked-state refusal's remedy back to prose. The
hand-migration recovery it printed drew findings at three consecutive looks on one cause: the author check (fixed in
`0d67feb408`), the companion pass (its F2, fixed in `7c9b2473b3`), and eleven findings in the pre-publication review's
first complete pass. The Owner directed on 2026-12-07 at 12:00 pm CT that the procedure be cut back: each project
migrates by hand when it moves, by its own plan, and `bookstore-app` is a demo repository for the documentation's
screenshots, not a project to migrate. Approved with that pass's dispositions at 1:35 pm CT (finding D/ctsr-d-02).

It supersedes § 2.7 ¶1's hand-migration sentences, which read:

> The other projects that track ARC state under the state roots named below (CineXplorer, `arc-portfolio`,
> `bookstore-app`, and a TaskFocus branch) predate the store: the two read, CineXplorer and `arc-portfolio`, carry ARC
> from before its command-line tool, with no `.arc/system/` and no build that could run the import, which reads tracked
> records through the in-repo store (`lib/store/ref/import/source.ts`). They migrate by hand on the base branch, as
> CineXplorer's plan does: save `.arc/` outside the repository and remove every file Git does not track under it, the
> personal files under `.arc/user/` among them (A1); move `.arc/` to `.arc-legacy/`, the name the steps below look for,
> and commit the move, since `arc init` meets the refusal below while `HEAD` still tracks the roots; install ARC fresh
> with `arc init` and commit the install, since `runInit` (`commands/init.ts`) commits nothing; carry the wanted state
> across; and publish both, the base with `git push` and the store with `arc sync`, which pushes the branch only where
> `arc.pushInterlock` is not `manual`, its default (`decideWorktree`, `handlers/sync.ts`; `DEFAULT_PUSH_INTERLOCK`,
> `lib/config/resolved-settings.ts`), so the branches of other clones recover onto them. So removing the import from
> later builds takes nothing from any project.

and ¶2, which read:

> The refusal that meets a checkout whose `HEAD` still tracks a file under the state roots (`trackedStateRefusal` and
> `TRACKED_STATE_ROOTS`, `lib/store/selection.ts`: `.arc/active/`, `.arc/backlog/`, `.arc/completed/`,
> `.arc/system/.internal/candidates/`, and `.arc/system/.internal/transitions/`) tells three kinds of checkout apart, as
> it does now, by whether the repository holds the project registry ref (`storeImportedHere`), which the import and a
> fresh `arc init` both write (`mintProjectIdentity`, `commands/init.ts`), and, where it does not, by whether the base
> branch still tracks state. Its opening line says whether the repository holds a store, not that one was imported,
> since a fresh install writes the same ref. Each kind gets a remedy it can follow:
>
> - **A project whose base branch still tracks state** has not migrated; no checkout of this repository takes this
>   arm. Its remedy names the hand migration above, run on the base branch, and no longer the import, which no project
>   known to meet it can run. Moving `.arc/` takes every file the project's ignore rules keep under it, the personal
>   files under `.arc/user/` and drafts alike, to a path no ignore rule covers, so the remedy saves `.arc/` outside
>   the repository and removes those files first, and neither the move's commit nor the install's holds one (A1).
> - **The base branch** takes the steps below as any live branch does, with the updated base as its host tip, so a
>   commit only the checkout holds is kept.
> - **Any other live branch** was cut before its base moved: this repository has none left, and a project migrated by
>   hand keeps its open branches, such as CineXplorer's. Its steps stop naming the window's branch comparison and
>   checkout steps, which read the window's hold under `refs/arc-window/` (`readWindowHold`) and so refuse on any
>   build once the window's close has removed it (`closeWindow`).

¶3 (the worktree recovery's guarantee and its four steps) and ¶4 (their tests) are superseded whole; they are lines
379–474 of the spec's review copy at `2987aa91d3`
(`.arc/specs/cutover-tracked-state-removal/spec-cutover-tracked-state-removal.md`). Success criteria 9 and 10, also
superseded, read:

> 9. The tracked-state refusal names the hand migration, not the import, where the base branch still tracks state, with
>    the personal files moved out of the repository first; on the base branch and any other live branch, its steps need
>    none of the window's tooling, change nothing in the refused checkout, and publish nothing. § 2.7's tests pass, the
>    refused command succeeding in the new worktree on a branch with no `refs/arc-window/` refs among them.
> 10. On a base whose own ignore rules keep files under `.arc/` beyond `.arc/user/`, the hand migration's move and
>     install commits hold none of those files, which it saves outside the repository first (A1).

What stays from the hand migration is its base route, A1's save-and-clear step and the ignore-rule check among it, and
the walkthrough test of that route; its install commit runs with hooks off until `adopter-install-authority` lands (Errand
`f1002422` turns them on then). The pinning, integration, check and finish scripts go, with their tests.

## The window's leftovers

The owner's only clone in scope is this machine's (`arc-framework/.git`, 15 checkouts). Task 5.5's listing, at 8:00 pm
CT on 2026-12-03, before anything is deleted:

- All six residue refs are present: `refs/arc/recovery/delivery-state/ea-terminal-841ddb632-rev54`,
  `refs/arc/bootstrap/delivery-native-stack-composition/pre-member7-adoption`, the three under
  `refs/arc/delivery-candidates/d2f24ab2-f5b2-4702-a545-3356082fa379/`, and `refs/arc/user/andrew/errands-remote`. They
  are the only refs in the `delivery-candidates` namespace.
- `refs/arc-window/` holds nothing.
- `merge.arc-roadmap.name` and `merge.arc-roadmap.driver` are set in the clone's local configuration.
- One identity-root `STATUS.USER.md`, in the primary checkout (`.arc/user/andrew/STATUS.USER.md`); no other checkout has
  one.
- `spike/delivery-rebuild-continuity-model` is present and stays (D5).

Task 5.6 removed all of it on 2026-12-04; § Task 5.6 records what was deleted.

## After the merge

Save these in `cohort-state-storage.md` at `integrate-work-unit.md` Step 11, after the merge and before `arc teardown`,
each closure naming the merge commit. Under `archive.cadence: with-integration` the archive runs at Step 8, before the
merge approval, which can be redirected and leave the pull request unmerged; a closure saved there would read done while
`main` still holds what it closes. Personal-inbox capture `4c1d9cca` ("Archive after the merge under `with-integration`,
closing the archived-but-unmerged interval") makes this the rule for every work unit; once it lands, the closures return
to the archive and this step goes.

- Close the storage-coupling register rows whose last share this change completes, each with a witness to the row's
  whole fate (`cohort-storage-cutover.md` § Register shares):
    - **Auto-merge planning classification by tracked prefix:** the classifier commands, the classifier, the CI
      workflow, the CODEOWNERS block, and the merge-gate recipe gone (the spec's Success Criteria 2–5).
    - **Lifecycle hook checks:** the hooks and their checks gone, with `task-list.segmentation`,
      `cohort.member-sections`, and `lint:md:descriptors` kept in their homes (Success Criterion 2). `cutover-flip`'s
      spec § 17.2 assigns this change the row's closure.
    - **`STATUS.USER` file, offline cache, and notes sync:** the status rendered on demand (`handleStoreUserStatus`,
      `handlers/status/store-user.ts`); the file kept out of projection discovery (`isExcludedProjectionFile`,
      `lib/store/projection/discovery-exclusions.ts`) and out of the window's import (`importPersonalExcluded`,
      `lib/store/ref/import/personal-disk.ts`, deleted with the transform); and the window's leftover files removed
      (Success Criterion 8).
- Retire `planning-lane-relief`: `cohort-state-storage.md`'s register holds its retirement with the classifier for
  this change.

## At landing and release

- Send `project-manager.ARC` a step-by-step timing table of verification and integration at the merge or closeout, as
  it asked on 2026-12-04 at 9:35 am CT for `review-orchestration-right-sizing`'s design: each step with its clock times
  and length, each wait on the Owner as its own row with what was asked, estimates from turn times marked `~`, and the
  hosted CI run IDs a step waited on, in the format of that design's integration timings file. The session's running
  log is in the work unit's runs folder (`integration-timings-log.md`); the PM adds the section, not this session.
- Send `project-manager.ARC` (it owns `CINEXPLORER-MIGRATION.md`) the CineXplorer note it asked for on 2026-12-07 at
  1:20 pm CT: that plan's step 2 defers to the recovery § 2.7 printed before A3, so it now carries its own steps. Send
  § 2.7's landed wording and two hazards this review found: a legacy ignore rule over `.arc/system/` keeps the
  install's configuration, manifest and hook out of a `git add --all` commit (pre-publication finding
  S/s-ignored-install), and the installed pre-commit hook rejects the install's own commit on two broken links until
  `adopter-install-authority` lands (S/s-install-hooks). The timing table includes verification's review rounds.
- Set the changelog entry's `date` to the landing day; it carries the day it was written. If another change has keyed an
  entry at the same version first, merge this entry's lines into it rather than keying a second.
- The first release that ships this change re-keys the entry when it publishes a version other than the one the entry is
  keyed by, a prerelease among them: `arc update` shows only entries keyed after a project's installed version, up to
  the version it moves to (`filterChangelogRange`, `lib/changelog.ts`, D7).
- Working-memory entry `27687548` composes an Errand's method activity with `composePlanningGroomingMethodActivity`,
  which this change deletes. Once it lands, propose to the Owner replacing it with
  `resolveReviewMethodActivity(bindReviewMethodActivity(createLocalReviewMethodFilePort({ cwd })).activityPort)`
  (`policy/activity.ts`), which composes the same activity.
