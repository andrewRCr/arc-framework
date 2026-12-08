# Inbound

## Inbound

### `[ ]` **Make on-demand strategy loads section-addressable**
- _WU_Target:_ `knowledge-architecture`
- _Created:_ `2026-09-16`
- _Id:_ `27151dda`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ A narrow dev-build handoff change fired `strategy-session-operations` because it touched a handoff
  step, forcing the agent to read all 1,169 lines even though only the small lifecycle/failure contract was relevant.
  The strategy trigger correctly made the doctrine reachable, but its whole-file granularity spent context and several
  reads on unrelated loading, notes, interlock, and portability material.

- _Approach:_ carry this as live evidence into `knowledge-architecture`'s existing "author for humans, address for
  agents" direction. Let a strategy trigger resolve an exact stable section/read mode while preserving the coherent
  monolith for human readers; coordinate the addressing substrate with `composable-workflows` rather than inventing a
  second fragment mechanism.

- _Captured during:_ `make-self-mutating-correction-drives-hand-off-a-fresh-dev-build` Errand, 2026-09-10.

### `[ ]` **Make supplemental analysis reachable without knowing the file exists**
- _Created:_ `2026-09-16`
- _Id:_ `6a91379c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).

- _Observation:_ `.arc/reference/supplemental/analysis/**` holds durable evidence records that outlive their work
  unit, and nothing summons them. No `STRATEGY-INDEX` firing condition names the directory, no method loads from
  it, and no always-loaded surface points at it — a document there reaches a later session only if that session
  already knows the filename. This is now the second recorded instance: WORKING-MEMORY carries the same gap for
  `analysis-load-set-scoping`, whose removal trigger is written as "its findings are reachable from an
  always-loaded surface rather than only by knowing the file exists".

- _Evidence:_ `test-suite-right-sizing` writes `analysis-test-suite-cost-baseline.md` as the durable measurement
  record its spec, its task list, and at least two successor work units read from. Its own corrections during
  planning — the remote-leak call sites, and the per-file metric's exclusion of transform and import time — are
  exactly the kind of finding a later reader must not miss, and exactly the kind nothing routes them to.

- _Approach:_ Two candidate shapes, and the choice is the point: a `STRATEGY-INDEX` firing condition covering the
  analysis directory as a class, or per-document absorption into the strategy that owns each one. The first is
  atomic; the second is a routing model for supplemental material generally, and touches
  `strategy-knowledge-evolution` territory. Settle which before doing either.

- _Captured during:_ `test-suite-right-sizing` planning close, 2026-09-10.

### `[ ]` **Groom method-loading owners around the landed dependency substrate**
- _Created:_ `2026-08-22`
- _Id:_ `017d1c0c`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-architecture`), housekeep drain (2026-08-22);
  captured during `delivery-native-stack-composition` Member 1 closure.
- _Concern:_ delivery pulled forward the narrow method-dependency substrate: method frontmatter owns direct
  dependencies, workflows root the transitive graph, and the corpus audit deduplicates that graph while refusing
  unknown roots, missing targets, and cycles.
- _Fold-in:_ re-anchor this WU on the landed seam and coordinate consumption by `composable-workflows` for schema
  and resolver mechanics and by `method-conventions` for the authoring contract. Preserve direct method-owned
  dependencies and avoid minting a competing dependency model.

### `[ ]` **Use solution proportionality to prove transitive method loading**
- _Created:_ `2026-07-23`
- _Id:_ `553d2ea0`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-23); captured during
  `solution-proportionality` draft-design adversarial review.
- _Concern:_ `design-audit` semantically consumes `assess-design-proportionality`, but the load contract reads
  only workflow declarations; method frontmatter cannot declare dependencies, and the standalone design-audit
  skill loads only its named method.
- _Fold-in:_ use this pair as the regression case for transitive knowledge/method declarations and a deduplicated,
  CLI-computable closure across workflow and skill entries. Remove compatibility declarations only after the
  substrate ships; keep direct declarations where an artifact invokes proportionality itself.

### `[ ]` **Consider `checkdoc-*` as a named artifact family**
- _Created:_ `2026-07-18`
- _Id:_ `00911bee`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-architecture`), housekeep drain (2026-07-18);
  captured at the storage-substrate grooming (2026-07-17).
- _Concern:_ check-docs currently exist as a convention _inside_ `strategy-*` (four sibling forward-compat
  check-docs in `strategies/project/`, each a blockquote header + self-check trigger list + principles) — it
  works, but the shape is untyped and the "strategy" family name is already slated for redesign by this WU's
  target model (both newer siblings carry the naming note). A named family (`checkdoc-*`, frontmatter `type`)
  would make the shape typed and lintable (`knowledge-lint`: does a WU touching domain X evidence its
  self-check?), give the self-check triggers proper directive-firing-condition authoring, and fit the four-kind
  verdict (check-docs are operational-reference + constraint hybrids with structurally-knowable triggers).
- _Fold-in:_ fold into the doc-family classification at grooming.

### `[ ]` **Re-examine universal-loadset assumptions under capability advancement**
- _Created:_ `2026-07-17`
- _Id:_ `ca964d37`

- _Routed from:_ storage-substrate grooming session discussion (2026-07-17).
- _Concern:_ the universal context load (dev-rules, agent-brief, strategy-index, …) was calibrated empirically
  against earlier model cohorts, and the calibration is currently _fixed_ rather than dated and re-derivable.
  Capability advancement shifts the instruction-vs-awareness boundary: much of what needed explicit up-front
  instruction may now need only high-level awareness (or nothing — table stakes). Evidence, honestly bounded: the
  2026-07-17 grooming session ran with session-init bypassed entirely, and a frontier model navigated ARC by
  structure alone (naming conventions, indexes, filename-only references) — but the task was exploratory planning
  with live user steering, its subject matter _was_ the governing docs, and **constraint delivery is the class
  discovery cannot cover** (a rule you don't know exists can't be discovered at the moment it applies). The
  asymmetry stands: over-loading costs are visible and bounded (tokens, attention); under-loading costs are silent
  and unbounded (missed constraints).
- _Approach:_ at grooming, consider: (1) **executor capability as an explicit parameter** of the placement model
  (miss-cost × trigger-knowability × capability); (2) a stated principle that **calibrations are dated and
  cohort-relative — re-derive, don't inherit**, so the assumptions stay responsive as the field improves;
  (3) prefer **capability-adaptive progressive disclosure** (minimal constraint floor + awareness-line index —
  stronger models expand less, weaker models expand more, one structure serving all tiers) over model-tier
  loadset branching (axis-explosion guard); (4) a "table stakes" triage for `instruction-optimization` — general
  engineering discipline compresses to one-line assertions or vanishes; project-arbitrary conventions stay
  explicit but terse; (5) `workflow-eval-harness` as the **re-calibration instrument** — boundary re-derivation by
  measurement per model generation, not anecdote. Corollary for the procedure lane: typed contracts and
  CLI-computed logic are capability-_insensitive_ — the layered execution model shrinks the per-capability
  calibration surface to judgment prose alone, which is another argument for it. Seams: `loadset-composition`
  (T1 boundary owner; its demotion rule stands — constraints never demote, demotion only to an explicit trigger),
  `instruction-optimization`, `workflow-eval-harness`, `execution-delegation-doctrine` (model-tier routing
  already names the capability axis).

### `[ ]` **Document the final guidance-surface model authoritatively**
- _Created:_ `2026-07-03`
- _Id:_ `2471f710`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD`), housekeep drain (2026-07-03); original capture was
  the stale "codify ARC's surface architecture" entry from `adversarial-review` planning.
- _Disposition:_ preserve the intent, not the stale detail. The old capture's proposed surface taxonomy and
  relationship rules predate this draft's knowledge-architecture model and should not be imported wholesale.
- _Intent to retain:_ when this WU builds and migrates ARC to the new model, make sure the model's shape is
  documented in an authoritative home so future framework work does not re-derive where guidance surfaces belong,
  how they are named, and how agents become aware of them.

### `[ ]` **Review coupling-audit finding: knowledge access-path moves**
- _Created:_ `2026-07-18`
- _Id:_ `d64b79ab`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-architecture`), housekeep drain (2026-07-18);
  captured during `coupling-blast-radius-audit` Task 6.2, 2026-07-18.
- _Concern:_ the target knowledge model changes the strategy family, strategy index, and internal skill root
  across high- and low-fan-out quadrants.
- _Approach:_ groom these classes as access-path consequences of the knowledge model and retain their canonical
  file sets for cascade planning.
- _Packet:_ `packet-d2d9f3e4799c94470c55111c`; content digest
  `6cbd7aa249241a3f51256f7caa81e9361f46bc4551e6ab1531828d7dd02dc107`.
- _Evidence:_ `internal-skill-root`, `strategy-family`, and `strategy-index-name`; corresponding
  `scan-result.json#class-*` anchors.

### `[ ]` **Key `STRATEGY-INDEX`'s load on lifecycle state, per entry**
- _Created:_ `2026-07-28`
- _Id:_ `1618b667`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-architecture`), housekeep drain (2026-07-28);
  captured during `judgment-authority-model` handoff.
- _Concern:_ The index loads in full every session, but many entries cannot apply to the session reading them
  (planning-only vs execution-only). Per-entry keying on probe-resolved `sessionType` would drop ~25 of 61 nb
  without wholesale demotion. Needs projection-predicate machinery; fail-open on `sessionType: null`.
- _Fold-in:_ lifecycle-conditional entry predicates on the always-loaded index surface — distinct from and better
  than `loadset-composition`'s wholesale-demotion lean for this file.

### `[ ]` **Absorb the evergreen half of `analysis-load-set-scoping` into knowledge doctrine**
- _Created:_ `2026-07-30`
- _Id:_ `78559371`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-architecture`), housekeep drain
  (2026-07-30); captured during `judgment-authority-model` Phase 2.
- _Concern:_ the analysis is consumed as doctrine but nothing summons it. Its durable portion is the membership /
  disposition / depth axes, two-clause demotion precondition, unsafe-versus-pointless distinction, residual-
  question rule, and adherence bands; repository measurements, schema-version details, and investigation
  provenance remain instance-bound analysis.
- _Fold-in:_ absorb the evergreen portion into `strategy-knowledge-evolution` rather than minting another
  strategy and loading-tier debit. First settle or explicitly preserve the demotion precondition's irrelevance
  defect: its second independent signal is unproducible for the trigger-less entries the rule is meant to judge.
  Completing the move satisfies the corresponding `WORKING-MEMORY` removal trigger.

### `[ ]` **Stop treating append-only as an invariant in knowledge-architecture**
- _Created:_ `2026-09-30`
- _Id:_ `35a93a81`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-architecture`), housekeep drain (2026-09-30); captured
  during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan treats append-only history as an invariant. Once notes retire, `history.policy` defaults to
  `rewrite-with-lease` with `append-only` opt-in (ADR-035 items 9 and 10), built by `history-policy`.
- _Approach:_ Re-derive whatever rests on append-only against the policy at next planning.

### `[ ]` **How on-demand files are actually reached: range reads, Codex runs, and nine files never read (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `442269c5`

- _Observation:_ The guidance audit extended the transcript scan of which ARC Markdown files sessions open: 56 Claude
  Code transcripts (10-20 to 12-08) and 1,432 Codex sessions in this repository's checkouts (10-01 to 12-08).
  - **"Never opened" was mostly a counting gap.** The earlier scan counted whole-file reads and listed 69 shipped
    files (532 KB) as never opened. Counting short line-range reads by shell, 38 of them were read in Claude sessions,
    and 59 in Codex sessions. Nine files (36 KB) have no read by any route: `setup-release-wrapper.md` (22.5 KB),
    `template-spec-detailed-prd.md`, `add-agent.md`, `template-dev-rules.md`, `template-workflow.md`, two README
    files, and the `arc-verify` and `arc-recover` skill bodies.
  - **Large references are read in slices.** `strategy-work-organization` (72.5 KB) was never read whole; 12 Claude
    sessions and 71 Codex sessions read ranges of it. Sessions find the lines by search, then read a window.
  - **The index works.** 24 of 29 strategy files were opened at least once, and strategies were named in 25 of 56
    sessions. `STRATEGY-INDEX` (7.1 KB, always loaded) is all judgment by the audit's classing and stays.
  - **Headless runs load rules without session start.** Of 797 headless Codex runs, 463 read `DEV-RULES.PROJECT` and
    392 `DEV-RULES.ARC`; two read the rules, the brief and the index together. Every one of their briefs points at
    `AGENTS.md`, and none names a rules file, while the briefs restate rules inline ("No planning references in code,
    tests, comments or test names").
  - **Always-loaded files load again at each compaction:** 2,554 reads of the six start files in 56 sessions with 542
    compactions.

- _Approach:_ treat a file's size as its search surface, not its load cost, when sessions read it by range; decide
  what a delegated run should load, since today each delegating session restates the rules it thinks matter; and
  check the nine unread files for a missing trigger before treating them as dead.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **Correction to `442269c5`, and a new finding: Codex cuts most reads of the rule files (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `038a6d2e`

- _Observation:_ Entry `442269c5` says every headless brief points at `AGENTS.md` and none names a rules file. That
  was a scan artifact: the scan read the harness's injected instruction file, not the brief. Of 802 headless Codex
  briefs in this repository's checkouts (10-01 to 12-08), 419 name `DEV-RULES.PROJECT`, 339 `DEV-RULES.ARC` and 168 a
  brief file; some also restate rules inline. The entry also has one line of 123 characters.
  - **New.** Codex returns about 10,000 tokens of one command's output, keeping the head and the tail. Of 1,772 reads
    of the rule files by headless runs, 965 (54%) came back cut, in 443 of the 519 sessions that read them. Of 435
    whole-file `cat` reads, 322 (74%) were cut. `DEV-RULES.ARC` alone is about 9,300 tokens, and the two rule files
    read together are about 16,000.
  - How often a run then read the dropped part was not measured. In the audit's twelve pilot runs every run did, with
    four to ten further commands.

- _Approach:_ size what a delegated run must read so that one read returns it whole: smaller files, or a digest for
  delegated work.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **A generated rule set for delegated runs, sized for one read (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `e9fc9283`

- _Observation:_ A delegated headless run needs little of what a primary session loads, and today gets it
  unreliably. From 797 headless Codex runs in this repository's checkouts (10-01 to 12-08) and the audit's pilot:
  - Their briefs forbid commits, pushes, routing and `arc` commands, and `DEV-RULES.ARC` § Sub-agent scope keeps
    every judgment step with the primary. The rules about approval stops, commit control, routing, handoff and
    recovery cannot apply to them.
  - 419 of 802 briefs point at `DEV-RULES.PROJECT` and 339 at `DEV-RULES.ARC`; 54% of the resulting reads came back
    cut by Codex's limit on one command's output. Some briefs restate rules inline instead ("No planning references
    in code, tests, comments or test names"), each delegating session choosing its own list.
  - In the pilot, twelve build runs given 73 KB or 43 KB of rules produced patches that could not be told apart.
    The pilot was too small to prove the rest is unneeded, but it found nothing the larger set added.
  What binds a delegated author is what shows in its diff and report: no planning references in code, comments
  written for the reader, the engineering and testing standards, staying inside the task's scope, and stopping to
  report instead of deciding.
- _Approach:_ mark each rule by who it binds (the session that holds the approvals, or anyone authoring a change),
  and have the CLI compose the second set as one file of a few KB that the delegation method names in every brief.
  Generated, so it cannot drift from the rules; small, so one read returns it whole. The same mark lets the load
  set scope rules by phase later.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction. Entries `442269c5` and
  `038a6d2e` in this list carry the measurements.

