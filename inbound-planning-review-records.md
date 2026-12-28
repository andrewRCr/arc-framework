## Inbound

### `[ ]` **Let a review's trend be counted by cause from its records**
- _Shapes:_ `Asks carried from the origin's draft: counting causes in design and planning reviews`
- _Created:_ `2026-12-09`
- _Id:_ `fc2a1377`

- _Observation:_ split from personal capture `a6c357f3` (the counting half). On 2026-12-08 four design sessions kept
  finding 13 to 28 material findings per fresh complete pass while their fix rounds converged, and about half named a
  wrong or incomplete claim about today's code. The Owner's interim rules (2026-12-08, 7:21 pm CT): a claim about
  current code is material only where a decision would change, otherwise a correction not counted in the round's trend;
  and the trend counts distinct causes. Today the count is rebuilt by hand from notes.

- _Approach:_ the records hold what a count of causes needs (each finding's cause, origin, grade, and whether it is a
  correction no decision rests on), so a review's trend is read from its records under the reading
  `review-orchestration-right-sizing` states in `review-model` (its D2.13). Read with `a7c8e31a` (one finding per
  cause). The grading half, the review rubric's bar for a code claim, stays a personal capture.

- _Captured during:_ `review-orchestration-right-sizing` `create-spec`, at its split (the Owner, 2026-12-09, 7:10 and
  7:42 am CT).

### `[ ]` **Record planning looks as a new kind on distinct paths, with older passes readable**
- _Created:_ `2026-12-10`
- _Id:_ `29865b12`

- _Observation:_ On 2026-12-10, 8:13 am CT, the Owner changed `frontline-lane-removal`'s charter: no version boundary, no reset and no
  `store-format-boundary` unit. A change to a stored machine record keeps reading what older builds wrote and tells shapes
  apart by content. What it cannot keep reading becomes a new kind, on paths no existing kind matches, and the old kind
  stays registered with no readers. In-flight records never move or change kind. This unit was
  to replace `review/adversarial-pass` behind that boundary, and depends on `frontline-lane-removal` for it.
- _Approach:_ add the new kind on paths the old one cannot match, and keep older passes readable and counted, so the next
  pass number stays right (`nextPassNumber`). At planning, check whether anything else still needs the dependency on
  `frontline-lane-removal`; if not, drop it.
- _Captured during:_ project-manager.ARC's follow-through on that decision

### `[ ]` **State what the new planning-pass kind costs, bring the way back, and settle its numbering here**
- _Shapes:_ `the new kind for planning passes, and pass numbering`
- _Created:_ `2026-12-10`
- _Id:_ `e5511629`

- _Observation:_ This adds to `29865b12` and corrects it on numbering (the Owner, 2026-12-10, 11:34 am CT). `29865b12`
  says the next pass number must count older passes (`nextPassNumber`). That contradicts this unit's D3.2, which numbers
  a pass within its loop, and older records name no loop. Older passes stay readable as history; how this unit's own
  numbers relate to them is its decision. Separately, a stored path no kind admits keeps `refreshProjectionRoot` on its
  old index, so an older checkout's files go stale for every owner until it merges a `main` that admits the path. If the
  branch that first writes the new kind is abandoned, that never comes, and removing the record does not help, because
  `changeWindowReferences` still reads the trees in between.
- _Approach:_ Keep D3.2's numbering or change it on its own merits, and drop D3.2's line that puts earlier records
  outside the new reader. The first unit to add a kind brings the way back for a checkout frozen by an abandoned writer,
  before its first write; the open Errand `projection-rebuild` adds a rebuild that may serve. Landing the registration
  ahead of the first write prevents it for checkouts that have merged that `main`.
- _Captured during:_ `frontline-lane-removal`'s fourth design review and its fix check

### `[ ]` **Give planning pass records a defined rubric identity**
- _Shapes:_ `§ Pass records`
- _Created:_ `2026-12-15`
- _Id:_ `b081d10b`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `arc review adversarial record` requires a rubric `{version, digest}`, but nothing defines or derives
  one, so sessions copy an older record's or invent their own. Stored `spec-finalization` records already carry at least
  four versions (`spec-finalization/spec-review+source-grounding+proportionality+design-audit+carry-forward`,
  `spec-finalization/spec-review-detailed+source-grounding+proportionality+design-audit`, `planning-review/spec`,
  `spec-review/detailed+proportionality+design-audit+source-grounding`) with different digests, so records of the same
  rubric can't be compared or checked against the methods that were in force.
- _Approach:_ Derive the identity in the verb from the activity and, for a spec, its form: a fixed version string per
  rubric and a digest over the method files that make it up. The second string above is sha256 of `spec-review`,
  `source-grounding`, `assess-design-proportionality` and `design-audit` in that order. Or print the identity to use
  through `--schema` or the help.
- _Captured during:_ `frontline-lane-removal` create-spec, recording spec-finalization passes 1 and 2 (2026-12-11)

### `[ ]` **Take the render half out of D3.5, which landed as `arc review report` (#1569)**

- _Shapes:_ `D3.5`
- _Created:_ `2026-12-21`
- _Id:_ `8d748c5a`

- _Observation:_ D3.5 asks for a reader and a render verb. The render verb has landed. `arc review report` takes typed
  finding judgments for design, spec, task-list and amendment reviews, criteria verification and standalone code-review
  reports, and returns the report and evidence texts. The report's composition is separated from code review's
  disposition set, and both commands use it. It stores nothing and reads no record, so the session supplies the look's
  position and the earlier looks' counts from its notes.
- _Observation:_ Still this unit's: the reader that lists a work unit's looks and shows one record, and the change to
  the notes rule in `adversarial-review` § Pass record and `planning-review`.
- _Approach:_ Cut the render verb from D3.5. Consider filling the command's position and earlier counts from the stored
  looks once the reader exists, since a session types them today.
- _Captured during:_ the Errand that added `arc review report`.

### `[ ]` **Decide how long a finished unit's kept review prompts and reports stay, and how they leave the store**

- _Shapes:_ `what a record cannot hold when it is written, and where a reader finds it.`
- _Created:_ `2026-12-22`
- _Id:_ `f251ab68`

- _Observation:_ `adversarial-review.md` § Kept prompts and reports saves every look's exact prompt and report under the
  unit's personal scratch folder and says to keep them after the loop ends. Nothing ever removes them. On 2026-12-22 one
  person's store held 778 such files, 11 MB, across all 16 ended units' folders. Teardown leaves scratch alone because it
  is personal state, and no verb removes a stored file (`500576ea`), so a file deleted by hand can come back. The kept
  prompts also carry machine-local paths and are published with the personal store (`293f4526`).
- _Approach:_ decide what the files are still needed for once a unit has ended, then how long they stay and what removes
  them: at the unit's close, after a set time, or never with a stated reason. Prefer a default a person can override. If
  they must stay, say how a pull and session start avoid paying for them as units accumulate.
- _Captured during:_ the Errand that stops session start listing ended units' scratch folders.

### `[ ]` **Take in the notes rule that landed, and close the gap it leaves for a later review**

- _Shapes:_ `the notes rule this draft changes, and the reader of a unit's review records`
- _Created:_ `2026-12-24`
- _Id:_ `757c6690`

- _Observation:_ `planning-review.md` now says what a notes file is for (#1620). While a review loop runs, its history
  stays in the notes under one heading. When the loop ends, that history is cut to the decisions it settled. A later
  review that needs earlier findings takes them from the kept reports, and where those are out of reach, as after a
  handoff to someone else, it runs without them and says so.

- _What it means here:_ the draft was written against the old rule, which kept the history in the notes for good. The
  stored record is now the only place a later review could read an earlier loop's findings and stop reason from any
  machine, so that reader is what closes the gap.

- _Approach:_ reground the draft's notes passages on the new rule, and state as an outcome that a later review finds
  earlier findings without the notes or a local report.

- _Captured during:_ the notes rule's landing, 2026-12-24.

### `[ ]` **Print the account a planning fix check's reviewer is given, from the stored look**

- _Shapes:_ `what a stored planning look can give back: the neutral account its fix check needs`
- _Created:_ `2026-12-28`
- _Id:_ `df13b954`

- _Observation:_ a fix check's reviewer needs the checked findings as reported, each approved action, and what changed
  where, without the author's reasoning. No command prints that. The one rendering of the set, `arc review report -`'s
  `dispositionReportText`, carries the author's grades and reasons. In `test-suite-contention-hardening`'s A13
  amendment review it was handed over, and the round was labeled `separation-failure`. Sessions now write the account
  by hand.

- _Approach:_ once a look's findings and actions are stored in typed fields, print the account from them, with each
  change's locus supplied by the session. A project entry has the method name the right input until then.

- _Captured during:_ `test-suite-contention-hardening`'s A13 amendment review, 2026-12-28.
