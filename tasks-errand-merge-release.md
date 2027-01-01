# Task List: Errand Merge Release

- **Design:** `spec-errand-merge-release.md`

---

## **Phase 1:** The log, the rule for a word and the settings

_Purpose:_ Settles what every later phase reads: the log's entries and their one parser, when a word stands, and the
project's three settings as the base branch holds them. It also measures what a finished log costs, since nothing may be
switched on while that grows unnoticed. None of it touches the merge files that `host-policy-evidence` changes.

_Mode:_ `layer` — closes on the stored entries, the standing rule and the settings reader that both ways to give a merge
ahead use.

_Exit criterion:_ The parser round-trips every entry type and sets apart what it does not know, the standing rule gives
the right answer for each way a word can fail to stand, the settings are read from a base branch's copy alone, and the
cost test names every read that grows with finished logs.

### `[ ]` **1.1 Read and write the log's entries through one parser — D5, D10**

### `[ ]` **1.2 Decide from a log alone whether a word stands — D6**

### `[ ]` **1.3 Read the three settings from the base branch's copy — D2**

### `[ ]` **1.4 Measure what a finished log costs every ordinary command — Cross-cutting: Cost**

## **Phase 2:** Giving a word and taking it back

_Purpose:_ Makes the approval itself work from a terminal: a session can offer it at an ask, store the person's answer
and take it back. Nothing reads a word yet, so this phase can be tried end to end with no merge at stake.

_Mode:_ `slice` — closes on a word offered, given and taken back through the commands a session runs.

_Exit criterion:_ In a repository whose base branch has the step on, a change gate offers the word, an answer that gives
it leaves one word at the branch's head, a later ask ends it and a withdrawal says what it ended. With the step off, the
same run writes no log.

### `[ ]` **2.1 Say where a word can be offered, and why not elsewhere — D3**

### `[ ]` **2.2 Write an ending before each ask, and offer the word with it — D4**

### `[ ]` **2.3 Store the word once its answer is carried out, one for each ask — D4**

### `[ ]` **2.4 Take a word back, and say what may still land — D4**

### `[ ]` **2.5 Run a word from its offer to its end** — validate exit criterion at segment scope

## **Phase 3:** The conditions

_Purpose:_ Builds every condition as a read that passes only on a result it has, behind one function that needs no word,
so `autonomy-levels` can call it for a queue's approval. It proves them on recorded merges before any merge depends on
them.

_Mode:_ `layer` — closes on one function that reads every condition at an exact head.

_Exit criterion:_ The function gives `passed`, `failed` or `unread` for each condition with its reason, the recorded
merges give the replay's verdicts, and the reviewed Errands give the same verdicts as an independent reading.

### `[ ]` **3.1 Read a change's paths and size over one exact range — D8**

### `[ ]` **3.2 Read the whole overlap with other work in flight — D9**

### `[ ]` **3.3 Show that a required check ran and succeeded — D8**

### `[ ]` **3.4 Check every condition in one function that needs no word — D8, D12**

### `[ ]` **3.5 Give the recorded merges the replay's verdicts — D8**

### `[ ]` **3.6 Compare the conditions with an independent reading of ten reviewed Errands — D8**

## **Phase 4:** Merging on a word

_Purpose:_ Joins the two halves in the merge command. It is the only phase in which a merge can go out unasked, so each
refusal is built beside the path it guards.

_Mode:_ `slice` — closes on an Errand that merges with no further ask, and on each case that must ask or halt instead.

_Exit criterion:_ An Errand whose change gate gave the word goes from `merge-given` to its closed landing with one act
entry and one close entry, and a run with each condition failed or unread in turn sends no merge.

### `[ ]` **4.1 Take a `given-ahead` request and find its word in a log read whole — D7**

### `[ ]` **4.2 Check the conditions and record the admission before the lock is lifted — D7, D10**

### `[ ]` **4.3 Ask where a condition failed, and halt where one could not be read — D7**

### `[ ]` **4.4 Print the merge step where a word stands — D7**

### `[ ]` **4.5 Record the landing as the Errand closes — D10**

### `[ ]` **4.6 Run one Errand from its gate to its closed merge** — validate exit criterion at segment scope

## **Phase 5:** Shipped text and the decision record

_Purpose:_ Brings every shipped statement about a merge approval into line with the decision, within the size each
loaded file may hold. It comes last, so that the text describes what the commands answer.

_Mode:_ `replication` — closes on every statement the search finds, each amended or kept with a reason.

_Exit criterion:_ The search finds no shipped statement that a merge always takes its own ask, every loaded file is
within its limit with no limit raised, and the decision record reads Accepted.

### `[ ]` **5.1 Write the decision record and annotate ADR-051 — D14**

### `[ ]` **5.2 State the exception in the rules every session loads — D13, D14**

### `[ ]` **5.3 Bring the Errand and review workflows to the new commands — D13**

### `[ ]` **5.4 Update the strategies, the settings file and the reference text — D13**

### `[ ]` **5.5 Check every statement the search finds** — validate exit criterion at segment scope

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria
