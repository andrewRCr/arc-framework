# Inbound

## Inbound

### `[ ]` **Derive the hand-kept artifact-kind lists from the record-family registry**
- _Shapes:_ `` its _Exposes_ line in `cohort-storage-cutover.md`, and that record's register-shares row "Hand-maintained ``
- _WU_Target:_ `cutover-in-repo-removal`
- _Created:_ `2026-11-16`
- _Id:_ `cc1cec67`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

  artifact-kind lists", whose flip share moves here.


- _Observation:_ The register's fate for that row has the flip derive the surviving artifact-kind lists from the
  family registry, the `design` selector included. The selector is already in `VIEW_KINDS` (`lib/view/types.ts`), and
  no surviving list breaks or misleads once state leaves the branch, so `cutover-flip`'s spec derives none and moves
  the derivation here (Owner, 2026-11-10, at that unit's create-spec).

- _Approach:_ derive `WorkUnitArtifactKindSchema` (`lib/layout/schema.ts`), `VIEW_KINDS`, and the kind maps in
  `lib/store/target-classification.ts` and `lib/store/lifecycle-storage.ts` from the registry (`createKindRegistry`,
  `lib/store/registry.ts`), beside this member's deletion of the write-context and branch-classification patterns. The
  row closes when its last share lands; tracked-state removal deletes the hook patterns.

- _Captured during:_ `cutover-flip` create-spec, Gate 1 decisions, 2026-11-10 (Owner-decided).

### `[ ]` **Remove the override's CI condition and test-setup clearing, and rename the flip's refusal**
- _Shapes:_ `` its item deleting "the environment override in `createStore` and the flip build's unimported-repository ``
- _WU_Target:_ `cutover-in-repo-removal`
- _Created:_ `2026-11-16`
- _Id:_ `aca70a75`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

  refusal".


- _Observation:_ `cutover-flip`'s spec review (pass 1, F5 and F6) changed both pieces. The refusal is now the
  tracked-state refusal: without the override, the flip build refuses a ref store over any tree that still tracks ARC
  state, whether or not the registry ref exists, reading the tree at `HEAD`; while it holds, the commands the Git hooks
  run (`arc check pre-commit`, `commit-msg`, `pre-push`, and the pre-commit hook's `hook-*` commands) run with the
  projection off and open no ref store, so the refusal's own remedy can commit. The override gained two pieces: CI's
  two `arc` steps (`.github/workflows/ci.yml`, `check gate merge --ci --dry-run` and `check run lint:md:underwrap`) set
  it in their step environment only when the head branch is the flip's and its tree still tracks ARC state, and the
  test setup clears it so no test inherits it.

- _Approach:_ delete the CI steps' condition and the test setup's clearing with the override, delete the hook
  commands' exemption with the refusal, and name the refusal as the tracked-state refusal in the item.

- _Captured during:_ `cutover-flip` create-spec, spec review pass 1 (F5, F6) and pass 2 (S2-2, S2-4), 2026-11-10
  (Owner-approved).

### `[ ]` **Remove the review gate's local records nothing reads, once the import and the in-repo arms are gone**
- _Shapes:_ `` its items "The in-repo arms the seam members left" (`seam-delivery-review`'s retired arms, the per-clone ``
- _Created:_ `2026-11-16`
- _Id:_ `f56a64e7`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

  repository ID record) and "The import's capability-false arms".

- _Observation:_ `cutover-tracked-state-removal` held #35, "Remove the review gate's inert local folders" (about 26 MB
  under `.git/arc/review-gate/` on the Owner's clones that predate the flip). Its spec review moved the item here
  (Owner, 2026-11-10), after three looks found each authored keep-or-remove list wrong. Until the import
  (`readImportReviewGate` reads every file there) and the review gate's capability-false arms are deleted, a static
  check finds every folder read, so "remove each file nothing reads" is exact only after both deletions: this unit's,
  and `cutover-tracked-state-removal`'s import removal (its § 2.7).

- _Approach:_ derive the removal set from the code's readers at that point, not from an authored list.
    - Decide per file or record kind, not per folder: `operations/` mixes imported durable records with live
      frontline-run and review-suspension working state.
    - Do not use the import's left-behind listing as the removal set: it lists live machinery (the owner index,
      quarantine, operation locks, working state), and it is printed, never saved.
    - Store-path readers today, as examples: the hosted-request owner index (`identity/hosted-request-owner-*.json`,
      `HostedRequestOwnerIndex`), `operation-locks/` (`withRepositoryReviewOperationLock`), `materializations/` (the
      source sweep), `sources/` (`RepositoryLocalReviewSourceStore`), and `in-flight/`
      (`NativeReviewInFlightStateStore`).
    - No store-path reader today: `identity/repository-identity.json` (read only on the capability-false arm and by the
      import) and `quarantine/` (only the import's review mapping names it).
    - The step lists every path before removing it, so nothing depends on the import's report.

- _Open:_ on the Owner's clones other than the one the import ran on, the review records were never carried into the
  store (the review gate's ID is minted per clone, and only the importing clone's facts are read). Once nothing reads
  them they are still the only copy: decide whether to keep or delete them.

- _Captured during:_ `cutover-tracked-state-removal` create-spec, spec review pass 1, fix check round 2 (Q1, Q6),
  2026-11-10 (Owner-approved).

### `[ ]` **Drop the agenda's `onGroomingBranch` argument with the pre-flip grooming branches**
- _Shapes:_ `Purpose and § Scope: the dormant pre-flip arms it deletes.`
- _Created:_ `2026-11-16`
- _Id:_ `fde25f51`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).


- _Observation:_ session-init's planning entry passes draft-design `onGroomingBranch` (`isGroomingBranch`,
  `commands/agenda/signal-plan.ts`), whether the checkout is on the stub's grooming branch. From `cutover-flip`'s
  workflow rewrite, draft-design no longer reads it: planning needs no branch, and its grooming-entry skip went. Before
  the flip the in-repo arm still makes grooming branches, so the value still describes something; after it, nothing
  reads it.

- _Approach:_ remove the argument and `isGroomingBranch` with the other pre-flip branch arms, and the two e2e
  expectations that carry it (`e2e/agenda-plan.e2e.test.ts`, `e2e/agenda-passivity.e2e.test.ts`).

- _Captured during:_ `cutover-flip` Task 5.3 (the draft-design rewrite), 2026-11-14 (approved capture).

### `[ ]` **Move delivery's tests that commit work-unit or Candidate records to the branch off the in-repo store**
- _Created:_ `2026-12-01`
- _Id:_ `ccc7b6fc`

- _Observation:_ After `delivery-rename-store` landed (#1417, `c485bb0849`, 2026-12-01), delivery off the branch reads
  rename history from the store, but delivery tests that commit work-unit or Candidate records to the branch still run
  on the in-repo store (`primary.ARC`'s landing report).

- _Approach:_ move those fixtures onto the off-branch store when the in-repo store is removed, so the delivery suite
  exercises the layout ARC ships; list them by the tests that commit `.arc/` records to a fixture branch.

- _Captured during:_ `delivery-rename-store`'s landing report, 2026-12-01 11:16 am CT; placed by `project-manager.ARC`.

### `[ ]` **Remove ROADMAP's regenerable treatment, the `reconcile-regenerable` action and the workflows' dispatch of it**
- _Created:_ `2026-12-01`
- _Id:_ `f5a1db39`

- _Observation:_ `cutover-tracked-state-removal` (CTSR) removes `arc base merge --regenerate-roadmap`, but the
  `--regenerate-roadmap` continuations that `scripts/integration/checkpoint.ts` and `errand-merge.ts` emit for
  `reconcile-regenerable` are not dormant capability arms, as CTSR's spec § 2.5 assumed: `classifyPathTreatment`
  (`lib/evidence-applicability/path-treatment.ts`) still marks ROADMAP `regenerable` for both backends, and merge
  feasibility, base overlap and delivery eligibility read that marking. Nothing produces them in practice: after the
  flip no revision pair carries a tracked ROADMAP, and no local or `origin` branch tracks state (CTSR's re-audit at
  `0a8fa1efac`, 2026-12-01). CTSR keeps the emitters under a named exemption, so until this lands they name a removed
  flag.

- _Approach:_ remove the regenerable treatment of ROADMAP from `classifyPathTreatment` for both backends, the
  `reconcile-regenerable` action and its continuations in `checkpoint.ts` and `errand-merge.ts`, and the workflows'
  dispatch of it, beside the ROADMAP render arms this unit already deletes and the in-repo backend whose layout is the
  last place a tracked ROADMAP could appear. Check merge feasibility, base overlap and delivery eligibility once the
  marking is gone, and drop CTSR's named exemption.

- _Captured during:_ CTSR's pre-activation re-audit; the Owner agreed at 11:42 am CT 2026-12-01 to ask the PM for an
  owner; placed here by `project-manager.ARC`.

### `[ ]` **Drop the `auto-eligible-planning` review value with the legacy local review-gate records**
- _Created:_ `2026-12-01`
- _Id:_ `4e0e0cec`

- _Observation:_ `cutover-tracked-state-removal` removes the planning lane (its D11) but keeps the
  `auto-eligible-planning` value: no stored review record carries it and the store holds no record for PR #932, but one
  legacy local file under `.git/arc/review-gate/operations/` (`operation-57846fd6….json`) still does (CTSR's re-audit,
  2026-12-01).

- _Approach:_ when this unit removes the legacy local review-gate records, drop the value from the review schema with
  them.

- _Captured during:_ CTSR's pre-activation re-audit, 2026-12-01; placed here by `project-manager.ARC`.

### `[ ]` **Retire the in-repo test arm's override helper, and move six review lifecycle cases onto the ref store**
- _Created:_ `2026-12-02`
- _Id:_ `9c5a2968`

- _Observation:_ (1) `__tests__/helpers/in-repo-store-override.ts` sets one environment variable for the process:
  `useInRepoStoreForEach` keeps a single restore callback, so two concurrent tests in a file leave the override set,
  a throwing `afterEach` skips the restore, and an overlapping `withoutInRepoStore` clears a pending
  `withInRepoStore`. No importing file runs tests concurrently today; until the helper leaves with the in-repo arm,
  a file that adopts concurrent tests must not use it. (2) Six cases in
  `integration/review-fan-out-lifecycle.test.ts` test shared behavior only on the in-repo store (the flip's spec,
  A36): "keeps public local receipts and one-pass histories separate for sibling members at one head", "keeps
  prospective next-pass consent out of the terminal response policy" and "completes a failed public local rerun once
  under a new native generation" read in-repo records (a fix check's probes passed them with ref-store assertions);
  "lets an exact-head Owner terminus preempt moved-target applicability without provider spend", "composes member
  status across a state-bound terminal below the current Candidate head" and "drives production composition through
  fallback, carry, selection, settlement, and conjunction" build through in-repo fixtures, the first and third
  failing on the ref store at the helper's direct call of the native binder ("Approve the exact hosted finding
  actions before binding their settlement"), not shown to be a fixture fault. Six more cases there select the
  in-repo store for pre-flip subjects and leave with it.

- _Approach:_ when the in-repo arm leaves, remove the helper and its in-repo siblings
  (`helpers/store/in-repo-ports.ts`, `helpers/store/import-fixture.ts`; review rows F56, F57, F250), move the six
  shared-behavior cases onto the ref store (finding first whether the binder failure is the fixture's), and delete
  the pre-flip-only cases. The record-only successor case in the same file waits on its own Errand capture ("Decide
  whether a performed record-only review response is replaceable on the ref store").

- _Captured during:_ `cutover-flip`'s fix checks (Owner, 2026-11-27 11:24 am and 12:27 pm CT); probes kept with the
  flip's evidence (`fix-check-7.R2/`); routed by `project-manager.ARC` from
  `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entries 36 and 38.

### `[ ]` **Close the cross-backend pin release when the in-repo store goes**
- _Shapes:_ `the in-repo store's removal (the scope's first item).`
- _Created:_ `2026-12-09`
- _Id:_ `44d76f1a`

- _Observation:_ The local review source sweep reads only the selected backend's operations (`local-source-sweep-composition.ts` picks the operations store or the in-flight records by `stateOffBranch`), so a pin whose operation lives on the other backend reads as an orphan and is released, removing its materialization worktree and refs. The backend is chosen per process by `ARC_IN_REPO_STORE`, which only tests set today, so exposure is nil. `frontline-lane-removal`'s version boundary covers the ref backend only (the Owner, 2026-12-09, 8:36 am CT) and leaves the in-repo backend, with this hazard, to this unit; it reopens there if a project comes to need the in-repo backend.
- _Approach:_ Removing the in-repo backend and its override removes the hazard; no separate fix while it stays dormant.
- _Captured during:_ `frontline-lane-removal`'s design review, pass 1 (finding F5).

### `[ ]` **Decide whether the readers kept for old review shapes can go**
- _Created:_ `2026-12-10`
- _Id:_ `35f3f59c`

- _Observation:_ On 2026-12-10, 8:13 am CT, the Owner changed `frontline-lane-removal`'s charter: no version boundary,
  no reset and no `store-format-boundary` unit. A change to a stored machine record keeps reading what older builds
  wrote and tells shapes apart by content. What it cannot keep reading becomes a new kind, on paths no existing kind
  matches, and the old kind stays registered: nothing resumes work from it, and its records are still read as history
  and still counted. An in-flight record that a pin depends on never moves or changes kind; the code owner may approve
  moving another, or dropping an old reader, once the change names who still holds such records and what they lose. So
  small readers for old shapes stay in the code after that unit, right-sizing and `delivery-rebuild-continuity` land.
  `frontline-lane-removal` estimates under 100 lines for its own. Archived units hold old records too, so a reader can
  go only if those records are rewritten or left out.
- _Approach:_ with the other retired review arms this unit removes (`4e0e0cec`, `f56a64e7`), read the `state-storage`
  register for the shapes kept, count who still holds each, and remove the readers nobody needs. Keeping them for good is
  an accepted answer. No date is set.
- _Captured during:_ project-manager.ARC's follow-through on that decision

### `[ ]` **Remove the in-repo arm of session start's rename move offers, which never consults the derived roster**
- _Created:_ `2026-12-16`
- _Id:_ `155f833d`

- _Observation:_ with the in-repo store, session start offers a pending rename move's actions for any branched
  checkout with a pending marker, without the derived roster's ownership row, so two checkouts claiming one design unit,
  or a marker changed after the roster read, still get a forced move offered. Reachable only through a test setting,
  not in an installed project.

- _Approach:_ delete the in-repo arm with the rest of the in-repo backend; the store arm's offer rule is decided in the
  personal § Work Unit capture "Decide what evidence lets session start offer a forced worktree move".

- _Captured during:_ the `rename-move-settlement` Errand, fix check 3's dispositions (Owner, 7:40 am CT 2026-12-16).

### `[ ]` **Remove the title match for Errands opened before entries had IDs**

- _Shapes:_ `Scope: the internal pre-flip machinery it removes.`
- _Created:_ `2026-12-22`
- _Id:_ `74520261`

- _Observation:_ `removePartialOrigin` (`lib/inbox/partial-origin.ts`) still settles an origin that carries a source digest and a title instead of an ID and version, through `legacyOriginCandidates`. Only an Errand opened under partial protection before the storage cutover has one. The path runs on the ref store, so removing the in-repo arms alone leaves it, along with the digest passed by `settleStorePartialCapture` (`handlers/errand-entry-storage.ts`) and the title rule in `drain-inbox.md` § 2.
- _Approach:_ Remove the three together once no such Errand can still be open. `shared-inbox-model` leaves them as they are.
- _Captured during:_ `shared-inbox-model` draft-design, 2026-12-22, from review pass 1 (F24) and a question in the folded `inbox-publication-concurrency` draft.
