# Strategy Document Index

## ARC Framework Strategies

Strategies marked **(arc-in-git)** are only present when arc-in-git Project Management mode is active
(`pm.mode: arc-in-git`); those marked **(team mode)** only when `team.mode: true` — both in `arc-config.yml`.

- `arc/strategy-adr-methodology.md`
    - ALWAYS load before writing, amending, or accepting an ADR; `assess-draft-readiness` carries the planning-close
      test of which decisions warrant one.
- `arc/strategy-configurability-architecture.md`
    - Consult when: working on config or methods infrastructure
- `arc/strategy-planning-module.md` **(arc-in-git)** - What arc-in-git installs, routing/promotion, scaling
  boundaries
    - Consult when: working with backlog structure, routing deferred work, evaluating PM mode fit
- `arc/strategy-file-classification.md`
    - Consult when: classifying new files, naming new artifacts, determining merge strategies
- `arc/strategy-integration.md`
    - ALWAYS load before designing or changing one work unit's publication boundary, delivery landing window,
      terminal merge authority, or post-landing closeout; do not distribute integration doctrine across lifecycle
      workflows.
- `arc/strategy-work-planning.md` - Planning pipeline, depth model, spec forms (brief/outline/detailed), layered
  specs
    - ALWAYS load when the planning workflow in hand does not settle it — which spec form fits, how layered specs
      compose, where the pipeline's stage boundaries fall; the `resolve-planning-depth` method and the
      `draft-design` / `create-spec` workflows cover routine depth resolution and authoring.
- `arc/strategy-quality-gates.md`
    - ALWAYS load before choosing a check's deadline or deciding whether related tests can hold the push gate;
      do not infer coverage from an import graph alone. Verb help and remedies cover routine selection and execution.
- `arc/strategy-session-operations.md`
    - ALWAYS load before placing new guidance content in a loading tier, or authoring an interlock, recovery, or
      handoff step — the tier classification criteria and loading mechanisms have no leaner surface;
      `DEV-RULES.ARC` § Commit Discipline and § Handoff carry the state-file write rules themselves.
- `arc/strategy-state-storage.md`
    - ALWAYS load before describing or changing where ARC state is stored, how a checkout projects it, or how it is
      saved, synchronized, or settled after a conflict; the help for `arc save`, `arc sync`, and `arc edit` covers
      routine use.
- `arc/strategy-interlock-release-wrappers.md`
    - ALWAYS load when deciding whether to adopt the release wrappers, or composing them with harness permission
      or hook layers — the trust model, the non-fit cases, the universal route for a harness with no reference
      implementation; `DEV-RULES.ARC` § Commit Discipline covers routine invocation and class-tag routing.
- `arc/strategy-task-list-formatting.md` - Task list formatting rules — structure, ownership, verification, success
  criteria
    - Consult when: creating or restructuring task lists, formatting task entries, checking structural requirements
    - Companion: `template-tasks.md` for skeletons; `generate-tasks.md` § Finalize the task list for the pre-save
      checklist
- `arc/strategy-workflow-authoring.md`
    - ALWAYS load before authoring or editing a workflow file — frontmatter, method declarations,
      interlock markers, routing class tags; do not copy the shape from an existing workflow.
- `arc/strategy-team-coordination.md` **(team mode)**
    - ALWAYS load before assigning or transferring work-unit ownership across developers, or setting
      interlock-release configuration in a shared repository; do not resolve cross-person coordination from the
      single-owner conventions.
- `arc/strategy-concurrent-work.md`
    - Consult when: running multiple work units at once, deciding whether to parallelize, integrating concurrent work
- `arc/strategy-work-organization.md`
    - ALWAYS load when the routine path does not settle it — the `Class` model's worked examples, the
      Errand-versus-work-unit boundary, branch protection modes, spec-flow invariants, cohort nesting; the
      `classify-work-unit` / `assess-boundary-fit` methods and the work-unit lifecycle workflows cover routine
      classification, branch, and archival calls.

## Project Strategies

---

**Maintenance:** Update this index when adding new strategy documents. Write each entry's firing condition as a
directive — name the operation that triggers the load and the default behavior it suppresses ("ALWAYS load X
before {operation}; do not {default} directly") — rather than a title or a passive summary. Anchor the trigger to
the operation, not to the workflow it usually runs in. Where a leaner surface already covers the common case, name
the **residual** question the entry answers and say which surface holds the rest; a condition that fires as often
as the load would have relocates the read instead of removing it. Add a one-line description only when it carries
content-shape the condition does not.
