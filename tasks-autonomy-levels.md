# Task List: Autonomy Levels

- **Design:** `spec-autonomy-levels.md`

---

## **Phase 1:** Measured cost and the stored records

_Purpose:_ Show what a finished Errand's grant and log cost before anything writes one, then settle the records and
settings that every later phase reads.

_Mode:_ `layer` — closes on stored records whose cost is measured and whose one state read is settled.

_Exit criterion:_ The cost measurement shows only the growth D2.10 accepts. A grant, a log and an entry grant are
written, synced, conflicted, ended and archived in a test store, and one read answers for each state D2.3 names.

### `[ ]` **1.1 Measure what a finished grant and log cost every ordinary command — D2.10**

### `[ ]` **1.2 Store an Errand's grant with its terms — D2.1, D2.2**

### `[ ]` **1.3 Keep the autonomy log, and read from it what is owed — D2.1, D2.5**

### `[ ]` **1.4 Store a grant for a queue entry in the giver's records — D2.1, D3.4**

### `[ ]` **1.5 Add the project ceiling and the settings a grant reads — D1.5, D2.7**

### `[ ]` **1.6 Answer in one read whether a grant is in force, suspended, in conflict or another clone's — D2.3**

## **Phase 2:** The verbs and the boundary

_Purpose:_ Give a person a way to raise, end and answer, and give a session one command that says continue or stop.

_Mode:_ `slice` through Phase 4 — closes on one open Errand run under a grant from its raise to its closed merge.

### `[ ]` **2.1 Decide each kind of stop from the level, the settings and the ceiling — D1.1, D1.2, D1.5**

### `[ ]` **2.2 Raise a grant only on an answer to its exact text — D1.4, D2.6, D2.8**

### `[ ]` **2.3 End a grant, take back its merge, resume it and move its run — D2.3, D2.6**

### `[ ]` **2.4 Log what happened, take answers and show the record — D2.5, D2.6, D2.11, D3.8**

### `[ ]` **2.5 Answer continue, stop or break-out at each boundary — D2.7, D3.6**

### `[ ]` **2.6 Raise the break-outs the CLI can see — D1.3, D3.9**

## **Phase 3:** The acting commands under a grant

_Purpose:_ Make every command that publishes, spends review or changes the head check the grant for itself, so no act
rests on a session's word.

### `[ ]` **3.1 Check the grant and log the act in one shared step — D2.4**

### `[ ]` **3.2 Launch each owed look under the grant and count its passes — D2.2, D2.4, D3.7**

### `[ ]` **3.3 Publish under the grant, from the Errand's own branch only — D3.2, D3.7**

### `[ ]` **3.4 Bring the base in under the grant — D2.4, D3.2, D3.6**

### `[ ]` **3.5 Give an Errand with no grant standing the asks it owes — D2.5, D2.7**

## **Phase 4:** The merge ask and the end of a run

_Purpose:_ Compose the one ask a granted run comes back with, end the grant with the Errand, and show both to a session
that starts or recovers.

_Exit criterion:_ Against a test host, one open Errand is granted a run, builds, is reviewed and published, answers its
merge ask, merges and closes. Every stop and act in its log was computed by a boundary or a command, and the same run
stops and goes on again after a review with findings, a suspension and a compaction.

### `[ ]` **4.1 Compose the merge ask from the log and from review's own answer — D3.10**

### `[ ]` **4.2 Merge only once each question has its answer — D2.4, D2.5, D3.10**

### `[ ]` **4.3 End the grant when the Errand merges, closes, is left or is abandoned — D2.3, D3.12**

### `[ ]` **4.4 Settle what is owed before a promotion — D3.12**

### `[ ]` **4.5 Show the grant at session start, in recovery and in status — D2.9**

### `[ ]` **4.6 Run one open Errand from its raise to its closed merge** — validate exit criterion at segment scope

## **Phase 5:** Grants given before the work starts

_Purpose:_ Let one answer approve queued Errands or a plan, so a clean run asks less than it does today.

_Mode:_ `slice` — closes on queued Errands that start, run and hand over to the next with no ask in between.

_Exit criterion:_ Against a test host, two approved entries run one after the other, each stopping only at its merge
ask. A `judgment` Errand runs from its plan's approval, one Errand that changed nothing closes with no ask, and an entry
edited after its approval starts with no grant and one question.

### `[ ]` **5.1 Approve named queue entries in one answer — D3.1, D3.4**

### `[ ]` **5.2 Start an approved entry with its grant, or say what changed — D3.5**

### `[ ]` **5.3 Offer or start the next approved entry at a close — D3.4, D3.5**

### `[ ]` **5.4 Approve a `judgment` Errand's plan and its run together — D3.1, D3.3**

### `[ ]` **5.5 Merge on an approval given with the queue, where the run never stopped — D3.11**

### `[ ]` **5.6 Run approved entries of each tier end to end** — validate exit criterion at segment scope

## **Phase 6:** Shipped text and decision records

_Purpose:_ Bring the rules, workflows and records into line with what the code now does, and retire the old term.

_Mode:_ `replication` — closes on every file D4.1 and D4.2 name, checked by one test for the retired term.

_Exit criterion:_ The retired term is in no file D4.1 names, each file D4.2 lists carries its change within its read
limit, and the new ADR, its cross-references and the `PROJECT-PRD` text are in place.

### `[ ]` **6.1 State the Approval-Gate Invariant and the rules that follow it — D1.6, D1.7, D4.2**

### `[ ]` **6.2 Bring the Errand and review workflows under the boundary — D3.2, D3.3, D3.8, D3.9, D4.2**

### `[ ]` **6.3 Update the other workflows, strategies and reference text — D4.2**

### `[ ]` **6.4 Replace "review increment" everywhere it ships — D4.1**

### `[ ]` **6.5 Amend `PROJECT-PRD` and write the decision records — D4.3, D4.4**

### `[ ]` **6.6 Run one real Errand of each tier in this repository — D3.1**

### `[ ]` **6.7 Check every file the sweep names** — validate exit criterion at segment scope

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

---
