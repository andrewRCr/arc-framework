# Spec (`outline`): cutover-decompose-removal

- **Origin:** [internal]
- **Purpose:** Remove repository-backed decomposition while preserving decomposition over stored records, eliminating
  the unused candidate-branch machinery and its dead dependencies.

---

## Problem / Context

Decomposition distributes one work unit's planning content and dependencies among authored destinations. The CLI
contains two implementations: `handleDecompose` selects `runStoreDecomposeCommand` when `usesOffBranchState` holds,
and otherwise runs the repository-backed machine. The latter plans over Git trees and creates decomposition
candidates; the store implementation operates on versioned records and remains supported.

Implementation begins only after the repository has switched to the ref store for planning and operational state.
The required prerequisite contract is that `createStore` selects off-branch state by default, surviving test callers
use that backend or explicitly identify an old-substrate subject, help describes store decomposition, and a
representative decomposition cut has passed on a flipped repository copy. These conditions are not claims that the
unfinished switch and rehearsal already passed.

## Decisions

1. **Delete the old machine by its callers.** Remove the remaining repository-backed arm of `handleDecompose`, the
   `decompose-v3` and `git-decompose-*` implementation in `lib/work-unit/`, and the old candidate callers in
   `lib/work-unit/verbs/teardown.ts` and `lib/git/in-flight-derivation.ts`. Within that machine, whatever the store
   implementation imports survives; follow shared dependencies outward and delete a module or export only with its last
   caller. Neither a filename prefix nor the absence of a store import proves a shared dependency dead. With the arm
   gone, `handleDecompose` passes every validated invocation inside an ARC project to `runStoreDecomposeCommand`,
   whichever store it composed: the in-repo store override (`ARC_IN_REPO_STORE`) gets no refusal of its own. The arm's
   dispatch refusal (`inRepoDecomposeDispatchRefusal`) leaves with it, and so do the two remedies only it names
   (`decomposeRevisionStep` and `decomposeDiscardStep`, `lib/store/pre-flip-steps.ts`).

2. **Preserve the store implementation and shared helpers.** Keep `lib/decompose/`, `runStoreDecomposeCommand`
   (`handlers/decompose-store.ts`), `decompose-content.ts`, and `decompose-command-renderer.ts`, except for exports that
   served only the deleted machine (Decisions 3 and 4). Preserve preflight, additive creation, retirement, extraction,
   revision, discard, destination authoring, and preview/apply authority. In particular, keep `scanV3DecomposeContent`,
   `resolveV3DecomposeContentLocator`, and `renderV3DecomposeArgv`; their names do not make them obsolete.
   `runStoreDecomposeAdditive` atomically creates member/cohort scaffolds and the stored map before destination
   authoring. `runStoreDecomposeFinish` checks the terminal preview's apply authority before retirement or extraction:
   retirement removes the origin, whereas extraction preserves it. The terminal batch lands the cut. This deletion
   changes none of those capabilities or behaviors.

3. **Remove internal option leftovers with their old callers.** Remove `v3DecomposeAdvanceBaseArgv`,
   `renderV3DecomposeAdvanceBaseCommand`, the `advanceBase` entry in `DECOMPOSE_MODE_KEYS`, and remaining
   old-library references with their last callers. Apply the same check to map-valued `--finish`, preserving bare
   `--finish` and its `--apply` authority. Exposed-option removal owns the CLI registrations, obsolete fields in
   `DecomposeCommandInputSchema`, their mappings in `decomposeCommandInputRegistration`, handler branches reached
   only through that input, the store dispatcher's obsolete-option refusals, and obsolete schema-error wording.
   This change removes the remaining repository-backed machinery and old renderer/routing residue. If a separate
   removal has not yet removed a live caller, retain its dependency until that caller goes.

4. **Remove shared residue only when unused.** The candidate set includes the transition-record cluster
   (`git-transition-record-enumeration.ts`, `terminal-transition-record-writer.ts`, `transition-record-store.ts`),
   `transition-overlay.ts`, `artifactMatcher` and `pruneEmptyBacklogSource` in `mutators/relocate-artifacts.ts`,
   `resolveProjectReadinessViewInput`, `deriveInFlight` and its branch-tree readers, and the `ProtectionMode` type,
   which surviving code still uses. For mixed modules, remove only obsolete exports: meta-at-ref readers may leave
   `remote-ref-reader.ts` while its live network helpers survive. Preserve every other live caller's dependency. This
   permits the old decomposition removal and the broader in-repo implementation removal to land in either order.

   The same rule reaches exports. Beyond the shared residue above, which leaves only with its last caller, and the
   type-only modules cut down below, exactly these exports leave surviving modules, and no other export does:

   - `decompose-content.ts`: `resolveV3DecomposeSourceUnit`, `V3DecomposeSourceReference` with the schema it is
     inferred from, `v3SourceId`, and the export of `V3DecomposeContentLocator`;
   - `decompose-command-renderer.ts`: `v3DecomposePreflightArgv`, `v3DecomposeExecuteArgv`, `v3DecomposeExtractArgv`,
     `v3DecomposeFinishPreviewArgv`, `v3DecomposeFinishApplyArgv`, `v3DecomposeAdvanceBaseArgv`,
     `renderV3DecomposePreflightCommand`, `renderV3DecomposeExecuteCommand`, `renderV3DecomposeExtractCommand`,
     `renderV3DecomposeAdvanceBaseCommand`, and the export of `renderV3DecomposeCommandArgument`;
   - `io-context.ts`: `readGitObjectBytes`;
   - `git-decomposition-object-readers.ts`: `stateMatches`, `GitDecompositionObjectReaderDependencies` and
     `changedPaths`;
   - `remote-ref-reader.ts`: `readLiveRemoteBranchTip`, `LiveRemoteBranchTipResult` and
     `ReadLiveRemoteBranchTipOptions`;
   - `work-unit-slug.ts`: `completedWorkUnitMetaSlug`;
   - `pre-flip-steps.ts`: `decomposeRevisionStep` and `decomposeDiscardStep` (Decision 1).

   Each served old decomposition and has no live caller once the deleted machine is gone: it loses its last one with
   that machine, or already had none. A live caller is production code outside the export's module; a test, or a use
   inside the module, does not keep an export. Other exports that were already unused stay.

   An old-machine module that surviving code still reaches only for types is cut down to what that code uses and is not
   moved into it: in-repo graduation (`planning-artifact-tuple.ts`, `validated-graduation-transaction.ts`) reads the
   path-state types `V3PlanCanonicalPathState` and `V3PlanObservedPathState` (`decompose-v3-plan.ts`) and
   `V3DecomposeMachine` (`decompose-v3-schema.ts`). The production schema registry stops registering the old cut map
   (`registerDecomposeSchemas`, called from `production-schema-registry.ts`): no command accepts that map once the
   repository-backed arm is gone, so `arc schema` no longer lists the `decompose-cut-map` schema.

5. **Inventory late, then remove callers before dependencies.** Take the exact source and test inventory from the
   fixed switch head or the landed base, recording the commit. Re-check the prerequisite contract there. Search
   imports, exports, schemas, option mappings, registrations, callers, tests, and fixtures; trace both direct and
   transitive reach from the store path and other live consumers. Check shared modules against adjacent removal
   boundaries before assigning them here. Remove old callers and the repository-backed handler arm before their
   dependencies, with obsolete-only tests and references removed alongside the corresponding code. Delete a suite
   or fixture only when its sole subject is deleted behavior; retain store/shared-helper assertions in mixed suites.

6. **Keep one deletion concern.** This remains one work unit at its measured size: 31 old-machine modules of 12,672
   source lines, with test changes touching about 58 files of some 31,500 lines, 31 of them (about 18,600 lines) deleted
   whole, past the project's mark of about 10,000 changed lines at which a work unit's boundary returns to the Owner,
   who kept it whole (2026-12-04). Nearly every changed line is a deletion, each suite leaves with the module it covers,
   and another branch or review would not reduce the subsystem a reviewer must understand. Exact counts are inventory
   results, not deletion criteria. Use existing verification and test harnesses; introduce no deletion framework or
   persistent inventory tooling.

7. **Close the two decomposition cohorts.** The decomposition hardening subcohort (`decompose-core-hardening`) and
   its parent (`decompose-transform-integrity`) close against their unchanged closeout criteria. Every member of
   both has shipped or carries a recorded retirement. The representative real cut is the one made on the flipped
   repository copy during the cutover's second rehearsal stage: it retired `operational-state-docs` into three
   members, and its terminal batch applied after the distribution's approval with no repair. Each cohort record
   gains its closeout: the evidence for each criterion, including the interrupted-execute caveat the parent carries;
   its closeout owner, corrected from the storage cutover to this change; and, in the subcohort's, three findings from
   the cutover's formal review (F16, F17, F23) recorded as routed to the work-unit capture `384df645` rather than open
   against it. Where a criterion written for the repository-backed machine is met differently by the store
   implementation, the record says how. A criterion the evidence does not meet returns for Owner direction instead
   of closing. The records then close through `arc cohort close`, the subcohort first.

**ADR dispositions:** none for these decisions. They remove unused implementation and references, preserve the
existing store contract, and make tactical code-organization and verification choices; no new architecture or
external-contract decision is introduced.

## Scope boundary (No-gos)

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- No store-decomposition redesign, behavior improvements, renames, new helpers, abstractions, refactors, or tooling
  beyond a one-off inventory check.
- No workflow rewrite, representative cutover rehearsal, or change to the decomposition hardening closeout criteria.
  The required rehearsal is prerequisite evidence; verification here checks preservation after deletion.
- No broader in-repo store/capability collapse, tracked-state command or hook removal, exposed-option registrations,
  obsolete command-input fields/mappings and their exclusive handler branches, store-refusal removal, or product
  renaming. Shared internal modules leave here only under the last-caller rule; sharing a module does not transfer
  another removal's scope.
- Return for Owner direction before keeping something the rule deletes, deleting something it preserves, changing
  a survivor beyond removing a reference to deleted code, or crossing an adjacent removal boundary. Unexpected
  live old-machine callers require that decision before changing the adopted scope.
- Keep the plan bounded to the deletion set, its rule and order, survivor protection, and verification. Material
  growth beyond those concerns requires an explicit scope decision.

## Consequences & Risks

The obsolete implementation and its test burden disappear while store decomposition remains available. Shared
modules may temporarily remain because another live caller still needs them; that is required preservation, not
authority to remove the caller or redesign a survivor. A stale inventory could delete a newly shared dependency or
leave an orphan, so the recorded implementation basis and full caller search govern the exact removal set.

Final file lists wait for a fixed switch head or landed base. Planning may establish these rules earlier, but neither
unfinished prerequisites nor the late inventory justify implementing against today's pre-switch tree. If any
prerequisite contract changes or fails, resolve its effect before implementation; do not compensate through an
unapproved store-behavior change. This work does not hold the cutover window. As a release Should, if it misses the
start of the product-renaming sweep, it waits until after the deadline and that sweep's dependency on it is removed
at the Owner's call. Before the build changes code, the Owner confirms the sweep has not started, since no read of the
store can show an activation not yet published; after that, the order of this change and the sweep is the Owner's to
hold, when the sweep starts and when this change's merge is approved, since an open dependency does not stop the
sweep's work unit from starting (`runStoreActivate`).

## Success Criteria

- The recorded source/test inventory is exhausted: old repository-backed decomposition and its dead callers are removed,
  no dangling live reference remains, shared residue stays only while a live caller needs it, and the exports Decision 4
  lists are gone from their modules. `arc decompose` passes every validated invocation inside an ARC project to the
  store implementation, and `arc schema` no longer lists the old cut map.
- Both source and test type checks pass, and the surviving store-decomposition and shared-helper suites pass.
- A disposable ref-store fixture completes retirement and extraction through the built `arc decompose` CLI,
  including preflight, additive creation, destination authoring, and approved finish. No decomposition candidate
  branch or base-advancement step is needed. The retained store behavior and preview/apply checks remain intact.
- Both decomposition cohorts are closed, each record carrying its closeout evidence per criterion and its corrected
  closeout owner, and the subcohort's recording the three routed findings.

## Open items

No open design decisions. Exact files and existing verification cases were selected at the landed base, `main`
`0d8d09d32d`, after the switch to the ref store landed; implementation re-checks them where its build starts.

## Amendments

- Amended 2026-12-03 — Decisions 1, 2 and 4 settle what the arm's removal leaves behind: every invocation goes to
  the store implementation, exports left without a caller go, old-machine modules kept for their types are cut down
  to those types, and the old cut map leaves the schema registry. Decision 7 and its success criterion add the
  closure of the two decomposition cohorts. — Owner decisions at task generation's inventory review (2026-12-03,
  10:00 pm CT), and the closure's placement in this change (Owner, 2026-11-27).
- Amended 2026-12-04 — Decision 6 states the measured size in place of the earlier estimate and records that the
  work unit stays whole at it; Open items records the landed base. — Owner decision at task generation's pre-save
  stop (2026-12-04, 7:16 am CT).
- Amended 2026-12-04 — Decision 4 defines a live caller, and Decision 6 corrects the measured source total. — Owner
  approval of the task-list review's first-pass dispositions (2026-12-04, 9:26 am CT).
- Amended 2026-12-04 — Decision 4 no longer names `stateMatches` as a reader of the path-state type: it has no live
  caller, so it leaves under the same rule. — Owner decision during the task-list review (2026-12-04, 9:40 am CT).
- Amended 2026-12-07 — Decision 4 names the two exports it reaches that already had no caller and leaves other
  already-unused exports out; Consequences & Risks states that after the build starts the Owner holds this change's
  order against the renaming sweep. — Owner decisions at the task-list review's second fix check (2026-12-07,
  11:37 am CT).
- Amended 2026-12-07 — The first success criterion asks for a live caller only within Decision 4's reach, matching the
  rule's stated scope. — Owner approval at the task-list review's third fix check (2026-12-07, 11:49 am CT).
- Amended 2026-12-07 — Decision 4 lists the exports that leave surviving modules and no others, and the first success
  criterion follows it; Consequences & Risks has the Owner confirm at build start that the renaming sweep has not
  started. — Owner decisions at the task-list review's fourth fix check (2026-12-07, 11:58 am CT).
- Amended 2026-12-07 — Decision 1 and the first success criterion say every validated invocation inside an ARC
  project; Decision 4 names `ProtectionMode`'s live callers; Decision 6 gives the measured test counts. — Owner approval
  at the task-list review's second pass (2026-12-07, 12:38 pm CT).
- Amended 2026-12-07 — Decision 4 says only that `ProtectionMode` keeps live callers, which the notes list; Decision 6's
  test counts include the suite that gains the grouping assertion. — Owner approval at the task-list review's first fix
  check after its second pass (2026-12-07, 12:52 pm CT).
- Amended 2026-12-07 — Decision 6 rounds the measured test counts, which now include the suite that gains the shared Git
  executor's byte-input case. — Owner approval at the task-list review's third pass (2026-12-07, 1:36 pm CT).

---
