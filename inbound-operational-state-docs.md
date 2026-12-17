# Inbound

## Inbound

### `[ ]` **Keep targeted inbox removal visible across entry separators**
- _Created:_ `2026-07-23`
- _Id:_ `1825910e`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-07-23); captured during `wu-rename`
  cross-WU coordination routing.
- _Concern:_ `entryHeadingLines()` treats `---` as leaving the managed section, so list/removal operations silently
  miss later valid-looking entries until another `## Errand` or `## Work Unit` heading. The failure forced a raw
  identity-global inbox edit during routing.
- _Fold-in:_ reconcile the interim reader/writer grammar when the remove half moves onto managed records. Either
  keep separators inside the current section or remove that formatting from the accepted/written surface; cover
  multiple separated entries, a post-separator match, and idempotent absence. Re-ground the implementation after
  `session-locus-model` integrates because its completed branch overlaps `inbox-writer.ts`.

### `[ ]` **Make the execute-bound inbox queue discoverable from a cold session**
- _Created:_ `2026-09-07`
- _Id:_ `0dd71d78`

- _Routed from:_ housekeep drain (2026-09-07), while preparing the first ordered execute-bound queue.
- _Concern:_ Errand completion can offer the next physical execute-bound entry, but cold session orientation does
  not make the queue or its next available item comparably visible.
- _Fold-in:_ carry ordered execute-bound entries as an operational-state projection with one discoverable next
  item, preserving the inbox as the interim source until managed entry records replace it.

### `[ ]` **Shared inbox staleness nudge supersedes the "nudge-free" assumption**
- _Created:_ `2026-07-03`
- _Id:_ `abe72262`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: operational-state-docs`), housekeep drain
  (2026-07-03); captured during `shared-inbox-model` grooming (2026-07-02).
- _Concern:_ this draft's inbound `_Awaiting:_` evaluation-model note describes the shared inbox as
  sweep-based and nudge-free. `shared-inbox-model` has since settled the opposite: the project inbox gets a
  session-init staleness probe plus once-per-calendar-day nudge (count + oldest age), with `_Awaiting:_`
  entries suppressing the age nudge.
- _Fold-in:_ amend the evaluation-model sentence at OSD's next planning iteration: shared inbox records are
  sweep-based **and age-nudged**, with `_Awaiting:_` as the nudge suppressor. Also carry forward the
  concurrency shape from `draft-storage-contract.md` / `draft-shared-inbox-model.md`: shared-mutable inbox records
  are entry-granular (slug-keyed add / remove / re-home), never whole-document state.

### `[ ]` **Reconcile the interim title-keyed parser to the slug-keyed grammar + codify field ordering**
- _Created:_ `2026-06-01`
- _Id:_ `3cfff1af`

- _Scoped:_ the writer half stays here — idempotent slug-keyed removal and the `--from-inbox` repoint; the schema half
  (the `_Slug:_` structured key and field ordering) moved to `storage-seam` under `storage-contract` C2, the
  record-aware seam (2026-09-30).
- _Routed from:_ work-routing-discipline housekeep drain (2026-06-01) — surfaced classifying the live inbox.
- _Concern:_ this draft (§ Scope) already states the inbox schemas adopt the "slug-keyed managed-entry grammar,"
  but the interim parser (`parseUserInboxSection`) work-routing-discipline shipped keys entries on the bold
  **title** (`H3_KEY`), not an explicit slug — while `run-errand` removes the "slug-matched" originating entry.
  The deprecated `ERRANDS.md` `Branch: chore/<slug>` field that previously served as the parse key did not
  survive the errand re-pivot, and an inbox entry may never become a `chore/<slug>` branch (and wouldn't under
  partial protection), so the key must be entry-intrinsic.
- _Reconcile (at the structured-record swap):_ codify an explicit `_Slug:_` field (= slugified title;
  protection-mode-agnostic) as the structured key. work-routing-discipline hand-applies `_Slug:_` on its
  execute-bound stayers now, ahead of codification.
- _Also codify:_ the entry field-ordering convention — parsed/managed fields (`_Slug:_` / `_Remind:_` /
  `_Created:_` / `_Hold:_` / `WU_Target:`) grouped and blank-line-separated from the prose descriptors, so the
  render engine emits a stable shape.
- _Honor (async-merge-lifecycle, 2026-06-13):_ the slug-keyed removal must be **idempotent** — a no-op when the
  matched line is already absent. The unattended-merge completion contract gives the slug-matched `USER-INBOX`
  removal one authoritative point (`run-errand` § Complete) plus idempotent backstops (the same-session finalize
  pass and session-init's in-flight-errand sweep), any of which may replay it, so the structured removal
  primitive must preserve no-op-when-absent rather than erroring or double-removing. Until `_Slug:_` lands the
  backstops match by entry title (the current parser key) and stay agent-driven.
- _Also (`--from-inbox` flag, 2026-06-24):_ `arc errand open --from-inbox <entry-title>` (landed by
  `lifecycle-closeout`) is another title-keyed inbox consumer — it adopts a capture by its bold title (the interim
  `H3_KEY`) and `arc errand close` drops it via the title-matched `removeInboxEntry`. When the `_Slug:_` field is
  codified, repoint this flag's value (the `cli.ts` placeholder + the `handlers/errand.ts` producer) and the
  close-side match onto the slug key alongside the parser.

### `[ ]` **Corpus-wide meta-schema conformance gate (validate the whole corpus, not changed-files-only)**
- _Created:_ `2026-06-06`
- _Id:_ `6a5a2184`

- _Routed from:_ `backlog-meta-schema-backfill` errand (2026-06-06); surfaced when two planned metas
  (`out-of-wu-entry`, `markdown-formatting`) reached `main` in the legacy flat-bullet schema with no `Class` —
  added on sibling branches in parallel with the `class-model-foundation` migration sweep, then merged clean (no
  conflict, separate files), so the sweep never re-touched them.
- _Concern:_ the planned downstream catches are each partial against this mode. The Concurrent Work Conventions
  behind-base detector is advisory and resume-gated — it fires only if the in-flight author resumes after the
  sibling branches land and acts on the reconcile prompt, so a sweep authored-and-merged in one sitting slips it.
  `cli-substrate-adoption`'s zod meta record validates round-trip on the records a command reads, not necessarily
  the entire on-disk corpus at a gate. Neither deterministically flags a malformed or incomplete meta that lands
  on `main` via a clean merge.
- _Decision point:_ specify a conformance check that validates **every** `meta-*.md` across `backlog/`, `active/`,
  and `completed/` against the zod schema, wired to a gate (pre-commit and/or CI) rather than changed-files-only —
  the timing-independent net that closes the concurrent-merge drift gap. Pairs with the round-trip harness
  (§ Scope) and the `parseMetaRecord` validation-expectations decision above.

### `[ ]` **Blocked/awaiting status for inbox captures (GTD "Waiting For")**
- _Created:_ `2026-06-06`
- _Id:_ `b943152b`

- _Routed from:_ `inbox-awaiting-status` errand (2026-06-06); surfaced deciding the home for a homeless atomic
  blocked on an external trigger ("remove the TS6 bridge before TypeScript 7" — TS7 not yet released).
- _Concern:_ the inbox family has no first-class status for a capture that is _correctly blocked on an external
  trigger_ (vs. merely deferred). `_Remind:_` is time-based — it nags an item that isn't late, only waiting;
  `_Hold:_` mutes surfacing but records no unblock condition and means "retained," not "blocked." The trigger
  primitive already exists elsewhere: WORKING-MEMORY's `_Remove when: <trigger>_` is exactly a trigger expression,
  never yet applied to the inbox to-do surface.
- _Design direction:_ an `_Awaiting: <trigger>_` managed field on a `§ Atomic` capture that records the unblock
  condition and suppresses time-nudge surfacing, re-evaluated as a **judgment pointer** at a housekeep pass or
  WU-init absorption ("trigger met → promote to ready / route to a stub : keep waiting"), never as an automated
  condition. Evaluation model is scope-dependent: the private `USER-INBOX` is nudge-based (a blocked item sits
  awkwardly there), while the shared inbox (`ATOMIC-INBOX` → `INBOX.PROJECT`) is sweep-based and nudge-free — the
  natural host for trigger-gated project concerns. Codify the field in the `§ Atomic` flag schema alongside
  `_Remind:_` / `_Hold:_`, reusing WORKING-MEMORY's trigger-expression convention for consistency.
- _Interim:_ `_Awaiting:_` is hand-applied on the re-homed TS7 capture in `ATOMIC-INBOX` now, ahead of
  codification (the same pattern recorded for `_Slug:_` above).

### `[ ]` **Take tombstones out of the rendered `USER-INBOX` / `WORKING-MEMORY` files (record field, not in-band)**
- _Created:_ `2026-06-09`
- _Id:_ `d59015f2`

- _Routed from:_ `USER-INBOX`, 2026-06-09.
- _Concern:_ deletion tombstones (`## Removed:` markers) render in-band in the human-facing `USER-INBOX` /
  `WORKING-MEMORY` files and only GC at merge time once past their TTL, so removed entries pile up in the files
  read raw (the inbox ran ~98% tombstones, 55 dead / 1 live). The clutter is a direct artifact of markdown being
  both the canonical store and the viewing surface.
- _Proposed:_ make tombstones non-projected fields of the notes-stored structured record (this WU's model); the
  `.md` becomes a rendered projection that emits live entries and omits tombstones, so they never reach the human
  file even when read raw. They still sync because the record syncs (git note today → local store → backend — the
  store these files already materialize from).
- _Design fork (do NOT do):_ do not carve a synced exception into `user/{identity}/.internal/`. The dot-prefix ⇒
  never-synced rule is intentional and double-enforced (`classifier.ts` + the serialize-walk dotfile prefilter,
  chosen deliberately "rather than carving out only `.internal/`"). The coupling to break is hidden ⇔
  never-synced (tombstones want hidden AND synced) — break it in the record/projection layer, never by bolting an
  exception onto the dotfile rule.
- _Interim (if a sidecar predates this WU):_ a visible synced sibling file (a flat non-dot path is already
  `cross-wu`, zero sync-layer change), or stay in-band with a short TTL (shipped via PR #72, 90 → 7 days). Applies
  to BOTH `USER-INBOX` and `WORKING-MEMORY`.

### `[ ]` **Lifecycle-complete cohort membership — graduated-vs-removed validator fix + cohort-doc archival loop**
- _Created:_ `2026-06-10`
- _Id:_ `bfeafe9d`

- _Scoped:_ only the condition (c) validator fix stays here — the hook is removed at the cutover, so it matters only if
  it runs ahead; the re-home of the shipped resolution moved to `storage-seam` under `storage-contract` C2, the
  record-aware seam (2026-09-30).
- _Routed from:_ `USER-INBOX § Backlog`, housekeep drain (2026-06-10); captured during `doc-cascade-sweep`
  Task 3.2 cohort-doc conformance audit.
- _Concern:_ the cohort-consistency validator (`decomposition-machinery`, shipped) derives membership from
  co-located `backlog/planned/` metas in the staged delta, but members **relocate out** of the cohort dir as they
  activate (→ flat `active/`) and ship (→ `completed/`). The membership universe shrinks as the cohort matures, so
  a cohort doc edited late flags every graduated member section as an orphan. Root conflation: **"graduated
  member" is indistinguishable from "removed WU"** to a backlog-scoped check (the dm spec line 260 literally says
  orphans catch "a renamed/removed WU" — graduation looks identical). Hit live 2026-06-10 auditing
  `cohort-agile-wu-lifecycle.md` for `doc-cascade-sweep`: all four members (`class-model-foundation` /
  `scalable-authoring-pipeline` / `decomposition-machinery` shipped, `doc-cascade-sweep` active) flagged as
  orphans — unfixable in that WU's scope. The authoritative membership is the position-independent `Cohort` field
  resolved across **all** lifecycle states, not dir co-location in a staged backlog snapshot; the two agree at
  planning time and silently diverge the moment a member activates.
- _Related:_ sibling of this WU's captured "CLI primitive: resolve a WU's lifecycle state by slug" and
  "Dependency-edge lifecycle semantics" items — same state-blindness family, same index machinery
  (`completed-index` + active `meta-reader` + backlog scan). Build the resolver once; don't double-build.
- _Approach:_ one primitive resolves all three:
    1. **Lifecycle-complete cohort-membership resolver** — the set of WUs whose `Cohort` field resolves to a
       cohort path, across `backlog/planned/` + `active/` + `completed/`. Shared infra under
       `operational-state-docs`.
    2. **Validator fix (condition c):** a member-section slug is an orphan only if it resolves to **no** lifecycle
       state (genuinely renamed/removed); a slug resolving to an active/completed WU with a matching `Cohort` field
       is a graduated member → not flagged. Distinguishes graduated from removed. Cost guard: keep the hermetic
       staged-delta path for the common case; resolve only the _graduated_ slugs (absent from the staged set) via
       the index — cohort membership is small.
    3. **Archival-trigger wiring:** "cohort doc archives to `completed/` when the last member ships"
       (dm spec C5, lines 277-279/336) needs the same resolver — when shipping a member, check whether any
       _other_ member (by `Cohort` field, any state) is not yet in `completed/`; if none, `git mv` the cohort doc
       to `completed/` in that archival. Closes the loop so the doc never strands. Wire into
       `integrate-work-unit.md` / archival.
- _Scope:_ codify the conceptual rule the gap exposed: **a cohort dir is its doc's home until cohort completion,
  independent of where its members are**; "no co-located backlog members" is the _fully-activated cohort_ (a valid
  mature state), not breakage. Do **not** relocate the doc on last-member-_activation_ — `active/` is flat by design
  (no cohort home), and relocating there would fight the flat-`active/` invariant. Relocation happens once, at
  last-member-_ship_ (already dm's design).
- _Reframe (2026-07-02 grooming — partially shipped):_ `lifecycle-transition-core` Task 6.1/6.2 delivered the
  lifecycle-complete membership resolution, archival-trigger wiring, and archive + cohort-doc sweep (approach
  items 1 and 3). Still genuinely this WU's: the **validator fix (condition c)** and the corpus-wide conformance
  gate's cohort-doc-presence extension; the shipped membership resolution re-homes onto records at the substrate
  migration.

### `[ ]` **Pair OSD's `arc inbox add` managed-write with the shipped inbox-remove half (I/O symmetry + kills append drift)**
- _Created:_ `2026-06-19`
- _Id:_ `eb5edc3b`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: operational-state-docs`), housekeep drain (2026-06-19);
  captured during `lifecycle-mechanics-tail` Task 6.1 — building the inbox-removal writer.
- _Concern:_ `lifecycle-mechanics-tail` § 7 shipped `removeInboxEntry` (`user-sync/inbox-writer.ts`) — the inbox
  **drain/remove** half — as interim markdown, because errand completion had a concrete judgment-free hand-run tail
  to migrate. Its symmetric **add** half is deliberately not there: capture is judgment-laden (classify → section,
  author title, compose descriptors, resolve `WU_Target`) and lives in the `arc-inbox` skill. But OSD already
  scopes the deterministic managed-write CLI (`arc inbox add`) over both inboxes, so the add half is OSD's.
- _Scope:_ when OSD builds the managed-write, design it as a paired I/O surface with the remove half — re-home
  `removeInboxEntry` onto records alongside `arc inbox add` (zero-reshape lift), not as two unrelated migrations.
  **Anti-drift dividend:** a deterministic append (placement + canonical section spacing) eliminates the free-hand
  spacing drift the skill's hand-append produces today — e.g. stray mid-`## Backlog` `---` separators that hid an
  entry from the section parser (`routableCount` under-counted until hand-fixed 2026-06-18). The judgment (what to
  write) stays in the skill; only placement/spacing becomes mechanical.

### `[ ]` **Cohort-doc presence is enforced on-touch only — grouping dirs missing their `cohort-*.md` slip through**
- _Created:_ `2026-06-24`
- _Id:_ `77c5a652`

- _Routed from:_ `single-owner-wu-model` housekeep drain (2026-06-24); surfaced live adding a member to
  `architecture-remediation`, a five-member grouping dir that had **no** `cohort-architecture-remediation.md`.
- _Concern:_ the cohort-consistency check (condition (b), `validate-cohort-consistency.ts`) validates a grouping
  dir's cohort-doc presence only when the **staged delta touches** that dir. So a grouping dir created or left
  without its constitutive `cohort-*.md` is never flagged until some commit happens to touch it —
  `architecture-remediation` carried five members in that invalid state indefinitely, caught only because a sixth
  member's add touched the dir. There is no proactive / standing guard asserting that **every** grouping dir
  (across the lifecycle-complete membership universe) carries its cohort doc.
- _Tension to reconcile:_ the cohort-doc **convention** (`cohort-agile-parallelism.md` § "Why this doc exists")
  treats the doc as **optional** — its presence is the _signal_ that a cohort coordinates, and a browsing-bucket
  grouping needs none. The **hook** mandates one per grouping dir regardless. `architecture-remediation` is exactly
  the browsing-bucket case the convention says needs no doc, yet the hook forced one. Settle which rule wins:
  mandatory-per-grouping-dir, or doc-iff-coordinating (then the hook must allow doc-less browsing buckets).
- _Approach:_ extend the corpus-wide conformance gate (the enforcement-vehicle entry above) to assert cohort-doc
  **presence** across all grouping dirs, not just touched ones, reusing the lifecycle-complete cohort-membership
  resolver; pair with a one-time backfill sweep. Settle the convention/hook tension first — the gate's rule depends
  on it.
- _Note:_ the `architecture-remediation` instance was backfilled at this drain (its `cohort-*.md` authored as a
  minimal browsing-bucket record); this entry is the durable guard so the class of gap can't recur silently.

### `[ ]` **Give `WORKING-MEMORY` a mutation verb, and make its proposal gate mechanical**
- _Created:_ `2026-07-28`
- _Id:_ `e2e90196`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD`), housekeep drain (2026-07-28); captured during
  `judgment-authority-model` planning.
- _Concern:_ `arc user` has `inbox-remove` for `USER-INBOX`, but nothing mutates `WORKING-MEMORY` — every entry is
  hand-written prose whose shape rules live in an on-demand strategy. Verb-gap per DEV-RULES.PROJECT § Verbs over
  mechanics. A verb could enforce `_Remove when:_` mechanically and carry the propose-don't-self-add gate as a real
  interlock.
- _Fold-in:_ `user-surface-records` / managed-write surface — the WORKING-MEMORY side of the same CLI mutator family
  as `arc inbox add` paired with remove. Settle verb surface (add / remove / list), composition with
  `arc user save` / `load`, and gate shape (interlock vs emitted proposal).

### `[ ]` **Make execute-bound Errand offers respect typed work-unit dependencies**
- _Created:_ `2026-09-28`
- _Id:_ `cf5ccc63`

- _Routed from:_ `USER-INBOX § Work Unit`, drained at the `state-storage` re-cut (2026-09-28).

- _Observation:_ `nextOffer` selects the first execute-bound `USER-INBOX` entry from file order without consulting
  dependency state. It therefore offered the paused `batch-compaction-seed-candidate-reads` Errand even though its
  required `review-signal-convergence` work unit remains active and unshipped, causing a pointless open/leave cycle.

- _Approach:_ model typed work-unit dependency edges in the managed user-surface record and reuse the canonical,
  storage-agnostic WU lifecycle query when projecting the next eligible execute-bound offer. Preserve file order
  among eligible entries, treat missing targets as unsatisfied, and cover the blocked-first/eligible-later case plus
  automatic eligibility after the dependency ships.

- _Boundary:_ automated edges initially target work units only. Closed Errands currently leave no durable completion
  record, so Errand-to-Errand edges cannot distinguish completed from nonexistent safely. Ecosystem and other
  external predicates remain `_Awaiting:_` judgment pointers with `_Hold: true`, not machine-guessed dependencies.

- _Forward compatibility:_ do not extend the interim Markdown parser as a second authority. Add the field to the
  slug-keyed `USER-INBOX` record grammar owned by `user-surface-records`; keep queue selection behind the record/query
  boundary so the current in-repo lifecycle index can later move to the materialized git backing store unchanged.

- _Captured during:_ the execute-bound Errand sequence after `keep-approved-errand-merges-waiting`, 2026-09-22.

### `[ ]` **Take operational-state-docs' re-scope from storage-contract**
- _Created:_ `2026-09-30`
- _Id:_ `d94e1f3f`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: operational-state-docs`), housekeep drain (2026-09-30); captured
  during `storage-contract` draft close, 2026-09-30.
- _Observation:_ `storage-contract` decided the record-aware seam (C2): each `storage-seam` member builds the parser
  for the families it reroutes, so this work unit stops being the records engine. Its conformance gate stays an
  independent slice that can run ahead; its user-surface verbs and fields — `arc inbox add`, a `WORKING-MEMORY`
  mutation verb, tombstones, `_Awaiting:_` — stay here, re-scoped and deferred (C14). The draft's § Re-scope still
  names it the records engine, and its buffer still wires a `git mv` and audits notes.
- _Approach:_ Rewrite § Re-scope to the decided shape at next grooming. The inbound buffer's redistribution is a
  separate capture.

### `[ ]` **Refuse malformed reserved inbox fields at write time, and keep one from failing another entry's settlement**
- _Shapes:_ `` the entry "Pair OSD's `arc inbox add` managed-write with the shipped inbox-remove half": the ``
- _Created:_ `2026-10-28`
- _Id:_ `7f4944fb`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

  managed-write verb and its pairing with the inbox-remove half.

- _Observation:_ A session wrote `- _Disposition:_ Keep held until cutover. …` as prose on the live entry "Expose the
  supported recovery after Candidate response staging fails". On a live entry that key is the parsed execution mark
  and must read exactly `` `execute-bound` ``, yet nothing refused the write. The next `arc errand close` (Errand
  `inventory-scan-setup-timeout`, PR #1157) removed its checkout and refs, then refused `identity-conflict` on that
  unrelated entry. Renaming the key to `_Hold rationale:_` let the retry finish, after a foreign-generation
  confirmation because the checkout was already gone.

- _Approach:_ Have `arc inbox add`, and any verb that writes descriptor fields, refuse a reserved key whose value
  breaks its grammar, naming the allowed value and a prose key to use instead. The close's next-offer read fails
  closed by design, since an unreadable capture cannot be shown not to be the completed one, so keep that and check
  the queue before the close's first side effect instead. The storage cutover's Errand queue may retire the settlement
  half; check that before building it.

- _Captured during:_ Errand `inventory-scan-setup-timeout` close, 2026-10-28.

### `[ ]` **Read and write managed entry fields from the entry's structure, not from line shapes**
- _Created:_ `2026-12-17`
- _Id:_ `0e1d0746`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ Errand `entry-field-bullets` reads a managed field only from a column-0 line holding the field and
  its backticked value, or with the value alone on the next indented line. Three review looks in a row found more
  line shapes under one cause, which lines count as fields: each narrowing drops a shape main read, and each
  allowance lets prose back in. Still open and unchanged from before the Errand: a whole column-0 line inside a
  paragraph or a wrapped memory title that holds an Id and its value sets the entry's Id; rewriting keeps a wrapped
  field's two-line form beside the rewritten one, so a cleared wrapped Hold stays set; first stamping can put the
  new Id line between a field and a value indented by one tab. Narrowed by the Errand, with no stored list holding
  them: a descriptor group indented by one space, a value flush left on the line after its field, and a bullet
  directly after a comment's closing delimiter, which the reminder reader still sees and the store does not.

- _Approach:_ one shared notion of where an entry's descriptor fields sit, by grammar: a heading entry's top-level
  descriptor list and a memory's field-header lines after its title, with fenced code, comments, titles and
  paragraphs opaque. The reader, the writer's field-line removal, stamp placement and the taken-in text matcher all
  use it, so a field is read, removed and placed as one span. The read sites take only the entry text today, so the
  grammar has to reach them. Fenced examples (`6a4bf94d`) are one case of this; `fac194f7` works in the same files.

- _Files:_ `lib/store/concurrency/entries.ts`, `lib/store/kinds/entry-fields.ts`, `lib/store/concurrency/stamp.ts`,
  `lib/store/projection/taken-in.ts`, `lib/store/kinds/personal-inbox.ts`, `lib/session-init/managed-field.ts`.

- _Captured during:_ Errand `entry-field-bullets`, deferred at its second fix check.

### `[ ]` **Treat fenced examples in entry lists as opaque, as comments are**
- _Created:_ `2026-12-17`
- _Id:_ `6a4bf94d`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ a field-shaped line inside a fenced code block in an inbox, inbound or memory entry, such as a
  Hold bullet set to true in a Markdown example, is read as the entry's live field, and the field writer removes it
  from the fence when it rewrites the entry. Reproduced on main at `611b8d61fa` with a scratch
  `parseEntryList` call (it read Hold as true). `maskComments` hides HTML comments only, and the same masking decides
  where the splitter finds sections and entries, so a fenced heading example can also start one.

- _Approach:_ give fenced code the opaque treatment comments get, in one place, across field reading, the writer's
  removal of field lines and the splitter's section and heading recognition, keeping a fence's bytes intact on
  rewrite.

- _Files:_ `lib/store/concurrency/entries.ts` (`maskComments` and the splitter), `lib/store/kinds/entry-fields.ts`.

- _Captured during:_ Errand `entry-field-bullets`, deferred at its first review pass.

### `[ ]` **Decide whether a fence or comment may run across entries, and guard every join if it may**
- _Created:_ `2026-12-17`
- _Id:_ `62c6b7ce`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ a closed fenced example now hides fields only inside the entry that holds it, and a list's sections
  and entries split on comments alone, as on main. So these still behave as on main: a fenced `###` heading,
  `## ` heading, `---` rule or memory header starts an entry or section; a legacy capture's digest stops at a fenced
  section heading; and an append to a section whose last entry's fence holds a section heading lands inside that fence.
  A comment left open in one entry still hides the next wherever entry bytes are joined without a check: survivor
  carry's in-place replacement, the conflict-free entry merge (`mergeEntryText`) and the linked-worktree inbox merge
  (`mergeCrossWuFile`); only a fresh append refuses it. A comment opener inside a fenced example still opens a comment
  for the list's structure.
- _Approach:_ settle where fences are structure first. Either read fences across the whole list and make every join
  (replacement, both merges, appends) refuse a result that reads any entry differently, or keep fences per entry and
  give the joins the comment check appends already make. The fence scan grows with the square of unmatched fence
  openers (37, 129 and 509 ms for 1,600, 3,200 and 6,400 openers), now bounded by one entry's size; a list-wide reading
  would need a linear scan.
- _Captured during:_ the `entry-field-grammar` Errand's third review (findings `grammar-local-3-F3`, `-F4`, `-F14`
  and `-F16`, and the fenced-heading part of capture `6a4bf94d`), deferred by the Owner on 2026-12-17.

### `[ ]` **Read fields through the entry grammar in the readers that keep their own line rules**
- _Created:_ `2026-12-17`
- _Id:_ `52bfc9fc`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ the store reads an entry's fields through one grammar, but four readers keep their own line rules.
  The legacy digest normalization (`inbox-writer.ts`) drops a whole live Hold or Created line, with any comment beside
  it or paragraph it runs into, so an edit there leaves the comparison. Stamping puts an identity directly after a
  removal trigger whose condition sits on the next line, which the legacy trigger reader accepts, so the condition
  reads as the identity's line. The execute-bound check accepts a disposition whose item runs on into prose. A target
  whose value and commitment hint sit together on the next line reads as no target. And a backticked value whose item
  runs on into an unindented line reads as the value, as on main, so capture `ebe8e156`'s second shape reads as a
  target again.
- _Approach:_ read each through `entryFieldSpans` and `fieldSpanValue`: normalize the digest on field spans, place a
  stamped identity after the trigger's whole span, check the disposition's field span, and decode a wrapped target's
  hint. Decide on its own whether a backticked value whose item goes on into prose reads as prose.
- _Captured during:_ the `entry-field-grammar` Errand's third review (findings `grammar-local-3-F1`, `-F8`, `-F9`
  and `-F12`, and the rule withdrawn from `grammar-local-2-F11`), deferred by the Owner on 2026-12-17.

### `[ ]` **Make the unit-rename planner rewrite the target fields the store reads**
- _Created:_ `2026-12-17`
- _Id:_ `ebe8e156`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ when a unit is renamed, reference reconciliation rewrites a capture's `WU_Target` by matching
  column-0 lines one at a time (`user-reference-reconcile.ts`, `rewriteTargetLine` and its two callers). The store now
  reads targets through the entry grammar, so the planner misses a target whose value sits alone on the next line,
  rewrites a backticked target whose item goes on into prose (which the store reads as no target), and in its
  tracked-file branch rewrites a target line inside a fenced example. No stored capture holds these shapes today.
- _Approach:_ rewrite each entry's `WU_Target` fields found through `entryFieldSpans` and `fieldSpanValue`, in both
  branches, keeping each branch's spelling rules.
- _Captured during:_ the `entry-field-grammar` Errand's fix check (finding `grammar-local-2-F10`, deferred by the
  Owner on 2026-12-16).

### `[ ]` **Refuse only the capture gates a malformed capture may name, once descriptor fields share one grammar**
- _Created:_ `2026-12-17`
- _Id:_ `9f660080`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ while any entry in a personal inbox is malformed, `arc inbox personal --target <slug>` refuses for
  every unit, naming each malformed entry, so one bad capture holds every unit's verification and activation gate
  until it is corrected. Errand `malformed-entry-isolation` tried refusing only the units a malformed capture might
  name. Three review looks in a row found a capture that slipped past that judgment, each through a disagreement
  between the field readers (a target line with no bullet, a slug in underscore emphasis), so it kept this rule.

- _Approach:_ once capture `0e1d0746` gives the reader, the writer and the taken-in matcher one descriptor grammar,
  judge a malformed capture's target with it: refuse a unit's gate when the capture names that unit or names no
  readable target, and clear it otherwise.

- _Files:_ `lib/inbox/listing.ts`, `lib/user-sync/inbox-target.ts`, `lib/store/kinds/entry-fields.ts`.

- _Captured during:_ Errand `malformed-entry-isolation`, at its second review pass.

### `[ ]` **Make one reading decide both where an entry ends and which of its lines are fields**
- _Shapes:_ `§ Re-scope, file-as-record: fields parsed from the file and validated when written back`
- _Created:_ `2026-12-17`
- _Id:_ `3c54a97b`

- _Observation:_ main's line splitter decides where sections and entries end, the Markdown parser decides which lines
  are fields, and the two disagree. The `entry-field-grammar` Errand rebuilt field reading on the Owner's ruling of
  2026-12-17: read only the descriptor list ARC writes directly under the heading, plus wrapped Shapes and Disposition
  values; any other field-like line makes the entry malformed and every write to it refuses; entry bodies are never read
  for fields. It parsed that list with the mdast parser the store already uses for fences and headings. Its fifth review
  drew 11 findings, each verified against main with a probe. Three causes drew findings in the third, fourth and fifth
  reviews, each where the line rules and the parsed tree disagree: readers that keep their own line rules, where
  comments end, and where the writer and stamping put lines. The Errand stopped there. Its branch
  `fix/entry-field-grammar-fe61a5e2` stays on GitHub at `addaba6486`, and disposition set
  `sha256:53eb92e4edd901f8ee6025d6dc46c35697d44be23e6a74eeb83116ac84d9dcca` defers all 11 here.

- _On main today (four):_ F3 (`grammar-local-5-F3`, major): the title-based locator behind the execute-bound listing and
  inbox removal ignores the store's malformed verdict, so it lists and removes a capture the store calls malformed. F5
  (`grammar-local-5-F9`, major), its reader half: the session reader and the capture gate accept a Hold of `false`, and
  stamping adds a second Id beside an invalid one. F10 (`grammar-local-5-F10`, minor): a working-memory body's Id check
  is narrower than a heading entry's, so a numbered or bold Id line passes and the memory takes a new Id. F11
  (`grammar-local-5-F8`, minor): empty Shapes and Disposition labels parse and take writes.

- _On the branch only (seven):_ F1 (`grammar-local-5-F1`, critical): a comment opened on the heading line hides its
  lines from the splitter but not from the parser, so fields inside it read as live and the capture gate holds a
  commented-out target. F2 (`grammar-local-5-F2`, critical): clearing a wrapped Shapes removes its whole list item, with
  a fenced example nested under it. F4 (`grammar-local-5-F7`, major): an entry left unstamped because it is malformed
  reaches the entry merge, which throws instead of giving the recoverable diagnostic. F6 (`grammar-local-5-F5`, major):
  stamping a `*` or `+` list adds a hyphen item that starts a second list, so the entry reads malformed; under a heading
  spaced with a non-breaking space, which the splitter takes as a heading and the parser does not, it writes the Id
  above the heading. F7 (`grammar-local-5-F6`, major): stamping's added blank line stops projection restoring the Ids of
  entries with repeated titles. F8 (`grammar-local-5-F4`, major): a move and then a removal leave an inline comment in
  the destination, which breaks the ruling's invariant that a move and then a removal leave nothing behind. F9
  (`grammar-local-5-F11`, minor): a new field goes before an existing Id even when another managed field follows it,
  where main puts it after the last managed field. F5's writer half is also the branch's own: the field writer writes
  beside an invalid Id that main refuses.

- _Approach:_ settle one reading of the whole list before rebuilding the field rules. Either the parser decides where
  sections and entries end as well as which lines are fields, or the line rules decide both; every reader (session
  start, the capture gate, the title locator, the rename planner, the legacy digest and the taken-in matcher) then asks
  that one reading. Add a round-trip property over every write and stamp, seeded with these findings' shapes, and make
  the merge refuse a malformed entry recoverably instead of throwing. Under the ruling seven stored entries read as
  malformed: three inbound captures in this project, repaired in the store on 2026-12-17, and four prose `_Hold:_` lines
  in CineXplorer's personal inbox, which need repair before the stricter reading ships. Entry `7f4944fb` in this list
  shows the routing writer parting a wrapped Shapes value from its continuation line.

- _Sequencing:_ taken up with operational-state-docs after the end-of-February 2027 deadline, together with `0e1d0746`,
  `6a4bf94d`, `62c6b7ce`, `52bfc9fc`, `ebe8e156` and `9f660080`, routed here on 2026-12-17.

- _Captured during:_ the `entry-field-grammar` Errand's fifth review (operation
  `local-f821fd1cc81df5fdd3bc9cc5ef439b45dee5535c1b7342c5b841b64bcdfc91b5`), stopped by the Owner on 2026-12-17.

