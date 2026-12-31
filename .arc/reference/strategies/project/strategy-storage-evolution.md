# Strategy: Storage Evolution (project-internal)

Before planning changes that touch ARC's state store, run the [Self-Check](#self-check-run-this-before-building).
[State Storage][state-storage] describes the store in use, and [ADR-035][adr-035] records its design decisions.

**Purpose.** Keep new work compatible with the ref store as ARC adds a configurable history policy, supports
repositories that cannot hold ARC's files, and reads framework files from the installed package.

**Scope.** Work-unit and record identity, storage access, concurrent writers, configuration, history, and freshness.
This check-doc retires once `history-policy`, `ghost-mode`, and `framework-core-from-package` have each landed
or been dropped.

**History.** Sections and principles cut on 2026-12-01 are at `c2d3569eb3`; earlier versions are in this file's Git
history.

---

## Self-Check: run this before building

Use this check when a plan or work unit changes any of these surfaces:

- **State and file access.** Read planning and operational state through the store contract, projected files, or
  ARC verbs. Check how the design finds files if a repository cannot hold them or framework files come from the
  package. Keep paths and Git operations behind the interfaces that own them.
- **Concurrent writers.** Identify each writer and the record kind's write and merge rules. Bind writes and evidence
  to the records they use.
- **Work-unit identity and history.** Read lifecycle and checkout claims from their owning surfaces. Check what
  happens to links and evidence if a pushed work branch is rewritten.
- **Configuration.** Check whether an existing setting or storage capability can express the change.
- **External-tool ownership.** Apply the [PM composition interim boundaries][pm-boundaries] when a tracker or other
  tool crosses into ARC's work-unit records.

Surface any dependency on a branch tree, a checkout layout, or append-only history during design.

---

## Forward-Compat Principles

### 5. WU identity stays decoupled from any single repo's branch identity

The store holds work-unit identity and lifecycle placement separately from repository-qualified branch links.
ARC resolves session locus from the checkout marker and stored records. Planning can be branchless. ARC can
start it in a detached worktree and create or adopt a work branch on activation. Keep new lifecycle and checkout
logic keyed to the work unit. A branch's existence alone cannot establish that the unit is active.

### 6. Workflow logic stays backend-agnostic

The store contract handles record operations and the projection supplies checkout files. Workflows use ARC verbs
and resolved paths. Keep storage choices in the storage layer or the CLI ceremony that owns the operation.
Resolve framework files through ARC's path boundary so workflows can use package-supplied files when available.
Avoid inline branches on `pm.mode` or storage settings.

### 7. Concurrency is the normal case; team mode is not a storage axis

Record kinds declare their writer and merge rules. Work-unit metas and task lists use single-writer rules.
Work-unit prose and shared cohort prose use three-way line merge. Inboxes, working memory, and inbound lists use
entry merge. Ordered entry queues use fractional ranks. A list that people reorder by moving text in its file stores no
rank: its order is where its items stand, and its merge works out what each copy moved ([ADR-059][adr-059]). Use these
mechanisms for multiple sessions of one identity and for multiple identities. Check whether an existing rule serves any
new shared surface before adding a separate coordination mechanism. Use team mode for ownership and coordination
conventions.

### 8. One storage knob, not per-artifact tracking flags

The ref store holds operational state and authored design. Project machinery and reference documents are tracked
in the repository. `storage.track_design_docs` controls the spec review copy with one enum, `none | specs`.
Keep the tracked-versus-stored boundary fixed by artifact class. Any new placement for framework files should
apply to the class as a whole. Keep per-artifact tracking switches out of configuration.

### 9. Avoid axis explosion

ARC already has storage destination and remote roles, `pm.mode`, and team mode. ADR-035 also calls for a configurable
history policy. Before adding an independent setting, check whether an existing axis or backend capability can
express the choice. A repository that cannot hold ARC's files and framework files supplied by the package both
need explicit placement rules. Check which choices they actually require from users.

### 10. The store is complete without any service (service-optional)

Git refs hold canonical state in the code repository or a separate backing repository. Local-only operation
continues to save state without a publisher. Any future coordination service must keep canonical records in the
same Git store. A clone of that store must retain the full canonical state and support plain-remote operation.

### 11. Nothing depends on commit reachability or append-only history

The ref store keys state to owners independently of code history. Commit captures use repository-qualified SHAs
and can carry a copy key to match rewritten commits. Keep code links usable across rewrites, and keep record
identity independent of the reachability of a code commit.

ADR-035 item 9 calls for `history.policy` with `rewrite-with-lease` as the default and `append-only` as an option.
Until that policy lands, preserve existing append-only requirements. If policy permits rewrite, use ordinary
interior refs for delivery members, register the full stack including the top, and allow native restacking.
Preserve delivery's terminal authorization and verification of member boundaries.

### 12. Identity belongs to owners

Work items, cohorts, and projects have display names and stable UIDs. Person owners use their configured names.
A record reference names its owner, its kind, and any within-owner key declared by that kind. Work units and
Errands share a slug namespace, and ordinary Errand promotion keeps the work item's UID. Use the owner UID for
durable work-item, cohort, and project links and use names for display and projection. Read shared owner, placement,
and link fields when spanning work-item types. Generate new owner UIDs independently of names, time, and sequence.

Keep inbox entries visible until work starts. Opening a full-protection Errand can adopt the entry into the
Errand. A partial-protection Errand leaves an inbox-origin entry in place until close. Keep a queue or plan from
claiming inbox entries before their work starts.

### 13. Freshness binds records, never the store

The contract supplies record versions for writes and store-wide anchors for historical reads and change listings.
Change queries can be restricted to named records. When an operation needs its inputs to stay fresh, bind their
record versions or query only their changes. Bind code evidence to the relevant code head. An unrelated store
write should leave that evidence valid.

### 14. Git is the storage engine, never the schema

The store contract exposes record identities, versions, links, and parsed fields separately from Git refs and
objects. Keep Git-specific coordinates inside the backend or in explicit code links. A future backend should
be able to implement the same record contract with its own storage engine.

---

## Relationship to Other Documents

- [State Storage][state-storage] describes the current store. [ADR-035][adr-035] records the storage decisions.
  The `state-storage` cohort records the cutover sequence.
- [Procedure evolution][procedure-evolution] governs procedural design. Its verbs-over-mechanics rule supports
  Principle 6 here.
- [Knowledge evolution][knowledge-evolution] governs guidance placement and projection across audiences.
- [PM composition evolution][pm-composition-evolution] governs external PM authority, including interim ownership
  of work-unit artifacts.
- [Configurability architecture][config-arch] governs customization mechanisms. Principles 8–9 apply that guidance
  to storage and history choices.

---

[state-storage]: ../arc/strategy-state-storage.md
[adr-035]: ../../adr/adr-035-keep-operational-state-in-repository-refs.md
[adr-059]: ../../adr/adr-059-keep-direction-as-an-authored-order.md
[procedure-evolution]: strategy-procedure-evolution.md
[knowledge-evolution]: strategy-knowledge-evolution.md
[pm-composition-evolution]: strategy-pm-composition-evolution.md
[pm-boundaries]: strategy-pm-composition-evolution.md#interim-boundaries
[config-arch]: ../arc/strategy-configurability-architecture.md
