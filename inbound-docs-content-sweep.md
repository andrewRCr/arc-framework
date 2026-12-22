# Inbound

## Inbound

### `[ ]` **Consider an edge on storage-cutover for docs-content-sweep**
- _Created:_ `2026-09-30`
- _Id:_ `45ab843c`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: docs-content-sweep`), housekeep drain (2026-09-30); captured
  during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan carries no edge on `storage-cutover` and ignores `refs/arc/*` history, though the cutover
  rewrites the state doctrine the public documentation describes, and its documentation pass lands after the flip.
- _Approach:_ Decide at next planning whether the sweep follows the cutover's documentation pass.

### `[ ]` **Add check-declaration examples for common stacks, and harness edit-hook examples, to the docs site**
- _Shapes:_ `its draft's § Items to Sweep > Content Contributions — a new numbered item.`
- _Created:_ `2026-10-09`
- _Id:_ `10688081`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).


- _Observation:_ `quality-gate-hooks` ships no stack defaults: a project declares its own checks, and initial setup
  proposes declarations from what the project already has. Worked declarations for common stacks (JS/TS, Rust, Go,
  Python) belong on the docs site, not in shipped content. So do examples of an agent harness's edit hook calling the
  gate verb, which that work unit leaves out of scope.

- _Approach:_ author the examples against the shipped declaration schema once `quality-gate-hooks` lands. Its draft
  routed them to `notes-docs-content-sweep.md`, but that file stages verbatim extractions from existing sources; these
  are new content, so a Content Contributions item fits better.

- _Captured during:_ `quality-gate-hooks` draft close, 2026-10-07.

### `[ ]` **Move the docs site's quality-gate prose and task-execution demos from tiers to gates**
- _Shapes:_ `its draft's § Items to Sweep > Drift Items — a new numbered item.`
- _Created:_ `2026-10-09`
- _Id:_ `6ab2cba8`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).


- _Observation:_ `quality-gate-hooks` replaces the Tier 1/2/3 model with gates named by event (commit, push, merge),
  one `arc check` verb, and a check declaration. It retires `quality-gate-commands`, `post-task-quality`,
  `post-unit-quality`, and `QUICK-REFERENCE.md` § Quality Gate Commands. That work unit leaves `docs/` out of scope,
  so the site keeps teaching per-task tiers until this sweep.

- _Files:_ found by sense at `6521bcb4c`; re-run the search before editing, since the site may have moved:
    - `docs/reference/quality-gates.md`; the glossary's quality-gate entries (`docs/reference/glossary.md`);
    - the `quality-gate-commands`, `post-task-quality`, and `post-unit-quality` rows and the `post-task-quality` worked
      example in `docs/customization/methods.md`;
    - the tier overview, the per-task gate step, and the deferred-review gate sentence in `docs/the-framework.md`;
    - the quality-gates row in `docs/reference/index.md`; the zero-tolerance sentence and check table in
      `docs/contributing.md`;
    - the tier-definitions convention in `docs/methodology/principles.md`; the per-increment verification paragraph in
      `docs/methodology/index.md`; the feedback-controls paragraph in `docs/methodology/rationale.md`; the methods
      sentence offering to swap in quality gate commands in `docs/index.md`;
    - the task-execution demos (`docs/demos/task-execution.sh`, `docs/demos/task-execution-readme.sh`), which narrate
      the per-task tier and its extension firing. Their GIFs appear in `docs/the-framework.md` and the repository
      `README.md`; re-render them as `docs/demos/README.md` describes.

  The site's principle, convention, and escape-hatch tiers are an unrelated sense and stay.

- _Approach:_ write against the shipped gate model once `quality-gate-hooks` lands: its `AGENT-BRIEF.ARC.md`
  vocabulary entry, the reduced `strategy-quality-gates.md`, and `arc check --help`.

- _Captured during:_ `quality-gate-hooks` task generation, Pass 3 grounding audit, 2026-10-08.

### `[ ]` **Stage the complete public-docs extension retirement sweep**
- _Shapes:_ `` § Items to Sweep — item 2, session portability and probe vocabulary (it still lists `arc extensions status` ``
- _Created:_ `2026-10-15`
- _Id:_ `4ec7db0b`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: docs-content-sweep`), housekeep drain (2026-10-15).

  as a shipped surface), and item 6, adopter-facing customization paths; the inbound quality-gate and task-execution
  demos entry.

- _Observation:_ Retirement removes arc extensions status, system/extensions/, active/.actions hooks, and extension
  fire-point prose. Public docs and mkdocs.yml are deliberately excluded from the retirement implementation and must
  be updated in the holistic docs sweep.

- _Approach:_ Sweep docs/ and mkdocs.yml by mechanism sense: customization model/decision trees, examples, command
  reference, glossary, navigation, external-PM notifications, and demos/GIF narration. Retain file-extension settings
  and unrelated principle/convention/escape-hatch tiers. Coordinate with the already-staged quality-gate rewrite; do
  not teach a replacement until it exists.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Teach explicit dependency-tool setup in contributor onboarding**
- _Shapes:_ `` § Items to Sweep — a new drift item for contributor onboarding: `docs/contributing.md` still teaches only ``
- _Created:_ `2026-10-15`
- _Id:_ `960ca45e`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: docs-content-sweep`), housekeep drain (2026-10-15).

  `npm install`.

- _Observation:_ Repository installs disable dependency lifecycle scripts through `.npmrc`. The contributor
  bootstrap command is `npm install && npm run setup`: setup checks for an unexpected `lefthook.yml`, rebuilds
  esbuild explicitly, and runs Husky's prepare script. Installation alone does not initialize the hooks.

- _Approach:_ carry that explicit setup step into the contributor guide during the planned holistic docs rewrite.
  Use root `CONTRIBUTING.md`, `package.json`, and `.npmrc` as the current sources; keep site edits in this work unit.

- _Captured during:_ `enforce-install-script-policy`, hosted Codex pass 1, 2026-10-14 (approved review disposition).

### `[ ]` **Correct the docs' squash-traceability claim and teach the pull-request format**
- _Shapes:_ `§ Items to Sweep > Drift Items — a new numbered item.`
- _Created:_ `2026-10-15`
- _Id:_ `b85f3c8e`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: docs-content-sweep`), housekeep drain (2026-10-15).


- _Observation:_ `docs/customization/configuration.md` (~169-172), `docs/methodology/rationale.md` (~208), and
  `docs/methodology/principles.md` (~163) say that under squash merge traceability shifts to pull-request
  descriptions. Once `pull-request-surface-policy` lands, the title becomes the commit subject under squash and a
  pull-request description carries no ARC traceability, so those lines go stale.

- _Approach:_ replace the claim with "the pull-request title becomes the commit subject", and teach the
  `pull-request-format` method where the site covers pull requests: one content-gated body (Summary, Changes, Notes
  for Reviewers, Test Plan, Out of Scope), no `Design` or `Local review` field, and the target repository's own
  template and policies governing. Source it from the shipped method, not this capture.

- _Captured during:_ `pull-request-surface-policy` create-spec, adversarial pass 1 finding F6 (deferred: `docs/` stays
  stale until the sweep), 2026-10-14.

### `[ ]` **Rename the code-review methods in the docs site**
- _Shapes:_ `Docs-site methods map at the holistic sweep; no immediate docs/ edit`
- _Created:_ `2026-10-19`
- _Id:_ `b886a7ea`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ `review-coverage-cadence` D7 renames the methods `frontline-review`, `standard-review`, and
  `self-review` to `code-review-frontline`, `code-review-standard`, and `code-review-author`, and D10 adds the
  review-type methods `planning-review`, `code-review`, and `verification-review`. `docs/customization/methods.md` names
  the old methods, and `docs/` is left stale until the sweep. The stored rubric identity `standard-review/v1` and the
  lane configuration keys (`review.standard_*`, `review.frontline_*`) keep their names.

- _Captured during:_ `review-coverage-cadence` draft-design source grounding, 2026-10-16.

### `[ ]` **State the contributor guide's ADR lock at the accepting change's merge**
- _Shapes:_ `§ Drift Items.`
- _Created:_ `2026-11-10`
- _Id:_ `3e976de0`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ `docs/contributing.md` (the published "Contributing" page) says "Once accepted, an ADR's decision
  changes only through supersession". Once `adr-accept-timing` lands, `strategy-adr-methodology.md` states that an ADR
  is freely editable until the change that accepts it merges and that the amendment tiers bind from that merge; the
  guide's wording then states the older lock-at-acceptance timing.

- _Approach:_ reword the sentence to lock the decision once the change that accepts the ADR merges, matching the
  strategy's "Stable" characteristic and Amending opening.

- _Captured during:_ `adr-accept-timing`'s generate-tasks, independent review pass 1, 2026-11-04 (Owner-approved
  capture).

### `[ ]` **Drop the two hook keys `cutover-tracked-state-removal` removes from the configuration reference**
- _Shapes:_ `` its configuration reference pass, `docs/customization/configuration.md`'s `hooks` keys. ``
- _Created:_ `2026-11-16`
- _Id:_ `ba58300a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).


- _Observation:_ `docs/customization/configuration.md` documents `hooks.task_numbering` and
  `hooks.contributor_protected_paths` (its rows near L220 and L227). `cutover-tracked-state-removal` removes both keys
  from the configuration schema with the pre-commit checks they configure, after `cutover-flip` lands; the page would
  then describe keys the schema no longer has.

- _Approach:_ drop the two rows once that unit lands, or with the sweep if it runs later.

- _Captured during:_ `cutover-tracked-state-removal` design review, fix check round 2, 2026-11-10 (Owner-approved; the
  target has no session).

### `[ ]` **Document the working copy for users once the flip lands**
- _Shapes:_ `its in-scope pass over model changes in user-facing prose (getting started, principles, contributing).`
- _Created:_ `2026-11-16`
- _Id:_ `f536f6dd`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).


- _Observation:_ `spec-storage-contract.md` hands the cutover documenting the working copy: `arc save`, write-back,
  protected-file notices, conflicts shown in files, the `active/` layout, the close verb, session context, and
  `scratch/` ("the documentation says so at that point"). `cutover-flip` rewrites only the agent-facing text, the
  always-loaded text and QUICK-REFERENCE's verb index, and no cutover draft names the explanation for users.

- _Captured during:_ `cutover-flip`'s create-spec planning pass (2026-11-10).

### `[ ]` **Drop the frontline review settings from the configuration page**
- _Shapes:_ `the configuration reference pages.`
- _Created:_ `2026-12-09`
- _Id:_ `8f18c0f4`

- _Observation:_ `docs/customization/configuration.md` teaches `review.frontline_sources`, `review.frontline_max_passes` and the frontline lane, which `frontline-lane-removal` removes. The sweep's rewrite should describe one review lane (`standard`) and no frontline settings.
- _Captured during:_ `frontline-lane-removal`'s design review, pass 1 (finding F12).

### `[ ]` **Bring the install inventory in `docs/` in line with the claims table**
- _Shapes:_ `§ Drift Items`
- _Created:_ `2026-12-15`
- _Id:_ `07647458`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ after `adopter-install-authority`, `none` and `arc-in-git` install the same files and the claims table
  (`init-recipe.json`) is the only inventory. `docs/customization/configuration.md` (around line 124) and
  `docs/reference/updating.md` (around line 120) still say switching to `arc-in-git` adds roadmap, backlog, or status
  files; `docs/reference/updating.md` lists removed files as Scaffolded (around line 63) and points readers to a
  complete inventory that branch retired (around line 103).

- _Captured during:_ `adopter-install-authority`'s verification author check (2026-12-07, finding 13).

### `[ ]` **Rewrite the review settings and methods pages for local review by default**
- _Shapes:_ `§ Drift Items`
- _Created:_ `2026-12-15`
- _Id:_ `8bff136c`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `docs/customization/configuration.md` documents `review.frontline_sources` and the developer key
  `arc.frontlineSources` in its Review table, and `docs/customization/methods.md` lists the frontline review activity
  in two tables. `local-review-default` removes the frontline lane and its settings and ships
  `review.standard_sources: [delegated-agent]` as the default, with `[]` as the off value and hosted sources as an
  opt-in. Both pages need that content when the sweep runs; a reader following them after the removal would set a
  key that no longer exists.

- _Captured during:_ `local-review-default` draft-design, design review pass 1, 2026-12-08.

### `[ ]` **Split the sweep by area at its draft, and run the areas in parallel to hold 01-31**
- _Shapes:_ `the draft's scope and its plan: the areas, their order and what each needs from the others`
- _Created:_ `2026-12-15`
- _Id:_ `c58d99c2`

- _Observation:_ the Owner decided (2026-12-15, 9:38 am CT, "docs-content-sweep - split and in parallel, agreed", at
  `project-manager.HL`'s first portfolio read) that this unit splits by area at its draft and the areas run in
  parallel. As one unit it is a provisional XL of 25 attended hours or more starting mid-January, and a busy unit
  moves 13 to 15 hours a week, so it would end around 01-31, the date it sets, or later if it grows.
- _Approach:_ the draft names the areas (its "Major change areas to sweep" is a start) and what each shares with the
  others, such as voice, terms and cross-links, and each area becomes a planned member, sized in the portfolio's
  buckets. The mid-January start is unchanged.
- _Captured during:_ `project-manager.ARC`, relaying `project-manager.HL`'s portfolio read, 2026-12-15.

### `[ ]` **Say that ARC sets `core.longpaths` in a repository's Git config on Windows**

- _Shapes:_ `Items to Sweep`
- _Created:_ `2026-12-21`
- _Id:_ `d244f21f`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ on Windows, before ARC creates, removes or moves a worktree, it sets `core.longpaths=true` in the
  repository's own Git config when no config scope sets it. A value already set stays, and with `false` a worktree
  change past 260 characters fails with a message naming the key. Nothing a Windows user reads says ARC writes it.

- _Approach:_ one sentence where the docs describe Windows support or what ARC writes to a repository's Git config.

- _Captured during:_ Errand `windows-path-limit`, its author check (Owner, 4:06 pm CT 2026-12-16).
