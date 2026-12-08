# Notes: git-read-reuse

The planning and review history of this work unit, from the draft's review loops through task generation, and the
decisions made during execution.

## Contents

- **Planning:** [Draft review, loop 1](#draft-review-loop-1) · [Draft review, loop 2](#draft-review-loop-2) ·
  [Spec and counter](#spec-and-counter) · [Spec review](#spec-review) ·
  [Context carried from the draft](#context-carried-from-the-draft)
- **Task generation:** [Task generation](#task-generation) ·
  [Task-list review and scope cut](#task-list-review-and-scope-cut)
- **Execution:** [Execution decisions](#execution-decisions)

## Draft review, loop 1

- **Pass 1 of 2** (2026-12-07; `Class` `Heavy`): independent, headless Codex through the host's review route on a
  disposable clone at `main` `00c64171`, with the draft and its untracked upstream records copied in. Rubric:
  `assess-draft-readiness`, `assess-design-proportionality`, `design-audit`, and `source-grounding`.
    - 4 critical, 11 major, 1 minor; all 16 verified against source, none refuted. Recorded with
      `arc review adversarial record` (`draft-readiness`, pass 1).
    - Shared causes: levers sized from trace buckets without checking the code at each call site; no stated rule for
      when an answer may be reused within a command; measures without a fixed observation.
    - Approved (Owner, 11:35 am CT): all 16 as fixes, seven new design and nine local corrections, folded through
      reshaping. Fix check declined: the return to shaping supersedes these folds.
    - Stop reason: `re-entered`. The return to shaping covers phases 1, 3, 4, and 5 and the freshness rule. Scope
      change accepted: drop blob staging, put capture reuse under phase 1's rule, build no command-wide store scope,
      and close `store-cross-call-sharing` with its measurement; run by `project-manager.ARC` before reshaping
      commits to it.
    - Kept files: the reviewed draft as `d155c9a3….md` under the identity's `reviewed-versions/git-read-reuse/`; the
      prompt `e164c2df….md` and report `23fcd315….md` under the work unit's scratch `adversarial-review/`.
- **Reshaping (2026-12-07):** the draft was rewritten as one document. It now has a reuse rule, five phases (fixtures
  moved from phase 6 to phase 5), and a "Not built" section with the measurements behind each decline.
    - The author's source-grounding sweep found all 88 named symbols and files.
    - The loop-exit proportionality check returned `revise` on tree and blob write sessions, which were dropped, and
      added a fresh listing under a held review lock.
    - `project-manager.ARC` proposed the ref-update session (phase 4) and added its two conditions.
    - Owner decisions at 11:46 am CT: phase 4, the re-proposed targets, and where leftover store-suite timeouts go.

## Draft review, loop 2

2026-12-07. Two passes and their fix checks over the reshaped draft. Two causes drew findings in look after look:
repairs naming shipped paths without behavior-grade grounding, and proxy figures used as decision basis. The cut-backs
made the batched reads a contract on each item's single-call result, moved the ref-update session to
`store-cross-call-sharing`, and fixed the counter's counting rules; the loop ended in an Owner-accepted stop with both
causes carried to create-spec as residual risk.

- **Pass 1 of 2** (2026-12-07): independent, headless Codex as in loop 1, with loop 1's finding titles as context
  only. The reviewed versions are kept as `81e9d2ce….md` (draft) and `ca1b67bd….md` (notes).
    - 3 critical, 12 major, 1 minor; all 16 verified, none refuted. Eleven originate in reshaping's folds, four in the
      original draft's text, and the rest in phase 4's new text. Recorded with `arc review adversarial record`; the
      verb numbered it record 2 of the `draft-readiness` activity.
    - The same three causes as loop 1 drew findings again, a second look each. Repairs replaced shipped paths without
      behavior-grade grounding; proxy figures served as decision basis; and design detail was written for pieces with
      no confirmed site or consumer. A third look on any one stops for the Owner as a design question.
    - Approved (Owner, 12:11 pm CT): 16 fixes, all local corrections or removals, with `project-manager.ARC`'s two
      additions. The settled draft is kept as `584c8c7a….md`. `store-cross-call-sharing`'s decision point is
      recorded in its draft.
    - Fix check, round 1 (independent, headless, 2026-12-07): 1 critical, 5 major; all six verified, none refuted.
      Report kept as `1004622b….md` under the work unit's scratch `adversarial-review/`; its two probes are kept with
      the run evidence.
        - The batched read named a snapshot path (`captureRefPointViewState`) that loads a whole tree, where the
          live read (`readBoundRecord`) reads only the record's own objects; and the slug batch dropped per-slug
          refusals such as an unreadable holder's.
        - The session-init fixture lets the same terminal history be walked twice: once by the current-work-unit
          probe (`storeLineageEnumeration`) and once by the personal probe (`resolveTerminalAliases`), 15 each in
          this repository.
        - The per-command figures for the `delivery-position` case and `candidate-lineage.test.ts` group the whole
          file as one command: none of their rows carry a test-statement frame.
        - Phase 4's deadline text fits two admission boundaries, and a retained `update-ref` process keeps the hook
          configuration it started with (probe on Git 2.55, files and reftable).
    - Trend: two causes have now drawn findings in three consecutive looks: repairs naming or replacing shipped paths
      without behavior-grade grounding, and proxy figures used as decision basis. That is sustained
      non-convergence; the next move goes to the Owner as a cut-back or a design question.
    - Cut back (Owner, 12:33 pm CT, with `project-manager.ARC`'s view, which moved the session to the cross-call unit
      at P2 rather than a new stub). Phase 1's batched reads are a contract on each item's single-call result. The
      ref-update session moved to `store-cross-call-sharing` as inbound `56c3c8fa`, with a line in its draft's
      decision point. The mutable-read decisions joined phase 2, and fixtures became phase 3. The two whole-file
      traces carry no per-command claim. Targets were re-based below measured upper bounds, and the history-walk
      growth is stated and counted. The settled draft is kept as `2f8ae3dc….md`.
    - Fix check, round 2 (independent, headless): 5 major; all verified, none refuted (report `806b2bfb….md`).
      Approved (Owner, about 1 pm CT): batched results come back in item order, with a thrown item error at its
      position; the wrong description of today's single read was removed; the trigger counts invocations, never test
      statements; statement-grouped figures are labelled upper bounds; and the personal alias lookups' growth is stated
      and counted separately (the Owner's choice over batching them).
- **Pass 2 of 2** (2026-12-07): independent, headless Codex on `review`'s route, with this loop's 27 earlier finding
  titles and their approved changes as context. The reviewed versions are kept as `7c511e36….md` (draft) and
  `099d0c3f….md` (notes).
    - 11 major, 2 minor; all 13 verified, none refuted (report `df37ead6….md`). Its withstood items
      confirm the writer handoff, the one-listing promise, and the per-case measure.
    - Trend: the two recurring causes drew findings a fifth time. Six findings are on measurement figures and
      counters, and four on claims about shipped behavior. The new ones are a review-port binding key, the
      `markdown-fix` scope, and an ADR disposition.
    - Approved (Owner, about 1:25 pm CT): all 13 fixes, including `markdown-fix`'s per-path directory resolution as
      a phase 2 reader fix (`project-manager.ARC` agreed). At the loop's limit, the Owner accepted a stop after one
      fix check of these folds, with no pass 3, on `project-manager.ARC`'s three conditions. Every shipped-behavior
      claim cites a test, probe, or trace or is listed as an assumption for create-spec. The fix check confirms one
      counter definition throughout. The stop carries both recurring causes to create-spec's review as residual risk.
      Recorded with `arc review adversarial record` (record 3, stop reason `owner-accepted`). The settled draft is
      kept as `dcbc851b….md`.
    - Fix check of those folds (independent, headless): 8 major; all verified, none refuted (report `5d6a7cef….md`).
      It could not confirm condition (b): the counter's product-start rule was ambiguous, and two passages were
      mislabelled. Approved (Owner, about 2 pm CT, with `project-manager.ARC`'s view):
        - A batched read never reports success unless every item read cleanly. Which failure surfaces first moves to
          create-spec, which partly reverses the 1 pm and 1:25 rules.
        - The counter counts every start in the file.
        - The session-start pass mark is the two loops' starts not growing with item count.
        - `markdown-fix`'s target rises to 80%.
        - The lookup cache is unchanged by this unit.
    - Condition (b) is closed by a check scoped to (b) alone, over the corrected draft (kept as `2558250a….md`) and a
      percentage inventory. If it finds only mislabelled figures, they are corrected and carried as residual risk,
      with no further check.
    - That check (report `bd1328dc….md`) found 3 major counter ambiguities, 1 major and 1 minor mislabelled figure,
      and 1 minor inventory gap; all verified. Approved (Owner, about 2:15 pm CT, with `project-manager.ARC`'s view).
      The invocation that owns a test callback's work is the call outermost in `src/`. The trigger counts every repeat
      left after the reader fixes, which revises the 10:50 am trigger toward firing, and lists the most-repeated
      reads. `delivery-position` leaves the trigger, and `markdown-fix`'s baseline is 1,163 with setup. The fixture
      shares are plain shares.
    - The loop ends there with no further check. create-spec builds the counter and re-measures every target before
      its task list, restating any whose basis moves. The final percentage inventory is kept with the run evidence.
- **Loop exit (2026-12-07):** the author's reread found five coherence fixes. "Who pays" now names the Markdown
  fixer as the repository script it is. The ranking is labelled statement-grouped, and a batch lists at most once.
  One superseded history line is marked, and underfilled lines are rewrapped. The readiness check returned ready on
  all four criteria. The ADR dispositions gained the counter and targets (`none`, tactical) and the ref-update
  session's move (`none`, temporary). The loop-exit proportionality check found each remaining mechanism traced to a
  measured cost. `arc check increment` selected no checks: the planning records live in the store.
- **Interlock (2026-12-07):** approved (Owner, about 2:22 pm CT). The post-settle reread found one wording fix in "Who
  pays". `Class` `Heavy` persisted, Design pointed at the draft, and the unit advanced to create-spec.

## Spec and counter

2026-12-07, at create-spec.

- **Counter.** Built as the draft required, before the task list. A spawn hook records each Node process's Git
  starts with their stack, and a transform of the test modules opens one invocation scope at each call from test code
  into non-test code. Totals take the larger of the hook's count and Git's trace2 count for each argument vector,
  since fixture shell scripts start Git processes no Node hook sees. The scripts and every run are kept with the run
  evidence under `counter/`.
- **Re-measured baselines** at `00c64171`: `pre-publication-delta` 12,193 starts, 508 per case (draft 507);
  `review-status-base-movement` 31,361; `markdown-fix`'s large-corpus cases 1,183 (draft 1,163);
  `store-ref-follow-copy-handoff` 730 per case (draft 730); `store-ref-copy-journal-exits` 611 per case (draft 609);
  `arc status --session-init` in this checkout 2,564, of which the two batched loops make 1,584.
- **Bases.** The per-command, `markdown-fix`, follow and copy targets still sit under their re-measured bases
  (spec § Success Criteria). The copy suite's is tight: 9 of its 21 cases use the fixture. `pre-publication-delta`'s
  per-case 50% does not: its fixtures are 49.2% of starts across about eight variants in 24 cases, so building each
  once removes about two-thirds of that.
- **Restated, changing text the Owner approved** (Owner, 4:11 pm CT, with `project-manager.ARC`'s view):
    - `pre-publication-delta`'s per-case target moves from 50% to 35%, pass/fail. Built once per variant, the fixtures'
      share shrinks by about two-thirds, so the expected drop is about 43%. `project-manager.ARC` asked for a
      restatement now, with margin under the basis or as a reported measure.
    - The trigger counts only servable repeats, a closed list. Under the draft's definition, baseline repeats are 45.6%
      and 54.1%, and reads the design keeps fresh or declines (17.2% and 19.9%) exceed 10% before any fix, so the
      trigger would fire whatever the reader fixes did. The non-servable share is reported beside it.
- **Author checks** (author-run, 2026-12-07). The proportionality check returned `revise` on one mechanism, and
  spec-review found two minor grounding and coherence gaps. All three fixes were approved (Owner, 4:11 pm CT, with
  `project-manager.ARC`'s view):
    - The local check for a bare full-ID `rev-parse --verify`, approved in the draft at 11:35 am CT, is dropped. Those
      reads are 0.7% and 1.3% of starts, half of them repeats the reader fixes remove; the object-format read the
      check needs per invocation leaves a net 0.2–0.3%.
    - § 3.1 item 3 names the reader the counter ranks: `readGitCandidateTargetBase`'s `resolveSoleMergeBase`.
    - § 1's holder rule covers the answers this design adds, and names the shipped holders that stay.
    - Mechanical: nested-list indentation and five over-long lines, so the lint passes.
- **Left to create-spec by the draft:** which failure surfaces first in a batched read. A failure wins over an earlier
  item's refusal; no caller distinguishes the two.
- **Assumptions verified at source, with corrections carried into the spec:** `revalidateLifecycleRecords` has twelve
  call sites, not ten; a UID read (`readUidRefRecord`) takes no tip listing; every forwarding `Store` wrapper must carry
  the new operations; and each `createReviewCompositionContext` call builds its own binding. A bare
  `rev-parse --verify` of a full ID was probed on SHA-1 and SHA-256 repositories: Git checks form and format, not
  existence.

## Spec review

2026-12-07. Two passes and five fix checks over the spec. What lasted: the batched reads are optional members with a
per-item fallback; an object read made while a review lock is held and every movement check read fresh; the counter
counts from Git's trace and fails closed (`count-v7.mjs`); § 3.1's merge-tree, subject-sharing and movement-check items
were cut and declined under Alternatives. The loop stopped at its cap, Owner-accepted, with the counter's definitions
carried as residual risk.

- **Pass 1 of 2:** independent, headless Codex on `review`'s route, on a disposable clone at `00c64171` with the spec
  and draft copied in. The reviewed versions are kept as `e5452cf0….md` (spec), `044bd8bb….md` (draft) and
  `ac0ee7c1….md` (notes); the prompt as `e5c2f531….md` and the report as `87ddb78d….md`.
    - 16 major, 2 minor; all 18 verified at source, none refuted. Two re-raised the Owner's 4:11 pm decisions (the
      bare-ID check and the trigger's numerator).
    - Trend: the draft loops' two recurring causes drew findings again, claims about shipped behavior and the
      counter's measurement definitions, well past three looks. The ask recommended cut-backs rather than repairs.
    - Before the ask, `project-manager.ARC` asked for counts of the three suites phase 3 would drop.
      `pre-publication-correction-proof`: fixtures 32.5% across about 14 variants in 26 cases, servable repeats
      39.9%. `review-fan-out-lifecycle`: 8.7% over the first 13 of 38 cases; its full count needs more than 1 GB and
      was held while a game ran. `session-init.e2e` was not counted; it already builds its templates in `beforeAll`.
    - Approved (Owner, about 4:45 pm CT, with `project-manager.ARC`'s view): all 18 dispositions.
        - Cut-backs: the review port's held listing is dropped (`project-manager.ARC` routes a write-epoch idea to
          `store-cross-call-sharing`); the batched reads are optional members with a per-item fallback; the two loops
          repeat today's item-by-item reads after a thrown batch failure; phase 3 is narrowed to the follow, copy and
          `pre-publication-delta` fixtures, with a 20% per-command target for `pre-publication-correction-proof`.
        - Corrections: the listing bound holds per attempt, archive fallbacks included; object removal is accepted
          staleness; an observer's ref and `HEAD` reads stay fresh while full-ID reads may be shared; the subject diff
          keeps its form; merge-tree shares only a completed probe; reads may be shared in flight; the counter counts
          top-level starts, keys every argument, needs two diff endpoints, runs the measured checkout's configuration
          and reports concurrent duplicates; the figures are corrected (1,124 directory reads, 46.3% fixtures, about
          40% expected per case, 22 review-status cases, the alias loop's probe); the bare-ID decline is recorded in
          Alternatives. The trigger finding takes no change.
    - The corrected counter is kept beside the reviewed one as `count-v2.mjs`. Recounted, servable repeats stay 28.4%
      and 34.2%; concurrent duplicates are 1.1% and 0.2%.
    - Fix check: approved (Owner, about 4:45 pm CT).
    - Recorded as `spec-finalization` pass 1 of 2.
    - Author grounding of the folds corrected three passages, each carrying out an approved action:
        - § 3.1 item 3 named the wrong `observeEndpoints`. The repeated merge-base reads come from the hosted
          applicability context's closure (882 in `review-status-base-movement`), which calls
          `readGitCandidateTargetBase`; the `readCommit` reads kept fresh belong to
          `projectGitCandidateEffectiveTarget`'s closure. § 1, § 3.1 and § 3.3 now name each by its owner.
        - `readEntries` runs `ls-tree -r --full-tree` on a commit ID (and `ls-files --stage` for the index), so § 3.1
          item 2 reads "a revision by full ID".
        - The per-case basis: of the 46.3%, `prepareMovedCandidate`'s body is 39.8% and `interruptPublishedSelection`'s
          own write, which § 4 keeps as case work, 6.5%. The expectation falls from about 40% to about 37%; the 35%
          target stands.
    - The decompose recovery wording now says what `recheckDecomposeAdditiveRefusal` does: it prepares again, and
      offers a retry command for a version conflict.
    - Fix check, round 1 (independent, headless Codex on `fix-check`'s route, on a disposable clone at
      `00c64171`): kept versions `e5452cf0….md` → `70fe1100….md` (spec) and `ac0ee7c1….md` → `ab7a3e35….md`
      (notes); prompt `d4e8885a….md`, report `0cea8777….md`.
        - Runner `separation-failure`: the account listed the author's three grounding corrections, as the method
          requires (locus and what changed). Accepted as counting (Owner, about 5:15 pm CT), with this note naming
          what reached the reviewer; every finding was still verified at source.
        - 7 major, 1 minor; all verified at source. One (concurrent duplicates in the numerator) re-raises the Owner's
          4:45 pm decision.
        - Trend: shipped store behavior and the counter's definitions drew findings again, a fourth look each; the ask
          recommended cut-backs. `project-manager.ARC` agreed with C5–C7 and changed C5's after-throw rule.
        - Approved (Owner, about 5:15 pm CT, with `project-manager.ARC`'s view):
            - C5: no fallback helpers. A store without the batched reads runs today's loops, which stop at the first
              refusal; after a batch throw, each loop returns what today's loop returns.
            - C6: the counter's population is the spawn record's Node-spawned starts; Git's trace reports the starts
              outside it for each file (non-Node: 1,172 in `review-status-base-movement`; nested: 216, 875 and 105 in
              the three per-command files). `diff` and `merge-tree` leave the servable list, and a configuration
              write ends a stretch. Kept as `count-v3.mjs`; summaries in `summaries-v3/`. Servable shares become
              26.8%, 34.6% and 39.0%; `review-status-base-movement` is 30,189 starts and
              `pre-publication-correction-proof` 12,646.
            - C7: § 3.1's merge-tree capability item is dropped (82 starts in `pre-publication-delta`, 34 in
              `review-status-base-movement`) and declined in Alternatives.
            - Local fixes: a live UID read skips the listing only when its ref resolves to a commit; a torn listing
              retries within an attempt; the counter's Vitest configuration is rendered from the measured checkout
              (`grr-vitest.config.template.mts`); the follow and copy savings are about 31% and 15.5%.
            - Concurrent duplicates: no change.
        - Copy-suite target restated from 15% to 12% (Owner, about 5:15 pm CT; `project-manager.ARC`: "0.5 points of
          margin on an estimate that just moved by a full point is the same exposure we fixed for
          pre-publication-delta").
        - Round 2: approved, scoped to C5–C7 and the copy restatement.
    - Fix check, round 2 (independent, headless Codex, scoped to C5–C7 and the copy restatement): kept versions
      `70fe1100….md` → `37e535f9….md` (spec) and `ab7a3e35….md` → `56ddcd4c….md` (notes); prompt `6fd92638….md`,
      report `94ac02fb….md`.
        - C5, C7 and the copy-suite restatement held. 6 major and 1 minor findings remained, all on the counter (C6)
          and the reader-coverage statements; all verified at source. The counter's definitions drew findings a fifth
          time.
        - Approved (Owner, about 6:20 pm CT). No direction or scope change, so no `project-manager.ARC` view.
            - Counting from one record: Git's trace and its process ancestry (`cmd_ancestry`) decide what counts; the
              spawn record only attributes. Its launches that ran match the trace's count in every file measured,
              the partial fan-out run included. A launch refused with `ENOENT` is no start (29 in
              `pre-publication-delta`, 24 in `pre-publication-correction-proof`).
            - Closed rules: any configuration write ends every stretch in the invocation; options that select refs
              exclude a read with or without a value; `merge-tree --write-tree` is a write.
            - Coverage: § 3.1's fixes cover about 88% and 94% of the two trigger files' servable repeats (85% in
              `pre-publication-correction-proof`); `readCommit` (186) stays fresh.
            - The merge-tree decline drops its counts.
        - Kept as `count-v4.mjs`, summaries in `summaries-v4/`. `pre-publication-delta` is 12,164 starts (507 per
          case) and `pre-publication-correction-proof` 12,622; servable shares 26.9%, 34.6% and 39.1%; non-servable
          17.7% and 20.9%; fixtures 46.2% (body 39.7%) and 32.4%. Every target still sits under its basis.
        - Round 3: approved, scoped to § 5 and the coverage statements.
    - Fix check, round 3 (headless Codex, scoped to § 5 and the reader-coverage statements): kept versions
      `37e535f9….md` → `2aeba50c….md` (spec) and `56ddcd4c….md` → `f0ab20e1….md` (notes); prompt `d895f9ab….md`,
      report `40fc5e2d….md`.
        - Runner `separation-failure`: the notes, a changed artifact the round must read, record the loop's own
          approvals and figures. Accepted as counting (Owner, about 6:35 pm CT), with this note naming those entries
          as what reached the reviewer; every finding was still verified at source.
        - 6 major, all verified at source. Five are counter spellings that occur in no measured run (a synchronous
          launch failure, a hook-launched Git under a Git parent, `--git-dir <path>` before `config`, `rev-parse --all`
          and `--reflog`, the implicit `merge-tree` form). One is in the design: § 3.1 item 4's "once per target
          derivation" removes almost none of `readGit`'s repeats, which sit across the derivation a local review
          prepares from and `confirmLocalReviewTarget`'s re-derivation.
        - Approved (Owner, about 6:35 pm CT, with `project-manager.ARC`'s view: "full-ID object reads are the reuse
          rule's servable class, so sharing them across the command's target derivations is correct by construction";
          the fail-closed counter "is the right end to a sixth look at spellings that move no figure"):
            - Item 4 shares its full-ID reads across the command's target derivations through a holder the command
              passes down; its `HEAD`, ref, format and status reads stay fresh. A test shows a target moved between
              the derivations is still reported as `stale-target`. Coverage stays about 88%, 94% and 85%.
            - The counter fails closed: each command's options are a closed list, any other option makes a read
              unservable and is counted per run; any `git config` not recognized as a read ends every stretch;
              `merge-tree` in any form is a write; nesting is decided by ancestry; global options are read in both
              spellings; the spawn hook marks synchronous launch failures. Kept as `count-v5.mjs` and
              `spawn-hook.mjs` (the previous hook as `spawn-hook.v4.mjs`); summaries in `summaries-v5/`. Every run
              reports no unrecognized form, and every figure matches `count-v4.mjs`.
        - Round 4: approved, scoped to item 4 and its test; then pass 2.
    - Fix check, round 4 (headless Codex, scoped to § 3.1 item 4, its test and § 1's holder sentence): kept versions
      `2aeba50c….md` → `b602d9c0….md` (spec); the notes were left out of the round's clone and its brief says so.
      Prompt `3a3021c5….md`, report `47764bbd….md`. Runner `independent`.
        - 2 major, both verified at source. Most of `readGit`'s repeats sit in compositions item 4 did not name
          (pre-publication's prior-producer check, hosted requests and corrections, the candidate's Git proof); a
          delivery member's confirmation (`verifyMemberCommits`) reads each commit's type to check it still exists,
          and attestation confirms its target under `withLocalReviewLock`, so a shared answer would defeat the check.
          The widened item checked out for checkout targets.
        - Recurrence: the coverage figures drew findings in rounds 2, 3 and 4.
        - Approved (Owner, about 6:45 pm CT, with `project-manager.ARC`'s view: "Cut item 4… a correctness hazard,
          and a third design for one item is the trend rule's case"; restate both targets at "about 70% of what its
          readers reach", the ratio `pre-publication-delta` already has):
            - § 3.1 item 4 is cut and its sharing declined under Alternatives with both reasons; a seam memo designed
              from § 3.3's trigger keeps both kinds of read fresh. Items 5–7 become 4–6; the item 4 test is removed.
            - The coverage percentages are cut from the Introduction, § 3.1, Alternatives and the success criteria's
              bases, and the bare-ID decline drops its clause on repeats the reader fixes remove.
            - Targets restated: `review-status-base-movement` per command 25% → 20%, `pre-publication-correction-proof`
              per command 20% → 15%. Prompted by the cut: without item 4, § 3.1's readers reach about 29.9% and 24.1%
              of those files' starts (21.5% in `pre-publication-delta`, against its 15%).
- **Pass 2 of 2 (limit reached):** independent, headless Codex on `review`'s route, on a disposable clone at
  `00c64171` with the spec, draft and cited records; the notes were left out and the loop's 41 earlier findings and
  their changes given as context. Reviewed versions `633dbfbe….md` (spec), `044bd8bb….md` (draft) and `d3825e71….md`
  (notes); prompt `ec3b7c5b….md`, report `357ba006….md`.
    - 10 major, 2 minor; all verified at source. One re-raised the Owner's 4:11 pm trigger decision.
    - Trend: the counter's definitions drew findings a sixth time, shipped store behavior and freshness boundaries a
      third time each. Five counter holes occur in no measured run; the `-c` override moved
      `review-status-base-movement`'s shares by 0.1–0.5 points.
    - Approved (Owner, about 7:10 pm CT, with `project-manager.ARC`'s view): 11 fixes, 1 reject.
        - Review locks (Owner's choice of option A; `project-manager.ARC`: "a mechanical rule… removes the per-reader
          judgment that keeps drawing findings"): an object answer read before a review lock is taken never serves a
          read made while it is held. Publication's refreshed Candidate authorization reads the subject again, with a
          test. Cost about 33 and 39 starts in the two trigger files.
        - Store routing: `withFanOut` forwards the batched members; the lazy stores fix the capability at composition
          (the in-repository override does not offer them, the refusing store answers each item with its refusal);
          `wrapStore` runs them through `nested`; a missing-conflict-evidence refusal lists the tips as today when the
          attempt took no listing.
        - Counter: `-c` options no longer separate repositories; the key includes the variables that choose
          configuration files; `log` and `show` formats are limited to mailmap-free placeholders; a launch stopped by
          a signal or timeout ran; a run whose spawn record and trace disagree, or with an unrecognized form, reports
          itself incomplete; cases are the runner's count. Kept as `count-v6.mjs` and `spawn-hook.mjs` (the previous
          hook as `spawn-hook.v5.mjs`), summaries in `summaries-v6/`. `review-status-base-movement` becomes 55.0%
          repeats, 34.5% servable and 20.5% non-servable; every other figure is unchanged, and no target moves.
        - One-line corrections: the session-start 1,584 are the loops' tip listings; § 4's correction-proof clause on
          § 3.1's readers is cut; the per-case denominator is the runner's case count.
        - Rejected: the trigger's numerator (the Owner's 4:11 pm decision, recorded in Alternatives); the prune half
          of the servable-list finding (§ 1 accepts object removal by gc or maintenance the command starts); the
          correction-proof basis beyond its clause (the 15% target was set at round 4 against the readers' reach).
    - Ceiling (Owner, about 7:10 pm CT, with `project-manager.ARC`'s view): one independent fix check scoped to the
      store and lock folds, then an accepted stop with no pass 3. The counter's definitions carry as residual risk.
      Pre-committed: if the check finds another freshness-boundary problem, sharing is cut back to stop at every lock
      and boundary rather than repaired again.
    - Fix check, round 1 since pass 2 (headless Codex, scoped to the store and lock folds): kept versions
      `633dbfbe….md` → `1c3a4887….md` (spec); the notes were left out. Prompt `1e543422….md`, report `1b652ee6….md`.
      Runner `independent`.
        - 4 major, 1 minor; all verified at source. The default-store forwarding and publication's lock-entry
          refresh held. Same-hold reuse let the final movement check (`observeEndpoints`) take the initial check's
          answer, the fourth look at freshness boundaries, so the pre-committed cut-back applied. The
          missing-conflict-evidence sentence broke per-item equivalence on the archive path and across an owner's
          retirement; an empty batch could fail in `nested`'s reset; the counter lacked the lock rule.
        - Approved (Owner, about 7:45 pm CT, with `project-manager.ARC`'s view: "A, the full cut. It is the
          pre-committed reading"):
            - An object read made while a review lock is held is never served from an earlier answer, and every
              movement check reads fresh, full-ID reads included. § 3.1 item 3 is cut and declined under
              Alternatives (906 of its 916 repeats in `review-status-base-movement` are movement checks); items 4–6
              become 3–5.
            - A missing-conflict-evidence item is refused exactly as its single read refuses it, its listing outside
              the bound; an empty batch skips `nested`.
            - Counter `count-v7.mjs` (summaries in `summaries-v7/`): lock-held and movement-check object reads are
              not servable. Servable shares 24.8%, 26.7% and 25.9%; non-servable 19.7% and 28.4%; the coordinate
              reads make 48% and 76% of servable repeats. § 3.1's readers reach 21.2%, 23.2% and 17.2% of starts.
            - Targets restated (Owner, with `project-manager.ARC`'s agreement, to keep about 70% of reach):
              `review-status-base-movement` per command 20% → 16%, `pre-publication-correction-proof` 15% → 12%.
        - `project-manager.ARC` routes the movement-check repeats (906 in `review-status-base-movement`) to
          `review-orchestration-right-sizing` as evidence: how many movement checks a command needs is a review
          design question.
- **Loop stop (2026-12-07):** Owner-accepted, as approved with pass 2's ceiling: no pass 3. Residual risk carried to
  the task list: the counter's definitions (seven looks; every remaining hole is a form no measured run contains, and
  a run meeting one reports itself incomplete), and this round's folds, which no review has read; the post-settle
  reread covers them.

## Context carried from the draft

Supplemental context from `draft-git-read-reuse.md` (2026-12-07), kept for task generation and the landing re-measure
when the draft retired. The spec carries every binding decision.

- **Inbound folded into the design:** `190c857a` (post-cutover profile) and `49384a59`'s Git rereads into the
  evidence and phases 1–2; `7e639611` (session-start growth) into phase 1 and § 5.5; `3bf958d7` (fixtures) into
  phase 3. `49384a59`'s Node-side stretch went to the personal Errand capture `50a0ab56`.
- **Coordination:**
    - `store-cross-call-sharing`'s inbound `fcd78bcf` (the push-URL read) is § 3.2's here; it moves at that unit's
      next pass. Its inbound `56c3c8fa` holds the ref-update session's conditions and probes.
    - `test-suite-contention-hardening` raises no case limit before this unit's landing re-measure (`13ac8a2e`).
    - Capture `e11055d8` (an Errand): `markdown-fix`'s fixture commits the workspace `node_modules` junction as about
      17,640 files through one `git add --all` on Windows, which likely dominates those cases' Windows time.
- **Earlier evidence:**
    - Review-fix continue (2026-10-29): about 300 starts per `arc delivery review-fix continue`, 70% repeating an
      identical call; resolving the common directory once per state publisher (`b04dc82ed`) removed a quarter.
    - Hosted review applicability (2026-10-19): 3,506 exact commit and tree reads covering 47 unique commands.
    - Windows join (`49384a59`): 65–80 ms per start on the desktop, `git.exe` alone about 40 ms.
- **Session-start baseline:** `190c857a` recorded 3,358 starts for `--session-init` on 2026-12-04, the draft 1,625
  and the spec's counter 2,564 on 2026-12-07, in different checkouts holding different records; § 5.5 fixes the
  measure on a fixture.
- **Store-suite composition** (the draft's grouping, 2026-12-07): in `store-ref-withdraw-entry-inverse`, `readSyncRefs`
  captures are 25% of starts, configuration reads about 10%, ref transactions 9%, `syncRefIsAncestor` checks 4% and
  `arc.identity` reads 3.5%. Push-URL reads are 1.0–2.5% of the three store suites' starts.

## Task generation

2026-12-08. The grounding audits folded Phase 1's store-view rule and Phase 3's copy-step findings into the tasks.
Phase 2's review-lock design, approved here, left the unit at the scope cut recorded under the task-list review.

- **Inbound entry check:** clear, with no personal capture and no pending inbound entry.
- **§ 6's dependencies** at `origin/main` `3803f2b5`, 150 commits past `00c64171`:
    - `cutover-tracked-state-removal` has shipped.
    - `cutover-notes-removal` is Active at its task 3.1, so Phase 3 waits as § 6 says. Its branch changes only
      `e2e/session-init.e2e.test.ts` and `helpers/session-init-fixtures.ts`, neither a Phase 3 file, and none of its
      remaining tasks names one.
    - Since `00c64171`, `main` changed the measured test files by three to six lines each.
- **Right-sizing re-read (§ 6):** `review-orchestration-right-sizing`'s draft is still a pre-groom capture with no
  design. Of its inbound entries only `2093f48b` (how many movement checks a command needs) bears on § 3.1's readers,
  and it agrees with § 1 keeping every movement check fresh. § 3.1 is unchanged.
- **Drift at `3803f2b5`:** of the spec-named files, `selection.ts` (the tracked-state refusal's text), `create.ts` (the
  migrate import path) and `markdown/selection.ts` (a new pending-path validator) changed; no spec claim moved. The
  symbol inventory and the lock-path trace are kept with the run evidence under `task-generation/`.
- **Level, Class and segments:** `high`; `Heavy` confirmed. Three segments, one per spec phase: a `slice` for the store
  reads, whose residual risk is whether the stores on each measured path forward the batched reads, then a
  `replication` for the hot readers and another for the fixtures.
- **Measured paths that reach § 2.2's loops** (the counter's attribution at `00c64171`):
    - session start's current-unit reconcile probe, the alias loop, 1,410 starts;
    - session start's user-reference reconcile, revalidation, 174 starts;
    - publication's reconcile (`runStorePublish` through `reconcilePublication`), the alias loop, 414 starts in
      `review-status-base-movement`; its apply revalidates through `applyStoreCurrentWuReconcile`.
- **Phase 1 grounding audit:** nothing to decide. Folded into the tasks:
    - A store view built by object spread inherits the batched members. The admission planner's checked view
      (`admission-planner.ts`) spreads the store and checks `read`, `list` and `lookup`, so it must leave them out;
      `createPersonalCommandStore` spreads only the in-repository store, which offers neither.
    - Publication's counting test covers revalidation as well as the alias loop.
    - `createRefReadFixture` already counts a ref store's Git processes.
- **Subject repeats by caller,** for Task 2.2.c: in `pre-publication-delta`, 498 repeated subject merge-base and
  `ls-tree` reads, nearly all from repeated `projectGitCandidateEffectiveTarget` calls within one command
  (`projectCheckoutSubjectMeta`, `readCandidate`, `readCandidateAuthorization`, `project`) and delivery's
  `currentTarget` re-derivation; `review-status-base-movement` adds `runAttest`; in
  `pre-publication-correction-proof`, 498 come from `privateCandidateGitProof`.
- **Phase 2 grounding audit:** stopped on a masked design decision. § 3.1 items 1–3 run under review locks on measured
  paths: hosted requests (`executeHostedReviewHandler` inside `withRepositoryReviewOperationLock`), publication's
  locked refresh, local prepare's lane-operation lock, and `respond`'s operation lock. The source trace confirms the
  chains. In `review-status-base-movement`, 512 coordinate reads, 64 merge-base reads and 352 subject collections run
  under a lock. § 1 keeps every object read under a review lock fresh, but the spec named no way a holder learns that a
  lock is held. No target moves: the counter already counts lock-held reads as unservable.
    - Approved (Owner, 7:35 am CT, with `project-manager.ARC`'s view): one command Git context carrying the shared
      publishers and the holder of items 1–3's answers, whose holder the two review-lock primitives suspend themselves,
      with a test enumerating every primitive. Pre-committed: had the amendment's spec review found a lock path that
      bypasses the primitives, the item it touched would have dropped its sharing instead.
    - Spec amended: § 1's review-lock rule and where an answer lives, § 3.1 items 1–4, Alternatives, and Testing.
    - Spec review over the change (author): the two primitives are the only review locks, every other
      `withAdvisoryLock` caller guarding store, notes, candidate-record, boundary or worktree state, and every lock
      member the compositions bind goes to one of them, so no path bypasses them. `readMergeBases`' operands are all
      `ObjectIdSchema`, and the Markdown fix runs only from `scripts/fix-markdown.ts`. Corrected inline: the context
      is one per command rather than per checkout, so a lock suspends every reader in the command; holds nest; and a
      read in flight when a hold begins is not shared.
    - Phase 2 rewritten: the context leads as Task 2.1, and items 1–3 read through it.
    - Superseded by the scope cut (Owner, 9:03 am CT; § Task-list review): items 1–3, the holder and its lock
      suspension left this unit.
- **Phase 3 grounding audit:** two findings that change which fixture variants are built once, confirmed by the Owner
  (7:54 am CT) and folded into Tasks 3.1.c and 3.4.a:
    - `copyPreparedRepository` rewrites a copied template's files that name its root (a `remote-bearing` template's
      `.git/config`, or every non-object file a `multi-clone` scan finds) and refuses only a template whose Git objects
      name it. A variant whose configuration names its root, such as `prepareMovedCandidate`'s
      `url.<path>.insteadOf` rule naming a bare repository inside the fixture's own common directory, is therefore
      restored with its configuration rewritten rather than built per case.
    - A variant that has to stay per case stops for the Owner before the others are built, since § 4's per-case
      targets assume every variant it names is built once.
- **Final suite-coherence pass:** no drift across the task list, spec and notes. The command's Git context now reaches
  every composition that the decline of sharing the local review target's `readGit` names, and the lock primitives
  keep attestation's locked reads fresh. The decline still stands on the delivery member check (`verifyMemberCommits`),
  and § 3.3's trigger counts those repeats.
- **Cohort record:** § 2.1's entry in `cohort-state-storage.md` § Shared contracts is written at this stage's save, as
  planning work rather than a task.

## Task-list review and scope cut

2026-12-08. Independent review at the task-generation gate, recommended at `Heavy` and approved by the Owner (7:54 am
CT), cap 2. Rubric: task-audit at full depth with its source-grounding floor at artifact scope. Prompts and reports are
kept under the work unit's scratch `adversarial-review/` by content hash, with run copies kept with the run evidence.
What lasted: the scope cut took the Candidate-bound readers and their targets out of the unit, § 3.1 item 1 was
dropped, and the loop stopped at its cap.

- **Pass 1 of 2.** Headless Codex `gpt-6.2-astra`, xhigh, on a disposable clone of `main` `bab79775`, given the spec,
  the task list and these notes. Prompt `bc84736c`, report `1e1b0c4c`. Reviewed versions: spec `43cbaa48`, tasks
  `5839e9dc`, notes `a0841a39`.
    - Runner `separation-failure`: these notes carried the author's task-generation conclusions (the lock-path and
      subject-caller lists, the spec review's finding that no lock path bypasses the primitives, the Phase 3 fold's
      reasoning). The Owner accepted the pass as counting with that note (8:11 am CT). Later looks run without the
      notes, and the task list no longer cites them.
    - 15 findings (13 major, 2 minor), all verified at source, all `fix`, approved 8:11 am CT:
        - F1–F6, one cause, new design (proportionate): the rules of the command's Git context were never stated. F1
          the shared review context bound work-item ports before a hosted request selects its item; F2 no own-write
          rule for the holder; F3 the common-directory count spanned two commands and missed two direct readers; F4
          Task 2.3.c named only the repeating callers; F5 readers making one read, and proofs naming one coordinate, did
          not share; F6 one `ls-tree` per revision ignored pathspec batches. Fixed by spec § 3.1 item 4's rules and
          their propagation through items 1–3, § 1, Testing, and Tasks 2.1–2.4.
        - F7 the Markdown fix kept a failed resolution (Task 2.5); F8 the Phase 3 fold misread the candidate fixture's
          relative URL and placed the object check in the copy step (Task 3.1.c); F9 per-case cleanup would delete the
          templates (Task 3.4.a); F10 Task 3.1.b replaced § 5.4's baseline (Tasks 3.1.b, 3.6); F11 no before counts
          for the loops (Tasks 1.4.b, 1.5.b); F12 the reconcile count also covers paired-reference lookups (Task
          1.5.b); F13 no item-order test (Tasks 1.2.b, 1.2.c); F14 tip listings run through `rawExec` (Task 1.2's
          note); F15 the nesting example reversed the lock order (Task 2.1.b). All local corrections.
    - Corrections made while carrying them out: the coordinate read's form, `rev-parse <oid>^{commit} <oid>^{tree} --`
      (probed: the `--` keeps a failed revision from being read as a path, and a failure stays a Git process failure),
      replacing the spec's permitted `cat-file --batch-check`, which § 5.2's counter cannot attribute; delivery's
      direct common-directory resolutions left as they are; the task list's pointers to these notes removed.
    - Spec review over the changed contract (author): clean. Grounded: `bindReviewFamilyPorts`' work-item binding,
      `readGitBlobEntries`' pathspec batches, the two direct readers, no replace-ref or shallow-moving write in `src`,
      both merge-base readers asking head then base, and `contributionReadFailure` classifying by error type.
    - Fix check round 1: headless Codex `gpt-6.2-sol`, xhigh, without the notes, over spec `43cbaa48` → `6f712c40`
      and tasks `5839e9dc` → `c08e4a54`. Prompt `98a1bfd9`, report `f31d5ff7`.
        - Runner `separation-failure`: the account told the reviewer F1–F6 shared one cause, author rationale the
          account should omit. The Owner accepted it as counting with that note (9:03 am CT).
        - 6 findings (5 major, 1 minor), all verified at source; R1-F1 reproduced by probe (a configured refspec
          mapping the fetched base into `refs/replace/` changed the same commit ID's `^{tree}` after the command's own
          fetch). Approved 9:03 am CT: R1-F3 fix (local attest's own publisher), R1-F4 fix (the loops' before-counts
          move to Task 1.1.c), R1-F5 fix (count only the loop's own call). R1-F1, R1-F2 and R1-F6 deferred: their
          readers left the unit, and R1-F1 travels with the seam-memo question to `store-cross-call-sharing`.
        - Correction made while carrying them out: the review-lock primitives take an optional publisher, so callers
          on the hosted and publication paths keep today's resolution.
- **Scope cut (Owner, 9:03 am CT, with `project-manager.ARC`'s view).** At 8:57 am CT the Owner decided in
  `review-orchestration-right-sizing`'s draft that the Candidate record is deleted for every vehicle; that session
  confirmed `privateCandidateGitProof` and `refreshCandidateAuthorization` sit on the deleted code. Taken out of this
  unit so nothing rests on that code: § 3.1 items 1–3 (contribution coordinates, the Candidate subject, merge bases),
  the command holder and its lock suspension (option A), § 3.3's trigger, the `prepareMovedCandidate` fixture
  variants, and four targets (`pre-publication-delta` per command and per case, `review-status-base-movement`,
  `pre-publication-correction-proof`). Item 4 narrowed to the local review commands. Phase 3 no longer waits on
  `cutover-notes-removal`, whose edits touch only the session-init end-to-end suite and its fixtures. The review
  paths' measured repeats go to `review-orchestration-right-sizing` as a design input, and the seam-memo question to
  `store-cross-call-sharing`. The cut continues this review loop rather than restarting it (pass 2 of 2 follows).
    - Spec review over the cut (author, reader checks and grounding over the changed footprint), run after round 2
      launched: the Non-Goals sentence "no answer is shared across readers in a command" contradicts § 3.1 and § 3.2,
      § 1 names no holder for § 3.2's push URL (both also round 2's R2-F4), and § 6's claim that
      `review-orchestration-right-sizing` keeps the local review commands is not grounded. The changed claims about
      shipped code hold (`RepositoryGitCommonStatePublisher` drops a failed resolution, `git-common-state.ts`).
    - Fix check round 2: headless Codex `gpt-6.2-sol`, xhigh, without the notes, over spec `6f712c40` → `4ead6b06`
      and tasks `c08e4a54` → `ebf854e7`. Prompt `d8aa8ffd`, independent runner.
        - 5 findings (2 major, 3 minor), all verified at source: R2-F1 `RepositoryDeliveryMemberLookup` builds its own
          publisher on a delivery member's prepare and attest; R2-F2 `artifactAliasTransitions` skips indexed
          candidates and `revalidateLifecycleRecords` stops at the first conflict, so a workload can count flat
          before the change; R2-F3 Task 1.5's Goal still covers `readPairedReferenceOwners`; R2-F4 as above;
          R2-F5 `objectsName` scans reachable objects only (`rev-list --objects --all`).
        - Third consecutive look on two causes (`c61e28de`): the publishers a local review builds (pass 1, R1-F3,
          R2-F1) and the loops' counting tests (pass 1, R1-F4/R1-F5, R2-F2). `project-manager.ARC` favors narrowing
          the publisher rule to work-unit and Errand reviews (9:19 am CT).
        - Approved 9:27 am CT, every finding `fix`, the two recurring causes cut back: R2-F1 as one rule over a
          work-unit or Errand local review with a counting test as its check (a delivery member's review keeps its
          lookup's publisher); R2-F2 as one property (each loop's own starts grow with the item count at the base and
          not after); R2-F3, R2-F4 and R2-F5 as worded. Also § 6's unverified sentence cut. No round 3: pass 2
          re-attacks these repairs. Settled versions spec `79f5294a`, tasks `18593f8d`; report `94404b9d`.
    - Review pass 2 (last of 2): headless Codex `gpt-6.2-astra`, xhigh, without the notes, over the whole reduced plan
      at spec `79f5294a` and tasks `18593f8d`, with pass 1's and both rounds' findings and actions as its account.
      Prompt `1dbcf2e4`, report `c1fba240`, independent runner. Pass 1 recorded (`task-generation` pass 1, record
      version `caea38ae`).
        - 11 findings (9 major, 2 minor), all verified at source. P2-F1 the freshness criterion forbids the
          common-directory reuse under prepare's nested locks; P2-F2 `decomposeReadCache`'s proxy forwards
          `readMany` and `lookupSlugs` past its retained reads (`Reflect.get`); P2-F3 `RefOperationScope.remember`
          re-reads under a newer held lock, so one push-URL read per operation is wrong across the comparison lock
          (`withComparisonWitness`); P2-F4 a restored follow fixture's pointer is rewritten with forward slashes
          (`rewriteRootForms`) while `relocate` keeps native spelling, so the suites' push intercept can miss on
          Windows; P2-F5 spec § 4 still says objects, not reachable objects; P2-F6 Task 2.1.a ends red; P2-F7 the
          counting test omits the Errand path (`readReviewCheckoutErrandSelection`); P2-F8 the withdraw measure's
          comparison window is unsettled; P2-F9 nothing checks the cohort's Shared contracts entry; P2-F10 Task 1.1's
          Goal promises a withdraw baseline; P2-F11 the Windows `node_modules` explanation predates `cc402711a8`
          (then on `main` but not in the reviewed checkout).
        - Fourth consecutive look on § 3.1 item 1's publisher (P2-F1, P2-F6, P2-F7) after round 2's cut-back. Its
          measured repeats sat in the review and Candidate suites that left the unit, and no target rests on it.
        - Approved 10:35 am CT, with `project-manager.ARC`'s view, every finding `fix`: § 3.1 item 1 dropped (P2-F1,
          P2-F6, P2-F7), its repeats routed to `review-orchestration-right-sizing` (entry `cd677b05`); P2-F2
          `decomposeReadCache` leaves both batch members out (§ 2.1, Task 1.3.b); P2-F3 the push-URL tests follow
          `RefOperationScope.remember`'s lock rule (Task 2.2); P2-F4 the restore test checks the intercepted push
          operand, Windows spelling included (Task 3.1); P2-F5 reachable objects in § 4; P2-F8 cross-call repeats
          defined in § 5.2 and pinned by a known pair (Task 3.4); P2-F9 the cohort's Shared contracts entry written
          in this stage, shown at the pre-save stop; P2-F10 Task 1.1's Goal narrowed; P2-F11 the stale Windows
          explanation cut. Ceiling: no third pass; one fix-check round on these folds, then the loop stops at the cap.
    - Fix check round 1 since pass 2: headless Codex `gpt-6.2-sol`, xhigh, without the notes, over spec `79f5294a` →
      `be281e05` and tasks `18593f8d` → `5f6ed649`, with the cohort record's § Shared contracts. Prompt `a83ea1cf`,
      report `3183805f`, independent runner.
        - 4 findings, all major, all verified at source: FC1 § 3.2 and Phase 2's mode kept a once-per-operation budget
          the lock rule breaks; FC2 the copy suite's `h.to` must equal the restored pointer exactly
          (`resolveLeaveSource`); FC3 overlapping calls and lock attribution undefined in the cross-call measure;
          FC4 the cohort entry required a listing for every item (`readUidRefRecord` takes none).
        - Approved 11:16 am CT, every finding `fix`, and the loop stops at the cap (`cap-exhausted`); a full pass only
          if one would change design. Author sweep of every store wrapper in `src` for that question: no further gap
          (`decomposeSurvivingStore` passes `read` and `lookup` through; `withFanOut` and `invalidateRemovalHistory`
          list members explicitly). Unattacked residual: these four repairs, covered by the post-settle reread.

## Execution decisions

2026-12-08.

- **Decision record's scope** (Owner, 12:16 pm CT, "yes, agreed", on `store-cross-call-sharing`'s draft proposal,
  relayed by `project-manager.ARC`): the ADR scopes "never across commands" to answers a command holds in memory, so a
  later persisted, tip-validated local index (`query-cache`) does not reverse it. It changes the record's wording
  only; nothing built changes, and every read under a review lock and every movement check still reads fresh. Task
  2.3's Goal states the unscoped form; at Task 2.3 the amend-design entry gate's step 1 held (the ADR still records
  reuse within one command and never across commands), and ADR-043's Decision carries the scope.
- **Recovery cursor drift** (Owner, 1:47 pm CT, "yes, and consider that standing approval for any other such
  instances"): a post-compaction recovery audit that stops only on a task-cursor mismatch, where the drift is tasks
  this session closed after the seed (commits on this branch, or state-only closes), may resume at the live cursor
  without a fresh ask. The first instance was the seed at Task 1.6 against the live cursor at 2.3, after 1.6, 2.1
  and 2.2 closed. Any other stop reason still stops for the Owner.
- **Late-follow containment** (Task 3.1, traced with `strace` around one default `lateFollowFixture()` under an isolated
  temp parent): the build writes only inside its returned root, the per-file `preparedRefSync` baseline it is built
  from (`arc-ref-sync-*`, removed at file teardown) and the test runner's module cache. The user, XDG and system Git
  configuration were unchanged and no other repository was written. No reachable object in any of the five
  repositories names the root; five files do (both clones' `.git/config` and `.arc/system/arc-config.yml`, and
  `cloneA/.git/arc/store/config`), plus cloned reflogs, all rewritten by the copy step. The baseline being a sibling
  template, not state a case depends on, the fixture is built once rather than per case.
- **Batch review of Phases 1–3** (Owner, 3:16 pm CT, "yes, to all incl the capture"): the late-follow containment
  reading above is accepted; the relayed decision-record scope is confirmed as applied at Task 2.3; ADR-043's
  review-lock finding is declined, keeping § 1's object-read form (store calls made under the local review lock
  already reuse configuration answers within each call, so "every read" would contradict shipped behavior); the
  suites' own Windows pointer writes are captured rather than fixed here; the branch push and one Phase 2–3
  Windows/macOS dispatch are approved, and execution proceeds to Phase 4.

---
