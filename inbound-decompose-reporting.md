## Inbound

### `[ ]` **Say when a split is in progress, and re-check what it covers before applying**

- _Created:_ `2026-12-23`
- _Id:_ `e811a4ae`

- _Observation:_ nothing marks a split in progress: another session sees ordinary Planning stubs holding the full
  design, and an origin it can still start. Starting a member then blocks discarding the split.

- _Between approval and apply,_ a member's other documents can change unseen, since the authority covers only its meta
  and the documents sections were sent to. An abandon made on a clone that hasn't pulled the cut lands anyway, leaving
  the members and cohort with no map to discard by.

- _Captured during:_ a read-through of splitting a unit. Read in the code on 2026-12-23, not reproduced: reproduce it
  before fixing.

### `[ ]` **Show what a split's finish cannot check for itself**

- _Shapes:_ `the draft's Concerns, "Make the decompose CLI report what approval and recovery need"`
- _Created:_ `2026-12-24`
- _Id:_ `be753668`

- _Observation:_ finishing a split now refuses two sections sent to one heading, and a section whose target is empty or
  still holds only what the member's copy brought from the origin. Three gaps remain, and each can still leave text in no
  member without a word:
    - A section sent to a heading an existing design unit already had. That unit's file isn't a copy of the origin, so the
      finish can't tell whether anyone edited the section.
    - What the preview leaves out. It lists the dropped sections, but not where each other section was sent, nor
      everything that goes with the origin: its design, notes, tasks and companions, a promoted Errand's text, and a
      started origin's checkout.
    - Members a revision leaves alone. `--revise` recopies nothing into members that already exist, so the finish passes
      while they hold the origin's old words, and an edited section marked as dropped stays dropped without being named.
      The check for missing text is fooled too. It compares a member's section with the origin's current one, so once the
      origin's section is edited and the split revised, an untouched member's old copy differs from it and counts as
      written.

- _Approach:_ show each section's destination and everything that goes in the preview, so approval covers it; the
  allocations this unit already plans to report are the same list. For a revision, name each member section whose origin
  text changed since it was copied.

- _Captured during:_ the Errand that added the two refusals, which left these out as more than a small change.
