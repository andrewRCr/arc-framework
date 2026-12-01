# Analysis: Cross-Cutting Dependencies

## Purpose

Reference map of concepts that span multiple files in the ARC framework. Each concept has an
authoritative source and a set of files that consume, enforce, or branch on it. Use this map
when assessing blast radius of changes, planning CLI tooling (WU3), or tracing how a concept
propagates through the system.

**Audience:** Framework developers and CLI tooling authors.

## How to Use

- **Before changing a concept:** Find it in this map and check all consuming files
- **Before adding a new cross-cutting concept:** Add it here so future changes are traceable
- **Blast radius column:** Estimates how many files need updating if the concept's shape changes.
  "Low" = 1-3 consumers, "Medium" = 4-7, "High" = 8+

---

## Concept Map

### 1. File Classifications

**Authority:** `strategy-file-classification.md`\
**Blast Radius:** Medium

The classification taxonomy (Framework, Configurable, Scaffolded, Project-Owned) and the
orthogonal layer system (Core, arc-in-git) govern merge behavior, installation scope, and
update strategy.

| Consumer                                   | What It References                  | Role                           |
| ------------------------------------------ | ----------------------------------- | ------------------------------ |
| `STRATEGY-INDEX.md`                        | Prefix naming rationale             | Links to § Why Prefixes Matter |
| `strategies/README.md`                     | `strategy-` prefix convention       | Explains naming rationale      |
| `arc-config.yml` (template)                | Self-declares as Configurable       | Header comment                 |
| `arc-methods.md`                           | Self-declares as Configurable       | Header comment                 |
| `arc-extensions.md`                        | Self-declares as Configurable       | Header comment                 |
| `strategy-configurability-architecture.md` | Full taxonomy + layer model         | Consumer and contributor       |
| `session-init.md`                          | Reading strategy per classification | Reads-in-full vs on-demand     |
| ADR-008, ADR-009                           | Layer architecture decisions        | Architectural foundation       |

**WU3 relevance:** CLI tooling needs the file inventory (classification + layer) to know which
files to install per `pm.mode` and how to handle updates (overwrite vs three-way merge vs skip).

---

### 2. Configuration Settings (`arc-config.yml`)

**Authority:** `arc-config.yml` (template in `.arc/system/`, internal in `.arc-internal/system/`)\
**Blast Radius:** High (collectively)

Twelve config keys with varying reach. The table below shows only keys with 5+ consumers —
the full set is in arc-config.yml inline comments.

| Config Key              | Consumers | Enforcement                                            | Blast Radius |
| ----------------------- | --------- | ------------------------------------------------------ | ------------ |
| `pm.mode`               | 14 files  | Agent reads at session-init and workflow branch points | High         |
| `branch.protection`     | 10 files  | `pre-commit` githook + workflow conditionals           | High         |
| `merge.strategy`        | 11 files  | Agent reads during integration workflows               | High         |
| `commit.format`         | 10 files  | `commit-msg` githook                                   | High         |
| `commit.context_footer` | 8 files   | `commit-msg` githook                                   | Medium       |
| `hooks.commit_msg`      | 7 files   | `commit-msg` githook (self-gating)                     | Medium       |
| `branch.base`           | 7 files   | `pre-commit` githook + workflow references             | Medium       |
| `platform.type`         | 5 files   | Agent reads for CLI command selection                  | Low          |

**Enforcement pattern:** Githooks read config at runtime via `arc_config_get`. Workflows
document behavior. Strategies explain design rationale. Methods define overridable defaults.

**Key coupling:** `commit.format` and `commit.context_footer` are consumed together by the
`commit-msg` hook and by `arc-methods.md` (commit-format, commit-context-format methods).

---

### 3. Method References (`arc-methods.md`)

**Authority:** `arc-methods.md`\
**Blast Radius:** Medium

Eight configurable methods. Each follows a consistent pattern: DEV-RULES.ARC defines the rule,
a specific workflow invokes the method, and `strategy-configurability-architecture.md` documents
the override path.

| Method                  | Invoking Workflow                       | Rule Source                             | Other Consumers                                    |
| ----------------------- | --------------------------------------- | --------------------------------------- | -------------------------------------------------- |
| `commit-format`         | `prepare-commits.md`                    | DEV-RULES.ARC § Commit format           | `arc-commit` SKILL                                 |
| `commit-context-format` | `prepare-commits.md`                    | DEV-RULES.ARC § Commit format           | `arc-commit` SKILL                                 |
| `issue-triage`          | `3_process-task-loop.md`                | DEV-RULES.ARC § Discovered Work Routing | —                                                  |
| `test-first`            | `3_process-task-loop.md`                | DEV-RULES.ARC § Test-first              | `2_generate-tasks.md`, `manage-incidental-work.md` |
| `session-state`         | `session-init.md`, `session-handoff.md` | DEV-RULES.ARC § Session state           | Templates, `integrate-external-content.md`         |
| `self-review`           | `integrate-work-unit.md`                | —                                       | `pre-merge.md`, `arc-config.yml` (gated)           |
| `review-triage`         | `integrate-work-unit.md`                | —                                       | `pre-merge.md`                                     |
| `quality-gate-commands` | `3_process-task-loop.md`                | DEV-RULES.PROJECT § Quality Gates       | —                                                  |

**Override coupling** (from arc-methods.md § Method Dependencies):

- `commit-format` ↔ `commit-context-format` — both govern commit messages
- `self-review` → `review-triage` — review uses triage for finding classification

---

### 4. Session State Model

**Authority.** The ref store owns work-unit and identity-scoped state. `strategy-state-storage.md` defines the
storage and projection contract. `session-init.md` and `session-handoff.md` define how sessions use it.

**Blast Radius:** High

| Consumer                         | Store interaction                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `session-init.md`                | Loads the work-unit meta and task cursor with the current identity's working memory and inbox. |
| `session-handoff.md`             | Writes Session Context and Next Action to the stored meta with `arc handoff write`.            |
| `activate-work-unit.md`          | Records the Planning → Active transition and links the work branch through `arc activate`.     |
| `archive-work-unit.md`           | Records Shipped and completed placement and clears handoff fields through `arc archive`.       |
| `process-task-loop.md`           | Closes tasks in the store through `arc task close`, capturing code commits where applicable.   |
| `prepare-commits.md`             | Saves pending meta and task-list edits with `arc save` and stages the tracked increment.       |
| `DEV-RULES.ARC.md`               | Defines the task-closure and handoff disciplines for stored state.                             |
| `strategy-state-storage.md`      | Defines record authority, projection, and state remote roles.                                  |
| `strategy-session-operations.md` | Maps the meta handoff and identity records to session entry and handoff.                       |

**Lifecycle flow.** Session entry reads the work-item record and the current identity's personal records. The task
loop's task-close verb checks the checkout's linked work branch, including for `--state-only`, and records progress
in the store. Handoff writes the work unit's meta. `arc status --project` renders status from stored work, and
`arc sync` exchanges saved project and current-identity records before its independent branch leg.

---

### 5. PM Mode Conditionals (`pm.mode`)

**Authority.** `arc-config.yml` selects the PM mode. The store owns work-item placement and project status in each mode.

**Blast Radius:** High

`none`, `arc-in-git`, and `external` select planning guidance and rendered workflow content. A record's stored
placement determines where its files project.

#### Workflows with conditional logic

| Workflow                | Store authority and workflow behavior                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `session-init.md`       | Loads the session agenda from stored work and identity records. Discovery uses the configured PM mode. |
| `create-spec.md`        | Locates the selected meta with `arc view --path` and saves the spec beside it.                         |
| `generate-tasks.md`     | Saves the task list beside the selected meta in that work unit's projection.                           |
| `init-work-unit.md`     | `arc start` changes a backlog stub's stored placement and claims the work unit for a checkout.         |
| `promote-work-unit.md`  | The in-git workflow calls `arc promote` to raise a stored provisional stub to planned.                 |
| `activate-work-unit.md` | `arc activate` records Active state and associates the work branch with the stored work unit.          |
| `02_define-project.md`  | In-git discovery uses the live `arc status --project` view and projected backlog records.              |
| `archive-work-unit.md`  | `arc archive` sets completed placement. The cadence determines when the workflow calls it.             |

#### Strategies with mode-specific content

| Strategy                          | Mode dependency                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------- |
| `strategy-planning-module.md`     | Supplies in-git planning and triage guidance for backlog placement and the project inbox. |
| `strategy-work-planning.md`       | Covers the stored planning records used in all modes and the in-git planning pipeline.    |
| `strategy-file-classification.md` | Distinguishes framework and project files and describes the projected work directories.   |
| `strategy-team-coordination.md`   | Covers team coordination and working with external trackers through work-item `Origin`.   |
| `STRATEGY-INDEX.md`               | Identifies planning-module guidance with the **(arc-in-git)** tag.                        |

#### arc-in-git exclusive artifacts

The installation recipe includes `strategy-planning-module.md` for `pm.mode: arc-in-git`. Backlog stubs, live
cohorts, and the project inbox are store records. Project status and readiness render through `arc status --project`.

**none vs external.** Both use the same store and placement rules. External mode supplies tracker setup guidance
and uses the work item's `Origin` to link to its tracker.

---

### 6. Branch Protection Mode (`branch.protection`)

**Authority.** `arc-config.yml` selects the branch policy for tracked changes. The store owns planning, handoff,
backlog capture, task closure, and archival in both modes.

**Blast Radius:** High

`partial` uses work branches for work-unit code and permits direct base commits for Errands. `full` routes tracked
changes through branches and PR review.

| Consumer                        | Protection or store behavior                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pre-commit` githook            | Warns on base commits in partial mode and blocks them in full mode.                                          |
| `strategy-work-organization.md` | Defines code delivery routes and the branch-independent planning and lifecycle records.                      |
| `init-work-unit.md`             | Full mode defaults to a spawned checkout detached at base. Partial mode uses the base checkout.              |
| `create-spec.md`                | Saves the canonical spec in the store in either mode.                                                        |
| `generate-tasks.md`             | Saves the canonical task list in the store in either mode.                                                   |
| `activate-work-unit.md`         | Establishes the work branch for code delivery and writes the lifecycle transition to the store.              |
| `archive-work-unit.md`          | Writes the dated completed placement and any cohort closeout to the store.                                   |
| `integrate-work-unit.md`        | Calls archive before merging under the default `with-integration` cadence. `manual` archives after landing.  |
| `run-errand.md`                 | Partial mode ships Errand code directly from base. Full mode uses a short-lived branch and a PR for changes. |

A full-protection Errand with an unchanged branch can close when the clean checkout, branch, and local and remote base
satisfy the unchanged-base check. ARC writes state, including archive settlement, directly to the store without a
separate branch or PR review.

---

## Maintenance

Update this map when:

- Adding a new cross-cutting concept (new config key, new method, new conditional axis)
- Changing a concept's shape (adding/removing values, changing authority location)
- Discovering that a concept's blast radius has grown beyond what's documented here

This map is descriptive, not prescriptive — it documents what exists so changes can be
assessed. Keep entries factual and current.

---
