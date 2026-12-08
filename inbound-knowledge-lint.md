# Inbound

## Inbound

### `[ ]` **Bind record citations to the artifacts they name, and re-check a quoted measurement where it is quoted**
- _WU_Target:_ `knowledge-lint`
- _Created:_ `2026-09-16`
- _Id:_ `919f2398`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ A work-unit record can cite a test by file and title, and nothing binds the citation to the
  collected set. `concurrent-integration-characterization` closed a task on the claim that every cited probe name
  resolved to exactly one test — its goal naming the exact hazard, that the tests cite nothing back so a rename
  silently orphans the row — and the claim held ninety-three minutes. Two later commits renamed six cited probes;
  three subsequent close-out passes did not notice. The same record carried four more claims that were true when
  measured and stale or wrong when quoted: a placeholder-diff count, a per-tier run spread, a lane test count, and
  a per-file test count.

- _Approach:_ two tiers, matching the ones already chartered here. Mechanical — resolve every citation from an
  `.arc/` artifact into the code tree (a test file plus title, a symbol, a path) against what the tree contains,
  and fail on the ones that resolve to nothing; the runner can produce the collected set, so a test title is
  decidable without judgment. Semantic sweep — flag a quantitative claim whose supporting measurement predates a
  later commit touching what it measured, as a candidate rather than a verdict.

- _Boundary:_ detection only. Whether a stale number is re-measured, corrected, or left standing under an
  append-only convention stays with the record's owner.

- _Prior art:_ both failure classes are worked through in `notes-concurrent-integration-characterization.md`
  § Record audit at close. The inbound-buffer entry on planning claims that lack source grounding is the nearest
  neighbor already routed here, and the mechanical tier is the same shape as the broken-cross-reference check the
  charter's success signal already names.

- _Captured during:_ `concurrent-integration-characterization` verification close, 2026-09-15.

### `[ ]` **Detect planning claims that lack their required source grounding**
- _Created:_ `2026-08-03`
- _Id:_ `18d6d838`

- _Routed from:_ split `USER-INBOX § Work Unit` capture, housekeep drain (2026-08-03); captured during
  `delivery-plan-record` planning.
- _Concern:_ claims about shipped behavior can arrive as inherited premises with no visible signal that they were
  never checked, so the existing semantic rule does not fire until an expensive review notices the mismatch.
- _Fold-in:_ consume `planning-iteration-mechanics`' source-pointer convention and enforce the mechanically
  decidable absence/shape rules over eligible planning artifacts. Keep semantic truth judgment out of the linter.

### `[ ]` **Refresh the stale `user/README.md` template**
- _Created:_ `2026-07-07`
- _Id:_ `bc51cbeb`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-lint`), housekeep drain (2026-07-07); captured
  during `finalize-parallelism` Task 2.6.d (linked-worktree signpost) design discussion, 2026-07-05.
- _Concern:_ The tracked `.arc/user/README.md` (the user-dir template that ships to adopters) is out of date — it
  predates the identity-global vs. per-WU surface split and the resolver-backed materialization binding, so a
  direct reader (human or agent) opening it gets a stale picture of what lives under `user/{identity}/`.
- _Approach:_ Reconcile it to the current user-surface model (per-WU `SESSION-NOTES` vs. identity-global
  `WORKING-MEMORY` / `USER-INBOX` / `STATUS.USER`, canonical materialization via the resolver). Adopter-facing
  doc-drift is the class `knowledge-lint` exists to catch, so route it here rather than a one-off hand-edit a later
  lint/regenerate pass would redo.

### `[ ]` **Align with the knowledge-architecture model: orphan semantics, incoming families, registry posture**
- _Created:_ `2026-07-03`
- _Id:_ `fda58aac`

- _Routed from:_ `knowledge-architecture` grooming (2026-07-03), direct-edit routing on its grooming branch.
- _Concern:_ `knowledge-architecture` redefines the knowledge corpus's awareness/loading model in ways that touch
  three points of this charter. (1) **Family 4's orphan semantics:** that model derives access paths from
  structure — a knowledge unit is an orphan iff no consumer declares it _and_ it carries no `fire` line — which
  dissolves the link-graph root-set open question for the knowledge corpus; a link-graph orphan check specced now
  would be replaced by the structural definition. (2) **Incoming families:** it hands this WU new check families
  (awareness-contract schema validity, directive-form `fire` lines, buried-constraint heuristics) through the same
  family-registration seam minted for `operational-state-docs`. (3) **Family 5 shrinkage:** its index surface is
  generated from `fire` lines, removing the `STRATEGY-INDEX` successor from the parity surface (consistent with
  this WU's ditch-or-generate posture).
- _Fold-in:_ spec `arc lint` as a family **registry** (already the OSD seam's direction) so those families slot in
  without reshaping the umbrella; scope family 4 to the non-knowledge doc tree, or defer it pending the
  awareness-contract schema.
- _Soft ordering (deliberately not a `Depends On` edge — too coarse; it would block standing hygiene value):_ most
  of this charter is knowledge-architecture-independent and proceeds freely (families 1–3, the umbrella, the
  semantic sweep). If this WU specs first, family 4 defers or scopes down and the registry posture covers the
  rest; if `knowledge-architecture` settles its schema first, family 4 adopts the structural orphan definition
  outright. Recorded in both drafts.

### `[ ]` **Evaluate coupling-audit primitives as a Knowledge Lint prototype**
- _Created:_ `2026-07-18`
- _Id:_ `dd190046`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-lint`), housekeep drain (2026-07-18); captured
  during `coupling-blast-radius-audit` task generation, final suite review, 2026-07-18.
- _Concern:_ the coupling-blast-radius audit is designing project-internal primitives that overlap Knowledge
  Lint's standing mechanical and semantic tiers: tracked-corpus enumeration, literal/regex pattern manifests,
  catch-all residue, explicit exact/bulk dispositions, canonical evidence, deterministic projection, and
  captured finding routing. The audit intentionally stops short of a reusable subsystem, so the shipped seam may
  be useful as a prototype without warranting a dependency or shared abstraction now.
- _Fold-in:_ at spec time, inspect the audit's landed code and artifacts and reuse or extract only the
  enumeration, matching, evidence, and disposition pieces that fit the recurring check-family contract. Do not
  inherit audit-specific volatility, fan-out ranking, corpus boundaries, or hard-consumer views; treat this as
  coordination evidence, not a pre-committed composition edge.

### `[ ]` **Narrow knowledge-lint's planning pointer rule to resolving named symbols**
- _WU_Target:_ `knowledge-lint`
- _Created:_ `2026-10-03`
- _Id:_ `c286b879`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ the fold-in consumes "`planning-iteration-mechanics`' source-pointer convention" and enforces
  "absence/shape rules". The convention moved to `grounded-planning-review` (draft D2): a claim that states what
  shipped code does names that code in the existing backticked symbol form, with no marker syntax. Whether a claim
  states shipped behavior is not mechanically decidable, so lint can check that a named symbol resolves but cannot
  detect a missing one. The draft splits the two: resolution is lint's; whether the code does what the claim says is
  the new `source-grounding` method's.

- _Approach:_ repoint the inbound owner to `grounded-planning-review` and narrow the rule to symbol resolution over
  eligible planning artifacts.

- _Captured during:_ `grounded-planning-review` draft-design close, 2026-10-01 (draft at `725ddeaa9`).

- _Integration relation:_ this amends the existing inbound item "Detect planning claims that lack their required
  source grounding": its convention owner is `grounded-planning-review`, and the mechanically decidable rule is
  resolution of named symbols. Preserve the semantic absence check with the author-run grounding method.

### `[ ]` **Resolve inbound `§` citations against real headings**
- _Shapes:_ `` § Design > Mechanical tier, family 1 "Cross-references", beside its anchor validation for `file.md#section`; ``
- _Created:_ `2026-10-09`
- _Id:_ `a551bcae`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  and § Open questions, "Per-family gate wiring".

- _Observation:_ nothing validates inbound `§` citations; `lint:arc:section-refs` enforces the opposite rule (no `§` in
  code). About 45 citation sites across workflows, methods, and strategies (counted 2026-07-28) orphan silently when a
  heading is renamed. Forks: file-qualified versus bare same-file citations, the package and `.arc/` copies, and `§`
  in incidental prose.

- _Approach:_ a check in family 1, possibly renaming `lint:arc:section-refs` to tell the two apart. On gate wiring:
  `quality-gate-hooks`' check declaration gives each family its own inputs and gate, and its verb dispatches `arc lint`
  like any declared check.

- _Observation (routing):_ this entry and the next were routed to `quality-gate-hooks` at earlier drains although its
  Out of scope already handed knowledge-base content checks here.

- _Captured during:_ `quality-gate-hooks` draft close, 2026-10-07 (first captured during `judgment-authority-model`
  create-spec, adversarial pass two).

### `[ ]` **Resolve cross-file Markdown anchors in the section-reference audit**
- _Shapes:_ `` § Design > Mechanical tier, family 1's "anchor validation for `file.md#section`", and the stable-anchor ``
- _Created:_ `2026-10-09`
- _Id:_ `b096ba6d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  grammar it adopts from `composable-workflows`.

- _Overlap:_ largely the anchor validation family 1 already names; what this adds is its edge cases. The
  `USER-INBOX § Errand` capture "Check relative Markdown links over the installed layout, and refuse them in
  movable artifacts" covers the same anchors for `validate-links.sh`.

- _Observation:_ per the original capture, `lint:arc:section-refs` passes a `file.md#anchor` link whose heading does
  not exist — the silent break produced when procedure moves across the workflow/CLI seam.

- _Approach:_ resolve cross-file targets against the referenced file's headings; settle slug rules and generated or
  conditional sections before failing closed, together with the `§` citation checker above.

- _Captured during:_ `quality-gate-hooks` draft close, 2026-10-07 (first captured during `judgment-authority-model`
  Task 4.3).

### `[ ]` **Absorb the interim link checks into `arc lint`'s cross-reference and relocatability families**
- _Shapes:_ `§ Design › Mechanical tier, check families 1 (cross-references) and 3 (relocatability).`
- _Created:_ `2026-10-13`
- _Id:_ `31578e94`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-lint`), housekeep drain (2026-10-13).


- _Observation:_ the `markdown-links` Errand landed an interim for both families ahead of this work unit, at the
  Owner's direction: a project-only `lint:arc:links` (`packages/arc-framework/src/scripts/audit-links.ts`) sweeps
  tracked `.arc/` Markdown outside `.arc/completed/` and the template sources, checking file targets and heading
  anchors with GitHub's slug rules plus HTML `id` / `name` anchors; and the shipped `validate-links.sh` commit check
  refuses any relative link from a `meta-`, `draft-`, `spec-`, `tasks-`, `notes-`, or `cohort-` file under
  `active/` or `backlog/`. The live corpus had no relative link in a movable artifact, so the draft's "one-time sweep
  of the ~38 known offending link-defs" may already be discharged; re-derive before planning it.

- _Approach:_ when `arc lint` is designed, decide whether to absorb `audit-links.ts`'s resolver and slugger into
  family 1 (covering both copies, with the stable-anchor grammar once `composable-workflows` settles it) and retire
  `lint:arc:links`, and whether family 3 keeps the hook refusal or moves it under `arc lint`. Duplicate
  link-definition detection is not in the interim.

- _Captured during:_ the `markdown-links` Errand, 2026-10-12.

### `[ ]` **Re-ground knowledge lint’s validator inventory after point-scanner removal**
- _Shapes:_ `§ Problem / Motivation; § Open questions — fragment orphan detection.`
- _Created:_ `2026-10-15`
- _Id:_ `791d52ce`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-lint`), housekeep drain (2026-10-15).


- _Observation:_ The existing-lint inventory lists point-scanner as an extension fire-point checker and an optional
  fragment-orphan owner. Retirement deletes that scanner and its validator.

- _Approach:_ Update the inventory and choose fragment/method coverage from the actual surviving substrate. Do not
  assert a current point validator or take the retired extension grammar as the future lint contract.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Validate backticked artifact references, so a reference by name resolves like a link**
- _Shapes:_ `Mechanical tier family 1: resolve and validate filename-only artifact references`
- _Created:_ `2026-10-19`
- _Id:_ `7f966769`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ ARC references a movable artifact by backticked filename only, from anywhere (`DEV-RULES.ARC` § `.arc/`
  artifact references), because artifacts move with their lifecycle; from the flip a record's projected path also
  differs by checkout (`active/current/` in its own, `active/in-flight/<slug>/` elsewhere), so no path to a record is
  stable. That is half of the established idiom for documents that move — link by a stable identifier the system
  resolves (wiki links, Sphinx `:doc:` and `:ref:` labels, Hugo `ref`, issue keys). The other half is missing: nothing
  checks that a backticked `spec-foo.md` names an artifact that exists, so a stale or mistyped reference passes every
  check, and nothing resolves one for a reader beyond search, though `arc view` opens an artifact by slug and kind.
  `validate-links.sh` and `audit-links.ts` enforce only the negative rule, no relative links, never the positive one.

- _Approach:_ validate backticked artifact references against the store's records (by slug and kind, archived ones
  included), at whatever deadline family 1 takes; decide whether `arc view` resolves a backticked name so a reader can
  follow one. Keep it apart from backticked code symbols, which `source-grounding` uses.

- _Captured during:_ `projected-markdown-checks` draft-design, 2026-10-17 (the Owner asked whether ARC's link rules are
  idiomatic).

### `[ ]` **Four always-loaded rules a hook or lint could own (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `a708eff1`

- _Observation:_ `DEV-RULES.ARC` carries 2.3 KB of rules that are mechanical to check, loaded at every session start
  and after every compaction (classed at `3803f2b580`; mentions counted in the assistant text of 56 transcripts):
  - never `--no-verify` or `ARC_SKIP` (named in 5 sessions);
  - amend and rebase only of unpushed commits (5 sessions);
  - the commit format, which the rule's own words say hooks enforce (28 sessions);
  - no planning IDs, method names or `.arc/` paths in code, tests or durable documentation (6 sessions).
  `pull-request-format` adds two of the same kind, loaded on demand: the title grammar under `merge.strategy: squash`,
  which the method calls "guidance, not a runtime title check", and its process-vocabulary list.

- _Approach:_ a refusal in the release wrapper or a hook for the first two; a lint over source comments and durable
  documentation for the fourth; the prose then keeps one line each. The commit-format text can already shrink to a
  pointer.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **Lint the Audience Boundaries leak patterns in shipped Markdown (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `e74ddfa4`

- _Observation:_ `DEV-RULES.PROJECT` § Audience Boundaries (L302–363 at `2318da7624`, 3,387 bytes, always loaded in
  this repository) exists because "internal WU names and transitional language appeared in adopter-facing strategy
  sections" (commit `bd8875e8de`, 2026-05-14). Its § Leak patterns lists things a lint can find in files under the
  package's shipped content:
  - the words `adopter` and `adopters` (none in shipped Markdown today);
  - transitional phrases: "under the old model", "until X ships", "pre-CLI", "now hand-maintained";
  - the slug of any active or backlog work unit.
  The section was named in 2 of 56 sessions. It guards a quiet failure, so it cannot simply load on demand: a
  session does not know to look for the rule it is about to break.
- _Approach:_ a lint over shipped Markdown for the three patterns, with the slug list read from the backlog. Once it
  runs, the section can shrink to the constraint and the surface taxonomy, since the lint names the leak when it
  happens.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction to route check
  candidates.

