# Notes: store-cross-call-sharing

The planning and review history of this work unit.

## Draft review, loop 1

- **Pass 1 of 2** (2026-12-08; `Class` `Heavy`): independent, headless Codex through the host's review route on a
  disposable clone at `main` `a6cb1bece0`, with the draft and its untracked upstream records copied in. Rubric:
  `assess-draft-readiness` (divergence), `assess-design-proportionality`, `design-audit`, and `source-grounding` at
  artifact scope. The reviewer loaded no session files.
    - 24 findings, each verified against source. Verified grades: 2 critical, 17 major, 5 minor (the reviewer graded
      5, 18 and 1). None refuted outright; one half of F22 is not supported. Recorded with
      `arc review adversarial record` (`draft-readiness`, pass 1).
    - Shared causes: the read session's opening, ending, membership and guarantee were stated as rules never traced
      through the shipped call paths (F2, F5 to F9); the former-name gaps were listed in the draft's own prototype
      notes while its § Open said nothing waited (F1, F3).
    - Approved (Owner, 3:51 pm CT, "ok, agreed"): 23 fixes, six of them new design and seventeen local corrections,
      and one defer, with the return to shaping and its five choices as recommended. Each finding, its action and
      the decision that carries it:
        - F1 (critical, new design): a missing former-name entry reads as none. Fix, decision 34.
        - F2 (critical, new design): a later delivery fetch against the close rule. Fix, decision 32.
        - F3 (major, new design): former names move no record version. Fix, decision 34.
        - F4 (major, local): the freshness note's narrowing misdescribed. Fix, decision 35.
        - F5 (major, local): an eager probe reads the store. Fix, decision 32.
        - F6 (major, new design): Candidate reads inside the locus probe. Fix, decision 33.
        - F7 (major, new design): one listing, not one state. Fix, decision 33.
        - F8 (major, local): the module-level lookup cache. Fix, decision 33.
        - F9 (major, local): a version read writes a ref. Fix, decision 32.
        - F10 (major, new design): the envelope's required slots. Fix, decision 36; three slots are the Errand's.
        - F11 (major, local): keying a parsed answer. Fix, decision 37.
        - F12 (major, local): what the counters count. Fix, decision 38.
        - F13 (major, local): the long-idle case's warm-up. Fix, decision 38.
        - F14 (major, local): a degraded agenda passes. Fix, decision 38.
        - F15 (major, local): time not enforced off Windows. Fix, decision 39.
        - F16 (major, local): the pull skip's predicate. Fix, decision 40.
        - F17 (major, local): inbox selectors. Fix, decision 41.
        - F18 (major, local): the go/no-go could drop the check. Fix, decision 42.
        - F19 (major, local): the tail's trigger counts unavoidable starts. Fix, decision 43.
        - F20 (minor): the saved tracked-state fact can go stale. Defer to personal capture `66d98e09`; the
          sentence is cut here.
        - F21 (minor, local): the compaction seed's entry point. Fix.
        - F22 (minor, local): one prototype attribution cut; the 2,000-unit control run named. Fix.
        - F23 (minor, local): `arc resume` added to the offered commands. Fix.
        - F24 (minor, local): the E2E job's trigger clause cut. Fix.
    - Fix check declined: the return to shaping supersedes these folds.
    - Stop reason: `re-entered`, over two loci: the read session's contract and former names.
    - Fold grounding (author, fold scope): the delivery fetch was probed on Git 2.55 against a remote with tags and
      a replacement ref and wrote no ref; `readRefContent`'s callers and `readTerminalReferenceAliases`' four
      callers were read to name the parse site and the shared builders; the reviewer's symbol for the historical
      parse was corrected to `historicalRecordState`. One sentence left with decision 35: how a handover between
      identities is bounded, since personal records leave the note.
    - Changed between the reviewed copy and the folds, confirmed in the same approval: decision 31 with both Errand
      carve-outs, the bar's stated limit under concurrent sessions, receivers named in § Scope boundary, and three
      realigned tables.
    - Kept files: the reviewed draft as `7364e7fd….md` under the identity's `reviewed-versions/store-cross-call-sharing/`;
      the prompt `ac84d92e….md` and report `08d5d905….md` under the work unit's scratch `adversarial-review/`.

## Draft review, loop 2

- **Pass 1 of 2** (2026-12-08): independent, headless Codex as in loop 1, given loop 1's findings as context and no
  account of the folds. Rubric as loop 1.
    - 21 findings, each verified against source: 1 critical, 17 major, 3 minor by verified grade (the reviewer
      graded 3, 16 and 2). 18 confirmed whole; F8 and F13 in part, their unread halves marked unverified. Recorded
      with `arc review adversarial record` (`draft-readiness`, record 2).
    - Signal, apart from the stop reason: sustained non-convergence. About 12 of the 18 material findings land on
      decisions 32 to 45, the answers folded after loop 1. The pass contradicts decisions 32, 34, 36, 41 and 43 and
      finds 37 and 38 inconsistent. Seven causes drew findings in both loops: former names, the session's lifetime,
      parse keys, the pull skip, the tail's trigger, inbox selectors and the inventories.
    - Two statements made to the Owner at 3:51 pm were wrong and were corrected in this pass's report: the import
      did write former-name entries, and delivery's fetch can write a replacement ref.
    - Offered: reassess the boundary (recommended), return to shaping, the `Novel` ratchet. Owner, 4:51 pm CT:
      "cutting doesn't solve anything. that kicks the problem down the road; that isn't an answer here. return to
      shaping, and let's sort this out". The boundary stays one unit; all 21 findings are fixes, 12 through shaping
      and 9 corrections folded with it. Fix check and the loop's second pass not run.
    - Stop reason: `re-entered`. The draft's § Open, Shaping lists the reopened places.
    - Kept files: the reviewed draft as `3b9fd36b….md` and notes as `b25196b4….md` under the identity's
      `reviewed-versions/store-cross-call-sharing/`; the prompt `f9d3638d….md` and report `b795637e….md` under the
      work unit's scratch `adversarial-review/`.
- **Shaping rule for this return:** each call path is traced in source before an answer is proposed, and questions
  go to the Owner one place at a time.

## Second return to shaping

- **Former names** (Owner, 4:56 pm CT 2026-12-08, "A, agreed"): the registry is the record, for reports and applies;
  the draft's decision 46. Options weighed: B, history for both read in one batch (blind to imported names, cost
  unmeasured); C, both with a refusal on disagreement.
- **Traced for the next question, the delivery fetch** (decision 32): `spec-git-read-reuse.md` § 1 already says a
  command's own fetch drops the answers it can change and that another process's replacement-ref change may be
  missed. ARC's Git reads honor replacement refs (`sanitizeGitRepositoryEnvironment` removes an inherited
  `GIT_NO_REPLACE_OBJECTS`; nothing passes `--no-replace-objects`). Probed on Git 2.55: with a refspec whose source
  is the exact commit ID, `git fetch --no-write-fetch-head origin <id>` writes `refs/replace/<id>`; with `--refmap=`
  added it writes no ref, tags on the commit included, and still fetches the commit.
- **Delivery's fetch** (4:59 pm, "A - agreed"): it takes `--refmap=`; decision 48.
- **Publishing the session's version** (5:01 pm, "A, agreed"): opening never depends on it; decision 49.
- **A store directory replaced under a session** (5:02 pm, "B, agreed"): the command restarts its report once;
  decision 50.
- **One session a command, and one key for what is kept and counted** (5:06 pm, "confirmed; no change"): decisions
  51 and 52.
- **The user-reference report in a unit's checkout** (5:09 pm, "A - agreed"): derived from the unit's reconcile;
  decision 53.
- **The check** (5:11 and 5:13 pm): the check is the go/no-go; the larger fixture holds 2,000 units as prototyped;
  the workload both carry; decisions 54 to 56.
- **The pull's skip** (5:16 pm, "A - agreed"): in the shared merge for every caller, with three stated differences;
  decision 57. Traced: push captures its own listing after its pull (`capturePushListing`) and retries on a lost
  race; the layout copy passes a no-op lock.
- **The tail's trigger** (6:09 pm, "agree with your leans"): what is removable, and counts decide while Windows
  gates and sizes; decisions 58 and 59.
- **Corrections folded** as decisions 60 to 62 and in place. Since the review, `draft-query-cache.md` was brought
  up to date by its owner; `spec-git-read-reuse.md` § 7 still reads "never across commands", with the narrowing in
  `notes-git-read-reuse.md`.
- **Still to do:** § Design does not yet state decisions 46 to 62. An integrating rewrite comes before readiness.
