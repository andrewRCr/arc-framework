# Task List: Review Orchestration Right-Sizing

- **Design:** `spec-review-orchestration-right-sizing.md`

---

## **Phase 1:** The comparison and its starting points

_Purpose:_ Build the Git layer that decides whether a review carries to a moved head, and the pairs each kind of look
leaves behind, as functions over histories with every acceptance row as a test. It touches no file the frontline
lane's removal changes, so it is built first and does not wait for that removal.

_Mode:_ `layer` — closes on a settled comparison layer that decides every acceptance history as the design requires.

_Exit criterion:_ Every row of the design's acceptance tables (local reads, accepted stops, hosted reads) passes as a
test over a history built in a scratch repository, and the review and landing commands' replacement-ref guard
refuses and then runs once the ref is removed.

### `[ ]` **1.1 The comparison: re-application against what would land — D1.3, D1.10**

<!-- subtasks: 2-3 -->

### `[ ]` **1.2 What a fresh read is given — D1.8**

<!-- subtasks: 2-3 -->

### `[ ]` **1.3 Starting points for a local read and an accepted stop — D1.4, D1.5, D1.10**

<!-- subtasks: 2-3 -->

### `[ ]` **1.4 A hosted read's four conditions — D1.6, D1.10**

<!-- subtasks: 2-3 -->

### `[ ]` **1.5 The four limits as required outcomes — D1.9, D1.10**

<!-- subtasks: 1 -->

## **Phase 2:** The launch and head-bound review records

_Purpose:_ Bind review to the head through the launch, and take every look's diff base from the observed remote tip.
This phase opens the work that edits review-gate policy and runtime files the frontline lane's removal also edits, so
it starts from a base holding that removal and the launch kind's registration.

_Mode:_ `slice` through Phase 3 — closes on the shipped sequence still running end to end with review bound to heads
and the moved-head rule in force.

### `[ ]` **2.1 Start from the landed removal and the registered launch kind**

<!-- subtasks: 2-3 -->

### `[ ]` **2.2 Admission from the observed remote tip, confirmation by the head — D1.4**

<!-- subtasks: 2-3 -->

### `[ ]` **2.3 The launch record — D1.1, D1.2, D1.16**

<!-- subtasks: many -->

### `[ ]` **2.4 Criteria pass records bound to their launch — D1.2**

<!-- subtasks: 2-3 -->

### `[ ]` **2.5 Hosted request and completion observations — D1.6, D1.16**

<!-- subtasks: 2-3 -->

### `[ ]` **2.6 What witnesses verification at a head — D1.2**

<!-- subtasks: 2-3 -->

## **Phase 3:** Closure, the accepted stop and the held pass

_Purpose:_ Put the comparison and closure in front of every act that publishes or lands, and give the Owner's two
standing decisions, an accepted stop and another complete pass, records that bind through movement.

_Exit criterion:_ On the chunk's build, a singleton and a full Errand each run the shipped sequence end to end; an
accepted stop given with fixes holds through those fixes and a clean base move and ends on a difference; and an
additional complete pass survives a fix commit and a new session.

### `[ ]` **3.1 Comparison and closure before publication and the merge — D1.7**

<!-- subtasks: many -->

### `[ ]` **3.2 The Owner-accepted stop — D1.5, D1.11**

<!-- subtasks: many -->

### `[ ]` **3.3 An additional complete pass held by the change — D1.12**

<!-- subtasks: 2-3 -->

### `[ ]` **3.4 Criteria marks across a fix, a moved head and an amended design — D1.2, D1.13**

<!-- subtasks: 2-3 -->

### `[ ]` **3.5 A hand-resolved base merge read before its push — D1.14**

<!-- subtasks: 2-3 -->

### `[ ]` **3.6 The head-bound model on the shipped sequence** — validate exit criterion at segment scope

## **Phase 4:** The Candidate leaves the singleton and Errand paths

_Purpose:_ Remove the Candidate record, its stored selections and its proof from the singleton and Errand paths,
make older records history, and end in-flight review state with its unit, leaving a stack member as it is.

_Mode:_ `layer` — closes on the head-bound model as the only model a singleton or an Errand uses, with a stack member
unchanged.

_Exit criterion:_ A singleton's and an Errand's landing create and read no Candidate record and `arc attest` is not
part of either; a stack member's tests pass unmodified; the counting test passes on every vehicle; and teardown or an
Errand's close clears the unit's in-flight review state.

### `[ ]` **4.1 Stored selections, Candidate refusals and the Candidate proof leave both paths — D1.15**

<!-- subtasks: many -->

### `[ ]` **4.2 Older records read as history — D1.16**

<!-- subtasks: many -->

### `[ ]` **4.3 Readers that read each fact once — D1.17**

<!-- subtasks: 2-3 -->

### `[ ]` **4.4 In-flight review state ends with its unit — D1.18**

<!-- subtasks: 2-3 -->

### `[ ]` **4.5 Candidate-naming tests rewritten or retired — D1.15**

<!-- subtasks: many -->

## **Phase 5:** One ask per look and a lane that ends by itself

_Purpose:_ Give the review lane its new behavior: both reads by default, the read-source rule for every read, one ask
per look carrying everything after the fixes, a fresh read per fix, and a lane that ends on its bar.

_Mode:_ `slice` through Phase 7 — closes on a landing that runs end to end on each vehicle through the two workflows,
with the CLI carrying every step between asks.

### `[ ]` **5.1 The reads and the read-source rule — D2.2**

<!-- subtasks: 2-3 -->

### `[ ]` **5.2 One ask per look — D2.5**

<!-- subtasks: many -->

### `[ ]` **5.3 Fixes and their reads — D2.6**

<!-- subtasks: 2-3 -->

### `[ ]` **5.4 What ends a review lane — D2.7**

<!-- subtasks: 2-3 -->

### `[ ]` **5.5 A local review cancelled before a result — D2.8**

<!-- subtasks: 2-3 -->

## **Phase 6:** The landing carried by the CLI

_Purpose:_ Move dispatch, publication and the landing's bookkeeping into the CLI, so every result names its
continuation and the asks read what they show from records.

### `[ ]` **6.1 Every result names its continuation — D2.12**

<!-- subtasks: many -->

### `[ ]` **6.2 Publication, the change request and the landing asks — D2.4, D2.9, D2.12**

<!-- subtasks: 2-3 -->

### `[ ]` **6.3 Reopen, the archive and the merge's closeout — D2.10, D2.11, D2.12**

<!-- subtasks: 2-3 -->

### `[ ]` **6.4 Measures from command results — D2.14**

<!-- subtasks: 1 -->

### `[ ]` **6.5 Landings end to end on each vehicle**

<!-- subtasks: 2-3 -->

## **Phase 7:** The two workflows and the shipped text

_Purpose:_ Rewrite the workflows and methods around the CLI's carried sequence, state the throughline and its limits
where integration doctrine lives, and deliver the ADR changes.

_Exit criterion:_ The design's end-to-end landing cases and vehicle matrix pass on the unit's build: a clean
singleton reaches its merge with two review decisions, a partial Errand lands as today, and each of the two
workflows is under 39,000 bytes.

### `[ ]` **7.1 Two workflows split at publication — D2.1, D2.3**

<!-- subtasks: many -->

### `[ ]` **7.2 The Errand's review before publication — D2.1**

<!-- subtasks: 1 -->

### `[ ]` **7.3 The review methods — D2.2, D2.3, D2.5, D2.6, D2.7, D2.13**

<!-- subtasks: many -->

### `[ ]` **7.4 Rules, strategies and the throughline's shipped home — D1.2, D1.9, D1.14, D2.3, D2.4, D2.11**

<!-- subtasks: many -->

### `[ ]` **7.5 The throughline ADR and the ADR-029 and ADR-034 amendments**

<!-- subtasks: 2-3 -->

### `[ ]` **7.6 A landing through the two workflows** — validate exit criterion at segment scope

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

<!-- Filled at content fill. -->
