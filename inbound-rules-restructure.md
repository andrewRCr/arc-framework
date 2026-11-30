# Inbound

## Inbound

### `[ ]` **Name the holder at every `[invariant]` firing site, or state the owner's standing once and reach it**
- _WU_Target:_ `owner-authority-boundary (planned)`
- _Created:_ `2026-09-16`
- _Id:_ `e0b9f3b4`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ An `[invariant]` marker states a constraint but never says whose decision it withholds.
  `DEV-RULES.ARC` § Rule Authority already carries the holder model — every invariant has a holder, the holder
  making the reserved decision is the rule working rather than a waiver, and § Whose call resolves the holder from
  role and governed surface — but that model sits in one place while the markers fire across the whole corpus. At
  a firing site the constraint reads without its addressee, and the missing half is recoverable only by whoever
  already holds § Rule Authority in context. The gap is reachability and addressing, not an absent model.

- _Live instance:_ an agent told the Owner that review routing was "not mine or yours to settle by preference",
  restating an agent-scoped restriction as one binding the principal — over a review policy the Owner authored,
  including its owner-acceptance terminus. Nothing in the marker at the point of use would have caught that; the
  correction came from the Owner.

- _Why it matters twice:_ the correctness argument is that an unaddressed invariant reads as universal. The
  product argument is independent and larger — an agent using ARC to imply the owner has less authority than they
  do inverts what the methodology is for, and would be a serious defect in an adopter's hands whether or not the
  underlying call was right.

- _Open fork:_ per-firing-site addressee marking is precise but multiplies markup across every marker in the
  corpus; a single universal rule — the owner or adopter is never bound by an agent-scoped invariant and their
  direction governs, with CODEOWNERS-type delegation named as the exception — is one statement but still has to be
  reachable from where a marker fires. Settle which shape before writing either.

- _Prior art:_ `judgment-authority-model` (completed) shipped the § Rule Authority reading this sharpens; treat its
  spec and notes as the baseline rather than re-deriving the territory.

- _Captured during:_ `concurrent-integration-characterization` verification close, 2026-09-15.

### `[ ]` **Rebalance the Errand concept across AGENT-BRIEF.ARC / DEV-RULES.ARC (progressive disclosure)**
- _Created:_ `2026-06-01`
- _Id:_ `a4e858e5`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: TBD`), work-routing-discipline housekeep drain (2026-06-01).
- _Concern:_ an agent reaching an errand workflow has loaded AGENT-BRIEF.ARC + DEV-RULES.ARC but not strategies —
  yet Errand is not a first-class Vocabulary term in AGENT-BRIEF.ARC (only a passing mention under _Atomic_),
  while DEV-RULES.ARC carries conceptual framing partly duplicating `strategy-work-organization § Errand Work
  Class`. Rebalance for progressive disclosure: AGENT-BRIEF.ARC § Vocabulary introduces Errand (peer to Work
  Unit); DEV-RULES.ARC § Discovered Work Routing keeps operational routing but defers the conceptual model;
  § Errand Work Class stays the authoritative deep model.
- _Fold-ins:_ (a) write-for-reader fix — remove "no queue, no `errand-*` file, and no State field" from
  DEV-RULES.ARC § Holding ≠ execution (it contrasts against the retired queue a reader with no memory of it
  can't parse); state what an errand _is_ (state derived from its branch + PR). (b) Broaden the `taskCommit`
  class-tag and `post-task-quality` extension _definitions_ to the **review increment** (task or errand) rather
  than inventing errand variants — definitional cleanup, keep the names.
- _Update (2026-06-02, in-flight-awareness session):_ **fold-in (a) done early** — the
  DEV-RULES.ARC § Holding ≠ execution trim shipped with the `arc-errand` revival errand. It removed the
  retired-queue contrast **and** the then-newly-false "sole top-level execution entrypoint / no standalone
  errand command" clause (false once `arc-errand` exists), and named the warm `arc-errand` / cold
  `arc-session --errand` entries. Remaining scope unchanged — AGENT-BRIEF.ARC § Vocabulary intro, the
  DEV-RULES.ARC conceptual-model deferral, fold-in (b) — **plus a new residual:**
  `strategy-work-organization § Errand Work Class`'s dispatch line still reads "dispatched by `arc-session`
  (via `--errand`)" and now needs the warm `arc-errand` entry added.
- _Home:_ constitutional/doctrine surfaces (AGENT-BRIEF.ARC, DEV-RULES.ARC, `strategy-workflow-authoring`
  § Routing class tags, the `post-task-quality` extension); reviewed-lane, two-copy. (Landing here as the
  rules/doctrine home; could be a focused doctrine-cleanup pass instead — decide at integration.)

### `[ ]` **Testing standards resolved as a method, not a `DOMAIN-RULES.TESTING` domain**
- _Created:_ `2026-06-22`
- _Id:_ `4f41cc53`

- _Routed from:_ `testing-guidance-apparatus` planning init (2026-06-22).
- _Concern:_ this draft's default-domain inventory (§ Unknowns and Assumptions) lists `testing` as a candidate
  stock `DOMAIN-RULES.*` domain. `testing-guidance-apparatus` deliberately routes testing standards to an
  execution-loaded **method** (`testing-standards`, declared in `process-task-loop` frontmatter) instead —
  because testing is _near-universal_ (nearly every code-execution session writes tests), so the conditional-load
  machinery domain rules exist for buys little; a genuinely _occasional_ domain (frontend, security) is the right
  fit for `DOMAIN-RULES.*`.
- _Fold-in:_ drop `testing` from the candidate default-domain inventory (or annotate it method-owned) so this WU
  doesn't reintroduce `DOMAIN-RULES.TESTING` in conflict. The domain-rule mechanism stays scoped to occasional
  domains; the near-universal/occasional split is the selection criterion worth recording.

### `[ ]` **Review coupling-audit finding: domain-rules name**
- _Created:_ `2026-07-18`
- _Id:_ `cb7f9d4d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: rules-restructure`), housekeep drain (2026-07-18);
  captured during `coupling-blast-radius-audit` Task 6.2, 2026-07-18.
- _Concern:_ the domain-rules name is an abstract 78-file document-family assumption.
- _Approach:_ at grooming, establish the target rule-family access path and use the canonical class evidence to
  bound the cascade.
- _Packet:_ `packet-297d2244598b0bafebe59474`; content digest
  `5165eeef557a46ea0b45e794eeb5f4807d89160764bd4acc425cf9e20e63bb0a`.
- _Evidence:_ `domain-rules-name`; `scan-result.json#class-domain-rules-name`.

### `[ ]` **Document where a rule marker attaches when one bullet carries both classes**
- _Created:_ `2026-07-30`
- _Id:_ `3d7708c5`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-07-30); captured during
  `judgment-authority-model` Task 1.5.
- _Concern:_ `[configurable]` and `[invariant]` are orthogonal markers, but no durable convention says which
  rule a marker classifies. A mixed bullet can contain a default permission and an invariant prohibition;
  attaching the marker to the bullet lead-in misclassifies the default half as invariant.
- _Fold-in:_ state that each marker attaches to the lead-in of the rule it classifies, and use the amend-scope
  bullet as the worked mixed-class example. Settle the authoritative surface among the rules preamble,
  workflow-authoring conventions, and configurability strategy rather than relying on precedent.

### `[ ]` **Remove extension declarations from candidate domain-rule trigger models**
- _Shapes:_ `§ Scope; § Alternatives — Extension declaration; § Unknowns and Assumptions — Loading surface.`
- _Created:_ `2026-10-15`
- _Id:_ `423c54d9`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: rules-restructure`), housekeep drain (2026-10-15).


- _Observation:_ The candidate auto-load model declares a domain on an extension and dispatches it at
  session-init/workflow fire points. Retirement removes this declaration and activation surface.

- _Approach:_ Re-evaluate trigger alternatives against the current domain-rules probe and surviving method/CLI
  interfaces, without designing an extension migration or reintroducing .actions.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Weigh moving `DEV-RULES.PROJECT`'s code-execution block behind a code-touching trigger**
- _Shapes:_ `§ Scope, "Design the wiring mechanism — how domain rules auto-load when relevant work is in scope".`
- _Created:_ `2026-11-16`
- _Id:_ `7a02aed4`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).


- _Observation:_ after the queued condense, about 800 words of `DEV-RULES.PROJECT` serve only code-touching sessions.
  Three things block a move: this repository's copy lacks the template's domain-rules paragraph, which
  `spec-session-init-agenda.md` § 11 names the only always-loaded trigger for `domainRules` files; its
  check-integrity lines must stay loaded; and in execution sessions the trigger fires every time, so the move saves
  only planning and PM sessions.

- _Captured during:_ the always-loaded audit, a `reviewer` pass for `project-manager.ARC` (2026-11-12; Owner-approved).

