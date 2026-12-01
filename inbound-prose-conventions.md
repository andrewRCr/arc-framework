## Inbound

### `[ ]` **Run a vocabulary-budget pass over adopter-facing coined terms**
- _Created:_ `2026-07-13`
- _Id:_ `2bd7d354`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); release-gates portfolio review.
- _Concern:_ consistency rules do not bound coined-term quantity. Evaluate a small justified adopter-core glossary,
  rename-to-standard as the default disposition, and a possible glossary-membership check in `knowledge-lint`.
  Keep internal authoring vocabulary separate from the adopter-facing budget and coordinate placement with
  `knowledge-architecture`.

### `[ ]` **Codify the semantic-hygiene verb standard**
- _Created:_ `2026-07-03`
- _Id:_ `f20b63ab`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: naming-conventions`), housekeep drain (2026-07-03);
  captured during `adversarial-review` task generation.
- _Concern:_ `adversarial-review` forced a latent verb taxonomy open: `audit` = grounded validation against an
  external referent; `review` = internal artifact/diff quality; `assess` = readiness or fit; `verify` = confirm
  against an expected result; `check` = cheap precondition guard.
- _Fold-in:_ codify the standard here. Renames that fail it should route as judged follow-through, not a mass
  sweep in the originating WU.

### `[ ]` **Evaluate a `housekeep` → `housekeeping` prose-form sweep**
- _Created:_ `2026-06-01`
- _Id:_ `0e05ebda`

- _Routed from:_ `USER-INBOX § Atomic`, work-routing-discipline housekeep drain (2026-06-01).
- _Concern:_ `arc-housekeep` is the command/skill name (imperative, like `arc-commit`), but as a bare prose
  modifier the doctrine uniformly uses "housekeep drain / flow" (DEV-RULES.ARC § Discovered Work Routing + the
  strategies, ~8 usages). "Housekeeping" reads more naturally as an English adjective; the question is whether to
  standardize the prose form to "housekeeping" (keeping the command `arc-housekeep`) in a deliberate cross-surface
  sweep, or leave the established compound. Held during work-routing-discipline (Auto-Merge Lane work — decided to
  keep "housekeep drain" for consistency then). Low priority; a vocabulary/doc-convention sweep, dual-copy.

### `[ ]` **Italic conventions: narrative-preamble blockquotes + underscore-over-asterisk emphasis**
- _Created:_ `2026-06-01`
- _Id:_ `367c9188`

- _Routed from:_ `BACKLOG-INBOX`, work-routing-discipline retirement pass (2026-06-01).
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
- _Created:_ `2026-06-08`
- _Id:_ `f8dce46d`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: doc-naming-convention` → corrected to this stub at drain),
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
- _Created:_ `2026-06-24`
- _Id:_ `5ca48309`

- _Routed from:_ `single-owner-wu-model` create-spec, via USER-INBOX drain (2026-06-24).
- _Concern:_ "DRI" (Directly Responsible Individual) is the precise industry term for the single-owner-WU concept —
  worth weighing as the actual meta field name versus keeping `**Owner:**` with "DRI" as the defining gloss.
  `single-owner-wu-model` deliberately kept `Owner` (accessible, git-idiomatic, zero migration) and used "single
  owner" / "one DRI" as the conceptual gloss; this revisits the field name itself as a deliberate call. A rename is
  a code+data+migration concern — meta template, `meta-reader.ts` parsing, the roster probe (`identity`), the
  ROADMAP `Owner` column render, `arc status`, and every existing meta file — so it sits within this WU's
  rename-cascade scope.

### `[ ]` **Lowercase ARC's defined terms in prose, keeping an enumerated capitalized list**
- _Shapes:_ `` the casing rule in `DEV-RULES.PROJECT` § Documentation Standards, beside the vocabulary-budget pass. ``
- _Created:_ `2026-10-09`
- _Id:_ `c9d595ec`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

- _Observation:_ shipped prose capitalizes "Errand" mid-sentence about as often as not (121 against 130 in
  `packages/arc-framework/arc/`), while "work unit" is mostly lowercase (303 against 29). The capital reads as a
  proper noun and gives the light type a branded, ceremonial register the heavy type lacks.

- _Decision (Owner, 2026-10-06):_ defined terms are lowercase in running prose — "run it as an errand" — and
  capitalized only at sentence start, in headings, and as a glossary entry's bold label. A short, **enumerated**
  list keeps a capital where it separates the term from a generic sense in the same prose: `Owner`, the role, beside
  "the owner of the governed surface"; and `Candidate`, the integration record, beside generic "candidates". Errand,
  work unit, and design unit are not on it. Enumerate rather than judge: a "where it reads naturally" rule drifts.

- _Exceptions:_ literal names are quoted as written — the inbox heading `## Errand`, `USER-INBOX § Errand`. Code
  identifiers, CLI verbs (`arc errand`), and enum values in code spans follow their own conventions.

- _Precedent:_ developer tools lowercase their core nouns — GitHub's "pull request", GitLab's "merge request" and
  "epic", git's "commit" — and the Microsoft and Google developer-documentation style guides capitalize only proper
  nouns and product names. Methodology frameworks capitalize defined terms (the Scrum Guide, SAFe), the ceremonial
  register ARC avoids.

- _Approach:_ codify in DEV-RULES.PROJECT § Documentation Standards and sweep with the design-unit cascade. Guard it
  mechanically: flag an unlisted term capitalized mid-sentence outside headings and code spans, as a Vale-style term
  rule or a small markdownlint custom rule — beside the buffer's glossary-membership check if that lands in
  `knowledge-lint`.

- _Captured during:_ a read-only naming discussion session, 2026-10-06.
