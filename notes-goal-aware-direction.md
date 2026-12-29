# Notes: Goal-Aware Direction

## What the first review settled

The draft's first review ended by a return to shaping, not by converging. Its first pass found 24 things and the check
of their fixes 16 more, and 16 of those 40 each patched one case of a rule the draft never stated: when ARC changes a
direction document by itself, and what it does when it cannot be sure. Shaping settled that rule, and the draft was
rewritten around it (its § When ARC changes a document by itself). The pass is recorded as draft-readiness pass 1 of 2,
ended as re-entered, with the check's set attached.

Choices made on the way that the draft does not spell out:

- **Every change as a separate write after the act** was the answer first given for ARC's own changes. It was dropped
  for a rename and a split, which update the document as part of the act: an update missed at an extraction could not be
  found later, because an extraction leaves no lineage record (`prepareDecomposeLineage` runs only for a retirement). It
  stands for a landing, which must never wait on the document.

- **A flag on a personal entry whose unit someone else extracted from** could not be grounded, for the same reason, and
  became a stated limit. A reader of split history for housekeeping would close it and was set aside as more than an
  unusual case in one person's own document needs.

- **A cut-off on a stale save's base search** was set aside. The Errand `stale-save-base-search` bounds the search to
  how far the copy is behind, and what it leaves is accepted as a limit. A cut-off would also stop saves that merge
  today when their copy is further behind than the limit.

- **Cohort names in `Work`** were cut because outcomes already group work and no plan in use named a cohort. Keeping
  them needed either an archive lookup on `arc status --project` or five more rules. `next-work-recommender` decides
  whether they come back.

Measured:

- **Reading every stored version of the project inbox's list:** 0.07 s with raw Git at 318 versions, and 0.56 s through
  the store at 324 versions, the second measured in the Errand's work while the machine was busy. The draft cites the
  store figure.

- **The sync withdrawal's walk:** 656 refs under `refs/arc` in this repository's clone, and 5 ms for the project inbox's
  ref at 324 commits.

- **An older build beside the new documents,** on a disposable copy at `49137131f9`: with both new refs present, `arc
  status`, session start and the project view were unchanged and sync published neither; with the personal document's
  path present, nothing was reported and that build's save kept the document; with a path it does not admit inside a ref
  it lists, every command warned and none stopped.

One correction to the record of pass 1, which takes no additions: its note on the round's ninth finding names
`prepareCurrentWrites`, and the function that refuses a whole batch on a version conflict is `prepareCapturedWrites`.

## Planning review, in progress

**Second loop, pass 1 of 2.** Rubric: draft readiness (divergence), design proportionality, design audit and source
grounding, with `## For the spec` as context only. Reviewed versions: `draft-goal-aware-direction.md`, sha256
`06eac9ade6aa8c5dbf29ef58cd4794e994c7d6866eca37304d0435c774c2eadd`; these notes as they stood at launch,
`20616405e9c2628de0cddc0dd3470bcf94203ce7982de290628aacbff018a363`. The runner is headless, on a disposable clone, and
was given the first loop's two reports as returned, as that loop's findings and as context only, with none of its
answers. Prompt kept as `ccfde82f51ed5cf4c3b9b31f20823ef9515f5cde9a06b88dd6368df637e62e73.md`. Result: 25 findings, by
the reviewer 6 critical, 16 major and 3 minor; verified at source as 8 major and 17 minor, none refuted. Report kept as
`4f73b51df641e2fafb855a20db2ef12fe7503fff23809db0f559d565ded41d53.md`. Dispositions are proposed and not yet decided.

**Kept files from the first loop,** under the unit's `adversarial-review/` scratch folder, each named by the sha256 of
its content: the pass's prompt as sent, `17b3b67840b5178d51d449d97133211a0291fc42bd61f9d828dff7511299d0f8.md`, and its
report, `1220cbde8c0b8cafa2ae780d6fa4f7974f9d862c771131fd931b8765decccc89.md`; the fix check's prompt as sent,
`a27f3f07cbf6888d1c826421ad9cad26117df6ebf6d8d87f23961b0407d61bbc.md`, and its report,
`9a6ca9b797eaa1d150a87eb7d79d819b8375ccd71ee4668ca4a7b04f30bf4dc2.md`.
