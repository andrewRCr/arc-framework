## Inbound

### `[ ]` **Re-check the first-commit link failure against today's install set: 19 links on the current dev build**
- _Created:_ `2026-12-01`
- _Id:_ `50abd0c3`

- _Observation:_ `generate-tasks.CTSR` drove a scratch legacy repository with the current dev build (`37a9701d4f`,
  2026-12-01): after `arc init --yes --pm-mode arc-in-git`, the first commit's pre-commit link check reported 19 broken
  links from installed documents to files the install leaves out: `strategy-team-coordination.md` (team mode off, though
  `init-recipe.json` lists it, so possibly a conditional install), `methods/branch-format.md`,
  `work-unit-lifecycle/reopen-work-unit.md`, `park-work-unit.md`, `promote-work-unit.md`,
  `supplemental/setup-release-wrapper.md` and `templates/arc/template-workflow.md`. This unit's spec cites the
  2026-10-23 rehearsal's 28 links to 10 files; the set has moved since.

- _Approach:_ at this unit's audit against the flipped `main`, check that its tasks cover today's 19 links and their
  seven targets, including the conditional case (an installed document linking to a file installed only under a setting
  that is off), and that `cutover-tracked-state-removal`'s removal of `arc park` does not leave `park-work-unit.md` both
  linked and absent.

- _Captured during:_ `generate-tasks.CTSR`'s scratch run of CineXplorer's migration steps, 2026-12-01; routed by
  `project-manager.ARC`.

### `[ ]` **Correct the planning-module strategy's account of what arc-in-git installs**
- _Created:_ `2026-12-02`
- _Id:_ `e26cdc32`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ `strategy-planning-module.md`'s "Layer" paragraph says everything it describes installs only when
  `pm.mode: arc-in-git` is active, and its "What It Installs" table lists `USER-INBOX.md` among those artifacts, yet
  `runPostInitSetup` (`lib/setup.ts`) seeds `USER-INBOX.md` for every identity in every mode. Once the strategy installs
  in every configuration, every project reads that claim.

- _Approach:_ describe what the mode adds separately from what every install creates, and check the rest of the table
  against where each artifact now lives.

- _Files:_ `packages/arc-framework/arc/reference/strategies/arc/strategy-planning-module.md` and its `.arc/` copy.

- _Captured during:_ `adopter-install-authority` task-list review.

