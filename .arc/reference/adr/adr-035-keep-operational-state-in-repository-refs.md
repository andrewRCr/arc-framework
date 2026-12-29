# ADR-035: Keep Operational State in Repository Refs Behind a Storage Contract

## Status

Accepted (2026-09-28). Proposed on 2026-09-24 with this condition: "This record moves to Accepted once the spikes
confirm the default backend on the hosts it must hold on, a workable projection in common editors, and the concurrency
model at its design envelope, or it is first amended to route a failing host to another backend, change the
projection's ignore strategy, or change a surface's concurrency mechanism." Its provisional parts were same-repository
refs as the default backend, with their ref layout and fetch-refspec installation (item 2); the projection's ignore
strategy (item 6); and the concurrency mechanism for each shared surface (item 7). The spikes in the [storage
substrate analysis][storage-analysis] § 11 reported:

- **Default backend.** It held on GitHub.com, GitLab.com and self-managed GitLab CE, Azure DevOps, Gitea, and Forgejo.
  GitHub Enterprise Server, on the must-hold floor, and Bitbucket were not tested, so the condition is not met for
  GitHub Enterprise Server. Its test is deferred, and this record is accepted on GitHub.com's evidence instead:
  self-managed GitLab CE, which runs the same code as GitLab.com, held just as GitLab.com did. A rejection on GitHub
  Enterprise Server reopens this decision. One ref per surface held under twenty-writer bursts, and ARC's refspec
  fetched the refs, which plain clones omit, into a remote-tracking namespace on every tested host.
- **Projection.** Workable with the ignore strategy in item 6, under a pass bar loosened on 2026-09-24 to allow one
  editor setting per machine.
- **Concurrency.** No write was lost at the design envelope once two mechanisms changed through the amend-first
  route. A conflicting edit still meets a typed refusal, but the refusal moves from the write to the next verb that
  depends on the entry, because refusing the write would strand the losing edit in a gitignored copy that is not
  durable. Inboxes and working memory merge entry by entry against a recorded base, with union limited to insertions,
  because a plain union silently undoes deletes.

Items 3, 4, and 8 were also made more specific before acceptance. Item 3 names the delivery and review records kept
under `.arc/system/.internal/` and every personal file user sync carries, and it leaves ARC's own core machinery to a
separate decision. Item 4 leaves to the contract design whether an integration-time record rides the export knob, and
item 8 how today's push setting for personal state carries over.

## Context

ARC keeps a work unit's operational and planning state — meta, draft, spec, task list, notes, cohort records, the
backlog, the completed archive, Candidate and transition records — as tracked files on code branches, and keeps
per-user state (inboxes, working memory, session notes) as a Git-notes snapshot attached to code commits. The cost
is measured in the [storage substrate analysis][storage-analysis] § 2:

- 59% of non-merge commits on `main` since 2026-07-01 touch only lifecycle directories;
- roughly a fifth of production code reads or writes tracked lifecycle state, and notes support adds ~13.8K lines;
- delivery's projection layer, lifecycle exclusion, and several hook, CI, and lint classifiers exist only because
  state rides code history;
- the singleton integration tail is placement-gated and now blocks work-unit landings, while Errands — whose identity
  already lives in `refs/arc/*` — land routinely;
- keying user state to commits is the recorded reason pushed work-unit branches may not be rewritten.

The recorded direction as of 2026-09-24 — storage evolution and the target it names,
`draft-arc-backend.md` — had already settled that operational state is materialized rather than tracked, that Git
stays canonical without a required service, that records are storage-agnostic, and that notes retire. It left the
store's shape open, assumed a separate private repository as the canonical store, kept the in-repo layout as a tier
that "works indefinitely", and sequenced record migrations ahead of any storage work. Its settled points carry forward
here, and the strategy is rewritten to match.

Two earlier decisions give way. [ADR-012][adr-012] Part 3 carries the user directory between machines as a Git-notes
snapshot; item 8 retires it. [ADR-025][adr-025] makes pushed work-unit branches append-only until integration as its
one hard invariant; item 9 replaces that with a configurable history policy once notes retire.

Options considered:

- **Keep tracked in-repo state.** No migration, but every cost above persists and grows with concurrency.
- **A private backing repository as the canonical store.** Delivers privacy, but requires pairing two repositories,
  resolving project identity, and coordinating writes across them; untested in practice here, and not every team
  wants a second repository.
- **A hosted coordination service.** Excluded by the service-optional principle; stays a deferred backend.
- **Generalized Git notes.** Keeps the defect: state keyed to code commits.
- **Same-repository custom refs as the default behind a pluggable storage contract, with a backing repository as
  one backend (chosen).** Removes state from code history with no second repository and no configuration, reuses
  the ref-backed store ARC already runs for user sync and Errands, and keeps privacy and branch-based review
  available through the backing-repository backend. Prior research set same-repo refs aside only because they do not
  deliver privacy; separating the default from the privacy case resolves that.

## Decision

We will move all operational and planning state out of tracked files and Git notes into a store reached through one
storage contract with pluggable backends.

1. **Contract.** One interface owns read, version-checked write, list, history, and sync of state families. Nothing
   above it knows which backend is active. The target namespace is a backend parameter.
2. **Backends.** A small curated set, chosen in configuration, with a migrate verb between them:
    - **Same-repository refs** (default): state lives under `refs/arc/*` on the code repository's remote, in refs
      split by work unit, identity, and shared surface; the exact surface list and split are left to the contract
      design. Plain clones omit the refs, so ARC installs a fetch refspec into a remote-tracking namespace. Writes
      push per machine in batches at coarse firing points, such as handoff, lifecycle transitions, and an explicit
      sync, never per write. Where the store and a code branch share a repository and remote, a lifecycle step that
      already pushes the branch carries its state refs in the same `--atomic` push; otherwise task close orders the two
      writes with a typed repair. Where the local copy lives — the code repository's own refs, or a separate Git
      directory inside `.git` against the same remote — is left to the contract design;
    - **Backing repository**: the same implementation against another repository, writing custom refs or ordinary
      branches — the privacy option and the route to PR-reviewed planning;
    - **Local-only**: state stays on one machine;
    - **Service**: deferred until demand exists.

   The default must hold on GitHub and GitLab, hosted and self-managed. Bitbucket and Azure DevOps should hold; where
   one does not, it falls back to the backing-repository backend at a documented cost. Gitea and Forgejo are best
   effort. The spikes confirmed every one of these hosts except GitHub Enterprise Server and Bitbucket, which were not
   tested.
3. **Clean split.** Work-unit artifacts, backlog and cohort records, the completed archive, the user directory's
   synced contents — inboxes, working memory, session notes, and every other personal file user sync carries today —
   and every record ARC writes about a work unit's lifecycle, delivery, or review move to the store, wherever they sit
   today. That includes the Candidate records with their attestations, the integration-boundary records with their
   delivery reservations and review outcomes, and the transition records kept under `.arc/system/.internal/`.
   Machinery, strategies, ADRs, research, analysis, and the project PRD stay tracked. This decision draws no line
   through ARC's own core machinery: whether it keeps being copied into each repository or resolves from the installed
   package is a separate decision, and nothing here may depend on it being tracked. No tracked operational-state tier
   remains. ROADMAP and status surfaces are derived, never stored.
4. **One knob stays.** `storage.track_design_docs` exports authored design into the code repository as a one-way copy
   for teams that review specs alongside code. Whether an integration-time record rides the same knob is left to the
   contract design.
5. **Files first.** The first implementation stores each artifact group as files behind the contract, with a file-copy
   projection. Structured records follow behind the same contract; until then, collections merge entry by entry over
   their files (item 7).
6. **Projection as working copy.** The store is authoritative. A projection at the familiar paths — `.arc/active/`,
   `.arc/backlog/`, `.arc/completed/`, and `.arc/user/<identity>/` — is what people and agents browse and edit; edits
   persist at firing points, such as increment close, handoff, session-init, and lifecycle verbs, merged against the
   store version each projected file was written from. Any artifact opens by name and is searchable from the editor a
   person already uses; `arc view` and status surfaces supplement that and never replace it. The shared surfaces are
   ignored through `.git/info/exclude`, and `.arc/user/*/` through `.gitignore`, so packaging tools that read only
   `.gitignore` never ship private notes. A tracked `.ignore` re-includes all of them for ripgrep-based search —
   VS Code, `rg`, `fd`, and terminal pickers — and Zed takes one user-level setting per machine, which `arc init`
   prints. Session locus derives from the checkout's marker and the store, not from which metas a checkout holds.
7. **Concurrency.** Concurrent sessions are the normal case: many per identity and several identities per repository.
   Disjoint edits merge without manual action, and no write is lost silently. A conflicting edit lands as a typed
   conflict record that keeps both sides; the next verb that depends on that entry refuses with a typed remedy until a
   resolution names the conflict, and status surfaces it. Whether a drain racing an edit to the same entry needs a
   record at all, since the edited entry stays in the file, is left to the contract design. Deciding verbs re-read the
   store rather than a projection that may be stale, every write is checked against the base it was made from, a refresh
   never overwrites an unsynced edit, and the writer refreshes the other worktrees on its machine. Exact claims (record
   numbers, slugs, work-unit claims) are compare-and-swap writes, and each checkout refuses a state head that does not
   descend from the last one it saw. Per surface: single-writer refs for work-unit state; entry merge for inboxes and
   working memory; a fractional-index rank field on each stub for backlog order; and three-way merge for shared prose.
   The default is designed for solo developers through small and mid-size teams — a design envelope of about ten people
   running about six sessions each. Larger scale belongs to the deferred service backend, and the contract must not
   preclude it.
8. **Notes retire** through a one-time import into the store; the old notes ref is kept as an archive tag. Whether
   personal state pushes on every sync or on request, as `user.notes_push` chooses today, is left to the contract
   design.
9. **History policy.** Once notes retire, `history.policy` becomes configurable, `rewrite-with-lease` by default and
   `append-only` by choice. The append-only invariant in `DEV-RULES.ARC` and the concurrent-work strategy is amended
   accordingly.
10. **Planning branches** remain as zero-commit local anchors for locus topology until in-flight derivation reads
    the store; branchless planning is then a separate change.

This takes effect at a single cutover per repository. This repository migrates through a quiesce → import → flip window,
rehearsed first on a scratch repository. The record-migration work units previously sequenced first are not
prerequisites; they fold into, shrink under, or follow this change as the analysis § 8 records. The decisions the
analysis leaves open (§ 6.9 and § 7) belong to the contract design, and none of their recorded options changes the
decisions above.

## Consequences

### Positive

- Planning churn leaves code history and pull-request views; lifecycle exclusion, placement gating, and the related
  classifiers can be deleted.
- Integration no longer depends on where a work unit's files sit on the branch, which removes the singleton wedge's
  storage-created causes.
- Every worktree sees the same store immediately, because the store lives in the common Git directory; in-flight
  derivation becomes a listing instead of a scan of every branch.
- User state stops depending on commit reachability, so orphaned and missing notes stop being possible.
- Work-unit branches can follow mainstream rewrite practice, which lets delivery delegate restacking to provider tools
  and attest the result.
- A solo developer or small team gets the change with no configuration; privacy and PR-reviewed planning remain one
  configuration choice away.

### Negative

- Planning changes on the default backend leave pull-request review, branch protection, and forge browsing. Custom
  refs are invisible in forge UI and omitted by plain clones. Forks copy none on GitHub, GitLab, Gitea, or Forgejo,
  while an Azure DevOps fork of every branch copies a snapshot nothing keeps in step. No tested host's branch
  protection reaches the refs by default, and GitHub rulesets refuse the pattern.
- The default backend does not provide privacy on public repositories.
- Most search tools skip a gitignored projection by default. Findability takes a tracked `.ignore` for ripgrep-based
  search and one user-level Zed setting per machine. Claude Code's shell `grep` still misses `.arc/user/<identity>/`;
  Emacs's `project.el`, which skips every file Git ignores, and Codex's `@` picker, which lists no untracked files,
  see none of the projection; JetBrains IDEs were not tested. Zed saves over a refreshed file without warning, so write
  safety rests on the projection's base check, not the editor.
- Anything that reads state through Git loses it: `git log` or `git show` on state paths, a pull-request diff, or a
  CI job that checks out only code sees none of it. Workflows, extensions, method overrides, and scripts read state by
  its projected path or through an `arc` command; ARC's own checks over work-unit artifacts run where state is
  written; and code that reads state out of Git history, such as `candidate-response-confirmation.ts`, moves before
  cutover.
- A Windows checkout needs its own handling: renames over open files retry, file identity is read at full precision,
  line endings normalize on read, and Git calls batch, since each process start costs about 30 ms.
- Cross-machine resume under `rewrite-with-lease` becomes "upstream moved; reset to it" rather than a failing
  fast-forward.
- The migration touches a large coupled surface and must be rehearsed before this repository cuts over.

### Risks

- GitHub Enterprise Server was not tested; a rejection there reopens this decision. Bitbucket was not tested either;
  if it rejects pushes to `refs/arc/*`, it defaults to the backing-repository backend.
- Anyone with write access can rewrite or delete state. The ancestry check makes a rewind visible rather than
  preventing it; opt-in host protection is left to the contract design.
- Mirroring and copying tools can lose or split state: Gitea and Forgejo push mirrors delete `refs/arc/*` on the
  target, a GitLab mirror leaves its two ends with independent state, and backup or migration tools that copy only
  branches and tags drop it. A repository keeps one designated state host.
- Freshness across machines stays open: a machine sees another's writes only after it fetches, and a no-change fetch
  costs most of a second, so fetches run at coarse points or in the background.
- Push volume at team scale is untested. Per-machine batching bounds it against GitHub's guidance of six pushes a
  minute per repository, which code pushes share; a team near the envelope can move state to a backing repository,
  which spends its own push budget.
- Host policy can refuse state commits: Azure DevOps's commit-author policy accepts them only when they are authored
  as the user.
- Unsynced work can be lost outside ARC. ARC's teardown persists first and refuses while a projected file is
  unadopted or held by a conflict, but `git clean -x` or a plain `git worktree remove` deletes gitignored files
  without a prompt, and a file created in a projected folder is unknown to the store until it is adopted. Locking
  each worktree ARC spawns would make a plain removal refuse without a double force, a guard the contract design
  weighs; `git clean -x` has none, so the time between an edit and its next firing point bounds the loss.
- On Windows, a same-size save inside one NTFS timestamp tick is invisible to the stat re-check that keeps a refresh
  off an unsynced edit, and re-reading the content instead loses edits. The candidate, a re-check under an exclusive
  handle, is untested.
- History size depends on layout. Stored paths must be unique across refs, ARC must run Git maintenance itself, and
  rotation to a new ref name bounds what a clone fetches. A host's own repacking, which ARC does not control, can
  undo the delta savings.

## Amending This Document

<!-- Reserved for post-implementation learnings per the three-tier amendment model
     (strategy-adr-methodology.md). Append dated annotations as `**Amendment (YYYY-MM-DD):** …`. -->

**Amendment (2026-09-29):** GitHub Enterprise Server held. A 3.22.1 trial instance repeated the host spike and matched
GitHub.com on every check ([storage substrate analysis][storage-analysis] § 11.3), so the test deferred in § Status is
met and the first risk's reopening clause does not fire. On that host an ordinary member with write access can
rewrite or delete any state ref, as the second risk states, and one with read access can only fetch. Bitbucket remains
untested.

**Amendment (2026-09-29):** The contract design refines item 7 for work-unit state and exact claims. A work unit's meta
and task list stay single-writer, written only from its own checkout; its prose may also be written from the owner's
other checkouts, through compare-and-swap and three-way line merge. Entries routed to a work unit land in its inbound
list, merged entry by entry: anyone with write access to the project inserts, and only the owner's sessions edit or
remove. Every record's identity is now a generated UID, so a slug is no longer claimed by compare-and-swap. Slug
uniqueness holds by a check against live records at creation, and a clash between machines resolves by write-then-gate:
both records exist, the projection refuses to place the second on the taken path, and a rename resolves it. Record
numbers and work-unit claims stay compare-and-swap writes.

**Amendment (2026-09-29):** The contract design refines item 2's fetch and push mechanics. ARC fetches state explicitly
into a remote-tracking namespace — at session start, at every firing point, and on `arc sync` — and adds no refspec to
the code remote's configuration, so ordinary and editor background fetches never pull state or print state-ref updates;
a separate Git directory for the store is ARC's own and may carry one. Where `--atomic` is unavailable — a backing
repository's second remote, or a host without it — the code leg pushes first and the state leg second, each independent,
with no typed repair: the local store keeps an unpushed write, a status line reports it, and the next firing point or
`arc sync` retries it.

**Amendment (2026-09-29):** The contract design settles item 4. `storage.track_design_docs` takes `none | specs`, with
`specs` the default where ARC's configuration is tracked and `none` fixed where ARC leaves no tracked files. The copy
exists for review only: prepublication adds the spec to the work unit's branch, a finding that changes the spec
re-exports it, and the cleanup before merge deletes it, so it never reaches the base branch and the store remains the
spec's only lasting home. The merge gate fails while the copy is present. No integration-time record is tracked; the
stored meta and its history are the record.

**Amendment (2026-09-29):** Item 10's separate change is folded forward. Planning branches retire with the rewrite that
moves in-flight derivation onto the store: a work unit in planning keeps its own worktree, detached at the base branch's
tip, and activation creates its work branch there.

**Amendment (2026-11-14):** The cutover refines how item 8 keeps the old notes ref. An archive tag would not keep
personal notes private: `git push --tags` publishes every tag, so from a public repository it would publish every past
personal note. The importing machine instead moves its notes ref under a namespace that is neither a tag nor pushed. The
code remote holds no notes refs, and no other machine keeps a clone past the quiesce, so that local ref is the only
copy. It is deleted after the quiesce → import → flip window, together with the other leftover notes refs that notes
sync made. Notes still retire through the one-time import.

**Amendment (2026-11-17):** The cutover refines item 2's push order for `arc sync`. Sync publishes state first and
alone, whatever its branch push's outcome, and reports each push separately, rather than carrying the state refs in the
branch's `--atomic` push, so a slow or failing push gate on the branch no longer holds state back. Sync paired the two
pushes while state lived in Git notes, which are keyed to commits; the store keys nothing to a commit a remote must
hold. A task capture may already name a commit no remote holds, since task close checks only that the commit is
reachable locally, and a capture's copy key, built from the commit's author and patch ID, survives a rebase that leaves
the patch text unchanged; no reader changes. This supersedes the 2026-09-29 amendment's order where `--atomic` is
unavailable, code leg first and state leg second: sync publishes state first there too, and the rest of that amendment
stands.

**Amendment (2026-11-17):** Item 6's projection lays `.arc/completed/` read-only. A correction to archived work opens
one file with `arc edit <path>`, which makes it writable in that worktree under the same edit rights. The edit
persists at the next command, as any edit does, and `arc save` lays the file read-only again. The decision stands: the
store is authoritative, and the working copy sits at the familiar paths, opened in a person's own editor.

**Amendment (2026-12-01):** Item 2's default backend is the custom-ref backend selected by `selectStore` in
`lib/store/create.ts`. Same-repository, backing-repository, and local-only storage use that backend. `arc store remote`
sets `remote.<name>.arc-state` to `push`, `read`, or `off`. `readRefDesignation` in `lib/store/ref/designation.ts`
reads those roles from Git configuration.

For a new store, `designatedStoreLayout` in `lib/store/ref/layout-designation.ts` selects the common Git directory's
own refs for a sole publisher on the code remote. A separate publisher or a local-only store uses a bare repository at
`arc/store` under that directory. `readRefRepository` and `writeRefRepository` in `lib/store/ref/repository.ts` honor the
installed location, and `arc store migrate --to <remote-or-url>` moves existing state. `runStateLeg` in
`handlers/sync-state-leg.ts` publishes personal state with project state on `arc sync` when a state push remote is
designated. A local-only store skips the state push.

ARC fetches state at fewer points than the September 29 amendment to item 2 lists. A pull fetches the state families the
clone may read and any history the caller names, and merges what the publishing remote returns; a pull can also fetch
the histories its merge discovers (`pullRefStore` in `lib/store/ref/pull.ts`, `fetchRefRemote` and `fetchRefHistories`
in `lib/store/ref/fetch.ts`). Session-init pulls when `session.remote_sync` is on (`probeStoreUserPull` in
`lib/session-init/store-user-pull.ts`). Every state push pulls first, so `arc sync` pulls before it publishes
(`runStateLeg`), and `arc archive` pulls as it publishes the archive (`publishArchive` in
`lib/work-unit/verbs/archive-store.ts`, `pullPushBasis` in `lib/store/ref/push.ts`). The full-protection Errand runtime
pulls before it reads its basis (`readBasis` in `lib/errand/store-runtime.ts`), and so do opening or linking an Errand
and promoting one (`prepareHandlerErrandAdoption` in `handlers/errand-entry-storage.ts`, `promoteStoreErrandAtRuntime`
in `lib/errand/promote-store-runtime.ts`); a UID operand resolves against local records first, so a UID no pull has
brought yet is refused with a pull-and-retry remedy (`resolveSubjectOperand` in `lib/store/subject-operand.ts`).
`arc init` pulls a designated state remote, `arc join` pulls the joining person's state (`pullJoinStore` in
`handlers/join.ts`), and a status view asked to fetch pulls first (`pullStoreStatus` in
`handlers/status/store-locus.ts`). A read that lacks a history's objects pulls once more with that history added
(`readStateHistory` in `lib/handoff/state-history.ts`, `pullHistoryForRetry` in `lib/store/pull-consumption.ts`); a
handoff's opening status probe can take that retry (`deriveStoreRestateCandidates` in `lib/handoff/restate-store.ts`),
and so can a rename (`runStoreRename` in `lib/work-unit/verbs/rename-store.ts`). Apart from that retry, `arc handoff
write` maintains the local store and fetches nothing, a work unit's handoff fetches through `arc sync`, which the
handoff workflow runs under its sync interlock, and the other work-unit lifecycle transitions fetch nothing. The code
remote's configuration still carries no state refspec.

Item 3's split leaves integration checkpoints machine-local. `integrationCheckpointLocation` in
`scripts/integration/checkpoint-store.ts` keeps integration checkpoints in the primary checkout's identity directory,
under `.internal/integration-checkpoints/<work-item-uid>/`. Work-unit artifacts follow their stored placement through
`workItemPath` in `lib/store/projection/desired-paths.ts`.

For item 4, `exportWorkUnitSpec` in `lib/work-unit/design-export.ts` writes and stages the temporary review copy at
`.arc/specs/<slug>/spec-<slug>.md`. The integration workflow's candidate-tail cleanup commits its deletion before
merge. With `merge.lock: draft`, `mergeIntegration` in `scripts/integration/merge.ts` releases the draft lock before
merging the checkpointed head. The shipped merge-gate recipe requires `ci-ok` for CI results alone. The cleanup
procedure and configured draft hold guard the copy's removal. An early merge can leave the copy on base for an
ordinary change to remove. The cleanup removes the copy from base's tree, not from its history: under a merge or
rebase strategy, base history keeps the commits that added and deleted it, and the store holds the authoritative
spec. See `spec-seam-delivery-review.md` § 12.5 and § 13 item 6.

For item 6, `registerProjectionHooks` in `lib/store/projection/command-hooks.ts` starts projection before a command's
action, including `arc save`. The primary and eligible ARC-claimed checkouts project the shared backlog and archive,
cohort documents, project inbox, and the current identity's projectable personal documents. `projectionRecordPath`
and `workItemPath` in `lib/store/projection/desired-paths.ts` lay the checkout's own active item and the other active
items selected by `selectProjectionView` in `lib/store/projection/view-selection.ts`. The file view covers
human-editable artifacts, including a stored Errand's description. Machine records are read through the store.

`sendWriteBack` in `lib/store/projection/write-back.ts` takes in eligible edits against their recorded base at command
start. An archive correction must target one regular file at an admitted archive path in the checkout, satisfy that
record's edit rights, and be opened with `arc edit`. `projectionEditResult` in `lib/store/projection/edit.ts` records
the opening before making the file writable. A successfully saved archive edit returns to read-only under `arc save`.

`guardReplacement` in `lib/store/projection/replace-guard.ts` rechecks files before replacement. The accepted window
in `spec-projection-substrate.md` § 17 starts after the final content read of an aside copy. A write through a handle
opened before replacement can then be lost, whether it happens before or after `deleteAsideCopy` in
`lib/store/projection/stampless.ts` unlinks the aside pathname. The writer's refresh of other local worktrees is
advisory. `requestProjectionFanOut` and `flushProjectionFanOut` in `lib/store/projection/fan-out-scheduler.ts` may
defer it until projection locks clear or leave another worktree to refresh at its next command.

For item 7 and the Status account of concurrency, `prepareCapturedWrites` in `lib/store/ref/write-current.ts` can
refuse stale or immutable writes with `version-conflict` at submission. When a stale edit can merge from its historical
base, `mergeRefMutation` in `lib/store/ref/write-merge.ts` can retain both sides while persisting the merged content.
`appendRefConflicts` in `lib/store/ref/write-conflicts.ts` stores the typed conflict record. `arc status --conflicts`
shows retained conflicts. Dependent inbox operations refuse with a resolution remedy through `entryConflictRefusal`
in `lib/inbox/conflicts.ts`.

When a drain races an edit, `mergeEntryText` in `lib/store/concurrency/entry-merge.ts` keeps the changed entry in its
source without recording that race as a conflict. `arc route` can carry the survivor to its recorded destination.
`mayReplaceEntry` in `lib/inbox/admission.ts` determines whether to replace the held entry's title and prose or add a
new entry that cites it. Item 6's accepted open-handle window bounds the no-silent-loss claim.

Item 7's checkout claims are local. In `lib/store/current-work-unit-marker.ts`, `readClaimedCurrentWorkUnit`
resolves the claim from that checkout's ownership marker.

`mergeArchiveTree` in `lib/store/ref/sync-archive.ts` can reassign unpublished archive numbers after the incoming
quarter's highest sequence, keeping established assignments.

The ref backend defers fractional ranks for backlog stubs until a consumer needs them, as described in
`spec-storage-ref-backend.md` § 3.8. `compareStatusRows` in `lib/status/render.ts` orders the backlog status view by
priority, cohort, and work-unit name. [ADR-042][adr-042] item 4 gives each person an ordered Errand queue. Its entries
carry fractional ranks, assigned on import by `importQueue` in `lib/store/ref/import/pending-entries.ts` and
maintained by `setErrandQueue` in `lib/inbox/queue.ts`.

The September 29 amendment to item 7 is scoped by placement. `workUnitRights` in `lib/store/projection/rights.ts`
allows shared edits to a backlog unit's Planning artifacts. The owner edits active and completed files, and only
an active unit's meta and task list require its claimed checkout. The owner edits inbound files directly. Routing
can insert into an eligible inbound list. `mayRemoveEntry` in `lib/inbox/admission.ts` allows shared removal by
routing from the backlog and requires the owner beyond the backlog.

The generated UID belongs to the record's owner, such as a work item or cohort. `OwnerIdentitySchema` in
`lib/store/identity.ts` identifies a person by slug without a UID. `checkCreationAdmission` in
`lib/store/creation-admission.ts` checks the live slug at creation. `clashRepair` in `lib/store/clash-repair.ts` names
the repair for the competing holders. For live current-name holders, use `arc rename <uid> <new-slug>` for a cohort
or work-unit holder, or `arc errand close <uid>` for an Errand holder, as the remedy directs. Former-name ties direct
the caller to a current name, and completed ties report the holders without offering a lifecycle repair.

For item 9, pushed work-unit branches remain append-only until integration after notes retire. The configurable
`history.policy` and its `rewrite-with-lease` default are deferred. `selectStore` in `lib/store/create.ts` selects the
ref backend for state while the append-only convention in [ADR-025][adr-025] continues to govern code branches.

The September 29 amendment to item 10 describes a spawned `arc start`. `occupyStoreGraduation` in
`lib/work-unit/atomic-graduation.ts` backs the detached-at-base start and also supports an in-place start that preserves
the checkout's existing HEAD and branch. `arc activate` creates the work branch for a branchless start through
`runStoreActivate` in `lib/work-unit/verbs/activate-deactivate-store.ts`. A unit can enter Planning on a branch.
`promotionMeta` in `lib/errand/promote-store.ts` can set Planning during `arc errand promote`, which creates and
checks out a work branch at the Errand tip. `runStoreDeactivate` in `lib/work-unit/verbs/activate-deactivate-store.ts`
returns a unit to Planning while retaining the existing branch and its store link.

The Context's "storage evolution" is `strategy-storage-evolution.md` at commit `3e405898ff`, as the direction stood
when this ADR was proposed.

**Amendment (2026-12-28):** Item 7 has each checkout refuse a state head that does not descend from the last one it
saw. That covers the heads ARC fetches. A state ref can also move back on the machine itself, as when a person runs
`git fetch` with a forced `refs/arc/*` refspec, which replaces saves not yet published. ARC now notices that too.

`updateStoreRefTransaction` in `lib/store/ref/ref-transaction.ts` has Git log every move of a state ref. At a command's
start, `reportRollbacks` in `lib/store/ref/rollback.ts` compares the state the checkout last recorded with the current
one. A save that no state ref holds any longer is lost: ARC keeps it under `refs/arc-lost/`, beside `refs/arc/*` so a
fetch of state can't reach it, and every command names the record, both versions and the commands that settle it. Reads
go on. Git refuses an ARC write to that record in the same transaction for as long as the kept save stands, whichever
checkout noticed the loss, and writes to other records go on. `arc sync` leaves that record out and exchanges the rest.
A checkout whose files are newer than the store also stops its saves, so a pending edit never lands on the older
version. The person restores the lost saves, or sets them aside under `refs/arc-kept/` and goes on from the older
version. When the other version is published, restoring and then pulling merges the two; ARC doesn't combine two
versions that exist only on the machine.

A move of the store deletes the store it leaves, which can hold the only copy of a lost save. So before it copies
anything, `findUnsettledSaves` in the same file makes that comparison for every checkout of the clone, from the state
each last recorded, and the move stops until every loss is settled. It leaves out a checkout whose record can't be read.
A command's own check that finds a possible loss waits for a running move, as ARC's writes do, then looks at the store
the move left.

The move checks once. Git commands a person types while it runs aren't covered: a forced fetch can still drop a save,
and a printed command that restores a save or sets one aside can be undone, because the old store goes when the move
ends. A move also carries over only the newest recorded state, so a checkout that hasn't run a command since can't
report a later rollback.

Five rollbacks go unreported: one in a closed item's retained history, one whose older state the checkout has already
recorded, one that goes further back than a version a person accepted, one whose earlier state no checkout recorded or
Git has since collected, and one made by hand while a move runs. The log has entries for the first three, and in the
third the version set aside still holds the saves. Git's automatic maintenance leaves these logs alone, so
`maintainRefStore` in `lib/store/ref/maintain.ts` trims them at each handoff, a closed item's excepted, to Git's
configured age, by default 90 days, and 30 for an entry whose saves were lost.

Comparing two states in full refuses when a record went back, since ARC rebuilds files from that comparison. Comparing
only named records doesn't, and reports no change: the check at each command's start is what names a rollback.

---

[storage-analysis]: ../supplemental/analysis/analysis-storage-substrate-direction.md
[adr-012]: adr-012-adopt-unified-user-directory-model.md
[adr-025]: adr-025-concurrent-work-by-convention.md
[adr-042]: adr-042-store-the-errand-as-a-work-item.md
