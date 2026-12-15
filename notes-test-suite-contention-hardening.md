# Notes: test-suite-contention-hardening

The planning and review history of this design unit.

## Draft review, loop 1

- **Pass 1 of 2** (2026-12-09; `Class` `Heavy`): one fresh headless Codex pass through the host's review route on a
  disposable clone at `main` `6ba21605e7`, with the draft, meta and inbound list copied in. Rubric:
  `assess-draft-readiness`, `assess-design-proportionality`, `design-audit` and `source-grounding`, with the project's
  review bar (a) to (c). 504 s; 2.71 M input tokens (2.57 M cached), 17 k output tokens.
    - 5 critical, 6 major, 4 minor; all 15 verified against source, none refuted. F12 regraded from major to minor:
      arc-homelab's backlog holds all four placement entries. Recorded with `arc review adversarial record`
      (`draft-readiness`, pass 1).
    - Shared causes: `measurement-record` (F1, F2, F4, F5, F8, F11), what the runs record and what counts as a clear
      night; `limit-declaration` (F3, F7), which declarations take a class and at what grain; `route-out-accounting`
      (F9, F10, F12), deferrals and route-outs without a trigger or a named receiver.
    - Approved (Owner, 1:56 pm CT 2026-12-15, "agreed - return to shaping"): all 15 as fixes. F1 to F8 are new design,
      settled through reshaping. F9 to F15 are local corrections, F13 and F14 as cuts. Fix check declined, since the
      return to shaping supersedes these folds.
    - Author corrections after the pass: the reviewed copy predates the 8:41 am CT 12-09 save, which marked
      `ci-cross-platform-hardening`'s relayed conditions as relayed rather than Owner-approved and marked
      twenty-publisher coverage open. An earlier claim to the Owner, that Linux jobs record durations on every push to
      `main`, was wrong: the integration and E2E jobs run on no push, and no Linux CI job runs the bursts by default.
    - Stop reason: `re-entered`. The return covers what the runs record, how limits derive from it and what counts as
      clear (F1 to F8); no `Novel` ratchet and no boundary change.
    - Kept files: prompt `439aa53b3d99dfeb5539e4aaa591bbcf442032c7a47babad502a50199da690e2.md` and report
      `ea2060c78d4841bff4394b29decaee98ebc3e43abc7d6bd14a3130b176d3f77a.md`; reviewed versions: draft
      `9de240adc8ae7cd4e70213bdd41e645457d6436a98c16c6529236ee47faad28b.md`, meta
      `40d828decc387728d6c108f4a64cf6861183e1cc6dac67bdbeb96c7b3c33cae5.md`, inbound
      `2d1e72fb7d9cb08cc13332a8da4f21b6a50beedc868995949109c03cab514a78.md`.

## Reshaping, 2026-12-15

- **Before:** `main` taken in at `6cbd97ad8e` (Owner, 1:56 pm CT). The old build's `arc save` and recovery audit each
  lost their projection lease after about five minutes; the new build saved in a second (capture `843d209c`).
- **Owner decisions (2:33 pm CT, "I agree with all your leans here, as proposed"):** a generous fit with five named
  settings approved in the first derivation's reviewed diff; Linux durations from a Linux leg in the nightly, outside
  its verdict; a night counts only when its record is whole; four lifted-run outcomes, a per-shard record written as it
  goes, and a follow-up dispatch; a limit a test checks keeps its literal value; a declaration that registers many cases
  takes its slowest case's class; helpers and per-test hooks follow the case they run in; suite-level hooks are measured.
- **Agreed with `ci-cross-platform-hardening` (2:30 pm CT):** no collision with its check or verification; whichever
  unit lands second merges. Its hang-routing conditions are cited from its spec § 9 rather than as a relay.
- **Author's refinements, shown to the Owner before approval:** the lifted run uses tenfold, the factor that unit's
  raised-limit run uses; a helper's default ends just inside the running case's limit, read at run time; the follow-up
  dispatch splits by case where a file will not fit a job; the marker for a limit a test checks is the lint rule's
  disable comment.
- **Owner's planning pass (2:39 pm CT, "yes, agreed as proposed"):** `50c6764f` and `2697995b` folded as own-work
  coverage; `ce3ed151` folded as evidence under `6bd28353`.

## Draft review, loop 2

- **Pass 1 of 2** (2026-12-15; `Class` `Heavy`): one fresh headless Codex pass through the host's review route on a
  disposable clone at `main` `6cbd97ad8e`, with the draft, meta, inbound list, the cohort's sibling records and the
  route-out neighbors' specs copied in. Same rubric as loop 1, with loop 1's findings as labeled context only.
    - 6 critical, 9 major, 3 minor in 718 s; all 18 verified against source, none refuted. F14 regraded from major to
      minor: arc-homelab's backlog holds all four placement entries, and the finding recurs because arc-homelab is
      outside the review clone. Recorded with `arc review adversarial record` (`draft-readiness`, record 2).
    - Origins: F1 to F8, F10 to F12, F13 and F15 in the 2026-12-15 reshaping, which the author wrote from leans the
      Owner approved in one turn; F6 and F7 in the author's own refinements; F3 in a success-signal rewrite the Owner
      was not shown. F9, F14, F16 and F17 in the original draft. The measurement design drew most findings in both
      loops' first looks.
    - Approved (Owner, 3:04 pm CT, "ok, agreed"): return to shaping on which measurement mechanisms a generous hang
      detector needs (F1 to F12), worked question by question; F9's `store-cross-call-sharing` sentence, F14 and F15
      corrected in place; F16 to F18 cut; F13 left to the build; the original success signal restored, made checkable
      (every night in order at its first attempt, a rerun night passed over). Fix check declined.
    - Stop reason: `re-entered`.
    - Kept files: prompt `adcc5ea5be6b0c207e42a83d6e784c433f69fd70325cb66cbdd56fe011d635ca.md` and report
      `6d5f2f40e194d883dfd77dc697c5f6080d56a8d338b7b44267dc88304affa74a.md`; reviewed versions: draft
      `dd4b26a85f88efd0b4395428bfded451bb03ddddc57b522b63d3941d99d706c4.md`, meta
      `40d828decc387728d6c108f4a64cf6861183e1cc6dac67bdbeb96c7b3c33cae5.md`, inbound
      `2d1e72fb7d9cb08cc13332a8da4f21b6a50beedc868995949109c03cab514a78.md`.

---
