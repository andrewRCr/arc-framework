# Spec (`detailed` · `RFC`): Cutover Tracked-State Removal

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)

- **Purpose:** Remove every ARC surface that reads as live but does nothing once planning and operational state leave
  the branch. That means every command, option, hook check, configuration key, CI step, and shipped file a user, a
  project's CI, or `arc --help` would take as working, together with the one-time import and the cutover window's
  tooling and leftovers. It also corrects the one machine-local rule the new layout makes wrong.

---

## Introduction / Context

ARC is moving operational and planning state out of tracked branch files and Git notes into same-repository
`refs/arc/*` behind one storage contract (ADR-035), with a gitignored projection at the familiar `.arc/` paths as the
working copy. The seam work built each store path dark behind a store capability, `capabilities.stateOffBranch`
(`StoreCapabilitiesSchema`, `lib/store/read.ts`), and left the in-repo path beside it. The repository's own state
crosses over in one window: the window's tooling quiesces it, a one-time import copies it into the ref store, and the
flip change switches the backend.

**Prerequisite: the flip.** This change builds on the flip change (`cutover-flip`) as an expected contract, available
once that change has landed on `main`. From its landing:

- `createStore` (`lib/store/create.ts`) builds the ref backend, so every store a command opens reports
  `stateOffBranch` true;
- the projected roots (`.arc/active/`, `.arc/backlog/`, `.arc/completed/`, `.arc/user/`) and the Candidate,
  integration-boundary, and transition records under `.arc/system/.internal/` are untracked, and `ROADMAP.md` is no
  longer stored, so no commit carries a planning artifact;
- every shipped workflow is rewritten onto the store, including the steps that armed the planning auto-merge lane;
- help text that the new backend makes false on commands that keep working is rewritten, base drift names
  integrations from the store's completed records, the store archive records `PR URL` and `Completed`, and delivery no
  longer reads rename transitions from a transitions folder on the branch;
- the cohort kind's write check (`checkCohortDocument`, `lib/store/kinds/cohort/check.ts`) carries
  `cohort.member-sections` (`checkCohortMemberSections`, `lib/store/kinds/cohort/member-section-rule.ts`): a hand
  edit, a write by write-back or `arc save`, refuses when the cohort record's `## Members` names a slug that is not the
  current name of a member of the cohort, live or completed, and a verb's write passes;
- Git notes are retired.

Before the flip lands, `createStore` builds the in-repo implementation alone, so none of this holds yet. This
change's inventory is therefore measured against the flip's implementation and again once the flip has landed
(§ 2.11).

**What the flip leaves.** Some of what the flip makes dead still shows. A verb refuses on every input, an option is
accepted and ignored, a hook check passes vacuously, a CI classifier has nothing to classify, a configuration key
selects nothing, and a shipped merge-gate recipe is built around a planning lane that can no longer fire. Each tells
a user, an installed project's CI, or an agent reading `arc --help` that something works when it does not. The rest
of what the flip leaves dormant is internal: code no production store reaches, which misleads no one and is removed
separately (§ Non-Goals).

## Goals

1. **No refusal-only or inert command surface.** On a store-backed checkout, no registered verb or option refuses on
   every input or acts on nothing, whether or not `arc --help` or the shipped verb index lists it, outside the
   surfaces another change removes or rebuilds (§ Non-Goals).
2. **No check over tracked ARC state.** The pre-commit hook, in both copies, carries no check whose input is a tracked
   ARC state path and no ROADMAP remedy block, and the configuration schema carries no key that only such a check
   read.
3. **No planning lane.** CI classifies no planning lane, the lane-attestation workflow is gone, the review gate's
   planning-only routing is gone, and this repository's CODEOWNERS carries no auto-merge block.
4. **No merge-gate recipe.** No project installs the merge-gate recipe, and nothing installed names it.
5. **No one-time cutover machinery.** The import transform and `arc store migrate --import` are gone (§ 2.7), the
   window's tooling is gone apart from the seal on `arc user load` and the provenance field it added to the in-repo
   composition's result (§ 2.8), and the window's leftovers on disk and in refs, other than the review gate's local
   records (§ Non-Goals), are removed from each of the repository owner's clones that holds them (D5).
6. **No dangling reference.** Nothing that remains names a removed command, option, check, key, or file, except the
   records this change exempts (§ 1) and the documentation site (§ Non-Goals).
7. **No machine-local rule the new layout makes wrong.** A `.internal/` folder in the person's scratch space is not
   machine-local, and a personal key that names one, at any depth, is refused rather than published (§ 2.9).

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Dormant internal machinery.** The in-repo store implementation (`lib/store/in-repo/`), the capability's false
  arms, the seam members' in-repo arms, the branch-tree readers, lifecycle classification and exclusion, and the
  write-context guard (`lib/git/write-context.ts`) stay. They are removed in a separate change,
  `cutover-in-repo-removal`, which lands after this one. Code a dormant arm also reaches stays under § 1's rule,
  among it `runResume`, `runUserClose`, and the ROADMAP render arms.
- **The old decomposition machine** and every module it reaches, directly or through what it calls, stay; a separate
  change, `cutover-decompose-removal`, deletes each with its last caller. That includes the repository arm's handling of
  the `arc decompose` options this change removes: the renderer's `--advance-base` argv
  (`lib/work-unit/decompose-command-renderer.ts`). The options' input-schema fields and option mapping
  (`handlers/decompose.ts`) are the command's input, and so is `"advanceBase"` among the mode keys
  (`DECOMPOSE_MODE_KEYS`, `lib/work-unit/decompose-command-routing.ts`), a module only `cli.ts` and
  `handlers/decompose.ts` import in production; they go with the options under § 1's rule for an option, with the
  handler branches only those fields reach.
- **Notes-specific sync**, the sync-state ref, the notes configuration keys, the suites that target notes, and the
  notes-era `arc user` verbs, `arc user inbox-list` among them, stay; `cutover-notes-removal` removes them. Notes code
  that only the import, or only the import's and the window tooling's test suites, still reach when this change lands
  is not among them, and goes with them (§ 2.7).
- **Strategy and ADR rewrites** stay with `cutover-documentation`, among them retiring
  `strategy-work-organization.md` § Auto-Merge Lane and moving the draft-lock model it holds. This change removes only
  that section's mentions of the merge-gate recipe and its link definition (§ 2.4), and records in ADR-021 that its
  recommended-recipe consequence is retired (D10).
- **The `Context:` footer grammar** and its state-only commit kinds (`lib/commit-check/artifact-resolver.ts`,
  `lib/commit-check/policy.ts`) keep their current behavior.
- **The review gate's local records** under `.git/arc/review-gate/` stay untouched. Which files nothing reads is exact
  only once the import and the in-repo arms are gone, so `cutover-in-repo-removal` removes them.
- **`verify-integrity.sh`'s § 7 Meta-file shape** stays, in both copies. It reads the projected meta files on disk,
  where a hand edit no `arc` command has taken in yet (write-back runs at each command's entry,
  `lib/store/projection/command-hooks.ts`), or one write-back refused and left at its path
  (`decideWriteBackRefusal`, `lib/store/projection/write-refusal.ts`), can still lack its metadata H1 or the closing
  `---` after it.
- **The documentation site** under `docs/` is not edited, including `docs/customization/configuration.md`'s rows for
  the two retired hook keys.
- **What the flip itself changes** (§ Introduction) is not redone here: the help text it rewrites, the workflow
  rewrite, the ROADMAP template's install entries, `verify-integrity.sh`'s ROADMAP presence test, the base-drift
  resolver, and delivery's rename source, which reads the store once state is off the branch
  (`createDeliveryRenameTransitionSource`, `lib/delivery/plan-resolution.ts`).
- **Delivery's commands** stay, with what only they reach: the `arc delivery` group, `arc review status
  --work-unit`, and `arc review terminus accept`. Delivery is paused, and its rebuild (`delivery-rebuild-continuity`)
  decides what becomes of them; this change does not judge them under § 2.1.
- **`archive.cadence`** stays, with both supported arms (D3).
- **`arc merge lock`**, the draft-pull-request hold, stays.
- **`lint:md:descriptors`** stays: it still lints the task-list template, and only its task-list path selector goes
  dead.

## Proposed Design

### 1. The boundary rule

This change removes each **exposed surface** the flip makes refusal-only, inert, or vacuous: a command or option
registration, a hook block, a configuration key, a CI step, a check in a shipped script, an entry in this
repository's CODEOWNERS or `.gitattributes`, or a shipped file. It also removes the one-time cutover machinery once
the window has run (§ 2.7, § 2.8), and corrects the one machine-local rule the new layout makes wrong (§ 2.9). With
a surface goes the code reachable only through it. Code that a dormant capability arm also reaches stays for the
dormant machinery's removal (§ Non-Goals), even when this change removes its last live caller. A removed option takes
its input-schema field and option mapping with it, since the command-input inventory requires every field of a
command's input schema to map to a registered option (`repository-inventory.test.ts`), and with them the code only
that field reached, a handler branch or a file or standard-input read among it. Library code a dormant arm still
reaches through its other inputs stays and no longer receives the option; where it requires a value, the handler
passes the one the option's absence meant. A dormant arm whose only input was a removed field refuses every input
until the dormant machinery's removal.

Removing a surface also removes every reference to it that remains when this change lands: links, remedy and help
strings, examples, test assertions, and prose mentions, in the repository's tracked files outside the documentation
site (`docs/`), among them source, tests, the shipped `arc/` tree, this repository's `.arc/` and `.github/`, and the
root `scripts/`. Exempt from this:

- point-in-time records: an ADR's Context and other invariant sections, dated analyses, completed work units'
  records, and the package changelog, D7's entry among it;
- tests that assert a removed surface is absent, such as a check that a command is no longer registered;
- the dormant code § Non-Goals keeps, and the old decomposition machine, whose references leave with them;
- the `reconcile-regenerable` next action, the `--regenerate-roadmap` argument it emits, and the workflows' dispatch of
  it, which nothing produces after the flip and `cutover-in-repo-removal` removes with ROADMAP's regenerable marking
  (§ 2.5);
- doctrine another change rewrites (§ Non-Goals), where this change removes only the reference and leaves the
  rewrite, so no landing order binds the two.

Each inventory in § 2 states its rule with its known members as examples. The members were found by a census of every
registered command path against the flip's end state (2026-11-10); § 2.11 makes the census complete.

### 2. The inventory

#### 2.1 Verbs and options that only refuse or act on nothing

A registered verb or option goes when, from the flip, its store arm refuses on every input, or accepts the input and
writes or reads nothing it governs. Known members:

- **`arc park`** (`handlers/lifecycle.ts`), with `runPark` (`lib/work-unit/verbs/park-resume.ts`) and
  `lib/work-unit/pointer-record.ts`, which only `runPark` uses. Its store arm refuses; `arc pause` and `arc resume`
  replace it. `runResume` stays (§ Non-Goals).
- **`arc resume --here`**, which refuses toward `arc materialize --here` on every input
  (`lib/work-unit/verbs/pause-handover.ts`).
- **`arc user open`** (`handleUserOpen`, `handlers/user.ts`), which refuses `unsupported` from the flip, and **`arc
  user close`** (`handleUserClose`, `handlers/user.ts`), which has no store arm: it removes
  `.arc/user/<identity>/<name>/` for any valid name, so from the flip it finds no per-work-unit workspace to remove,
  the window having removed them, and given `scratch` it deletes the person's scratch space. `runUserClose`
  (`commands/user/close.ts`) stays, since teardown's in-repo arm reaches it for a unit torn down as abandoned.
  `runUserOpen` (`commands/user/open.ts`) stays while the lifecycle executor's workspace side effect or
  the worktree scaffold's in-repo arm reaches it at the flip's landing, and otherwise goes with `arc user open`.
- **`arc user inbox-mark-execute-bound`** (`handlers/user.ts`), which `arc errand queue set` replaces, and the
  title-keyed inbox operands, which refuse from the flip: `arc user inbox-remove`'s title forms
  (`handlers/user-inbox-remove-store.ts`), and `--inbox-title-file` and `--inbox-entry-file` on `arc errand open` and
  `arc errand link`, with the file and standard-input reads only they reached (`resolveInboxEntryOperand`,
  `lib/inbox-entry-operand.ts`). `--from-inbox` stays, described by its ID form. The check that refuses a title given
  to it stays too, since `arc agenda --errand` relies on it to tell an entry ID from free text
  (`resolveErrandCapture`, `commands/agenda/errand-captures.ts`); only its message stops naming title operands.
  `matchInboxEntryTitle` stays; the notes-sync removal keeps it among its survivors.
- **The write-context classifiers:** `arc plan check` (`handlers/plan.ts`) and `arc housekeep check`
  (`handlers/housekeep.ts`), with their command groups and options, which answer `proceed` on every input from the
  flip, since store writes do not depend on the checkout. Their shipped callers go with them where the flip's
  workflow rewrite leaves them: `draft-design.md`'s preflight and the quick-reference line for `arc plan check`, and
  `drain-inbox.md`'s precondition for `arc housekeep check`. The guard they classify against stays (§ Non-Goals).
- **`arc decompose --advance-base`, and `--finish` given a map,** which the store arm refuses on every input
  (`handlers/decompose-store.ts`): their `cli.ts` registrations, their input-schema fields and option mapping, the
  store arm's refusals, and the mention of `--advance-base` in the shared input schema's error message
  (`handlers/decompose.ts`).
- **Options the store arm ignores:**
    - `arc activate --task`, which its help calls required though the store arm never reads it
      (`runStoreActivate`, `lib/work-unit/verbs/activate-deactivate-store.ts`), with the shipped line that tells
      agents to pass it, the quick-reference template's `arc activate` line;
    - `arc publish --last-completed`, which the store arm never reads, since it derives no retired task field
      (`runStorePublish`, `lib/work-unit/verbs/publish-store.ts`);
    - `arc teardown --force`, which the store teardown never reads: `runStoreTeardown`
      (`lib/work-unit/verbs/teardown-store.ts`) takes the mode from the selected end's rule, and a force flag grants no
      discard authority;
    - `--local` and `--no-fetch` on `arc active in-flight`, and the same pair on `arc errand check`, whose store arm
      reads them only to suppress an unreachable-remote warning its overlap check never raises; the store path fetches
      nothing (`lib/git/in-flight-store.ts`), so there is no network read to skip.

  `arc archive --pr-url` and `--completed` stay: from the flip the store archive writes both fields, `--completed`
  defaulting to the ship day. Delivery's commands stay too (§ Non-Goals).

#### 2.2 The lifecycle hook checks

Every pre-commit hook check whose input is a tracked ARC state path goes, in both copies of the hook (the package's
`arc/system/.internal/githooks/pre-commit` and this repository's `.arc/` copy), with the scripts only it runs and the
configuration keys only it reads. From the flip each passes vacuously: the hook's checks read staged paths
(`git diff --cached --name-only --diff-filter=ACMR`), unstaged modifications (the task-list staging warning,
`git diff --name-only --diff-filter=M`), or unmerged entries (the ROADMAP remedy), and all three sets hold only tracked
paths, so nothing under an ignored projected root reaches a check. Known members, by hook check ID:

- `CHECK[meta-file-shape]`, with `scripts/validate-meta-spec.ts`;
- `CHECK[cohort-consistency]`, with `scripts/validate-cohort-consistency.ts`;
- `CHECK[roadmap-regeneration-assert]`, with `scripts/assert-roadmap-regenerated.ts` and the parts of
  `lib/status/roadmap-regeneration-assert.ts` only it uses (`renderRoadmapFromIndexViewResult` stays for the in-repo
  rename and the executor's ROADMAP effect, which import it);
- `CHECK[roadmap-regeneration-trigger]`, the ROADMAP render-field warning;
- `CHECK[foreign-write-advisory]`, with `scripts/check-foreign-writes.ts`, which already returns on the capability;
- `CHECK[contributor-protected-files]`, with `hooks.contributor_protected_paths`;
- `CHECK[task-list-staging]`;
- `CHECK[task-numbering]`, with `hooks.task_numbering`.

Both keys leave the configuration schema (`lib/config/schema.ts`) and its validator (`commands/config/validate.ts`).
`hooks.contributor_protected_paths` defaults to `active/|backlog/`, which names only projected roots, and the
warning's text speaks of the task lists, work status, and backlog items kept there; a project that pointed the key at
tracked paths loses that warning, and D7's notice names the key.

No result was assurance: the meta, cohort, and task-list rules run as record-kind write checks at every store write
(`meta.field-block` and `meta.stage` in `lib/store/kinds/meta/`, `cohort.purpose` and `cohort.parent` in
`lib/store/kinds/cohort/rules.ts`, and `task-list.segmentation` in `lib/store/kinds/task-list/shape-rules.ts`). The
segmentation check refuses the numeric third segment `CHECK[task-numbering]` looked for, which the scanner's
`ParentTaskIdSchema` marks malformed, and the hook's pattern no longer matches today's backticked task markers. The
cohort check's orphan member-section rule moves to the cohort kind at the flip as `cohort.member-sections`
(`checkCohortMemberSections`, `lib/store/kinds/cohort/member-section-rule.ts`, which `checkCohortDocument` runs), and
refuses a hand edit whose `## Members` names a slug that is not the current name of a member of the cohort, live or
completed. The advisory reporter the hook's script calls, `reportOrphanCohortMemberSections`
(`lib/store/kinds/cohort/member-section-report.ts`), has no other caller, so it goes with the script, with its unit
test; the module's heading parsers stay for the rule and the member-heading writer (`member-heading-writer.ts`).

#### 2.3 The CI planning classifier and the review gate's planning routing

Everything that exists only to classify a change as planning-only by its tracked paths goes. From the flip no planning
artifact is tracked, so the classifier (`classifyPlanningPaths`) answers `planning` only for a diff that is empty or
changes nothing but planning paths. That answer grants nothing: such a diff changes no code, the flip's
workflow rewrite drops every step that armed the auto-merge lane, and `main`'s ruleset requires only `ci-ok`, not the
lane attestation's `arc-lane` status. Known members:

- `isPlanningArtifactPath` and `classifyPlanningLane` (`lib/change-facts.ts`, whose rest survives); removing the first
  drops the surviving `isIntegrationTargetPath`'s exclusion of the paths it named, which from the flip no diff
  carries;
- `scripts/classify-change.sh`'s `lane` and `planning-lane` commands, and `ci.yml`'s lane wiring; the script's other
  commands (`classify`, `tree-hash`, `decide`, `portability`, `integration`, `duplicate-push`) stay;
- `.github/workflows/arc-lane-attestation.yml` with what only it runs, among it the live-pair check
  `confirm-live-change-pair.sh` (`system/.internal/scripts/`, both copies) with its `init-recipe.json` entry, manifest
  entries, scripts README entry, and tests;
- `arc review planning-lane` (`handlers/review.ts`);
- the planning-grooming command (`scripts/review-gate/policy/planning-grooming-command.ts` and
  `scripts/review-gate/core/planning-grooming-command-schema.ts`), with its registrations and mentions, among them
  `handlers/review-request-schema.ts`, `scripts/review-gate/core/register-review-schemas.ts`,
  `review-command-envelope-registry.ts`, `review-command-mode.ts`, `runtime/project-identity-remedy.ts`,
  `command-input-infrastructure-policies.ts`, `cli.ts`, and `lib/cli-help-content.ts`;
- the planning lane's routing input (D11): `planning-grooming` leaves `SurfaceAuthoritySchema`
  (`scripts/review-gate/policy/routing-schema.ts`), and with it the auto-eligible arm of `reduceReviewRoutingBase`
  (`scripts/review-gate/policy/routing.ts`), the only producer of the `auto-eligible-planning` reason, and
  `LocalReviewRoutingInputSchema`'s refusal of a `planning-grooming` surface authority, whose remedy names the removed
  command. `auto-eligible-planning` stays in `CoreRoutingReasonSchema`, with its entry in
  `scripts/review-gate/policy/routing-reason-facts.ts`, as a reason a legacy local review requirement carries (D11);
- this repository's CODEOWNERS auto-merge block (`.github/CODEOWNERS`, "Auto-merge lane: per-WU / per-cohort planning
  artifacts (UNOWNED)"), which matches nothing once planning artifacts are untracked, with the file's header comment,
  which describes the auto-merge lane, rewritten to describe the ownership that remains.

The lane-attestation workflow goes in the same change as `arc review planning-lane`, with
`review-gate-workflows.test.ts`'s assertions on it. Among the references that remain,
`.arc/reference/strategies/project/strategy-review-projection.md` describes the attestation workflow's
`review-projection/` skip as live and lists its guard among the retirement steps, and `TECHNICAL-OVERVIEW.md`
§ 3 Infrastructure's merge-gating entry describes the `lane` output, the CODEOWNERS reviewed lane, and planning pull
requests auto-merging.

#### 2.4 The merge-gate recipe, whole (D10)

The recipe goes in both copies (the package's `arc/` and this repository's `.arc/`): its README and CODEOWNERS
template under `reference/templates/arc/merge-gate/` and `system/workflows/arc/supplemental/setup-merge-gate.md`, with
their `init-recipe.json` entries and whatever onboarding offer of the recipe the flip's rewrite leaves. With them goes
every installer, manifest, and test entry that names a recipe file, among them their entries in this repository's
`.arc/system/.internal/manifest.json`, which `arc health` reports missing once a file is gone, and
`review-gate-workflows.test.ts`'s assertions that the recipe ships. The references that remain go too, among them
§ Auto-Merge Lane's mentions of the recipe in `strategy-work-organization.md` and its link definition, the recipe's
entry in `reference/templates/arc/README.md`, the links in `draft-design.md`'s "Ship instead of pause" and in
`initial-setup/01_verify-and-configure.md` where the flip's rewrite leaves them, and the coupling audit's path entry
(`lib/coupling-audit/surface-classifier.ts`). ADR-021's Consequences, which name the recipe ARC owns, take a dated
amendment recording its retirement (D10). The shipped recipe calls `arc review planning-lane` in a project's CI
classify job, so the command (§ 2.3) and the recipe go together, with D7's notice.

#### 2.5 The ROADMAP's remaining visible paths (D6)

The ROADMAP conflict remedy and every surface that installs or invokes it go in one change:

- `arc hook-remedy-roadmap-conflict` (`scripts/remedy-roadmap-conflict.ts`,
  `lib/status/roadmap-conflict-auto-remedy.ts`);
- `arc base merge --regenerate-roadmap`, with base merge's remedy application (`conflictRemedy` in `handlers/base.ts`,
  `scripts/base/merge.ts`, and `scripts/base/merge-composition.ts`), which imports the remedy library, as the window's
  tooling does (§ 2.8, § 3);
- the pre-commit hook's remedy block in `CHECK[merge-conflict-markers]`, both copies;
- the merge driver that `arc init`, `arc join`, and `arc update` install (`ROADMAP_MERGE_DRIVER_COMMAND`,
  `lib/setup.ts`) with its attribute writer, and this repository's `.gitattributes` line
  `.arc/backlog/ROADMAP.md merge=arc-roadmap`;
- the hooks `README.md`'s remedy text, both copies.

The references that remain go with what they name, among them the `regenerable-refused` stop in
`integrate-work-unit.md` and `run-errand.md`, which goes with the remedy.

`arc status --project --staged` and its `--write`, which refuse on every input from the flip
(`handlers/status/views.ts`), go too, with the staged render only they reached (`handleStagedProjectStatus`, and
`resolveStagedTransitionOverlays` once the assert check is gone) and the references that name them: the rerender
command in `strategy-concurrent-work.md`, and the markdown contract's ROADMAP remedy (`lib/markdown/contracts.ts`),
which leaves its derived-readiness diagnostic with no remedy. Neither option installs or invokes the remedy, and no
surface of the remedy names either, so they need not share its change.

The `reconcile-regenerable` next action, the `--regenerate-roadmap` argument it emits
(`scripts/integration/checkpoint.ts`, `scripts/integration/errand-merge.ts`), and the workflows' dispatch of it stay
under § 1's exemption. No capability arm guards them: `classifyPathTreatment`
(`lib/evidence-applicability/path-treatment.ts`) marks ROADMAP `regenerable` for both backends, and merge feasibility,
base overlap, and delivery eligibility read that marking. Nothing produces them, though, since no revision pair a
checkpoint or Errand merge reads carries a tracked ROADMAP after the flip (D6). `cutover-in-repo-removal` removes the
marking, the action, its continuations, and the dispatch.

#### 2.6 Shipped scripts

A check in a shipped script goes when, from the flip, it refuses on every input, acts on nothing, or passes
vacuously; the census (§ 2.11) finds any. None is known: the flip removes `verify-integrity.sh`'s ROADMAP presence
test, and the script's § 7 Meta-file shape stays (§ Non-Goals).

#### 2.7 The import

`arc store migrate --import` and the import transform (`lib/store/ref/import/`) go once the window has run, with the two
constants `lib/store/ref/migrate-layout-build.ts` imports from it, whose exclusion of the import's transient refs goes
with the transform, and the import transform's test files. Code that only the transform reaches when this change lands
goes with it. If notes sync is gone by then, that code includes notes helpers, such as `mergeCrossWuFromNotes`
(`commands/user/save-load.ts`) and `projectManifest` (`lib/user-sync/projection.ts`), and the notes writers the import's
and the window tooling's test suites use to seed notes (`runUserSave` and `runUserLoad`, with the notes code they reach)
go too, when those suites are their last callers. The import serves this repository alone, which ran it in the window.
The other projects that track ARC state under the state roots named below (CineXplorer, `arc-portfolio`,
`bookstore-app`, and a TaskFocus branch) predate the store: the two read, CineXplorer and `arc-portfolio`, carry ARC
from before its command-line tool, with no `.arc/system/` and no build that could run the import, which reads tracked
records through the in-repo store (`lib/store/ref/import/source.ts`). They migrate by hand on the base branch, as
CineXplorer's plan does: save `.arc/` outside the repository and remove every file Git does not track under it, the
personal files under `.arc/user/` among them (A1); move `.arc/` to `.arc-legacy/`, the name the steps below look for,
and commit the move, since `arc init` meets the refusal below while `HEAD` still tracks the roots; install ARC fresh
with `arc init` and commit the install, since `runInit` (`commands/init.ts`) commits nothing; carry the wanted state
across; and publish both, the base with `git push` and the store with `arc sync`, which pushes the branch only where
`arc.pushInterlock` is not `manual`, its default (`decideWorktree`, `handlers/sync.ts`; `DEFAULT_PUSH_INTERLOCK`,
`lib/config/resolved-settings.ts`), so the branches of other clones recover onto them. So removing the import from later
builds takes nothing from any project. The import keeps two capability-false arms live, `readRepositoryIdentity`
(through `lib/store/ref/import/entry.ts`) and `readRepositoryCandidateSupersessionChain` (through `import/review.ts`);
they stay for the dormant machinery's removal.

The refusal that meets a checkout whose `HEAD` still tracks a file under the state roots (`trackedStateRefusal` and
`TRACKED_STATE_ROOTS`, `lib/store/selection.ts`: `.arc/active/`, `.arc/backlog/`, `.arc/completed/`,
`.arc/system/.internal/candidates/`, and `.arc/system/.internal/transitions/`) tells three kinds of checkout apart, as
it does now, by whether the repository holds the project registry ref (`storeImportedHere`), which the import and a
fresh `arc init` both write (`mintProjectIdentity`, `commands/init.ts`), and, where it does not, by whether the base
branch still tracks state. Its opening line says whether the repository holds a store, not that one was imported, since
a fresh install writes the same ref. Each kind gets a remedy it can follow:

- **A project whose base branch still tracks state** has not migrated; no checkout of this repository takes this arm.
  Its remedy names the hand migration above, run on the base branch, and no longer the import, which no project known
  to meet it can run. Moving `.arc/` takes every file the project's ignore rules keep under it, the personal files
  under `.arc/user/` and drafts alike, to a path no ignore rule covers, so the remedy saves `.arc/` outside the
  repository and removes those files first, and neither the move's commit nor the install's holds one (A1).
- **The base branch** takes the steps below as any live branch does, with the updated base as its host tip, so a
  commit only the checkout holds is kept.
- **Any other live branch** was cut before its base moved: this repository has none left, and a project migrated by
  hand keeps its open branches, such as CineXplorer's. Its steps stop naming the window's branch comparison and
  checkout steps, which read the window's hold under `refs/arc-window/` (`readWindowHold`) and so refuse on any build
  once the window's close has removed it (`closeWindow`).

For both, the remedy changes nothing in the refused checkout and publishes nothing. The work moves to a new worktree, so
an attempt that fails or is abandoned is undone in Git by removing that worktree, its branch, and the branches pinning
the tips, and the refused checkout keeps every byte it held, its index and the files Git ignores included, until its
owner retires it. The store is the repository's, not the worktree's (`readRefRepository`,
`lib/store/ref/repository.ts`), so what a pull brought and any record already carried stay after that removal: each
attempt pulls again, and carrying resumes from the store's records as they stand. This section fixes that guarantee and
the steps' order and checks, not their command lines, which run in a POSIX shell, Git Bash on Windows included, without
GNU-only options, and which task 2.1.b's tests prove. The steps name the base as a placeholder the user fills in,
usually `main`: a branch cut before a hand migration holds no ARC configuration to read it from, and the configuration
reader supplies `main` for an absent `branch.base` (`lib/config/schema.ts`), so a guess could name a branch that never
migrated. In order:

1. **Pin the tips.** Pin the local tip, and fetch the host tip and the base's tip from the remote by branch name, so
   that neither the clone's fetch settings nor the branch's upstream, which can name the base, chooses them; pin each
   under a name no later fetch moves, a branch each, and use those names in every later step. Each tip fetched is the
   remote's branch of exactly the name asked for, at the commit its lookup reported, so a branch whose name is itself a
   full ref, which Git also matches to the short name, cannot stand in for it: a host branch the remote reports absent
   skips that merge, an absent base or a lookup that fails stops the steps rather than reading as absent, and so does a
   fetch that brings another commit.
2. **Integrate in a new worktree**, a full checkout on a new branch at the pinned local tip. A new worktree takes the
   refused checkout's sparse settings, under which the removal below leaves a state file outside the cone tracked, so
   the new worktree turns them off first, leaving the refused checkout's own in place. Merge the host tip; remove every
   tracked path under the state roots and commit the removal; then merge the base. An unmerged path under the state
   roots, at either merge, resolves by deletion, since its content is in history and in the refused checkout. On a
   project migrated by hand, `.arc/` and `.arc-legacy/` take the base's content whole once the base is merged, since a
   branch's edit to a legacy file outside the roots follows the move into `.arc-legacy/` without a conflict and the move
   leaves a rename/delete at each path it took out of the roots; a conflict there at the host's merge, which brings the
   move where the host tip holds it, as the base branch's does, resolves the same way. The take is committed, with the
   merge where the merge stopped, and in a commit of its own where the merge met no conflict and committed itself. The
   branch's own edits there stay in history. Every other conflict is an ordinary one.
3. **Check.** `HEAD` tracks nothing under the state roots; the pinned local and host tips are ancestors of `HEAD`, so a
   merge option such as a configured squash cannot leave one out unnoticed; and, on a project migrated by hand, the
   `.arc/` and `.arc-legacy/` trees `HEAD` holds are the base's, compared as trees, which no diff driver the project
   configures can answer for. A failed check is met by removing the worktree and its branch and starting again, which
   pins the tips afresh.
4. **Finish there.** Pull the store without publishing (`arc status --fetch --skip-projection`), on every attempt, since
   an earlier one may have left a partial pull: `git fetch` with its default refspec does not bring the store's refs,
   and `arc sync` publishes the store (`finishStoreSync`, `handlers/sync.ts`). That pull exits 0 even when it is
   incomplete, naming the failure among its warnings, where a store ref that failed to update appears only as a notice
   (`pullStoreStatus`, `handlers/status/store-locus.ts`), and says nothing where there was no store to pull, so it is
   confirmed twice: its report carries no warning, any warning stopping the steps until it is read, since on a retry a
   registry an earlier attempt pulled answers the second check whatever this pull did; and the refused command, run
   again in the refused checkout, where the refusal is thrown before the projection starts and so writes nothing
   (`registerProjectionHooks`, `lib/store/projection/command-hooks.ts`), now opens by saying the repository holds a
   store, which it reads from the registry the pull brought (`storeImportedHere`). A store a hand migration has just
   published may hold no work unit; where one is known to be stored, it is then resolved there too
   (`arc status <slug>`), which publishes nothing. Carry the wanted changes into the store's records: committed ones
   from history, listed by commit (`git log -p --diff-merges=separate --full-history <base>..<local tip>` and
   `<local tip>..<host tip>`, over the state roots and `.arc/user/`) rather than by comparing tips, which hides a change
   a later commit reverts, with each merge shown against each parent whatever `log.diffMerges` sets, since a plain
   listing hides a change a merge alone made and a combined one hides a merge that keeps one parent's side of one hunk
   and the other's of another, and with every parent followed, since a listing limited to paths drops a side branch
   whose edit a merge discarded; and uncommitted ones from the refused checkout's files and from its index, read without
   changing either, every staged version, a conflicted entry's included, since a staged version can differ from both the
   commit and the file. The steps end there. Running the refused command in the new worktree, following the remedy any
   further refusal names, and publishing the branch are separate decisions, since the refused command can itself
   publish: `arc sync`, refused over tracked state like any other command, pushes the store, and the branch too unless
   `arc.pushInterlock` is `manual`, under the new branch's own name (`pushWorktreeBranch`, `lib/git/push-worktree.ts`),
   which leaves the host branch and its pull request where they were. Pushed to the host branch by its full ref name
   instead, the new branch fast-forwards it, keeping its history and pull request; the exact-name lookup then confirms
   that the host branch holds the new branch's tip, since a push to a full ref name that has gone can update a branch
   named like it. The refused checkout is retired once nothing in it is wanted.

Its tests, none of which has a `refs/arc-window/` ref, each first show that every edit a flag hides is hidden from
`git status`, then follow the steps as the refusal prints them, with the placeholders filled:

- a live branch of a project migrated by hand, in a clone with no store, whose state remote holds a known work unit. The
  base was migrated by hand as above, its move and its install committed, and the base published with `git push` and the
  store with `arc sync`; the branch edits several state files, adds one, and edits a legacy file outside the roots; a
  host-only commit adds a state file and tracks a file at a path the refused checkout ignores. The refused checkout is
  sparse, its cone leaving out a state file the branch tracks, and holds an edit the assume-unchanged flag hides, a
  staged edit that differs from the working tree, an untracked and an ignored file under the roots, a personal file
  under `.arc/user/`, and a pending edit outside the roots. After the steps the refused checkout is byte for byte as it
  was, its files, ignored ones included, its index, and its sparse settings; no remote ref moved; and in the new
  worktree `HEAD` tracks no state, both tips are ancestors, `.arc/` and `.arc-legacy/` match the base's, the refused
  command, run again in the refused checkout, says the repository holds a store, the known work unit resolves, and the
  refused command, `arc status`, then succeeds;
- the same branch with a squash merge configured for the new branch, where the check reports the host tip missing;
- a base checkout of a project migrated by hand, behind its update and holding a commit of its own that edits a state
  file, adds one, and edits a legacy file outside the roots, with an edit the skip-worktree flag hides and an ignored
  file under the roots, whose state remote holds the fresh install's registry and no work unit: the checkout is
  unchanged, and in the new worktree `HEAD` tracks no state, both tips are ancestors, `.arc/` and `.arc-legacy/` match
  the base's, the pull's report carries no warning and the refusal, run again, says the repository holds a store, and
  `arc status` succeeds;
- the same base checkout with no store on its state remote, whose pull reports nothing: the refusal, run again, still
  says no store is present, so the steps stop there;
- a retry after an attempt that pulled the store, where a store ref the remote has since moved fails to update: the
  refusal, run again, still says the repository holds a store, the pull's warnings name the ref, and the steps stop
  there;
- a project whose base branch still tracks state, whose remedy names the hand migration and not the import; following it
  on the base branch, which holds a personal file under `.arc/user/` and a draft another of its ignore rules keeps under
  `.arc/` (A1), the move's commit holds neither and moves `.arc/` to `.arc-legacy/`, `arc init` and then `arc status`
  succeed, the install's commit holds neither and tracks nothing under the state roots, and once `git push` has
  published the base and `arc sync` the store, under the default `arc.pushInterlock`, a second clone's checkout of the
  base holds `.arc-legacy/` and tracks nothing under the state roots, and its pull brings the store's registry, with no
  work unit.

The review mapping goes with the import, as far as only the import reaches it. `mapReviewRecords`
(`lib/store/kinds/review/mapping.ts`) has one production importer, `arc store migrate --import`
(`commands/store-migrate.ts`), so it goes with the mapping modules only it reaches, and their tests. The modules that
live review code also reaches stay, among them `mapping-outcomes.ts`, whose `mapReviewAttempt`
`scripts/review-gate/lane-progress-outcomes.ts` calls, and `mapping-sources.ts`, which `mapping-outcomes.ts` imports.
The surviving tests that seed stored review records through the mapping (`__tests__/fixtures/review-family-access.ts`
and the tests that use it or a removed mapping module) write those records into the store directly instead, each through
its kind's writer under `lib/store/kinds/review/`. The mapping writes five review kinds: evidence, outcome, and decision
records (`createReviewEvidencePort`, `createReviewOutcomePort`, and `createReviewDecisionPort`), and Candidate and
integration-boundary records (`writeCandidateRecord` and `writeSubmissionBoundary`). A test that calls one of the
mapping's converters takes a literal record instead.

#### 2.8 The window's tooling

What the window's tooling change (`cutover-window-tooling`) lands on `main` ahead of the window goes after the window,
since nothing runs it again. That change is an expected contract, available once it has landed; its specification sets
the exact set, and the census (§ 2.11) takes it from the merged source. Its known members are the quiesce check with its
record and hold under `refs/arc-window/`, its recompute after the import, and its last read of `origin/main`'s tip; the
abort's restore; the worktree lock step; and Stage 1, the rehearsal of the window's mechanics on full copies of the
repository, with its copy driver, accounting case, and chain comparison. The chain comparison reads Candidate chains
through `readRepositoryCandidateSupersessionChain`'s in-repo arm, so it goes here, before the dormant machinery's
removal. The tracked-state refusal stops naming the window's branch comparison and checkout steps, which need the hold
the window's close removed, and gives steps that need none of it (§ 2.7). The sealing guard's reach to `arc user load`
(`runUserLoad`), which the window's tooling adds, is not one-time: it refuses every load until the notes commands are
deleted (§ Non-Goals), so it stays while they are registered; once they are deleted, it goes with `runUserLoad` under §
2.7. The provenance field the tooling added to the in-repo composition's result (`ComposedLifecycleIndexResult`,
`lib/work-unit/composed-lifecycle-index.ts`) stays: it belongs to that composition, which the dormant machinery's
removal deletes.

#### 2.9 The machine-local pattern for `.internal/` (D4)

`MACHINE_LOCAL_PATHS` (`lib/store/registry.ts`) narrows to the identity root's `.internal/`, dropping
`<identity>/*/.internal/**`. `malformedKeyProblem` (`lib/store/ref/path-admission.ts`) keeps refusing a personal key
that names a `.internal` folder, and its check widens from the key's first two segments to every segment, so
`scratch/a/.internal/x` is refused as `scratch/.internal/x` is. The import already keeps a personal path with
`.internal` at any depth off the store (`lib/store/ref/import/personal-disk.ts`). The refusal names the remedy: keep
private files outside the repository, since `.internal/` at the identity root is ARC's. The check also runs when a
stored key is read or decoded (`checkRefKey`, `storedKeyProblem`), so a personal record saved under a deeper
`.internal/` folder between the flip and this change would become unreadable, at its tip and in every comparison
over its history: the census at the flip's landing and this change's verification confirm that no personal ref holds
such a key, at its tip or in its history, and one found is a design question routed back to this specification. The
census reads each commit's tree with Git rather than through a store listing, which skips a key the widened check
refuses, and decodes each personal document's stored path to its key, whose last segment carries the owner's suffix
(`<person>/<key>.<person>`, `lib/store/registry.ts`), before checking every segment. It walks each ref's history
through the parent lines of the raw commit objects (`git --no-replace-objects cat-file commit`) and reads each
commit's tree from its own `tree` line, ignoring replacement objects there too (`git --no-replace-objects ls-tree`),
since a graft file or a replacement ref rewrites the history Git's own walk
reports while the repository still reports full history; a parent it cannot read, as in a shallow copy, leaves the
census incomplete. A checkout still on a build from before this change can store such a key until it merges base; no
store-arm writer places a `.internal` folder below the identity root's own, so that gap is accepted. Before the flip,
though, the integration checkpoint's workspace arm kept its records in `<identity>/<work-unit>/.internal/`
(`integrationCheckpointLocation`, `scripts/integration/checkpoint-store.ts`). Once the pattern narrows, such a folder
left on disk is projected like any personal file and holds up its checkout's retirement
(`observeUnprojectedPersonalFiles`, `lib/store/projection/removal-residual.ts`), so the census at the flip's landing
confirms that no checkout of the owner's holds a `.internal` folder below the identity root's own, and one found is a
design question routed back to this specification.

#### 2.10 The window's leftovers on disk and in refs (D5)

A step run by hand at the end of this change's implementation, after the census at the merged head and before
verification, with the repository's owner present and no shipped code, removes
the window's leftovers on each of the owner's clones that holds them. It runs only after the window has
imported the artifacts of the delivery work held at planning (`delivery-rebuild-continuity`), which the window reads
from that work's planning branch:

- the six local residue refs, as of 2026-11-10: `refs/arc/recovery/delivery-state/ea-terminal-841ddb632-rev54`,
  `refs/arc/bootstrap/delivery-native-stack-composition/pre-member7-adoption`, the three refs under
  `refs/arc/delivery-candidates/d2f24ab2-f5b2-4702-a545-3356082fa379/` (`companion-conservation`,
  `external-dependency-authoring`, and `refusal-contract-and-floor`), and `refs/arc/user/andrew/errands-remote`; the
  `delivery-candidates` namespace stays live in code (`residue-reaping.ts`, `git-materialization.ts`);
- any hold under `refs/arc-window/` the quiesce check leaves once the window completes;
- leftover machine-local `STATUS.USER.md` files, whose only remover in code is the user-surface migration the dormant
  machinery's removal deletes;
- the local `merge.arc-roadmap.*` configuration the merge driver's installer wrote, which `arc init`, `arc join`, and
  `arc update` write in any clone until this change removes the installer (§ 2.5). The configuration is the clone's,
  shared by all its worktrees, so an install or update run later from a worktree still on a build from before this
  change writes it again. That is accepted: the driver serves only `.arc/backlog/ROADMAP.md`
  (`ROADMAP_MERGE_ATTRIBUTE`), which the flip removes from the tree, so from the flip no merge reaches it. A project
  installed from a build between the flip and this change keeps the configuration and its attribute line for the same
  reason, and D7's notice names the driver's retirement.

#### 2.11 The census

The inventory is measured three times. Before the task list is generated, the census runs against the flip's
implementation while it is under way, at its branch head, and the task list is built from it. Once the flip has landed,
implementation begins by re-running the census against the flip as merged and amending the task list in place: a new
member a rule here covers joins that rule's tasks, and a member that has gone leaves them. At this change's verified
head, with `main` merged in, it runs a last time, as a success criterion. The census walks every registered command path
and option, every hook check, every configuration key, every CI workflow step, every check in the shipped scripts, this
repository's CODEOWNERS and `.gitattributes` entries, every `init-recipe.json` entry, and what the window's tooling
landed (§ 2.8) against the flip's end state, and places each refusal-only, inert, or vacuous surface it finds under
§ 2's rules or in another change's share (§ Non-Goals). A member it finds that no rule here covers is a design
question, routed back to this specification. Its run at the flip's landing also confirms that no personal ref holds a
key with a `.internal` segment, at its tip or in its history, and that no checkout of the owner's holds a `.internal`
folder below the identity root's own (§ 2.9), and that `cohort.member-sections` refuses a hand edit naming an orphan
member section (§ 2.2); a finding otherwise is a design question routed back to this specification.

### 3. Ordering within the change

- **The window's tooling goes first,** before or with the import and the ROADMAP remedy library, since it imports
  both: the import transform's readers (`readImportParkedSources` and `resolveImportBranchTip` among them) and
  `applyRoadmapConflictAutoRemedy` (`scripts/cutover-window/rehearse-merge.ts`).
- **The ROADMAP remedy lands as one change** (D6), since the hook's block falls back to
  `arc hook-remedy-roadmap-conflict` through `run_arc_cli` when the tree has no remedy script. The other hook checks
  removed here carry no such hazard: each runs inline, skips with a notice when its script is missing, or swallows
  the failure.
- **The lane-attestation workflow and `arc review planning-lane`** go together, with their test assertions.
- **The recipe and `arc review planning-lane`** go together (§ 2.4). Each recipe file leaves with its install-claim
  entry where one exists, and its remaining links leave in the same change, since CI's link audit (`lint:arc:links`)
  fails on a dangling one.
- **Removing `isPlanningArtifactPath` edits `isIntegrationTargetPath`** in the same change.
- **This change lands before the in-repo implementation's removal,** since `runStoreMigrate` (`lib/store/create.ts`)
  builds the import's source through `createStore`, and the import and the window's tooling reach the in-repo arms.
- **It builds after the flip lands** and needs no store-read move of its own first: the flip moves base drift onto
  the store, and delivery's rename source reads the store.
- **It lands before the product-renames sweep starts,** which waits on it: the rename of ARC's user-visible terms
  (work unit to design unit, among others) across CLI verbs, output and help, file names, documentation, and shipped
  prose.

### 4. Settled decisions

Settled 2026-11-10 unless marked otherwise. D1 and D9, which placed and named the internal collapse, are recorded with
that change; D8, the stop rule for this specification's planning review, governs the review rather than the design.

- **D2. The boundary and this change's size.** `assess-boundary-fit` returned a cut-map: this change keeps what reads
  as live (§ 1), and the internal collapse is a separate change (Owner, 2026-11-10; split by hand at this
  specification's entry rather than at the flip's landing, since a hand split runs none of the unrehearsed
  decomposition procedure). This change stays one above the project's mark of about 10,000 changed lines by the
  Owner's explicit decision. The census before task generation (2026-11-17, against the flip's branch head
  `9d7f885774`) measures about 39,000–41,000 changed lines: the window's tooling about 13,550, the import about 9,100
  and the review mapping only it reaches about 2,800, the command surface about 7,400, the hook checks and the ROADMAP
  remedy about 5,000, and the CI lane, the recipe, and the repository entries about 1,700. `assess-boundary-fit`, run
  again on the task list's skeleton, found the one-time machinery, about 25,000 of those lines, separable, and the
  Owner kept the change whole (2026-11-17). Apart from the review records' test seeding (§ 2.7), that machinery's
  removal is pure deletion of self-contained subsystems, which the build, both type checks, the test tiers, and the
  reference search check mechanically; the rest, about 15,000 lines, is reviewed a phase at a time. A change of its
  own would cost another planning pass, a second review, and a landing order, and would not shrink the subsystem a
  reviewer must check, the reason the Owner accepted for keeping the notes-sync and old-decomposition deletions whole.
  A delivery plan is not available: delivery is paused (§ Non-Goals). Moving
  the import to the collapse would also leave `arc store migrate --import` visible until then. The census re-measures
  at the flip's landing (§ 2.11). _ADR:_ `none`, temporary: the split holds until both changes land.
- **D3. `archive.cadence` stays.** `spec-seam-locus.md` A26 reads both arms, and the flip keeps integrate's dispatch.
  Retiring the key at the flip is rejected; only its in-repo-only readers go, with the dormant machinery. The store
  path's `wrong-cadence` refusal (`scripts/review-gate/readiness-store.ts`) stays. _ADR:_ `none`, tactical; its record
  is A26.
- **D4. The `.internal/` pattern** (§ 2.9). Agents keep private files outside the repository and `.internal/` at the
  identity root is ARC's, so nothing needs a private folder inside `scratch/`. On a public state remote, though, a
  file placed in a `.internal/` folder in `scratch/` expecting privacy would be published for good, at any depth: ARC
  treats `.internal/` as machine-local (the identity root's, and before the flip each workspace's), and the import
  keeps one off the store at any depth. Other dot-named folders carry no such meaning, and the store keeps them as
  scratch. So the key check fails closed at every segment. That is a documented exception to the storage contract's
  rule that anything goes in `scratch/` (`spec-storage-contract.md` D5), and the refusal names its remedy. _ADR:_
  `none`, tactical; it refines a rule recorded in a specification, not an ADR.
- **D5. The residue refs are local only.** `origin` holds only `refs/arc/user/andrew/errands`, which is live until the
  import deletes it there and locally, so the removal is the hand-run step of § 2.10, run on each of the owner's clones
  that holds them; no other project holds them. The held delivery work's spike branch,
  `spike/delivery-rebuild-continuity-model`, is not removed here; it goes when that work unit archives. _ADR:_ `none`,
  a one-time cleanup.
- **D6. The ROADMAP remedy lands as one change** (§ 2.5). The hook's block runs the remedy on every commit under
  `arc-in-git`, not only on a ROADMAP conflict, and falls back to the CLI command when the tree has no remedy script,
  so a hook left calling a CLI without the command would fail every commit. No live caller reaches that fallback: this
  repository's `.husky/pre-commit` runs each branch's own tracked hook, which finds the remedy script in the same tree;
  CineXplorer's legacy hooks (`.githooks/`) call neither the command nor `arc`; and no other project carries the
  shipped hook before the public release. The flag's case is the same: on `main` after the flip nothing produces a
  regenerable conflict, since each pre-flip branch takes ROADMAP's deletion when it merges. _ADR:_ `none`, a landing
  order.
- **D7. The notice.** An entry in the package changelog (`packages/arc-framework/changelog/versions.json`) names
  among its breaking changes the retired merge-gate recipe, the removed commands and options, the retired
  configuration keys, the retired ROADMAP merge driver, and the hook change, with no compatibility alias, per the
  pre-public-release posture. It is keyed by the version the package's `package.json` names when this change lands.
  `arc update` shows only entries keyed after a project's installed version, up to and including the version it moves
  to (`filterChangelogRange`), so the first release that ships this change re-keys the entry if it publishes a
  different version, a prerelease among them. _ADR:_ `none`, a release-note convention.
- **D10. The merge-gate recipe retires whole** (Owner, at the draft's design review). Its README, CODEOWNERS
  template, and `setup-merge-gate.md` serve only the planning auto-merge lane, which has nothing to classify once
  planning state is untracked, and nothing in ARC depends on what it installs. `arc merge lock` stays. _ADR:_ covered
  by ADR-035, under which the classifiers that exist only because state rides code history can be deleted; the
  recipe is the planning lane's, so retiring it carries the lane's retirement through rather than changing what
  ADR-021 decided. Its Consequences say ARC owns "a recommended recipe", which stops being true when this change
  removes the recipe, so this change records that in ADR-021 as a dated amendment citing ADR-035. ADR-021's passages
  on its lighter merge gate are amended or superseded in the strategy and ADR rewrite.
- **D11. The planning lane's routing input leaves; its stored reason stays** (§ 2.3). `planning-grooming` exists only
  as the input a caller asserts for the planning lane, and no stored record carries it, so it leaves
  `SurfaceAuthoritySchema` in place, with no alias, under the pre-public-release posture; every schema that embeds
  the enum changes with it, among them `ReviewRoutingFactsSchema`. `auto-eligible-planning` is different: it is
  recorded evidence. A project routing promotion (`applyProjectPromotion`, `scripts/review-gate/policy/routing.ts`)
  can lift the exempt planning decision to a `recommended` obligation while keeping its reasons, and a standard-review
  requirement (`ReviewRequirementV2Schema`, `scripts/review-gate/core/gate-contract-v2-schema.ts`) then carries the
  reason inside the content its `requirementId` digests. This repository holds one such requirement, the hosted
  review of pull request #932 (2026-10-13), in a legacy local record under `.git/arc/review-gate/operations/`. The
  import indexed it (`lib/store/kinds/review/mapping-sources.ts`) but stored no record from it, so no record in the
  store carries the reason. The legacy records stay until `cutover-in-repo-removal` removes them (§ Non-Goals), and
  content-addressed evidence cannot be regenerated, so removing the value first would leave that record unparseable.
  The value stays in `CoreRoutingReasonSchema` with nothing left to emit it, and `cutover-in-repo-removal` drops it
  with the legacy records. _ADR:_ `none`, obvious from code once the lane is gone.

Every removal in § 2 is covered by ADR-035, whose decision moves state off the branch and leaves these surfaces
nothing to act on. Apart from ADR-021's recipe consequence (D10), the planning lane's note-level passages in ADR-021,
ADR-029, and ADR-031 are superseded or amended in the strategy and ADR rewrite.

## Alternatives & Rationale

- **The boundary** (D2):
    - _Split by what reads as live_ — chosen. The release gate for public visibility requires removing what a user,
      CI, the shipped recipe, or `--help` exposes; internal machinery can wait without misleading anyone.
    - _One change for the whole collapse, planned in segments_ — rejected. Well over 40,000 changed lines would land
      between the flip and the product-renames sweep, and no recorded reason holds it whole above the mark.
    - _The one-time machinery as its own change, landing first_ — rejected (Owner, 2026-11-17). Its removal is
      self-contained deletion checked mechanically, so a separate branch and review would add a planning pass and a
      landing order without shrinking what a reviewer must check.
    - _Delete only what the compiler forces_ — rejected. It leaves dormant arms with no owner and the deletion shares
      of the storage-coupling register open.
- **Keeping a removed option's input-schema field for the dormant arm** — rejected (Owner, 2026-11-17). The
  command-input inventory requires every field of a command's input schema to map to a registered option, so a field
  nothing can set would need an exemption in that guard until the dormant machinery's removal (§ 1).
- **Moving the import to the collapse** — rejected (D2): `arc store migrate --import` would stay visible and
  callable until the collapse lands.
- **A slim merge-gate recipe** keeping the `ci-ok` roll-up and review on every path — rejected (D10): that is general
  GitHub practice, not ARC's.
- **Retiring `archive.cadence`** — rejected (D3): A26 reads both arms and the flip keeps integrate's dispatch.
- **Dropping the key check with the pattern** (D4) — rejected: a public state remote would publish a file placed in
  `scratch/.internal/` for good.
- **Refusing only `scratch/.internal/`** (D4) — rejected: a deeper `.internal/` folder carries the same expectation of
  privacy, and the import already keeps one off the store.
- **Keeping `planning-grooming` as an unused input value** (D11) — rejected: it would let a caller assert a lane that
  no longer exists in every strict-current schema that embeds it, and no stored record needs it.
- **Removing `auto-eligible-planning` too** (D11) — rejected: the legacy local requirement for pull request #932
  carries it inside digested content until `cutover-in-repo-removal` removes the legacy records, so removing it first
  would break that record, and rewriting it would change its identity.
- **Removing the ROADMAP remedy in two steps**, the command after every branch's hook refreshes — rejected (D6): no
  live caller reaches the hook's fallback, so the staged order buys nothing.

## Cross-cutting Considerations

- **Compatibility and notice.** ARC is pre-public-release, so removed project-owned contracts change in place with no
  alias or migration reader. A shipped recipe change still carries D7's changelog entry. Projects that installed the
  merge-gate recipe run `arc review planning-lane` in their CI classify job; after this change that command is gone,
  so the notice names the recipe's retirement and the job to drop.
- **Hooks.** Projects refresh the shipped hook through `arc update`. This repository's `.husky/pre-commit` runs each
  branch's own tracked hook, so a branch cut before this change keeps its own hook and remedy script until it merges
  base (D6).
- **Security.** D4 widens the fail-closed key check at the publication boundary of a public state remote to every
  segment of a personal key. Removing the CODEOWNERS unowned block changes no merge requirement: `main`'s ruleset
  requires the `ci-ok` check and no code-owner review.
- **Testing.** Tests that exercise a removed surface go with it, among them `classify-change.test.ts`'s lane cases,
  `confirm-live-change-pair.test.ts`, the import transform's and the review mapping's tests, and
  `review-gate-workflows.test.ts`'s lane and recipe assertions. Tests of surviving behavior that assert a removed
  surface's text or option change with it, and those that seed review records through the mapping write them into the
  store directly (§ 2.7). The widened key check gains a case for a `.internal` folder below a personal key's
  second segment. The integration content tier runs before the push, since this change edits shipped ARC Markdown the
  integration tests read, and the link audit (`lint:arc:links`) must pass.
- **Rollout.** The change builds after the flip lands, and lands before the in-repo implementation's removal and the
  product-renames sweep (§ 3). The hand-run step of § 2.10 runs at the end of implementation, after the census at
  the merged head, before verification.

## Success Criteria

At this change's verified head, with `main` merged in:

1. The census (§ 2.11), redone at that head, finds no surface of the classes it walks that the flip made
   refusal-only, inert, or vacuous on a store-backed checkout, outside the shares § Non-Goals names.
2. The pre-commit hook, in both copies, carries no check whose input is a tracked ARC state path and no ROADMAP remedy
   block; the CLI registers no `arc review planning-lane`, `arc review planning-grooming`,
   `arc hook-remedy-roadmap-conflict`, `arc plan`, `arc housekeep`, or `arc park`, listed or hidden, and no
   `arc store migrate --import`; nothing of the window's tooling remains in source or the shipped scripts but the
   sealing guard's reach to `arc user load` and the provenance field on the in-repo composition's result
   (`ComposedLifecycleIndexResult`); and these rules the removed checks carried survive in their homes: the
   task-list record kind's segmentation check (`task-list.segmentation`) still refuses a numeric third task segment,
   `cohort.member-sections` still refuses a hand edit whose `## Members` names a slug that is not the current name of
   a member of its cohort, and `lint:md:descriptors` still lints the task-list template.
3. `ci.yml` classifies no lane, `scripts/classify-change.sh` has no `lane` or `planning-lane` command,
   `lib/change-facts.ts` exports no planning classifier, `arc-lane-attestation.yml` is gone, and this repository's
   CODEOWNERS carries no auto-merge block and no description of one.
4. `init-recipe.json` installs no merge-gate file and no script only the lane attestation ran; nothing it installs
   names a removed command, option, check, or key; and the configuration schema has no
   `hooks.contributor_protected_paths` or `hooks.task_numbering`.
5. `SurfaceAuthoritySchema` has no `planning-grooming`, no routing path produces `auto-eligible-planning`, every
   review record in this repository's store parses under the changed schemas, and so does the legacy local
   requirement for pull request #932 (D11).
6. `MACHINE_LOCAL_PATHS` holds the identity root's `.internal/` and no `<identity>/*/.internal/**`, and a personal
   key with a `.internal` segment at any depth, `scratch/.internal/x` and `scratch/a/.internal/x` among them, is
   refused with the remedy named, and no personal ref holds such a key, at its tip or in its history.
7. The build, both type checks, the unit, integration, and E2E tiers, and the link audit pass, and a search of the
   repository's tracked files outside `docs/` finds a removed command, option, key, exported symbol, or file path only
   in D7's changelog entry, in the point-in-time records § 1 exempts, in tests that assert a removed surface is
   absent, in the dormant code § Non-Goals keeps, in the old decomposition machine, and in the regenerable reconcile
   § 2.5 keeps.
8. The six residue refs, any `refs/arc-window/` hold, leftover `STATUS.USER.md` files, and the local
   `merge.arc-roadmap.*` configuration are gone from each of the owner's clones that held them when § 2.10's step has
   run.
9. The tracked-state refusal names the hand migration, not the import, where the base branch still tracks state, with
   the personal files moved out of the repository first; on the base branch and any other live branch, its steps need
   none of the window's tooling, change nothing in the refused checkout, and publish nothing. § 2.7's tests pass, the
   refused command succeeding in the new worktree on a branch with no `refs/arc-window/` refs among them.
10. On a base whose own ignore rules keep files under `.arc/` beyond `.arc/user/`, the hand migration's move and install
    commits hold none of those files, which it saves outside the repository first (A1).
11. `SurfaceAuthoritySchema` has no `planning-grooming`, no routing path produces `auto-eligible-planning`, every review
    record in this repository's store parses under the changed schemas but the five archived Candidates `main`'s reader
    also refuses (capture `ffd94f46`), and so does the legacy local requirement for pull request #932 (D11, A2).

## Open Questions

None in the design. The census (§ 2.11) sets the members of each rule in § 2, including the conditional ones: the
classifiers' shipped callers and the recipe's onboarding offer where the flip's rewrite leaves them (§ 2.1, § 2.4),
`runUserOpen` (§ 2.1), and the window's tooling (§ 2.8). Its run at the flip's landing confirms or amends them, and
confirms that no personal ref holds a key with a `.internal` segment and no checkout holds a `.internal` folder below
the identity root's own (§ 2.9), and that `cohort.member-sections` refuses a hand edit naming an orphan member section
(§ 2.2).

## Amendments

- **A1** — 2026-12-04 — spec-depth: the hand migration saves and clears every untracked file under `.arc/` before
  the move. _Supersedes:_ none. _Trigger:_ F1 review. _Work:_ review-fix. _Revalidated:_ verify-work-unit.
- **A2** — 2026-12-07 — design: the record-parse clause excepts five archived Candidates `main` also refuses.
  _Supersedes:_ § Success Criteria 5. _Trigger:_ F3 review. _Work:_ none. _Revalidated:_ pending → 6.1.

---
