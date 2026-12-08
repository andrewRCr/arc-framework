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
