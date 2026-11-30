# Inbound

## Inbound

### `[ ]` **User-scoped inbox-clean-start policy**
- _Created:_ `2026-06-01`
- _Id:_ `f904a04b`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: TBD`), work-routing-discipline housekeep drain (2026-06-01).
- _Concern:_ emptying `USER-INBOX` before starting a work unit is recommended practice, not a hard gate. Some
  users may want ARC to require a clean personal inbox at `init-work-unit`; teams may find that paternalistic as
  a default.
- _Approach:_ a user-scoped setting such as `inbox.init_policy = warn | require-clean` (or equivalent),
  defaulting to advisory behavior while allowing stricter personal discipline.
- _Captured during:_ work-routing-discipline Task 5.2.
- _Note:_ landing here as the per-user config-settings home; if it reads more as an `init-work-unit` /
  planning-module policy than a storage concern, re-route at integration.

### `[ ]` **Flexible CLI config probe over the resolver (ceremonies stop hand-reading `arc-config.yml`)**
- _Created:_ `2026-06-19`
- _Id:_ `82e2d374`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: config-storage-architecture`), housekeep drain (2026-06-19);
  captured during `lifecycle-mechanics-tail` integrate-work-unit Step 1 (2026-06-18).
- _Concern:_ workflow ceremonies resolve config by hand-reading `arc-config.yml` — hit at integrate-work-unit
  Step 1 (grepped `branch.base` / `merge.strategy` / `archive.cadence` / the then-live `review.pre_merge`, none
  surfaced by the session-init probe's fixed config slice). A correctness gap, not just ergonomics: the interlock modes
  (`commit.interlock` / `push.interlock`) are git-config-resolved with documented defaults — not yaml — and this WU
  is moving more keys (`role`, the three interlocks, `releaseOptedIn`) into `.arc/user/{identity}/config.user.yml`.
  So an agent reading raw yaml silently diverges from the real resolver (`lib/config/resolved-settings.ts`), and
  the drift worsens as that move lands.
- _Approach:_ a caller-agnostic config probe (`arc config get <key> --json`, or an `arc status --config --json`
  mode) over the one resolver, read lazily at point-of-need — the same read authority the session-init envelope's
  `config.value.settings` slice consumes, generalized. Explicitly **not** broadening the fixed init slice (that
  bloats every init for values most sessions never touch).
- _Scope:_ configuration cohort's; design toward the post-storage-move resolver so it sits on records, not today's
  yaml. Natural anchor is `config-storage-architecture` (already touches the resolver + the probe-envelope
  consumers); may instead graduate to its own sibling stub in the cohort — drain decides. Check overlap with
  `schema-introspection-layer` (architecture-remediation) for any config-value introspection it already implies.

### `[ ]` **Repair the configuration reader so `arc-config.yml` reads as the YAML it is**
- _Shapes:_ `its inbound-buffer entry "Flexible CLI config probe over the resolver", which asks to check overlap with`
- _Created:_ `2026-10-09`
- _Id:_ `43fb2412`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  `schema-introspection-layer` (answered here), its § Scope, and its § Companion ADR; the `configuration` cohort record
  gives this work unit the file/schema boundary.

- _Observation (format):_ `arc-config.yml` parses as valid YAML (`js-yaml` reads both copies), but ARC does not read
  it as YAML. `parseArcConfig` (`lib/config/index.ts`) matches `^([\w.]+):\s*(.*)$` per line, strips quotes, keeps the
  first of duplicate keys, and parses into `RawArcConfigSchema = z.record(z.string(), z.string())`; the githooks read
  through `arc_config_get` (`arc-lib.sh`, `grep`/`cut`). `ArcConfigSchema` describes that string record, and
  `ARC_CONFIG_FIELDS` (`lib/config/schema.ts`) records each key's real type as a policy over the string. A YAML parser
  reads `hooks.subject_max_length: 72` as a number and `review.frontline_sources: []` as a list, strips an inline
  comment the line reader keeps in the value, and rejects a duplicate key the line reader resolves to the first. The
  writers are line-based too (`update.ts` `parseConfigLine`, `manifest/apply.ts`).

- _Observation (ADR-003's premise):_ ADR-003 chose the line format so hooks read configuration without a YAML library.
  That premise has weakened, unevenly. Each hook's gates read in shell — its enable check, and `pre-commit`'s
  `pm.mode` — and moving them behind the CLI adds a CLI dependency. Past its gate, `commit-msg` already depends on the
  CLI: it fails the commit when `arc` cannot be resolved, and `arc check commit-msg` reads its own settings
  (`lib/commit-check/config.ts`). `pre-commit` under `arc-in-git` calls `arc hook-remedy-roadmap-conflict` on every
  run (from source in the ARC repository), so its other reads (`branch.base`, `branch.protection`, `hooks.*`) could
  move behind the CLI there at no new cost; outside `arc-in-git` it calls no CLI, and moving them adds that
  dependency. `pre-push` reads only its enable check.

- _Observation (second file):_ `quality-gate-hooks` adds a check-declaration file beside `arc-config.yml` and a
  structured-file read to the config layer (its D2). The seam is one shared typed reader for both; whether the files
  merge is this work unit's call. That session has been told and records the seam.

- _Approach:_ decide whether the reader becomes a YAML parser, with the hooks reading resolved values through the
  CLI (the `arc config get` probe) beyond their shell gates, and amend ADR-003 accordingly. Typed values come from
  `ARC_CONFIG_FIELDS`. Once `ArcConfigSchema` describes the real types, it composes into
  `createProductionSchemaRegistry()`, publishes through `arc schema get`, and can take an editor document by
  registering with `authored: "editor-document"` (`schema-introspection-layer` D4: parser-faithful, `z.strictObject`
  where the CLI rejects unknown keys).

- _Captured during:_ `schema-introspection-layer` draft close, 2026-10-07 (examined at the Owner's direction; that
  draft leaves `arc-config` unpublished until this repair).

### `[ ]` **Keep a person's identity slug unique and stable across machines**
- _Shapes:_ `` § Approach > Identity bootstrap, and § Coordination — `state-storage`. ``
- _Created:_ `2026-10-09`
- _Id:_ `e929e0e8`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).


- _Observation:_ `storage-seam` stores a work item's owner as the person's identity slug (`arc.identity`), which
  already keys every identity-scoped path and ref (`.arc/user/<id>/`, `refs/arc/user/<id>/`); see
  `draft-storage-seam.md` § Shared decisions, item 2 (2026-10-09). Nothing keeps that slug unique or stable. Two
  teammates choosing the same slug share owner-only edit rights, both personal inboxes, and working memory; one person
  setting different values on two machines splits into two identities. The seam's locus member warns of a collision
  at `arc user add`, `arc init`, and `arc join` from the flip, but cannot refuse, since a slug cannot tell the same
  person's second machine from a second person.

- _Approach:_ decide collision handling and split-identity detection where identity lives. A person UID, if ever
  needed, would take identity names as its aliases, so stored owner values resolve unchanged with no rewrite. Git
  `user.name` and `user.email` are not candidates: they vary by machine, and an email in every record would publish
  addresses into state on a public repository.

- _Captured during:_ `storage-seam` draft-design, shared decision 2, 2026-10-09.

### `[ ]` **Correct the identity entry's premise: the owner falls back to the slugified Git `user.name`**
- _Shapes:_ `the entry "Keep a person's identity slug unique and stable across machines".`
- _Created:_ `2026-10-11`
- _Id:_ `0343ebbe`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: config-storage-architecture`), housekeep drain (2026-10-11).


- _Observation:_ that entry takes the owner from `arc.identity` alone and calls Git `user.name` no candidate. The
  contract resolves identity as `arc.identity` or, when that is unset, the slugified Git `user.name` (`resolveIdentity`,
  `lib/git/identity.ts`), and the seam stores that slug as the owner (`spec-seam-record-kinds.md` § 4). The fallback
  makes one person's slug differing between machines likelier. An email stays excluded.

- _Approach:_ correct the entry's premise, and weigh the fallback when deciding split-identity detection.

- _Captured during:_ `storage-seam` draft close, 2026-10-09.

### `[ ]` **Short identity (`arc.identity.short`) for rendered surfaces**
- _Created:_ `2026-06-04`
- _Id:_ `ed408fdf`

- _Routed from:_ agile-wu-lifecycle graduation (PR #55), 2026-06-04 — surfaced rendering the ROADMAP Owner
  column.
- _Concern:_ the Owner field renders the full identity (`andrew` now; a git/source-control username like
  `andrewRCr` in general), wide and repeated on every row. A second short form (initials, e.g. `aRC`) would let
  rendered views (ROADMAP, STATUS.USER) show a compact owner without losing the canonical identity.
- _Approach:_ add `arc.identity.short` alongside `arc.identity` in the per-developer config substrate
  (`config.user.yml`); default to derived initials, user-overridable.
- _Note:_ storage home is this WU; the render consumption is roadmap-tooling's (coordinate at PRD).

### `[ ]` **Decide where the state remote's per-clone designation lives**
- _Created:_ `2026-09-30`
- _Id:_ `97d61895`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: config-storage-architecture`), housekeep drain (2026-09-30);
  captured during `storage-contract` draft-design, adversarial pass 1 (2026-09-30).
- _Observation:_ `storage-contract` requires the state remote to be designated per clone, as Git's
  `remote.pushDefault` is. It is designated without asking only when the remote holding the project's state is the one
  the clone pushes code to, and `arc init` designates it at creation. A fork asks once, a run that cannot ask stays
  read-only, and a lone remote is never designated by default. The requirement leaves where the setting lives to this
  work unit (C7), and marks the designation core and `storage-ref-backend`'s to build (C14). This draft's § Coordination
  — `state-storage` holds only the per-machine `.local/` tier, so a parallel member waits on a decision its owner's
  draft does not hold.
- _Approach:_ Add the designation to § Coordination — `state-storage`, beside the `.local/` tier: which configuration
  tier holds it (per clone, so likely `.local/`), and how `arc init` and the fork prompt write it. Settle it before
  `storage-ref-backend` builds the designation.

### `[ ]` **Keep the state remote's designation in Git config, outside the move of `arc.*` preferences into files**
- _Shapes:_ `its inbound entry "Decide where the state remote's per-clone designation lives".`
- _Created:_ `2026-10-11`
- _Id:_ `252e4edd`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: config-storage-architecture`), housekeep drain (2026-10-11).


- _Observation:_ `storage-ref-backend` settles that entry's question. The designation is a fact about Git's remotes and
  must never sync, so it stays in Git config, outside this work unit's move of the `arc.*` preferences into files; the
  ref backend builds it and reads it before sync reaches a remote (`draft-storage-ref-backend.md` § Decisions,
  Ownership and Layouts and remotes).

- _Approach:_ record the answer at that entry, and leave the designation out of the move.

- _Drain note (2026-10-11):_ this settles the held entry above against its lean (`.local/`); integrate it as
  that entry's answer.

- _Captured during:_ `storage-ref-backend` draft close, 2026-10-10.

### `[ ]` **Let a person designate where their own personal state publishes**
- _Shapes:_ `the held entry "Decide where the state remote's per-clone designation lives" — a designation per`
- _Created:_ `2026-10-11`
- _Id:_ `8e853d39`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD`), housekeep drain (2026-10-11).

  scope extends the per-clone one, and this work unit owns user-scope configuration.

- _Observation:_ on the ref backend's default layout, identity-scope refs — `USER-INBOX`, `WORKING-MEMORY`, scratch,
  claims, the Errand queue — publish with project state, since D14 designates one state remote per clone. A team member
  therefore cannot keep their personal state off the team's remote. The principled form is a designation per scope:
  the project's remote is the project's call, and the person's — the code remote by default, a remote of their own, or
  none — is theirs. The hard part is privacy: kept in the code repository's refs, personal refs share a transaction
  with project refs but a mirror push still publishes them; in a separate Git directory they are private, but a batch
  across both cannot commit atomically. The backend composes its push set by scope, so the designation lands
  additively (`draft-storage-ref-backend.md` § Decisions, The version model).

- _Approach:_ a deferred follow-on, provisional, likely in the `configuration` cohort beside
  `config-storage-architecture`, which owns user-scope configuration; its tripwire is a person asking to keep personal
  state off a shared remote.

- _Captured during:_ `storage-ref-backend` draft close, 2026-10-10.

### `[ ]` **Move the machine-local files in `.arc/system/.internal/` into a local-only folder**
- _Shapes:_ `` § "`.internal/` → `.local/` rename (user dir only)", its "System dir untouched" decision, and the In scope ``
- _Created:_ `2026-10-15`
- _Id:_ `7a8372f4`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: config-storage-architecture`), housekeep drain (2026-10-15).

  line keeping the system `.internal/` untouched.

- _Observation:_ `.arc/system/.internal/` mixes tracked machinery with three machine-local files: the checkout marker
  (`worktree-marker.json`), the pristine store (`pristine.json`), and the generated schemas (`schemas/`).
  `storage-projection` starts `.arc/system/.local/`, a folder for machine-local files alone, for its aside folder, and
  registers the three where they stand in `MACHINE_LOCAL_PATHS` (`draft-storage-projection.md` § Coordination, item 5),
  so the system folder gains a local-only sibling while three local files stay outside it.

- _Approach:_ move the three into `.arc/system/.local/`, reopening "System dir untouched" for the system folder. It
  touches the marker's path (`lib/git/worktree-marker.ts`), the managed ignore blocks `arc init`, `join`, `reconfigure`,
  and `update` write, the shipped Codex hook (`codex-recovery-marker.mjs`), the pristine store's readers
  (`commands/diff.ts`, `commands/reconfigure.ts`), and the schema folder's exclude
  (`lib/schema-command/editor-documents.ts`). Every live worktree's marker needs a one-off move at landing, or it reads
  as unmarked until respawned.

- _Wait:_ until `seam-locus` lands, since it rewrites the marker's admission and derivation; the marker moves once.

- _Captured during:_ `storage-projection`'s draft refresh, disposing of the held `.arc/system/.internal/` capture,
  2026-10-13.

### `[ ]` **Preserve the machine-local check runner in the global configuration model**
- _Shapes:_ `Approach's global configuration tier; Scope's global reader/writer; precedence boundary and companion`
- _Created:_ `2026-10-28`
- _Id:_ `a3533023`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

  ADR.

- _Observation:_ The runner design accepted on 2026-10-26 places `checks.runner` in `~/.arc/config.yml` as a literal
  executable/argument array. Projects declare `runner: true` eligibility and keep their ordinary check commands.
  `machine-check-runner` introduces only this reader ahead of the broader configuration work; identity bootstrap and
  existing preference resolution remain with their current owners. The configuration draft's identity-only global
  tier must incorporate this setting rather than reject, discard or relocate it when the global substrate expands.

- _Approach:_ Adopt the same global home and argv setting, retaining its person/machine-local scope. Runner command
  configuration does not sync through user notes or the store. Missing configuration preserves native execution;
  malformed configuration and a broken configured executable remain visible problems. Runner placement and fallback
  policy belong to the configured adapter. The implementation handoff is independent of the cohort's broader
  migration and the storage cutover; no new prerequisite edge was agreed.

- _Additional evidence:_ Adoption exposed `resolveArcRoot` treating the machine-only `.arc/config.yml` directory as
  a project marker, breaking outside-project commands below home. The discovery correction distinguishes machine
  settings from project `system/` content and covers a real project installed at the configured home. Preserve that
  distinction when evolving global configuration or considering the draft's project-config rename/hoist; global
  settings alone must not establish a project root. This adds no broader resolver or migration requirement here.

- _Files:_ `draft-machine-check-runner.md`, `adr-039-use-provider-neutral-check-runners.md` (Proposed), and
  `draft-config-storage-architecture.md`.

- _Captured during:_ `machine-check-runner` and `distributed-check-shards` co-design, 2026-10-26. The approved runner
  design and shared ADR hold the decision; this capture is the handoff for the configuration owner's planning pass.

### `[ ]` **Expire a work unit's scratch folder after it ends**
- _Shapes:_ `§ Approach's three-tier table, for where the expiry setting lives. The storage register row ("removed and`
- _Created:_ `2026-11-10`
- _Id:_ `78a6e0a2`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  reported") and shipped `spec-seam-locus.md` § 2.8 ("reported … never removes") disagree.

- _Observation:_ From the flip, the user-reference reconcile reports an ended work unit's `scratch/work-unit/<slug>/`
  for its person to remove and never removes a folder (`spec-seam-locus.md` § 2.8), so scratch grows without bound,
  and from the flip scratch files are stored records that sync to every machine.

- _Approach:_ an expiry the person sets once (for example seven days after archive), applied under that standing
  choice, with the never-remove-unasked rule kept for everything else; weigh a size note for stored scratch. Neighbor:
  `config-storage-architecture`, for where the setting lives.

- _Captured during:_ `project-manager.ARC`'s survey of where agents write on this machine, 2026-11-10 (Owner-approved;
  `pm-briefs/machine-write-zones.md`).

### `[ ]` **Carry an identity's machine-local ARC state to a new machine**
- _Shapes:_ `§ Problem / Motivation ("Cross-machine sync is absent"); its out-of-scope config migration is a neighbor,`
- _Created:_ `2026-11-10`
- _Id:_ `b5e537a6`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  not this concern.

- _Observation:_ The Owner's session host moves to a new Linux box between about 11-28 and early December, before the
  flip, so this move copies personal state by hand (`primary.ARC`'s capture). After the flip, a clone and a state
  fetch bring back stored state, personal records and scratch included, but not `.internal/` (the import skips it),
  the machine-local review state in `.git/arc/`, `~/.arc/config.yml`, the per-clone `arc.*` Git settings
  (`config-storage-architecture` records cross-machine sync as absent), or harness configuration.

- _Approach:_ a verb that lists and bundles what a fresh clone does not bring and checks the new machine afterward,
  taking this move's hand list as its first evidence. Candidate home: `config-storage-architecture`. After the flip;
  the Owner asked for it as built-in ARC functionality.

- _Captured during:_ `project-manager.ARC`'s survey of where agents write on this machine, 2026-11-10 (Owner-approved;
  `pm-briefs/machine-write-zones.md`).

