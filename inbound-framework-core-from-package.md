# Inbound

## Inbound

### `[ ]` **Add generated editor documents to the projection's path list; consolidate the managed `.gitignore` lists**
- _Shapes:_ `the ignore strategy's path list, which the storage program keeps open for this work unit.`
- _Created:_ `2026-10-09`
- _Id:_ `1989e0cc`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).


- _Observation (editor documents):_ `schema-introspection-layer` generates per-schema editor documents at
  `.arc/system/.internal/schemas/<id>.schema.json`: derived, never stored, written by one writer at `arc init`,
  `arc update`, `arc join`, and every ARC-owned worktree provisioning site, refreshed by `arc schema install`, with no
  `init-recipe.json` entry. The writer ignores the directory per clone through the shared `info/exclude`, as
  `ensureWorktreeMarkerIgnored` does, and leaves the tracked `.gitignore` block untouched.

- _Observation (`.gitignore` block):_ the managed block is written from five identical hand-copied entry lists
  (`init.ts`, `update.ts`, `reconfigure.ts`, and twice in `join.ts`). No layout address covers today's entries
  (`pristine.json`, `worktree-marker.json`, the `.arc/user/*/` glob, harness skill paths), and the ARC repository's
  own block, which no command maintains there, already lacks `worktree-marker.json`.

- _Approach:_ join the schemas directory to the projection's path list, ignored per clone as the storage direction
  sets, and derive the block's entries from one list.

- _Captured during:_ `schema-introspection-layer` draft close, 2026-10-07.

### `[ ]` **Leave the projection's machine-local files alone when the package projects `.arc/system/`**
- _Shapes:_ `` the package as a second projection source with read-only copies (`storage-contract`'s D13, More than one ``
- _Created:_ `2026-10-11`
- _Id:_ `798ebf82`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: framework-core-from-package`), housekeep drain (2026-10-11).

  source), and the path list the projection's exclude writer accepts `.arc/system/` paths into.

- _Observation:_ three per-worktree machine-local things sit under `.arc/system/.internal/`, inside the tree a package
  source would project: the projection's aside folder, `.arc/system/.internal/projection/`, which holds aside copies,
  staged files, and the racy-timestamp reference stamp; the checkout marker, `worktree-marker.json`
  (`lib/git/worktree-marker.ts`); and the pristine store, `pristine.json`. A source that writes, refreshes, or prunes
  `.arc/system/` as a whole would delete or overwrite them. `storage-projection` registers the aside folder in
  `MACHINE_LOCAL_PATHS` under a checkout-relative root with the pattern `.arc/system/.internal/projection/**` — never
  all of `.internal/`, which also holds stored records — while the marker and the pristine store are not listed yet
  (`cohort-storage-seam.md` § Soft coordination, "The machine-local set").

- _Approach:_ have the package source skip every path `MACHINE_LOCAL_PATHS` lists, and list the marker and the
  pristine store there before it lands, rather than hand-keeping exclusions in the source.

- _Drain note (2026-10-11):_ the machine-local path list (`MACHINE_LOCAL_PATHS`) is `storage-projection`'s
  planned addition, not yet on `main`.

- _Captured during:_ `storage-projection` draft close, 2026-10-10.

### `[ ]` **Give Configurable files a merge baseline no single checkout holds**
- _Shapes:_ `§ Approach, "Each Configurable file splits so the project's part is its own tracked overlay over the`
- _Created:_ `2026-10-23`
- _Id:_ `1e353b5d`

- _Routed from:_ `adopter-install-authority` draft-design, the `arc update` audit against scaffold-tool practice,
  2026-10-23.

  package default".

- _Observation:_ `arc update` three-way merges each Configurable file against its baseline in
  `.arc/system/.internal/pristine.json`, which is gitignored, and `arc join` does not rebuild it. In any checkout
  without it — a work-unit worktree, a fresh clone, another machine — `lib/manifest/apply.ts` takes the new version
  as the base, so every upstream change to those files is dropped and recorded as applied. Copier and cruft avoid a
  stored base: they re-render the previous template version from the pinned version and the stored answers.

- _Approach:_ the overlay model must not depend on a machine-local base: either the overlay removes the merge
  entirely, or the base is rebuilt from the pinned installed version. Until then an Errand makes `arc update` refuse,
  with a remedy, when a Configurable file has no baseline (`USER-INBOX § Errand`); it lands before CineXplorer's first
  update.

### `[ ]` **Build what a read-only projection source adds, against the installed package as that source**
- _Shapes:_ `§ Constraints (more than one source, read-only copies), beside "Leave the projection's machine-local files`
- _Created:_ `2026-11-10`
- _Id:_ `fe390d39`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  alone when the package projects `.arc/system/`".

- _Observation:_ `projection-worktrees` builds only the projection's source seam (Owner, 2026-11-06, at its task
  generation): the engine reads records through `Pick<Store, "read" | "list" | "version" | "changes">`, refresh and
  full materialization take the source as a parameter, and the store is the only source. What a read-only source adds
  was deferred to the first one, this unit's installed package: each source's own state version in the projection
  index, which holds one (`ProjectionIndexSchema.state`, a strict versioned schema); protection of a read-only source's
  files, which needs a source input to the edit rights and protection (`readProjectionEditRights`,
  `readProjectionProtection`, whose protected reasons are identity, checkout, and verb alone), a notice naming the
  source (`spec-projection-write-back.md` § 8.2 already words it), and write-back refusing an edit to one as a refused
  edit; and the `.arc/system/` paths it projects added to the exclude writer's list, leaving `MACHINE_LOCAL_PATHS`
  entries there alone.

- _Approach:_ shape all three against the package source when this unit designs its read-only projection; the index
  field is a format bump the pre-release posture allows.

- _Captured during:_ `projection-worktrees` generate-tasks, grounding audit, 2026-11-06 (Owner-approved; the target
  has no session).

