# Inbound

## Inbound

### `[ ]` **Add a dependency-edge flag to `arc stub`**
- _Created:_ `2026-07-23`
- _Id:_ `3300eb54`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-07-23); captured while minting the
  `chunked-delivery` sibling during `pr-decomposition`.
- _Concern:_ `arc stub` cannot set `Depends On`, so dependency-bearing stubs require an immediate hand edit that
  also stales the readiness view emitted by the command.
- _Fold-in:_ add `--depends-on <slug>` at the stub mutation boundary so the dependency is present before the
  command's own readiness regeneration. Sequence this with the existing first-class render-verb concern: the flag
  removes the common manual path, while the render verb covers other render-field edits.

### `[ ]` **The pinned-workspace need: project-level view surfaces under parallelism**
- _Created:_ `2026-07-18`
- _Id:_ `d63e65ff`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: roadmap-tooling`), housekeep drain (2026-07-18); captured
  at the storage-substrate grooming (2026-07-17).
- _Concern:_ the pre-parallelism operator workspace (editor pinned to USER-INBOX + ROADMAP + active task list)
  broke under worktrees — state forks per checkout and files reopen on every swap. Per-WU context resolves via
  `arc-view`/`status-hud` (cwd-resolved); the _project-level_ slice (roadmap/status, inbox) is this WU's render
  surface.
- _Fold-in:_ note as a demand signal + forward-compat door — keep the door open for a project-status view/watch
  surface (e.g. `arc status --project` piped or `--watch`), driven by usage evidence, not committed v1 scope.
  Non-overlap holds (`arc view` never grows a project renderer); coordinate verb semantics with the `status-hud`
  stub (status/HUD family vs. artifact-view family, settled 2026-07-17).

### `[ ]` **Preserve projection diagnostics as out-of-band advisories**
- _Created:_ `2026-07-14`
- _Id:_ `3a89087a`

- _Routed from:_ `readiness-advisory-ordering` errand, 2026-07-14.
- _Concern:_ the projection base now keeps composer warnings out of the rendered document body while retaining
  them as structured results. Human `arc status --project` output routes them to stderr, JSON retains the
  structured warnings, and lifecycle/start callers surface them as summaries. The `ROADMAP → STATUS.PROJECT`
  rename and final `arc roadmap render` surface must preserve that channel split rather than reintroduce a
  warnings section into the managed artifact.
- _Constraint:_ prospective lifecycle renders suppress only own-branch residue superseded by the transition tree;
  genuine source and dependency warnings remain out-of-band advisories. Treat this as a projection-engine
  contract to carry through the render-standard pass, not a render-standard choice to reopen.

### `[ ]` **STATUS.USER writer offline merge and document chrome**
- _Created:_ `2026-06-06`
- _Id:_ `1ffe8df3`

- _Routed from:_ `USER-INBOX § Backlog`, housekeep drain (2026-06-06); captured during
  `class-model-foundation` ready-slice work.
- _Concern:_ the eventual `STATUS.USER` writer should reconcile cached in-flight data with a fresh local ready
  slice on the online-but-unreachable path, instead of degrading the whole view to the cached document. The
  structured writer should own this merge; doing it in the terminal-only composer would be fragile string surgery.
- _Document chrome:_ the writer/template also owns the H1, standing header note, intro blurb, and `Updated:`
  footer. Re-evaluate the current local blurb wording at template time, including whether "available" should align
  to the table heading's "ready" vocabulary.

### `[ ]` **Evaluate extracting a standalone STATUS render-standard doc when repurposing § ROADMAP**
- _Created:_ `2026-06-02`
- _Id:_ `ec538bef`

- _Routed from:_ In-Flight Awareness Phase 3 planning (2026-06-02). That WU adds the shared render contract —
  per-table column sets + the uniform `(priority, cohort, wu-name)` sort key — to `strategy-work-organization.md
  § ROADMAP`, since `STATUS.USER` is the in-flight-mine slice of the _same_ source as the project view: one
  contract, two consumers.
- _Concern:_ `strategy-work-organization.md` is already ~811 lines / ~40 sections. After In-Flight Awareness lands,
  § ROADMAP carries a render contract shared by `STATUS.PROJECT` and `STATUS.USER` — a decomposition candidate. But
  extracting it early, from a WU that doesn't own the project-view doc, would fragment one contract across two
  files, so it was deliberately kept in § ROADMAP for now.
- _Proposed:_ At the § ROADMAP repurposing (contract kept, mechanics → renderer spec), evaluate lifting the shared
  render standard into its own doc (e.g. a `STATUS` render-standard strategy), co-decided with the
  ROADMAP → STATUS.PROJECT rename (`doc-naming-convention`) so home and naming settle together. Keep-in-place is a
  valid outcome — the point is to make the call deliberately with the right owner, not let the broad doc grow by
  default.
- _Scope:_ S — a doc-structure decision + move, folded into the § ROADMAP repurposing already in this WU's scope.

### `[ ]` **Codify the empty-tier render convention in the shared render standard**
- _Created:_ `2026-06-02`
- _Id:_ `00cd5349`

- _Routed from:_ `USER-INBOX § Atomic`, housekeep drain (2026-06-02); captured at in-flight-awareness archival.
- _Concern:_ `strategy-work-organization.md` § Render standard fixes per-table column sets and the uniform sort
  key but says nothing about how a tier with **zero rows** renders. Surfaced at in-flight-awareness archival —
  shipping the only in-flight WU emptied the In Flight tier with no guidance (an italic `_No work units in
  flight._` placeholder was chosen ad hoc). `STATUS.USER` shares the standard and has the same gap (an operator
  with no in-flight-mine work).
- _Proposed:_ add an empty-tier rule to § Render standard — retain the tier heading and render a single fixed
  italic placeholder line instead of a header-only empty table; applies to both the project readiness view and
  `STATUS.USER`. Keep the placeholder string fixed so byte-stability holds. Coordinate so this WU's automated
  renderer emits the same placeholder.
- _Scope:_ S — strategy-doc convention edit; infra-smell re-triaged to quick-tier at drain (touches a strategy).

### `[ ]` **Rename this WU — its name goes stale once it renames ROADMAP away**
- _Created:_ `2026-06-02`
- _Id:_ `6a847888`

- _Routed from:_ `USER-INBOX § Backlog`, housekeep drain (2026-06-02); captured during in-flight-awareness spec
  planning. (`naming-conventions` owns the convention.)
- _Concern:_ this WU renames `ROADMAP` → `STATUS.PROJECT` and automates the `STATUS.*` render (both `.PROJECT`
  and `.USER`), so "roadmap" no longer describes what it tools.
- _Proposed:_ rename the WU + concept to a status-oriented name (e.g. `status-view-tooling` /
  `status-render-tooling`) and sweep cross-references in sibling drafts / metas. Coordinate with
  `naming-conventions` (owns the convention).
- _Scope:_ S — WU rename + reference cascade.

### `[ ]` **STATUS.USER on-disk write + refresh is unbuilt — only the terminal render shipped**
- _Created:_ `2026-06-02`
- _Id:_ `e2b5e104`

- _Routed from:_ housekeep-drain discovery (2026-06-02) — surfaced when the last WU's integration regenerated
  ROADMAP but left `STATUS.USER.md` stale.
- _Concern:_ in-flight-awareness shipped the render core + the terminal view (`arc status --user`) but
  **explicitly deferred the canonical-file write + reconcile** (`user-view.ts`: "renders to the terminal only;
  the canonical-file write and reconcile … land later"). So `arc status --user` prints an up-to-date slice but
  **nothing writes `.arc/user/{identity}/STATUS.USER.md`** — it reads the on-disk file only as a degradation
  cache. No ceremony refreshes it either: the lifecycle workflows carry a `Regenerate ROADMAP` step but no
  parallel STATUS.USER step (integrate / archive / activate / init / handoff / session-init). The strategy's
  "the rendered file is the cache / trustworthy when opened" language describes the _target_, not shipped reality.
- _Proposed:_ build the canonical-file write + reconcile (this WU's deferred half), then wire the refresh at the
  trigger points the strategy names (spawn / activate / integrate / shift / handoff + session-start-no-active-WU
  for the cross-machine slice). Reconcile the strategy § STATUS.USER claims with shipped behavior as the writer
  lands.
- _Interim:_ `finalize-parallelism` added a narrow cache safety patch: explicit `arc status --user` refreshes now
  write the resolver-backed cache, and linked-worktree migration discards stale generated `STATUS.USER.md` copies
  instead of treating them as divergent authored user content. Full trigger wiring, document chrome, and offline
  cache merge remain here.
- _Scope:_ M — the deferred file-write/reconcile + trigger wiring (CLI + workflows, package-synced).

### `[ ]` **Render standard: uniform columns (replace conditional-column rules) + Priority as a regen trigger**
- _Created:_ `2026-06-02`
- _Id:_ `7a5de586`

- _Routed from:_ housekeep-drain follow-on (2026-06-02), surfaced doing the Priority-backfill errand + ROADMAP
  regen. Coordinate with the empty-tier-render note above — same § Render standard, land together.
- _Concern:_ now that `**Priority:**` ships and is populated, the render rules are internally inconsistent and
  partly contradicted by the rendered artifact:
    - **Conditional columns are arbitrary and ragged.** § Render standard says "omit any column constant across
      the table," but the Priority-specific rule renders the column "when at least one row carries a value" — the
      two diverge for an all-`P2` table (omit-if-constant hides it; the special rule shows a constant `P2`
      column). And the actual ROADMAP already renders `Depends on` in Ready despite it being constant `—`, so the
      artifact already votes for **uniform columns**. Decision (this session): standardize on a uniform column set
      across all tables — `Work unit · Priority · Owner · Depends on · Cohort` (`State` prepended for In Flight),
      Priority always shown in slot 2. Replaces both "omit-constant columns" and "conditional Priority."
    - **The rule lives in code, not just the doc.** `lib/status/render.ts` (≈ line 10) "drops the conditional
      Priority column when no row carries a value" — the uniform-columns change must touch the renderer, not only
      `strategy-work-organization.md § Render standard`.
    - **DEV-RULES omits Priority from the regen-trigger list.** `DEV-RULES.ARC § Commit Discipline` (and its
      package mirror) names only `Depends On / Owner / Cohort` as render fields that re-render ROADMAP in the same
      commit, yet `strategy-work-organization § Regeneration fire-points` correctly includes `**Priority:**`. Add
      `Priority` to the DEV-RULES list to reconcile.
- _Proposed:_ one reconciliation pass — strategy § Render standard (uniform-columns rule) + `render.ts` (render
  uniformly) + DEV-RULES.ARC regen-trigger list (add Priority) + package mirrors.
- _Scope:_ S–M — doc + small renderer change, package-synced; reviewed-lane (touches DEV-RULES + strategy).

### `[ ]` **Render decisions for nested cohorts + multi-dependency rows (surfaced by the first graduation)**
- _Created:_ `2026-06-04`
- _Id:_ `e0a3c199`

- _Routed from:_ agile-wu-lifecycle graduation (PR #55), 2026-06-04 — first hand-render with a nested cohort
  path and WUs carrying more than one dependency. Coordinate with the uniform-columns entry above — same
  § Render standard, land together.
- _Concern:_ two render gaps the uniform-columns entry didn't anticipate (nested cohorts + multi-dep didn't
  exist yet):
    - **Nested cohort path.** `Cohort` is now path-valued (`principle-anchored-core/agile-wu-lifecycle`); the
      full path overflows the column. Interim render shows the **leaf segment only** (`agile-wu-lifecycle`),
      full path in the meta. Ratify, or prefer top-level / full-path.
    - **Multi-dependency rows overflow.** A WU with two deps (`concurrent-work-conventions` →
      `scalable-authoring-pipeline, decomposition-machinery`) pushes the row to ~127 chars, past the 120
      target. A `Blocked by:` list was tried and rejected (split the table into duplicate WU names); reverted
      to the wide table and accepted it as a big-screen artifact. Needs a real policy: accept-wide, a generated
      graph/list view, or narrow other columns.
- _Proposed:_ fold into the § Render standard pass above (same doc + `render.ts`); decide the nested-cohort
  segment rule and the multi-dep / over-width policy; consume `arc.identity.short`
  (config-storage-architecture) to shrink the Owner column.
- _Refinement (routed from `USER-INBOX § Backlog`, housekeep drain 2026-06-14):_ high fan-in kills the
  "accept-wide / big-screen artifact" option outright — `finalize-parallelism`'s row now depends on so many WUs
  that the `Depends on` cell can't fit the table at all, well past the ~127-char two-dep case above. Pushes the
  over-width policy toward a generated graph/list view or the by-priority/horizon render mode, not one wide cell.
- _Scope:_ S — render-standard + renderer; lands with the uniform-columns reconciliation.

### `[ ]` **Render-standard decisions from CWC planning (refinements to existing buffer items)**
- _Created:_ `2026-06-04`
- _Id:_ `b94a0c42`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: roadmap-tooling`), agile-wu-lifecycle cohort housekeep drain
  (2026-06-04). A CWC planning adjacency pass settled five render-standard / STATUS questions that **refine this
  WU's existing inbound-buffer items** (decisions/refinements, not new scope) — fold each into its target item at
  integration. Captured during `concurrent-work-conventions` planning (2026-06-03).
- _B2 — cross-doc column order_ (→ the "extract a standalone STATUS render-standard doc" / shared-contract item):
  adopt "Work unit always col 1; State (where present) always col 2; following columns consistent; column
  **inclusion** varies by scope (STATUS.USER omits Owner — printing one's own name every row is noise)." Effect:
  ROADMAP In Flight reorders State col 1 → col 2 to match STATUS.USER (which already conforms).
- _B1 — uniform columns refinement_ (→ the "Render standard: uniform columns" item): keep the already-decided
  uniform set; **decline** equal-width-across-tables (pad to doc-max) — cosmetic only, and the tier already
  encodes State for Ready/Blocked so a State column there is empty/redundant. Keep State In-Flight-only.
- _B3 — priority visual grouping_ (→ render-standard work): do **not** separate priority groups with blank lines —
  a blank line terminates a GFM table, so P2/P3 blocks render broken (verified live, then reverted). Pick at
  render time: (a) per-priority sub-headings, each its own table; (b) Priority value on the first row of each
  group only (merged-cell style; risk: a blank cell reads as "no priority"); or (c) leave the readiness table
  flat and solve scanning via the horizon view (B4).
- _B4 — by-priority / horizon view_ (→ confirms § Unknowns "Direction's home"): now/next/later is a render
  **mode** over the same meta source (Now = In Flight; Next = Ready, priority-then-dependency ordered; Later =
  the rest), not a separate file. CWC contributes only the concurrency-safety overlay on the "Next" slice (the
  existing CWC↔roadmap-tooling seam).
- _A — STATUS.USER interim honesty_ (→ note on the "STATUS.USER on-disk write + refresh is unbuilt" item):
  considered fixing the header's false freshness claim as a separate interim errand; **decided** to leave it
  bundled into that item — the file stays knowingly-stale until the writer lands. Recorded so it is not re-raised
  as separate work.

### `[ ]` **Honor the per-element backtick convention for `Depends On` / `Design` meta fields**
- _Created:_ `2026-06-08`
- _Id:_ `b8fd2d20`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: roadmap-tooling`), housekeep drain (2026-06-08); captured
  at `scalable-authoring-pipeline` Task 1.4.
- _Concern:_ SAP (Task 1.4) switched the meta render convention for the list-valued fields `Depends On` /
  `Design` to per-element backticks — `` `A`, `B` `` (two discrete tokens) rather than the compound whole-value
  `` `A, B` `` — via a new `identifier-list` valueClass in `meta-reader.ts`'s `formatValue`. This WU owns the
  real ROADMAP renderer + dependency-edge handling, so the convention lands as a requirement on it.
- _Proposed:_ (1) parse `Depends On` only through the shared reader path (`parseMetaRecord` →
  `parseIdentifierList`, relying on the **global** `stripInlineCode`) — never reintroduce a bespoke
  outer-pair-strip parser, which mis-parses the per-element form. (2) Reconcile the ROADMAP "Depends on" cell
  with the per-element convention: `lib/status/render.ts` joins deps plain (no backticks) today — decide whether
  table cells should match the meta bullets.
- _Scope:_ pairs with this WU's existing buffer items on uniform-columns + `render.ts`.

### `[ ]` **§ Unknowns "Direction's home" resolved by `goal-aware-direction` + two render consequences**
- _Created:_ `2026-07-02`
- _Id:_ `640e3cc1`

- _Routed from:_ `goal-aware-direction` grooming (2026-07-02).
- _Resolution:_ the "Direction's home" open call is settled — direction gets a separate small **authored** doc
  (`VECTOR.PROJECT`, a scope-paired target/horizon surface owned by `goal-aware-direction`); this WU's derived
  view stays purely derived, and the earlier "now/next/later is derivable" lean is _repaired, not reopened_: the
  missing datum was the goal itself. The freed `roadmap` name **retires** rather than transferring (transition
  hazard; `ROADMAP.USER` idiomatically broken). Confirms the B4 render _mode_ — which post-vector should consume
  the target (goal-aware "Next") rather than priority-order alone.
- _Vocabulary hygiene (research-grounded 2026-07-02):_ a mechanical now/next/later banding over _WUs_ is a
  readiness-horizon view over outputs, not an outcome NNL roadmap (Bastow's sense) — don't name it in a way that
  claims outcome semantics unless it consumes the vector. Keep readiness vocabulary for readiness renders.
- _Multi-dep cell recommendation (with the over-width policy items above):_ treat the rendered table as a
  **lossy scan surface** — the lossless edge set lives in the meta and `arc status <slug>`. Render deps as WU
  short names (the `Short:` field, convention owned by `naming-conventions`) with a deterministic overflow
  collapse — `SAP, DM, +4` — optionally paired with a plain list section below the table for overflowed rows.
  Unbounded inline lists are unsolvable under the 120-char budget by naming alone; boundedness is the rule.

### `[ ]` **Weigh joining a direction cohort with `goal-aware-direction`, designed together after the cutover**

- _Shapes:_ `` its § Dependencies and Sequencing (placement and timing), read with its held entry "§ Unknowns 'Direction's home' resolved by `goal-aware-direction` + two render consequences". ``
- _Created:_ `2026-10-11`
- _Id:_ `f3116437`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: roadmap-tooling`), housekeep drain (2026-10-11).

- _Observation:_ `goal-aware-direction`'s grooming (2026-10-11) kept it one work unit with a `Depends On:
  storage-cutover` edge, and predicted a cut into the vector primitive and `next-work-recommender`, placed as a cohort
  (its draft's § Scope and decomposition seams). The Owner leans strongly toward `roadmap-tooling` joining that
  cohort: its horizon render consumes targets and its readiness view is the recommender's base, so the three design
  together. The recommender reads priority, cohort, and `Depends On` through `resolveProjectReadinessComposition`
  (`lib/status/project-view.ts`), since the `arc status --project --json` fact rows carry none of them.

- _Approach:_ at this work unit's next grooming, decide whether it joins that cohort at `goal-aware-direction`'s
  post-cutover cut, and which of its own pieces — the render standard, the ROADMAP-truncation fix — still run on
  their own timing before then.

- _Captured during:_ `goal-aware-direction` grooming, 2026-10-11.

### `[ ]` **Make the render standard's output idempotent under `markdown-table-formatter`**
- _Created:_ `2026-07-05`
- _Id:_ `6362ca65`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: roadmap-tooling`); `roadmap-renderer-slice` errand, Pass 1
  byte-determinism verification (2026-07-05). Folded in at the 2026-07-06 decomposition.
- _Concern:_ the readiness composer (`project-view.ts`, via `renderStatusTable` in `render.ts`) emits GFM table
  **separator** rows padded (`| --- |`), but the repo's canonical style — `markdown-table-formatter` per
  DEV-RULES.PROJECT § Quality Gates — is tight (`|---|`). Verified: the formatter rewrites **only** the separator
  rows (data/alignment/columns already stable). `markdownlint` passes on both, so CI is green either way; the gap
  is generator-vs-formatter **non-idempotence** — a composer-written ROADMAP re-dirties on the next `format:tables`
  pass.
- _Proposed:_ criterion — **generated output must be a fixpoint of the repo's formatters.** Make
  `renderStatusTable`'s separator emission match the tight style so a composed ROADMAP survives `format:tables`
  unchanged. `renderStatusTable` is **shared with `STATUS.USER`**, so the fix touches that view + its render
  tests, and diverges `render.ts` from FP — coordinate so FP adopts the same on merge. Mechanical formatting
  conformance, not a semantic render-standard call — orthogonal to the render-standard reconciliation but lands
  naturally with this WU's `render.ts` work.

### `[ ]` **Continue the render standard on `project-state-integrity`'s projection base**
- _Created:_ `2026-07-04`
- _Id:_ `19ec9cbf`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: roadmap-tooling`); `finalize-parallelism` Task 2.4.a
  (`arc start` substrate), 2026-07-04. Folded in at the 2026-07-06 decomposition — the render-**standard**
  continuation of the FP-renderer capture whose substrate-base half routed to `project-state-integrity`.
- _Concern:_ once `project-state-integrity` audits/adopts FP's minimal renderer substrate as the regenerate-wins
  projection engine, this WU continues on that base: reconcile it with the pending `ROADMAP → STATUS.PROJECT`
  decision, template/scaffold shape, empty-tier convention, uniform-column and overflow policy, STATUS.USER writer
  parity, and the final CLI surface (`arc roadmap render`). Do not re-solve the projection engine here — depend on
  it.
- _Scope:_ lands with this WU's render-standard reconciliation; sequenced after `project-state-integrity`'s
  substrate adoption.

### `[ ]` **Re-evaluate status/render performance after the surfaces settle**
- _Created:_ `2026-07-10`
- _Id:_ `f6a72a77`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: roadmap-tooling`), housekeep drain (2026-07-10);
  captured during `project-state-integrity` review.
- _Concern:_ several independent local/network reads are serialized, project-readiness metas load sequentially,
  tracked renders may scan the same tree twice, and one transition can rebuild the lifecycle index for multiple
  side effects.
- _Fold-in:_ after STATUS.PROJECT/STATUS.USER writer contracts settle, parallelize independent reads, batch meta
  loads, reuse already-loaded render records, and memoize lifecycle-index construction per side-effect execution
  where measurements still justify it. Route any surviving general transition-engine cache debt to
  `architecture-remediation`.

### `[ ]` **Review coupling-audit finding: ROADMAP name**
- _Created:_ `2026-07-18`
- _Id:_ `46b81742`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: roadmap-tooling`), housekeep drain (2026-07-18); captured
  during `coupling-blast-radius-audit` Task 6.2, 2026-07-18.
- _Concern:_ the ROADMAP rename is an abstract 44-file document/path assumption with tracked-path evidence.
- _Approach:_ at grooming, make the project-readiness view name a single owned contract before planning the
  rename cascade.
- _Packet:_ `packet-ff5dc5d126f20b5461b3c71c`; content digest
  `defe2b278dd52e42d668a3f3791dc9a80a64b51db79332444e0c2564f0cde115`.
- _Evidence:_ `roadmap-name`; `scan-result.json#class-roadmap-name`.

### `[ ]` **Re-scope the ROADMAP render standard and the `STATUS.USER` writer: no view renders as a file**
- _Shapes:_ `Scope: retire stored-file render/rename/STATUS.USER writer assumptions, preserve remaining helpers`
- _Created:_ `2026-10-19`
- _Id:_ `19d2ea6a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ From the flip `seam-status-roadmap` renders `arc status --project` and `arc status --user` on demand
  from lifecycle's typed listings and writes no ROADMAP or `STATUS.USER.md` file, with no cache
  (`draft-seam-status-roadmap.md` § Direction; Owner, 2026-10-16). The render standard for a stored file, the rename,
  and the `STATUS.USER` writer lose their object once no view renders as a file; the cohort and graduate helpers stand
  on their own.

- _Captured during:_ `seam-status-roadmap` draft-design close, 2026-10-16.

### `[ ]` **Own the per-unit short-name field: convention, meta field and collision guard**
- _Shapes:_ `the render standard's multi-dependency cells (short names with an overflow collapse).`
- _Created:_ `2026-12-01`
- _Id:_ `1fbdde6f`

- _Concern:_ width-constrained render cells need a standard short name per work unit (e.g. `OSD`, `FP`): a `Short:`
  (or similar) meta field, minted at `arc stub` with a collision guard and resolvable through `arc status <short>`.
  The full name stays authoritative in prose; the short form is legal only in constrained render cells. Entry
  `640e3cc1` renders dependency cells as these short names with an overflow collapse (`SAP, DM, +4`).
- _Placement:_ split from `naming-conventions`' inbound entry `25b8e4e7`. That unit's sweep renames decided visible
  terms and adds no mechanism, so the convention, field and guard move here with their only consumer; entry
  `640e3cc1`'s note that `naming-conventions` owns the convention no longer holds.

### `[ ]` **Draw direction from `DIRECTION.PROJECT`'s order, with one rule for Now, Next and Later**

- _Shapes:_ `§ Unknowns "Direction's home"; the horizon render mode; § Dependencies and Sequencing.`
- _Created:_ `2026-12-28`
- _Id:_ `25680869`

- _Observation:_ direction's home is `goal-aware-direction`'s `DIRECTION.PROJECT`: outcomes as headings, in order, each
  with its work in order beneath and a reason for each place. Nobody types a band. ARC works out Now, Next and Later
  where it prints the order: an entry is Now while its work is running; one that is not running is Next when it sits
  under an outcome that has running work, and Later otherwise. That rule is a first setting and may change with use. No
  cohort with that unit is planned: `next-work-recommender` is a unit of its own, after `work-item-relations`.

- _Approach:_ where this unit's view prints Now, Next and Later, use that one rule, with the written order in priority's
  place. How the order is drawn on this view is this unit's to design; `arc status --project` prints it first.

- _Captured during:_ `goal-aware-direction` draft-design, the readiness pass.
