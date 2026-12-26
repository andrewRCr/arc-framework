# Task List: Workflow Eval Harness

- **Design:** `spec-workflow-eval-harness.md`

---

## **Phase 1:** One trial inside the boundary

_Purpose:_ Get one trial from a named commit to a readable record, with the machine and the scenario's hidden facts out
of the agent's reach. Everything later runs through this path, and the ARC version of a trial has never run under it.

_Mode:_ `slice` through Phase 2 — closes on one scenario that runs from a commit to a scored row under every control.

### `[ ]` **1.1 Lay out `evals/` and lock the runner's whole tool set — D3.1, D3.2**

- Subtasks: 2-3

### `[ ]` **1.2 Build a named commit and prepare the practice project from it — D3.4**

- Subtasks: 2-3

### `[ ]` **1.3 Contain a trial with an empty configuration, a trial token and a network filter — D3.5**

- Subtasks: 2-3

### `[ ]` **1.4 Give the agent and the person an inner box and a tool list each — D2.4, D3.6, D3.7**

- Subtasks: many

### `[ ]` **1.5 Run one trial an invocation and read its record — D3.3, D3.8, D3.13**

- Subtasks: 2-3

## **Phase 2:** A batch that can be trusted

_Purpose:_ Decide which attempts count, stop a batch when it should stop, and score what is kept. The two-task job is
the first scenario through it, because it uses a simulated person, commits, hooks and ARC's own commands together.

_Exit criterion:_ Against the stand-in for the model's API, the two-task job runs from a named commit to a scored row,
and every control in the spec's test table that this segment builds passes its test. One real ARC trial then completes
under the boundary.

### `[ ]` **2.1 Check the person's slips and endings as each trial ends — D2.2, D2.3**

- Subtasks: 2-3

### `[ ]` **2.2 Decide when an attempt is valid, void or cut short — D2.4, D3.5, D3.7, D3.9**

- Subtasks: many

### `[ ]` **2.3 Run a batch under its caps, stops and restarts — D1.3, D3.10, D3.11**

- Subtasks: many

### `[ ]` **2.4 Score kept trials in a box, with the judge last — D3.1, D3.5, D3.12**

- Subtasks: 2-3

### `[ ]` **2.5 Write the two-task job as the first scenario — D1.2, D1.3, D1.6, D2.1**

- Subtasks: 2-3

### `[ ]` **2.6 Write the harness's README from the first scenario — D1.4, D1.11, D6.5**

- Subtasks: 1

### `[ ]` **2.7 Prove the boundary with one ARC trial — D3.5, D6.6**

- Subtasks: 1

### `[ ]` **2.8 Close the first scenario's path** — validate exit criterion at segment scope

- Subtasks: 1

## **Phase 3:** Session scenarios and loaded text

_Purpose:_ Bring in the scenarios that run a session, and the jobs that test loaded text, each as a folder of its own
files. The few mechanisms only these need land beside the first scenario that uses them.

_Mode:_ `replication` through Phase 4 — closes when every scenario, screen job, review key and measure the spec names
has its files.

### `[ ]` **3.1 Add the fresh session that resumes from a handoff — D1.2, D1.3**

- Subtasks: 2-3

### `[ ]` **3.2 Add the two tasks under another setting — D1.2, D1.3**

- Subtasks: 1

### `[ ]` **3.3 Add the design conversation, with a second request — D1.2, D1.3, D1.5, D2.1**

- Subtasks: 2-3

### `[ ]` **3.4 Add the spec from a settled draft, with its writer and reader — D1.2, D1.8**

- Subtasks: many

### `[ ]` **3.5 Run a version of loaded text, and read a screen and a comparison — D4.2, D4.4, D4.5, D4.6**

- Subtasks: 2-3

### `[ ]` **3.6 Move the five screen jobs in — D1.3, D4.4**

- Subtasks: many

### `[ ]` **3.7 Move the handoff comparison and the coverage map in — D4.1, D4.3, D4.7**

- Subtasks: 2-3

### `[ ]` **3.8 Add the task list from a settled spec, by the README's steps alone — D1.2, D1.8, D3.1**

- Subtasks: 1

## **Phase 4:** Review cases, keys and measures

_Purpose:_ Prepare what the review rows and the measures from records are read by. No code-review share decides
anything until its key is audited, so the keys close before any review runs.

_Exit criterion:_ Every scenario in the spec's table, every screen job, the handoff comparison and the run on the two
wrong first versions is prepared from a named commit and runs against the stand-in. All six keys are audited and
frozen, and each of the five measures has its file.

### `[ ]` **4.1 Prepare a review case and give each reviewer exactly its brief — D1.7, D3.4**

- Subtasks: many

### `[ ]` **4.2 Audit and freeze the four first-batch keys — D1.7**

- Subtasks: many

### `[ ]` **4.3 Choose two more plans, and write and freeze their keys — D1.7**

- Subtasks: 2-3

### `[ ]` **4.4 Write the plan review and code review files — D1.2, D1.3, D1.5**

- Subtasks: 2-3

### `[ ]` **4.5 Rebuild the two wrong first versions for a code review — D1.9**

- Subtasks: 2-3

### `[ ]` **4.6 Fix the population and unit of the five measures from records — D1.10**

- Subtasks: many

### `[ ]` **4.7 Check every scenario, key and measure together** — validate exit criterion at segment scope

- Subtasks: 1

## **Phase 5:** Runs and first published results

_Purpose:_ Spend the runs that decide something, publish what they show with the first trials' tables, and act on it.
Each run waits for the person's yes, given when its files are ready and its price and cap are known.

_Mode:_ `slice` — closes on a published result that a decision about ARC rests on.

_Exit criterion:_ The first published results stand in the repository with every figure computed from the tables beside
them, each part tested has a decision or the reason it has none, and the change a result called for names that result.

### `[ ]` **5.1 Rehearse the three jobs with no measured cost, then fix their marks — D1.3, D1.8, D1.9, D6.6**

- Subtasks: 2-3

### `[ ]` **5.2 Run the two held rules' further trials — D1.5, D6.6**

- Subtasks: 2-3

### `[ ]` **5.3 Run code review on the three audited cases — D1.7, D6.6**

- Subtasks: 1

### `[ ]` **5.4 Run the three rehearsed jobs — D1.8, D1.9, D6.6**

- Subtasks: 2-3

### `[ ]` **5.5 Take the five counts from records — D1.10**

- Subtasks: many

### `[ ]` **5.6 Compute published figures, starting with the first trials' tables — D3.13, D6.1**

- Subtasks: 2-3

### `[ ]` **5.7 Publish the first results, with a decision for each part tested — D1.1, D1.4, D6.1**

- Subtasks: 2-3

### `[ ]` **5.8 Check the work's size before the release command — D6.6**

- Subtasks: 1

### `[ ]` **5.9 Make the change a published result calls for — D6.2**

- Subtasks: 1

### `[ ]` **5.10 Close the first published results** — validate exit criterion at segment scope

- Subtasks: 1

## **Phase 6:** The release command and the durable records

_Purpose:_ Let one command choose, price, run and read a release's scenarios, and record the decisions. It comes after
the first published results, so the check in 5.8 can still keep it here or move it.

_Mode:_ `slice` — closes on one scenario taken from the release list to a published result by one command.

_Exit criterion:_ The release command lists what is due with its price, runs the resuming scenario, reads it against
the last-result rules, and the result is published. Both decision records and the documents that name the harness are in
place.

### `[ ]` **6.1 Say when a scenario is due and which result is its last — D1.6, D5.1, D5.3**

- Subtasks: many

### `[ ]` **6.2 List a possible regression and read a rerun — D5.4, D5.5**

- Subtasks: 2-3

### `[ ]` **6.3 Choose, price and run from one command — D5.2**

- Subtasks: 2-3

### `[ ]` **6.4 Record the two decisions and update the documents that name the harness — D6.3, D6.4, D6.5**

- Subtasks: 2-3

### `[ ]` **6.5 Take the resuming scenario through the release command and publish it — D5.2, D6.1, D6.6**

- Subtasks: 1

### `[ ]` **6.6 Close the release path** — validate exit criterion at segment scope

- Subtasks: 1

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

---
