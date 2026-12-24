## Description

### `[ ]` **Refuse a split that would leave notes or tasks in no member**

- _Created:_ `2026-12-23`
- _Id:_ `560bed9d`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle

- _Observation:_ in a split only the design is copied to every member. Notes and tasks go only to a member whose own
  notes or tasks file is a target, and other documents never. When a notes section is sent to a heading that the
  member's draft already has, such as `## Scope`, `checkDecomposeConservation` finds the heading in the design copy,
  so `--finish --apply` answers `applied` with `drops` empty while the notes text is in no member. Nothing refuses two
  sections aimed at one heading, and ARC's own advice points there (step 2, and the `completed-task` refusal). The
  text stays in Git.

- _Why nobody would notice:_ the finish preview leaves out most of what goes (the origin's design, notes, tasks and
  companions, a promoted Errand's text, a started origin's checkout) and doesn't show where each section was sent. The
  archived conservation-coverage spec left the check to the operator because a cut landed in one reviewed commit; no
  commit or pull request reviews one now.

- _Also:_ `--revise` recopies nothing into members that already exist, so finish passes while they hold the old words,
  and an edited section marked as dropped stays dropped without being named.

- _Approach:_ check that a section's text arrived, not only its heading; refuse two sections aimed at one heading;
  show each section's destination and everything that goes in the preview. Test the smallest case above through
  finish.

- _Captured during:_ a read-through of splitting a unit. Read in the code on 2026-12-23, not reproduced: reproduce it
  before fixing.
