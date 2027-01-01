# Strategy: State Storage

ARC keeps planning and operational state in a store with its own history. A checkout projects that state into files
people, editors, and tools can use directly. ARC saves changes to the local store and synchronizes that store with
its designated remote. Code and project documentation follow the repository's branch history.

---

## What the Store Holds

The store is the authority for work-item state. It keeps design units and, under full protection, Errands, including
their lifecycle placement, metas, task lists, drafts, specs, notes, companion documents, and inbound entries. Under
partial protection an Errand has no stored record; its checkout's marker holds it. It also keeps cohorts, the project
inbox and the project's direction, review records and evidence, the project registry and lineage, and personal records
and claims. Personal records include the personal inbox, working memory, the person's own direction, and personal
documents. Some records, such as review evidence and claims, are maintained by ARC verbs and have no editable file.
Status and archive listings are derived from records.

The code repository tracks project machinery, including framework files, project configuration, and the project's own
reference documents. A design unit's design can also have one tracked review copy, which the
`storage.track_design_docs` setting in [Project Configuration][project-config] decides:

- `none`, the default, keeps the design in the store. Local reviewers are given it from there.
- `specs` adds the copy at `.arc/specs/<slug>/spec-<slug>.md`. Publication writes and stages it from the design version
  the change's reads were given, a PRD and then its RFC in one file where the design has both, and commits it before the
  push. Under a `manual` commit interlock it stops for the session to commit that file alone and run publication again.
  Integration removes the copy after review. A hosted reviewer sees the design only where the pull request's diff holds
  the copy.

The stored design stays the authority either way. Make design edits in the projection and save them there, never in the
copy. Under a private delivery plan, `specs` has attestation and an applicable review fix write and stage the copy
instead, for a single-file specification only.

Workflows, extensions, and scripts read state from projected files or through ARC verbs. A branch tree, index,
or branch diff cannot supply the current state. ARC's storage contract resolves records independently of their
checkout paths and lets the backend handle the refs. Use [Prepare Commits][prepare-commits] for the boundary
between branch commits and saved state.

## Where the Store Lives

The default shared layout uses the code repository's `refs/arc/*` namespace. Work items and cohorts have their own refs
under `refs/arc/work/` and `refs/arc/cohort/`, keyed by stable identity. Review records sit within the work item's ref,
and lineage sits within the project registry. The project inbox and registry have separate refs under
`refs/arc/project/`. Personal records and claims have separate refs under `refs/arc/user/<identity>/`. Each direction
document has a ref of its own there: `refs/arc/project/direction` for the project's, and
`refs/arc/user/<identity>/direction` for a person's. The archive uses quarter refs under `refs/arc/archive/` and retains
ended item and cohort history under `refs/arc/history/`.

This keeps planning and operational changes out of branch history. Anyone who can read the repository can fetch
the state refs published there, including published personal records. Identity scope governs ARC's use of those
records. Repository access governs who can fetch them.

The same ref backend supports a separate backing repository and local-only use. The default shared layout keeps
the local refs in the code repository. A separate layout keeps them in a bare repository shared by this clone's
worktrees. Use a backing repository with its own access controls when state and code need different readership.
A store with no state publisher still keeps its saved records and history on the machine.

`storage.backing_repository` in [Project Configuration][project-config] names the backing repository by URL or path.
An empty value leaves the pointer unset. ARC consults the invoking checkout's pointer when deciding an initial
backing destination or handling an explicit publication choice that needs it. Ordinary reads use the store already
present in the clone. Existing remote roles govern routine synchronization. Changing the pointer alone leaves an
existing publisher's designation in place.

Use `arc store remote` to inspect or set the clone's state remote roles. `push` designates the single publisher and
also makes it a pull source. `read` fetches project state into a read-only source for ARC to consult, separate from
the writable store. `off` excludes a remote from state synchronization. ARC can designate the project's code remote
at project creation or on first pull when the code remote is the sole source that already holds the project's state.
When ARC needs a choice, settle the reported designation before publishing. Choosing independent publication with a
backing pointer requires consent to publish what the clone already holds, including any project state previously
pulled into it.

Use `arc store migrate` when moving state to a different destination. `arc store remote` can refuse a second
publisher and direct you to migration so the state and its publication destination move together. A move that copies
state asks once before it starts, since the copy holds everything this clone last saw at the old home, everyone's
personal records included. So does `arc store remote backing push` when it copies state to a changed backing
repository. Where no one can be asked, pass `--personal publish`.

## What a Checkout Projects

ARC lays out ignored, untracked files in each checkout that holds a projection. The same stored record can have
copies in several worktrees of a clone. ARC remembers the version each file came from so that saving a copy can
account for edits made elsewhere. Leave the generated base stamp and notices in place when editing Markdown.

- **Current work.** `.arc/active/current/` contains the in-flight item claimed by this checkout and, for a design unit,
  copies of its live cohort documents. The project setting `layout.active` defaults to `nested`. `flat` puts
  the checkout's own item and its cohort copies directly in `.arc/active/`.
- **Other in-flight work.** `.arc/active/in-flight/design-units/<slug>/` and `.arc/active/in-flight/errands/<slug>/`
  contain selected views of other active design units and Errands. The Git setting `arc.inflightView` defaults to
  `mine`, which selects other items owned by the current identity. `cohort` selects items in the current design
  unit's exact cohort, and `all` selects every other active item. `mine` and `cohort` leave out paused items. Add
  individual slugs, paused or not, with one `arc.inflightPin` entry per item.
- **Backlog.** A design unit's folder is under `.arc/backlog/planned/` or `.arc/backlog/provisional/`, following any
  cohort path in its placement. Live cohort documents are under the planned backlog, the project inbox is
  `.arc/backlog/INBOX.PROJECT.md`, and the project's direction is `.arc/backlog/DIRECTION.PROJECT.md`.
- **Archive.** Completed design units are under `.arc/completed/<quarter>/<sequence>_<slug>/`. Cohort closeouts and
  archived Errand descriptions also appear under their quarter.
- **Personal files.** The current identity's projected personal documents, including its inbox, working memory and own
  direction (`DIRECTION.USER.md`), live under `.arc/user/<identity>/`.

The work item, identity, and checkout determine edit rights. For active design units, the owner edits the meta and task
list from the checkout that claims the unit. The owner can edit the unit's prose from another checkout that projects it.
Planning work in the backlog can be edited by other identities. Inbound entries remain owner-editable. The project
inbox, the project's direction and cohort documents are shared editing surfaces. Personal files are editable by their
identity, and an Errand's description and inbound entries are editable by its owner wherever those files project.
Managed fields and lifecycle transitions still follow their owning verbs. ARC rechecks rights when accepting a file's
edits.

Archive files are read-only when laid. A design-unit owner can correct its archived records. Use `arc edit <path>`
to open one authorized file for correction in place. `arc save` returns the file to read-only once ARC has accepted
its edit or verified that it is unchanged. If ARC cannot accept an opened file's edit, the edit can remain pending
and the file can stay open. A full projection rebuild can clear the opening, so check the file's status if a rebuild
interrupted a correction. For archive corrections, see [Archive Design Unit][archive-design-unit].

Personal files kept for a design unit, such as its review reports, are under `scratch/work-unit/<slug>/` in the
identity's folder. Only the primary checkout shows every unit's, finished ones included. A worktree opened for a design
unit shows that unit's, and any other worktree shows none. Files a worktree already has, or that are written there,
stay.

Use `arc view --path` to find the selected artifact's file in this checkout. A record with no projected file can
still be rendered by `arc view` when the artifact is available in the local store. `arc status` reports projection
health, paths with outstanding conditions, and available remedies. Use those paths and reports when working across
checkouts or after a layout or view change.

## Saving and Synchronizing

An ARC command that runs projection work takes in pending edits at startup, before the verb runs. This applies to
inspection verbs too. ARC checks the edit against its saved base, its current record, and the write rules. Accepted
edits become local store writes and can refresh sibling worktrees. A direction document's file is the exception: each
worktree refreshes its own at its next ARC command. ARC reports pending or refused edits with their paths and remedies.
The verb can still succeed while a particular file remains unsettled.

Use `arc save` when the intent is to persist pending edits, including archive corrections, and before cleaning or
leaving a checkout. Check the per-file diagnostics and the Projection section of `arc status` before counting on
an edit being stored. A save updates local state. It can fetch missing history needed to retry an ended item's
write. Publishing is a separate operation.

Use `arc sync` to exchange saved state. It runs the usual startup write-back, restores missing projections, pulls
state, then publishes eligible changes to the designated publisher. This exchange covers project state and the
current identity's personal records and claims. The publisher's incoming changes reconcile with local state. Read
sources refresh their own views. ARC checks the publication basis again before pushing. The state exchange precedes
the branch synchronization leg, whose policy and result are independent. A branch push can run even when state
publication is blocked. [Session Handoff][session-handoff] governs when the workflow invokes sync.

ARC publishes a person's own records, their claims and their own direction among them, once that person has answered for
this clone. An interactive `arc sync` that has such changes to publish shows the address and asks:

- `publish` covers that address. A changed push address needs a new answer.
- `keep` holds the changes in this clone, whatever the address.
- "Not now" saves nothing, and a later sync asks again.

Each identity has one answer per clone, which the clone's worktrees share. `arc store personal` shows it, and
`arc store personal publish` or `arc store personal keep` sets it, which also answers where no one can be asked. Until
there is an answer, project state still publishes, and `arc sync` and `arc archive` name what they left out and how to
answer.

ARC also pulls state during `arc init` and `arc join` as part of state remote setup, at session initialization when
remote sync is enabled, before `arc handoff write` writes, and when a status view explicitly requests a fetch. A handoff
that cannot reach the remote is still written, and its result says the remote was not checked. `arc archive` attempts
publication as part of recording a completed design unit and its cohort closeout. A local-only store continues to accept
saves and skips state publication. A configured read source can still be fetched. An unanswered designation is reported
as a choice to settle before publication proceeds.

## Conflicts and Resolution

ARC compares the edit with the record version that was projected and the version currently stored. Independent changes
can merge automatically where the record's rules allow it. A direction document's order merges too, and reads
`unconfirmed` when the copies changed it in different ways, until a person confirms it. A clash that cannot be accepted
can leave labelled markers with both versions in the checkout file while the edit stays pending. ARC also draws markers
for retained text conflicts when it can place both sides safely. Whole-record conflicts and retained conflicts without a
safe marker location show the stored content with a notice and a conflict identifier. When ARC must preserve a file it
cannot redraw, it reports any conflict it could not show.

Write-back refuses an unresolved checkout clash or a partial edit inside standing markers. An intact set of
stored-conflict markers can remain visible while ARC accepts unrelated valid edits. When malformed markers can be
isolated to entries in a list, ARC can still accept valid edits elsewhere in the list. Operations that require a
settled record, such as exporting a conflicted spec for review, refuse until its conflicts are resolved. ARC's
checkout removal check also refuses when a projected conflict still needs resolution. Use the conflict view in
`arc status` to inspect the stored alternatives when a notice gives an identifier.

For a marked conflict, edit the file to the intended result, remove the marker controls and any instruction to
resolve by hand, and save. Use `arc edit <path>` first if an archived file needs to be opened. When a conflict
notice or an ambiguous base gives an identifier, follow the reported `arc save` remedy for that identifier. ARC
checks the resolution against the current record and ordinary edit rules. An accepted resolution saves the result
and closes any stored conflict it resolves. Recheck the file and status if a new change arrived during resolution.

## Cleaning and Removing Checkouts

`git clean -x` can delete ignored projected files when run with the options and path scope that remove them. It
performs no ARC save. Any edit that exists only in a deleted file can be lost. Records already saved in the local
store survive, and `arc sync` can lay their files out again in an eligible checkout.

ARC normally locks worktrees it spawns, so a plain `git worktree remove` refuses while that lock is held. Use
`arc teardown` for a design unit or the applicable Errand exit, `arc errand close`, `arc errand abandon`, or
`arc errand leave`, so ARC can check and persist the projection before removal. Plain Git removal of an unlocked
worktree, including one claimed in place, can discard ignored edits without taking them into the store. Forcing
removal past the lock has the same risk. See [Concurrent Work][concurrent-work] for checkout ownership and exits.

---

[archive-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/archive-design-unit.md
[concurrent-work]: strategy-concurrent-work.md
[prepare-commits]: ../../../system/workflows/arc/supplemental/prepare-commits.md
[project-config]: ../../../system/arc-config.yml
[session-handoff]: ../../../system/workflows/arc/session-lifecycle/session-handoff.md
