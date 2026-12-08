# Inbound

## Inbound

### `[x]` **SESSION-NOTES post-WOR model cleanup**
- _Created:_ `2026-06-01`
- _Id:_ `8ee4c067`

- _Disposition (2026-07-02):_ Integrated as a standing scope item (see § Scope) — a coordinated
  template + workflows + CLI retirement sweep, unchanged in substance from the capture below.

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: TBD`), work-routing-discipline housekeep drain (2026-06-01).
- _Concern:_ WOR moved SESSION-NOTES to WU-scoped subdirs (`user/{id}/<wu>/`) but left the pre-WOR single-doc
  model in the template + workflows:
    - Template (`templates/user/SESSION-NOTES.md`) still says "Completed Work" (the workflow wants only
      "Uncommitted Work") and "status-{name}.md" (→ `meta-{name}.md`). Pure drift.
    - The `**Working On:**` field + markers (`[none]` / `[between work units]` / `[planning: …]`) are dead under
      WU-scoping — no WU means no subdir means no SESSION-NOTES, and the subdir name already is the WU identity.
      Retire the field; H1 becomes `# Session Notes: {WU Name}`, populated by `arc user open` at seed.
    - Coordinated retirement, not a one-liner: the field has a live consumer — session-init multi-candidate
      disambiguation precedence #1 (`commands/active/status.ts`, now circular under WU-scoping) — plus
      `session-handoff.md` step 2 / skeleton. Touches template + both session workflows + the CLI path (+ test).
- _Coordination:_ work-routing-discipline's between-WUs `session-handoff` path defines _when_ SESSION-NOTES
  is/isn't written; same file, adjacent concern — one coordinated sweep (its notes § Coordination write-back
  specifics names this WU as the owner).

### `[x]` **Give session-handoff a codified lightweight path for errand/housekeep sessions**
- _Created:_ `2026-06-27`
- _Id:_ `c72f9c6b`

- _Disposition (2026-07-02):_ Integrated as a **CW-gated scope item** (see § Scope) — session-handoff's
  entry-mode paths (active-WU / between-WUs / errand / housekeep) become fragments under
  `draft-composable-workflows.md` D2/D3, and this WU authors the handoff instances once that design
  settles. Named there as an early consumer. Original concern preserved: the agent currently exercises
  judgment to abstain from heavier active-WU steps (meta-file commit, SESSION-NOTES write) instead of
  never seeing them.
- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: handoff-optimization`), housekeep drain (2026-06-27);
  captured 2026-06-26, between-WUs reflection.

### `[ ]` **Terminal-WU handoff mode, an explicit sync-only handoff tier, and boundary-marker output**
- _Created:_ `2026-07-16`
- _Id:_ `bf82a714`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: handoff-optimization`), housekeep drain (2026-07-16);
  captured during FP wave-3 terminal-state UX review after `cli-test-hardening` shipped — the base-fetch refusal
  reproduced at that session's init. Distinct from `base-drift-guidance` (prompt quality, not terminal flow).
- _Concern:_ session entry grew a dispatch architecture (arms, explicit-intent signals, a typed orientation
  block); session exit didn't. `cli-test-hardening`'s ship surfaced the gap live: the session ends in a stamped
  detached husk with no owned closing ceremony — `session-handoff`'s between-WUs path is close in content
  (WORKING-MEMORY review, route captures, sync, confirm, no SESSION-NOTES) but fails the shipped-WU case
  concretely: its dispatch key assumes a branch (a husk is detached HEAD, so the state falls through undefined),
  its sync runs where the session sits (a linked worktree/husk cannot freshen the primary's checked-out base —
  `git fetch origin main:main` refuses), and it neither knows a WU just shipped (the dominant `_Remove when:_`
  trigger event) nor emits a terminal marker. The closing summary the agent produced was improvised prose.
- _Approach:_ three extensions to the existing lightweight entry-mode-paths scope item: (1) a **terminal-WU
  handoff mode** dispatched off the probe's `currentHusk` slot — typed boundary block, WORKING-MEMORY trigger
  review, base/notes sync routed to the primary (or the base-sync verb named in `draft-session-locus-model.md`
  § Boundaries), no SESSION-NOTES write, and a generic exit pointer ("fresh session at the primary; the husk
  surfaces for teardown at its next init"); (2) an explicit **deterministic-housekeeping tier** — sync-only
  handoff invocable as intent (mirroring session-init's signal flags) rather than per-mode judgment, for sessions
  with nothing to write; (3) a **boundary-marker family** — typed terminal blocks for each exit locus (WU shipped,
  errand closed, drain complete), symmetric with the session-init orientation marker.

### `[ ]` **Decide which handoff fields the meta's session context keeps**
- _WU_Target:_ `handoff-optimization`
- _Created:_ `2026-10-03`
- _Id:_ `149fe4e6`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ `spec-storage-contract.md` D5 folds `SESSION-NOTES.md` into the work unit's meta at the storage flip:
  a free-prose session-context section the handoff writes for whoever resumes the work unit next, beside a field
  holding the state version at handoff, and cleared at archive. Which of today's handoff fields survive is left open
  there. "Working On" restates the meta, and "Uncommitted Work" has no meaning once state persists without a commit;
  "Commit at Handoff" becomes the state-version anchor field; "Remaining Work Before Returning to Task List" and
  "Additional Context" are the section's substance.

- _Approach:_ at the next planning pass, settle the section's shape — likely free prose covering context and remaining
  work, with the anchor as the only field — and design the handoff step that writes it and the session-init read of
  it.

- _Captured during:_ `storage-contract` create-spec, 2026-10-01.

### `[ ]` **Take the handoff fields `storage-seam` settled for the meta's session context**
- _Shapes:_ `the Inbound Buffer entry "Decide which handoff fields the meta's session context keeps", and its expectation`
- _Created:_ `2026-10-11`
- _Id:_ `36ac28a7`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: handoff-optimization`), housekeep drain (2026-10-11).

  that `Commit at Handoff` becomes the state-version anchor.

- _Observation:_ `storage-seam` settled the question before its cut (item 4, 2026-10-09): `seam-record-kinds` builds the
  meta's schema and keeps the item (`spec-seam-record-kinds.md` § 5.5), and `seam-locus` builds the
  handoff write. From the flip the session context is a prose section of the meta, beside `State at Handoff`, the
  contract's anchor, and `Commit at Handoff`, kept as the code-head baseline: handoff restating
  (`deriveRestateCandidates`) needs it for the code commits a state version cannot see. `Next Action` and an optional
  `Session Type` stay; `Next Task`, `Last Completed`, `Blockers`, and `Working On` retire, `Blockers` into the prose.
  Archive clears the section, both anchors, and `Session Type`.

- _Approach:_ adopt item 4's field set rather than re-deciding it, and design the handoff step and the session-init read
  on top of it.

- _Drain note (2026-10-11):_ this settles the held entry above against its lean (free prose with the anchor as
  the only field); integrate it as that entry's answer.

- _Captured during:_ `storage-seam` draft close, 2026-10-09.

### `[ ]` **Give a between-work-units session somewhere to hand off its intent**
- _Shapes:_ `§ In scope, "Lightweight entry-mode paths" (errand / housekeep / between-WUs handoffs); inbound "Terminal-WU`
- _Created:_ `2026-10-15`
- _Id:_ `16b25f37`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: handoff-optimization`), housekeep drain (2026-10-15); homed at
  the drain.

  handoff mode, an explicit sync-only handoff tier, and boundary-marker output".

- _Observation:_ session handoff writes `SESSION-NOTES.md` under `user/{identity}/{work-unit}/`, so only a work unit's
  session can leave intent for the next one. On 2026-10-13 a housekeep drain was planned from the primary checkout
  between work units, with captures to merge, a placement lean for the extension redesign, and a timing constraint
  around Codex's List A; the recommendation to run it from a fresh session had nowhere to record that plan, so the drain
  ran in the same session. WORKING-MEMORY holds durable cross-unit guidance, not one session's next step.

- _Approach:_ a between-work-units handoff record that session handoff writes and session-init reads on entering the
  primary checkout's between-WUs frame, or one a transient's resume reads (a drain or an Errand). Where it lives is
  operational state, so it follows the storage contract.

- _Captured during:_ the List B run, 2026-10-13, at the housekeep-drain recommendation.

### `[ ]` **Land the routing-shift posture surface as an agenda surface, not a session-init step**
- _Shapes:_ `item 5, "Routing-shift posture surface for session-init", and its scope bullet, which still names a`
- _Created:_ `2026-11-10`
- _Id:_ `2d7d6ac7`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  session-init Step 6 that no longer exists.

- _Observation:_ `strategy-interlock-release-wrappers.md` (§ Opt-in, the session-init orientation bullet, and
  § Interlock setting changes shift routing) says orientation surfaces a routing shift when this session's resolved
  routing differs from the previous session's. No probe slot, CLI code, or session-init step produces it today.
  Item 5 is the planned build. `session-init-agenda` replaces `session-init.md` with a spine that names no probe slot
  and removes Step 6: after it lands, a new slot reaches the session through a compiler case in
  `arc agenda session-init` that emits a `note` or `render`, which is where item 5's comparison and line belong.

- _Approach:_ keep item 5's slot (`releaseRoutingAtLastHandoff` beside `statusFieldsAtLastHandoff`); emit the
  posture-change line as an agenda surface, silent with no shift. Until it ships, the strategy promises a surface
  nothing produces; correct the text instead if item 5 is dropped.

- _Captured during:_ `session-init-agenda` task generation, Pass 3 grounding audit (2026-11-01).

### `[ ]` **Decide whether a handoff `arc sync` should wait on the push gate, and show what a long gate waits for**
- _Shapes:_ `"Terminal-WU handoff mode, an explicit sync-only handoff tier".`
- _WU_Target:_ `TBD`
- _Created:_ `2026-11-10`
- _Id:_ `946d3011`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).



- _Observation:_ `arc sync` pushes the branch, so it runs the full push gate and inherits its slowest check. At
  `test-typecheck-heap`'s handoff on 2026-11-06 a sync took about 11 minutes, almost all of it the push gate: after a
  base merge few passes could be reused, and `typecheck:test` waited 577 s for runner placement, then ran in about
  70 s. This instance comes from local configuration (an interim arc-offload rule routes the check to one runner at
  13 of its 20 tokens) and this repository's heavy test type-check. But the shape is ARC's: a project with a large
  suite on one modest machine waits as long as its push checks take, every handoff sync.

- _Observation:_ Whether the sync told the user what it was waiting for during those minutes was not checked.

- _Product question:_ should a handoff sync block on the push gate at all, and how should ARC report a long gate
  wait (which check, where, queued or running)? Candidate directions, none settled: let a handoff sync publish
  state without waiting on the branch push's checks; make the branch leg reuse or defer checks more aggressively; at
  minimum, report a long wait and its cause while it happens.

- _Owner direction:_ correct this before the appropriate release gate, to be named at drain. `gate-a-private-beta`
  (ARC in use beyond this repository) is the first where other people would meet it.

- _Context:_ the cutover flip changes it only in part. `cutover-flip` (Owner, 2026-11-06) makes the rewired sync
  publish state first, whatever the branch push's outcome, and report each separately, so a slow or failing push gate
  no longer holds state back. Sync still pushes the branch and waits on its gate; its store push of `refs/arc/*`
  selects no checks and adds seconds, not minutes. Sync that publishes state only, with handoff's own branch push,
  stays here: first check the readers a resume on another machine meets for a record naming a commit origin lacks
  (verify, completion and Release Notes, the paused delivery records). Neighbor to check at drain:
  `check-gate-semantics` (gate selection and pass reuse). The runner-side cause is separate: the `typecheck:test`
  charge cut `test-typecheck-heap`'s landing handoff proposes from its measured shard peaks, the Owner's registry call
  at that landing.

- _Evidence:_ arc-offload history for that checkout, 2026-11-06 7:20–7:31 am CT, run `cbd0b6f58a…` (head
  `3b5679a10b`).

- _Captured during:_ the pre-flip seal Errand, discussing m4-mini capacity with the Owner, 2026-11-06.

### `[ ]` **Scope a linked handoff's working-memory save to the working-memory file**
- _Shapes:_ `§ Approach and its In scope list`
- _Created:_ `2026-12-03`
- _Id:_ `98aff2c4`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ for an ordinary linked checkout, the handoff runs `arc check increment` and `arc save` in the
  primary, which saves every pending projected edit there, and the primary fallback assumes the primary projects the
  linked checkout's identity.

- _Approach:_ a built, unmerged correction adds `arc save --working-memory <file>`, a file-scoped save (about 114
  lines). The Owner chose to capture it rather than land it in the flip; the patch is held with the flip's evidence,
  beside the fix-check report for `cc3b770b95`. If this should land before the unit, an Errand can take the patch.

- _Captured during:_ `cutover-flip`'s review sweep, `5.h__working-memory-checkout` (Owner, 7:24 pm CT 2026-11-25);
  placed by `project-manager.ARC`.

### `[ ]` **Stop re-reading the whole load set after every compaction (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `82f78cd9`

- _Observation:_ The guidance audit mined 56 Claude Code transcripts of this repository's checkouts (10-20 to 12-08).
  They hold 542 compactions: a median of 5 a session and 133 in the longest. After each one, recovery re-reads the
  whole start-of-session set. The six files (`DEV-RULES.ARC`, `DEV-RULES.PROJECT`, the two briefs, `STRATEGY-INDEX`,
  working memory; 97,098 bytes at `3803f2b580`) were read 2,554 times and returned 43.3 MB, which is 53% of all text
  `Read` returned in those sessions: about 72 KB for each start or compaction, and 456 KB in the median session. With
  the skill listing (19.5 KB), re-injected skills (12.5 KB) and instruction files (9.7 KB), each start or compaction
  loads about 114 KB.
  - `session-recover.md` (13.2 KB) was itself read 508 times in 48 sessions, about ten times a session. 11.9 KB of it
    tells the session how to run `arc recover audit`, read its verdict, load the set and resume. One whole result of
    that command is 33.8 KB of JSON: 31.3 KB is a roster of all 15 registered checkouts, and the verdict, the files to
    read and the workflow to resume are 2.5 KB of data with no instruction. The result is too large for the harness to
    show whole, so a session that runs the command as written gets a 2 KB preview that ends before the verdict.
  - `session-handoff.md` is 35.2 KB, of which about 23 KB is steps a command could perform or print: the probe's
    fields, the path dispatch, the update steps, the sync, and the spoken confirmation. `arc handoff write` ran 70
    times in 15 sessions. The probe's result is 29.8 KB, 29.7 KB of it the same roster.

- _Approach:_ three moves, in order of saving.
  - Recovery restores what compaction lost, not the whole set: a short digest of the rules, or only the files the
    summary no longer covers. Every byte cut from the set saves about six in the median session.
  - `arc recover audit` prints its verdict, the files to read and the workflow to resume as text, so
    `session-recover.md` loads only when the verdict is a stop.
  - `arc handoff write` performs the path its probe selected and prints the confirmation.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file. Its entries
  for `loadset-composition` and `cli-output-contract` carry the load figures and the result sizes.

