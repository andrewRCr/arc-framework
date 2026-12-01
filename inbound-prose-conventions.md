## Inbound

### `[ ]` **Run a vocabulary-budget pass over adopter-facing coined terms**
- _Created:_ `2026-12-01`
- _Id:_ `2bd7d354`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

- _Concern:_ consistency rules do not bound coined-term quantity. Evaluate a small justified adopter-core glossary,
  rename-to-standard as the default disposition, and a possible glossary-membership check in `knowledge-lint`.
  Keep internal authoring vocabulary separate from the adopter-facing budget and coordinate placement with
  `knowledge-architecture`.

### `[ ]` **Codify the semantic-hygiene verb standard**
- _Created:_ `2026-12-01`
- _Id:_ `f20b63ab`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  captured during `adversarial-review` task generation.
- _Concern:_ `adversarial-review` forced a latent verb taxonomy open: `audit` = grounded validation against an
  external referent; `review` = internal artifact/diff quality; `assess` = readiness or fit; `verify` = confirm
  against an expected result; `check` = cheap precondition guard.
- _Fold-in:_ codify the standard here. Renames that fail it should route as judged follow-through, not a mass
  sweep in the originating WU.

### `[ ]` **Evaluate a `housekeep` → `housekeeping` prose-form sweep**
- _Created:_ `2026-12-01`
- _Id:_ `0e05ebda`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

- _Concern:_ `arc-housekeep` is the command/skill name (imperative, like `arc-commit`), but as a bare prose
  modifier the doctrine uniformly uses "housekeep drain / flow" (DEV-RULES.ARC § Discovered Work Routing + the
  strategies, ~8 usages). "Housekeeping" reads more naturally as an English adjective; the question is whether to
  standardize the prose form to "housekeeping" (keeping the command `arc-housekeep`) in a deliberate cross-surface
  sweep, or leave the established compound. Held during work-routing-discipline (Auto-Merge Lane work — decided to
  keep "housekeep drain" for consistency then). Low priority; a vocabulary/doc-convention sweep, dual-copy.

### `[ ]` **Italic conventions: narrative-preamble blockquotes + underscore-over-asterisk emphasis**
- _Created:_ `2026-12-01`
- _Id:_ `367c9188`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

- _Concern:_ two italic-style conventions that fit the broadened naming-conventions scope. (1)
  **Narrative-preamble blockquotes** — italicize only the file-top narrative preamble (first blockquote before any
  `##`, plain prose, no list items / GFM directive / bold-field markers); the other three blockquote shapes (GFM
  callouts, structured field blocks, requirement notes) stay non-italic. Doubles the "meta-commentary, not
  content" signal in raw markdown. (2) **Underscore over asterisk emphasis** — standardize ARC on `_text_` over
  `*text*` repo-wide and enforce it; both render identically so mixed source is noise, and underscore is already
  ARC's dominant convention. Enforcement candidate: a heal-on-touch pre-commit hook rewriting `*…*` emphasis runs
  → `_…_` on staged files (single-asterisk emphasis only — never `**bold**`, list markers, or code/glob
  asterisks), so migration is incremental rather than one risky repo-wide sweep. Codification home:
  DEV-RULES.PROJECT § Documentation Standards § Markdown quality (explicit paragraph preferred over by-example).
  Quick-tier per the atomic-tier infra-edit smell flag (multi-file sweep touching `.arc/system/` +
  `.arc/reference/`).

### `[ ]` **Adopt "specification" full-word in titles/prose; keep "spec" as identifier + short form**
- _Created:_ `2026-12-01`
- _Id:_ `f8dce46d`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

  housekeep drain (2026-06-08); captured at `scalable-authoring-pipeline` Phase 4.
- _Concern:_ "spec" is an unambiguous standard abbreviation, but forcing the short form into every H1 title /
  prose position reads awkward (e.g. `# Workflow: Create Spec`). Spelling out "specification" where it reads more
  naturally — keeping `spec` as filename/identifier and short form — may feel more polished.
- _Proposed:_ Do **not** use a soft "where it feels natural" rule — it drifts and yields a worse half-and-half
  state than uniform "spec," especially beside the fixed identifiers (`spec-*`, `create-spec`, `spec-review`).
  If pursued, do it as a crisp, complete, ruled pass — e.g. spell out "Specification" only in H1
  workflow/template titles + the first defining sentence per doc; "spec" everywhere else and always as
  identifier/filename. Lean: marginal / optional — but if done, ruled and complete.
- _Scope:_ ARC-wide naming convention — templates, `create-spec`, `spec-review`, docs-site, all three authoring
  workflow H1s. Pairs with the `ROADMAP → STATUS.PROJECT` rename this WU's family owns. Explicitly **not** the
  SAP 5.R workflow-coherence pass (too narrow for an ARC-wide convention).

### `[ ]` **Evaluate the meta `Owner` field → `DRI` rename**
- _Created:_ `2026-12-01`
- _Id:_ `5ca48309`
- _Routed from:_ 7aac8ba0-bfb2-4124-a5ba-7b9981c8597f § Inbound

- _Concern:_ "DRI" (Directly Responsible Individual) is the precise industry term for the single-owner-WU concept —
  worth weighing as the actual meta field name versus keeping `**Owner:**` with "DRI" as the defining gloss.
  `single-owner-wu-model` deliberately kept `Owner` (accessible, git-idiomatic, zero migration) and used "single
  owner" / "one DRI" as the conceptual gloss; this revisits the field name itself as a deliberate call. A rename is
  a code+data+migration concern — meta template, `meta-reader.ts` parsing, the roster probe (`identity`), the
  ROADMAP `Owner` column render, `arc status`, and every existing meta file — so it sits within this WU's
  rename-cascade scope.

