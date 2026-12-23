# Task List: Shared-Inbox Model

- **Design:** `spec-shared-inbox-model.md`

---

## **Phase 1:** Checked writes, entry fields and shared reads

_Purpose:_ Settle everything the inbox commands stand on before any command changes: when the store compares what a
decision was read from, the one way a command goes again or refuses, the entry fields and dates, a removal's record, and
the two reads that say what is in flight and what is open.

_Mode:_ `layer` — closes on a settled base that every later command uses without changing it.

_Exit criterion:_ A write whose observation is out of date refuses without reading its list's saved versions. The runner,
the fields, a removal's record and both reads pass their tests against the ref store, and no command's behavior has
changed yet apart from what an entry keeps when it moves.

### `[ ]` **1.1 The store compares observations before it prepares a write — D1.1**

<!-- subtasks: 1 -->

### `[ ]` **1.2 One runner for a decision: check, go again, refuse — D1.1, D1.2**

<!-- subtasks: 2-3 -->

### `[ ]` **1.3 Entry fields and the two dates — D2.2, D3.1**

<!-- subtasks: 2-3 -->

### `[ ]` **1.4 A removal's record on its commit — D1.7**

<!-- subtasks: 1 -->

### `[ ]` **1.5 The entry a partial Errand holds in this clone — D1.5**

<!-- subtasks: 1 -->

### `[ ]` **1.6 One read of all open work — D1.9**

<!-- subtasks: 1 -->

## **Phase 2:** The entry commands

_Purpose:_ Move, add, edit, split and remove entries under the rule from Phase 1, one at a time or as a set, and give
triage the one read it plans from.

_Mode:_ `slice` through Phase 3 — closes on a triage, captures and Errand starts running together in one clone.

### `[ ]` **2.1 A move checks what it was decided from — D1.1, D1.2, D1.5, D1.6**

<!-- subtasks: 2-3 -->

### `[ ]` **2.2 An added entry gets a new ID, and old receipts go — D3.5**

<!-- subtasks: 2-3 -->

### `[ ]` **2.3 Several moves in one request — D1.2, D1.6**

<!-- subtasks: 1 -->

### `[ ]` **2.4 Edit and split an entry where it is — D1.6**

<!-- subtasks: 2-3 -->

### `[ ]` **2.5 Remove an entry with a reason, and find it later — D1.6, D1.7**

<!-- subtasks: 2-3 -->

### `[ ]` **2.6 The triage read — D1.8**

<!-- subtasks: 1 -->

## **Phase 3:** The queue and Errand starts

_Purpose:_ Hold a queue set and every Errand command that touches an entry to the same rule. These share the files that
open, link, abandon and close an Errand, so they are changed together.

_Exit criterion:_ In one clone, a triage, captures and Errand starts run at the same time under full protection, and every
entry ends in exactly one place with its text whole. Every case in the design's race table passes, and each race between a
check and its write fails its test when the observation is taken out.

### `[ ]` **3.1 A queue set refuses a changed queue and settles conflicts by name — D1.3**

<!-- subtasks: 2-3 -->

### `[ ]` **3.2 A full start is held to the entry it was given — D1.1, D1.4**

<!-- subtasks: 2-3 -->

### `[ ]` **3.3 A partial start checks before it takes the checkout — D1.4**

<!-- subtasks: 1 -->

### `[ ]` **3.4 Link, abandon and close follow the same rule — D1.1, D1.3, D1.5**

<!-- subtasks: 2-3 -->

### `[ ]` **3.5 What a failed start undoes, keeps and says — D1.4**

<!-- subtasks: 1 -->

### `[ ]` **3.6 The race table and two clones — D1.5, D1.10**

<!-- subtasks: 2-3 -->

### `[ ]` **3.7 A triage while captures and starts run** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 4:** What a place means, and choosing from it

_Purpose:_ Make an entry's place, labels and waits say what has been decided about it, and let a person pick work from a
short view of the project inbox.

_Mode:_ `slice` through Phase 5 — closes on one entry carried from capture through triage, choosing, a start and a review.

### `[ ]` **4.1 Waits, and what is ready — D2.4**

<!-- subtasks: 1 -->

### `[ ]` **4.2 The opening sentence, kinds and areas — D2.3**

<!-- subtasks: 2-3 -->

### `[ ]` **4.3 The project inbox view — D2.5**

<!-- subtasks: 2-3 -->

### `[ ]` **4.4 The queue offers only what is ready — D2.7**

<!-- subtasks: 2-3 -->

### `[ ]` **4.5 Hold is retired, and the picker lists what waits — D2.1, D2.6**

<!-- subtasks: 2-3 -->

### `[ ]` **4.6 The short-list workflow — D2.6**

<!-- subtasks: 1 -->

## **Phase 5:** Triage and review

_Purpose:_ Rewrite housekeeping around the decisions that need a person, and add the review that keeps the project inbox
from filling with entries nobody has decided about.

_Exit criterion:_ In both protection modes, one entry goes from capture through triage, the queue, a start, an abandon and
a review, and still has its first `Created`, its `Captured by`, and in `Reviewed` the date of the last answer. A triage of
a mixed batch moves only what the design lets go ahead and stops once for the rest.

### `[ ]` **5.1 The review read — D3.2, D3.3**

<!-- subtasks: 1 -->

### `[ ]` **5.2 The reports and the size warning — D3.3, D3.4**

<!-- subtasks: 2-3 -->

### `[ ]` **5.3 Housekeeping asks only for decisions — D2.8, D3.2**

<!-- subtasks: 2-3 -->

### `[ ]` **5.4 Routing and planning move an entry before taking its text — D2.8**

<!-- subtasks: 2-3 -->

### `[ ]` **5.5 The Errand workflow checks an entry before it opens — D1.4, D2.7**

<!-- subtasks: 1 -->

### `[ ]` **5.6 Work counts, and the build before this one**

<!-- subtasks: 2-3 -->

### `[ ]` **5.7 One entry from capture to review** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 6:** Shipped text, records and this repository's inbox

_Purpose:_ Bring every remaining text that teaches the old rules into line, record the decisions, and put this
repository's own entries in the shipped form.

_Mode:_ `replication` — closes on the listed texts, records and entries all changed and checked as one batch.

_Exit criterion:_ A search of the shipped text finds no use of the terms the design retires, every row of the design's
table of changed text is done, and every entry in this repository's project inbox reads with its opening sentence, kind,
area and any wait.

### `[ ]` **6.1 The strategies, rules and settings that still teach the old places — D2.1**

<!-- subtasks: 2-3 -->

### `[ ]` **6.2 The decision record and its two pointers**

<!-- subtasks: 1 -->

### `[ ]` **6.3 The storage-coupling register**

<!-- subtasks: 1 -->

### `[ ]` **6.4 This repository's areas and entries — D2.3, D3.6**

<!-- subtasks: 2-3 -->

### `[ ]` **6.5 No old term is left** — validate exit criterion at segment scope

<!-- subtasks: 1 -->

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` All quality gates pass (tests, linting, type checking)
- `[ ]` Ready for integration
