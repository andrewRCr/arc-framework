## Description

### `[ ]` **Keep spec-level detail out of drafts, and out of a draft's review**

- _Created:_ `2026-12-23`
- _Id:_ `53718904`

- _Kind:_ Improve
- _Area:_ Guidance and skills

- _Observation:_ a draft settles the design, but nothing in ARC says which claims about today's code belong in one.
  `draft-design.md` asks for a symbol beside every such claim, the draft rubric in `planning-review.md` grounds the
  whole artifact, and answering a finding usually adds more detail to grade. `autonomy-levels`' draft grew from 1,117
  to 1,252 lines over two review loops and names 46 functions and constants. Its 86 findings kept a flat count of
  distinct causes (9, 10, 9, 8), and about ten of the last sixteen turned on what today's code does, though only one
  of those changed a decision. `workflow-eval-harness`' draft drew the same causes in three looks running, several of
  them about how its scripts work.

- _Approach, analysis first:_ settle where the line falls before changing any text. Candidate: would a decision in
  this draft change if this detail were different? If so it stays, as a premise with its symbol; if not, it is the
  spec's. Replay that over the 141 recorded findings on those two drafts, with graders who don't see the dispositions.
  The line has to keep the code facts that did change decisions in `autonomy-levels`: the default commit settings, no
  grant under `partial`, and a grant whose record has a sync conflict.

- _Then the text:_ the authoring rule, and the rule for answering a finding, once in `draft-design.md`; a "Leave to
  the spec" disposition in `planning-review.md`, beside its "Leave to the build"; one sentence in
  `assess-draft-readiness.md`. Moved details need a home that `create-spec` is sure to read and that review does not
  grade, such as a last section of the draft. No length or symbol check.

- _Related:_ `a6c357f3` holds the grading half and is settled by the same change. `f9d3cb45` and `3e63512e` change
  `planning-review.md` too, so this follows both.

- _Captured during:_ `autonomy-levels`' draft-readiness review.
