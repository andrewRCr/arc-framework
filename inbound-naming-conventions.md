# Inbound

## Inbound

### `[ ]` **Conform the enforced conventional-commit policy to its named standard**
- _Created:_ `2026-07-14`
- _Id:_ `6550fe72`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-14); captured during
  `commit-message-submission` design review.
- _Concern:_ ARC's enforced `conventional` grammar makes scope mandatory, rejects the standard `!` breaking-change
  marker, and omits common `build` / `ci` / `style` types. Projects using commitlint, semantic-release, or
  conventional-changelog therefore face policy conflicts, and ARC cannot emit a standard semver signal.
- _Approach:_ decide each divergence deliberately—accept `!`, settle optional versus intentionally strict scope,
  extend or configure the type set, and consider a scope vocabulary axis. This WU owns commit-message policy and
  the commit-msg convention surface; `commit-message-submission` owns the canonical parser/transport mechanism,
  so policy decisions become fixture and configuration deltas rather than a parser rewrite.

### `[ ]` **Run a vocabulary-budget pass over adopter-facing coined terms**
- _Created:_ `2026-07-13`
- _Id:_ `2bd7d354`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); release-gates portfolio review.
- _Concern:_ consistency rules do not bound coined-term quantity. Evaluate a small justified adopter-core glossary,
  rename-to-standard as the default disposition, and a possible glossary-membership check in `knowledge-lint`.
  Keep internal authoring vocabulary separate from the adopter-facing budget and coordinate placement with
  `knowledge-architecture`.

### `[ ]` **Include `arc start` ceremony commits in the init/activate footer split**
- _Created:_ `2026-07-07`
- _Id:_ `7a936105`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: naming-conventions`), housekeep drain (2026-07-07);
  captured during `finalize-parallelism` Task 2.4.a (`arc start` substrate), 2026-07-04.
- _Concern:_ This WU already carries the `(activation)` init/activate split: `init-work-unit` creates a
  Planning-state WU, while `activate-work-unit` advances Planning → Active. FP Task 2.4.a adds a formulaic shell
  `arc start` ceremony commit path that currently stamps `Context: meta-<slug>.md (activation)` for the init/start
  ceremony, so the split is no longer only workflow prose and hook documentation; it is becoming encoded in CLI
  helper output and its tests.
- _Approach:_ when reconciling the footer meta-category set, update the `arc start` ceremony message builders /
  tests in parity with the chosen decision: distinct init context, renamed `activation`, or clarified activation
  scope. Treat create-new start and graduation/start paths together so the CLI, method docs, commit-msg hook,
  workflow guidance, and tests stay aligned.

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

### `[ ]` **Commit-message discipline (self-hosting): `(arc)` scope overuse + `docs` type misuse — adherence gap**
- _Created:_ `2026-06-01`
- _Id:_ `fbbf8b83`

- _Routed from:_ follow-up housekeep drain (2026-06-01), dogfooded across this session's own PRs.
- _Concern:_ `commit-format` § Type selection + § Subject scope already codify both rules clearly — `docs` is
  "external-facing prose only (`README.md`, docs-site, onboarding)"; `(arc)` is reserved for cross-cutting
  concerns, "not a default-when-uncertain catch-all" — yet both are widely under-adhered in the self-hosting
  repo (five PRs in one session all used `docs`/`chore(arc)` for bounded methodology-artifact edits that should
  have been `fix(brief)` / `fix(hook)` / `fix(strategy)` / `chore(backlog)`). The rules are excellent; the gap
  is **adherence, not authoring.**
- _Shape:_ enforcement + salience, not new guidance. (1) A `commit-msg` hook check — `docs` misuse is
  mechanically catchable (flag `type: docs` when no staged path is under an external-facing surface like
  `README.md` / docs-site); `(arc)` scope can warn-to-confirm (a hook can't fully judge "cross-cutting"). (2)
  Reinforcement/salience via `arc-reinforce`. Cross-ref `commit-format` § Type selection + § Subject scope.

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

### `[ ]` **Reconcile the commit-footer meta-category set across method, hook, and test**
- _Created:_ `2026-06-11`
- _Id:_ `c91aa93f`

- _Routed from:_ `USER-INBOX § Atomic` (reclassified larger-than-atomic at drain), housekeep drain (2026-06-11);
  captured decomposing `concurrent-work-conventions` (the `decompose-work-unit` ceremony commit).
- _Concern:_ the allowed `(category)` tokens for `Context: meta-*.md (...)` footers are out of sync across their
  three homes. `decompose-work-unit.md` prescribes `(decomposition)`, but that token is in neither the
  `commit-footer.md` method's enumerated meta categories nor the commit-msg hook regex — verified live: the hook
  set is `(handoff|activation|integration|archival|deactivation|maintenance|incidental during …)`, so every
  decomposition ceremony commit fails validation (worked around with `(maintenance)`). The method also lists
  `(graduation)` (provisional→planned promotion), which the hook omits too.
- _Approach:_ add `decomposition` and reconcile `graduation` into the allowed set in **all three homes** — the
  `commit-footer.md` method doc, the commit-msg hook regex + its example/error text, and
  `commit-msg-footer.test.ts` — across **both** the package source and the `.arc/` instance copies. Design fork: is
  `decomposition` its own category (lean: yes — `decompose-work-unit` frames it as a genuine lifecycle transition)
  or does it fold into an existing token?
- _Overlap:_ subsumes the narrower "Add `(graduation)` as a commit-footer context category" capture drained
  2026-06-11 — reconcile both tokens in one pass; don't double-build.
- _Home note:_ routed here as the commit-msg-hook / convention owner (pairs with this WU's commit-msg scope/type
  adherence hook); `quality-gate-hooks` is the alternative generic-hook home if the method/test split lands better
  there.

### `[ ]` **Lifecycle-ceremony footer markers + `(activation)` init/activate split**
- _Created:_ `2026-06-24`
- _Id:_ `e3fb85ac`

- _Routed from:_ USER-INBOX housekeep drain (2026-06-24); captured at `lifecycle-closeout` Task 2.2 (2026-06-23).
  Enriches the existing "Reconcile the commit-footer meta-category set across method, hook, and test" concern
  (this WU owns the commit-msg hook + conventions; already subsumes the `(graduation)` capture). Two threads:
- _Marker legibility (promote / park / resume):_ the footer parenthetical must read without ARC knowledge
  (DEV-RULES.ARC § Commit and PR surface language). activation / integration / archival / promotion / demotion are
  legible action-nouns; `(park)` / `(resume)` don't nominalize (`parking` / `resumption` read wrong) and the verbs
  may yet rename (park → pause — owner unresolved; the cohort doc / closeout spec mis-attribute it to
  `idiomatic-alignment`, which excludes internal-vocab renaming). So a uniform own-marker-per-ceremony isn't right:
  `(promotion)` stands alone, but park / resume likely fold to `(maintenance)`. Pairs with the existing
  `decomposition`-category fork.
- _`(activation)` init/activate split (carried from rules-restructure's buffer):_ `init-work-unit` creates at
  State Planning yet shares the single `(activation)` footer with the Planning→Active `activate` transition — same
  meta-category-reconciliation domain; carries a fork (add a distinct init context, rename `activation`, or
  clarify its scope — touches `commit-footer.md` both copies, the commit-msg validator's allowed-contexts list,
  and `init-work-unit.md` commit guidance).
- _lifecycle-closeout's stance:_ it did the bounded **consistency fix** only — folded promote / park / resume
  ceremony footers to `(maintenance)` (legible, already hook-accepted) and dropped the orphaned `(graduation)`
  bullet from `commit-footer.md`. This WU owns the **enhancement**: whether promote earns `(promotion)`, the
  `decomposition` / `(activation)` forks, and the method + hook + test sync.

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

### `[ ]` **Add a `cohort-[name].md` form to the commit `Context:` footer vocabulary**
- _Created:_ `2026-06-25`
- _Id:_ `38089718`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: naming-conventions`), housekeep drain (2026-06-25); hit
  live committing `cohort-cross-machine-coherence.md`.
- _Concern:_ the `commit-footer` method and the `commit-msg` validator hook enumerate artifact forms for
  `tasks-` / `draft-` / `spec-` / `meta-` (plus `standalone` / `integration` anchors) but carry **no
  `cohort-[name].md` form** — though a cohort doc is a movable spec-shaped artifact that relocates with the WU
  group. Committing cohort-doc grooming has no specific footer and falls back to `standalone (planning)`, losing
  the artifact pointer.
- _Proposed:_ add `Context: cohort-[name].md (planning)` (plus any other parentheticals cohort grooming warrants
  — `(maintenance)`, `(code review)`) to `commit-footer.md` and the `commit-msg` hook validator; mirror to
  package source (two-copy). Small form-set design call: which parentheticals cohort supports.
- _Coordination:_ composes with the commit-msg adherence hook this WU already builds. Sibling of the
  cohort-scoped-grooming-entry capture (`WU_Target: planning-iteration-mechanics`) — same work surfaced both,
  different domain (footer grammar vs. grooming entry).

### `[ ]` **Reconcile the `Context:` footer method with its validator**
- _Created:_ `2026-07-30`
- _Id:_ `b1830542`

- _Routed from:_ `USER-INBOX § Errand` (reclassified multi-step), housekeep drain (2026-07-30); captured during
  `decompose-base-mobility` planning.
- _Concern:_ the prescribed `notes-*` companion family has no valid in-chain footer: the method and validator
  recognize only task, design, and meta anchors. The validator also rejects `(incidental during …)` on a
  `spec-*` anchor even though the method and its discreteness test present that parenthetical as anchor-neutral.
- _Fold-in:_ decide the contract before changing either surface. Give notes companions a chain position with the
  appropriate parentheticals, or explicitly route them through the meta maintenance rung and make diagnostics
  say so. Either admit incidental parentheticals on every in-chain anchor or scope the method per anchor. Update
  the method, validator tables, and refusal suggestions together.

### `[ ]` **Lowercase ARC's defined terms in prose, keeping an enumerated capitalized list**
- _Shapes:_ `` the casing convention in `DEV-RULES.PROJECT` § Documentation Standards that the design-unit cascade ``
- _Created:_ `2026-10-09`
- _Id:_ `c9d595ec`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  sweeps, beside the buffer's vocabulary-budget pass.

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

### `[ ]` **Re-evaluate the `standalone` context-footer anchor and its parenthetical set**
- _WU_Target:_ `naming-conventions`
- _Created:_ `2026-09-19`
- _Id:_ `d0ebe1f4`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).

- _Observation:_ this WU already owns "Reconcile the commit-footer meta-category set across method, hook, and
  test", but every thread under it concerns the `Context: meta-*.md (...)` set — `decomposition`, `graduation`, the
  `(activation)` init/activate split, promote / park / resume. The `standalone` anchor is a second, independent
  enum sharing the same three homes, and it has not been looked at: `lib/commit-check/policy.ts` pins it to
  `(maintenance|planning|documentation|refactor|code review)`.

- _Observation:_ that set has no token for an errand whose change is a capability addition. `run-errand` closes on
  `Context: standalone (<kind>)`, and errands routinely land `feat` commits, so a `feat(...)` subject is forced to
  declare itself `(maintenance)` in the same message — the footer contradicts the type, and the parenthetical stops
  carrying the signal it exists to carry. Hit live registering three review request schemas behind `--schema`.

- _Approach:_ settle the token, then reconcile all three homes across both copies exactly as the sibling
  meta-category thread already plans — `commit-footer.md` § Standalone anchor, `STANDALONE_FOOTER_PATTERN` and its
  suggestion strings in `lib/commit-check/policy.ts`, and the footer test. Design fork: add a token (a `feature` /
  `capability` analogue of the meta set's action-nouns), or state that the standalone set is deliberately
  kind-of-work rather than type-of-change and say so where the author is reading. The meta set's legibility
  constraint carries over — the parenthetical must read without ARC knowledge.

- _Boundary:_ the two enums are separate regexes, so neither blocks the other; they belong in one pass for
  coherence, not by dependency.

- _Design fork raised at capture (2026-09-18), and it is wider than adding a token:_ `standalone` may be the wrong
  anchor rather than an incomplete one. The method's own contract is that the footer names the deepest spec-shaped
  artifact and stays grep-searchable, and `standalone` satisfies neither — it names nothing and resolves to
  nothing. Two candidate directions, plus the reason to reject a third:
    - **Anchor on the errand's canonical identity.** An errand carries a `key` and `claimId` and an `originEntry`
      back-pointer to its capture, so `Context: errand-<slug> (...)` resolves to a real record. The branch name
      already carries the slug, but only the merge commit preserves it on the base branch — a per-commit footer is
      durable where that is not. Needs a fallback for partial-protection errands, which have no portable identity.
    - **Prune the parenthetical to what the type does not already carry.** `maintenance`, `documentation`, and
      `refactor` restate the conventional-commit type; `planning` and `code review` do not. The forced
      `feat(...)` + `(maintenance)` contradiction is this duplication surfacing, not a missing token.
    - **Dropping the footer entirely when nothing anchors it** is the weaker option: a required field that is
      legitimately sometimes absent cannot be validated, so the hook loses the ability to tell a correct omission
      from a forgotten one, and the two signals the type cannot carry are lost with it.

- _Captured during:_ the `register-review-request-schemas` errand, 2026-09-18.
