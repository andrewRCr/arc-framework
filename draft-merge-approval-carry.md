# Draft: Merge Approval Carry

- **Origin:** split from `host-policy-evidence` on 2026-12-22, with its inbound entry `0fdbe3aa`.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Keep a person's merge approval when the only thing that changed is that the base was merged in cleanly.

## Planning Continuity

- **Readiness:** rough. The policy is settled. Whether it earns its cost, and how it fits a rewritten branch, are open.
- **Resolved:** the policy and the two rules in § Direction.
- **Open:** the four questions in § Open Questions.
- **Next:** wait. This moves up when right-sizing's count of repeated approvals reaches three or its first five landings
  show a real cost, or when `history-policy` starts its design. The first two questions are then settled together, in
  one rule.
- **Evidence:** § Evidence, and the review history in `notes-host-policy-evidence.md`.

## Problem / Motivation

When `main` moves on files a branch also changed, ARC merges it in, which makes a new head, and the person approves the
merge again though nobody changed anything. `slug-reuse-admission` (#1525) is the case that prompted this.

The reconcile itself is worth keeping. It tests the two changes together before they land, and three known breaks merged
with no conflict. What it does not need is a second approval when nothing the person approved has changed.

**How often:** 11 of 172 landings since 2026-12-01 ended in clean base merges, 13 merges in all, and some of those came
before any approval. That is the size of the case, not of the saving.

## Direction

### Approval carry across a clean base merge

**The settled policy:**

- It is the default. The ask says the approval holds through clean base merges, and the approver can limit it to this
  head.
- It applies where the host requires a current base too. That host makes a new head at every base move, so repeated asks
  cost most there.
- It lasts at most three rounds. The third carried head can still land. A fourth base merge needs a new approval, which
  starts the count again, and the count is what Git shows since the approved head.
- Merge authority stays the approval a person gave, on the head or scope it named. ARC extends such an approval and
  never makes one.

**Two rules decide a carry:**

1. **It is decided only where ARC would otherwise ask.** Everything before that point happens as at any head: the waits,
   the stops, the checks, review coverage and the local merge gate. If no hosted check has run and passed by then, ARC
   asks.
2. **It compares everything the approval covers, except the head and the base commit.** `host-policy-evidence` holds
   that list, in § An approval ends only when something it covers has changed. There is no second list here.

**What counts as a clean base merge** is a conservative reading. Every commit from the approved head to the new one is a
merge with exactly two parents: the approved head or the previous such merge, and a commit on the base's own
first-parent line. Redoing the merge gives the identical tree without a conflict. Anything else asks: a conflict, a
regenerated file, a hand edit, any other commit, or a reading that cannot run.

**What it guards against:** a session's own edits reaching the base inside a merge. Everything a clean base merge adds
has already landed, so an identical tree shows that nothing else came with it. It does not guard against someone's
personal Git merge settings, which still apply when the merge is redone.

**It amends an invariant.** `DEV-RULES.ARC` § Review-Increment Invariant withholds "prospective merge authority over a
head that does not yet exist", and its base-reconcile item ends in "exact-head authorization". The amendment is a
forward change for approval, in both copies. Three documents change with it: `strategy-integration.md`, `run-errand.md`
and `integrate-design-unit.md`. `autonomy-levels` plans to replace that section, and right-sizing changes it first. None
waits for another: whichever lands later carries the earlier change over.

**What the reviews showed does not work:**

- **Sending the approved request again at the new head.** It holds review responses bound to the old head, and it skips
  the checkpoint's merge gate. A new checkpoint, given the approved one, avoids both.
- **Making the approval's scope a required value on the merge command.** Today's retries and landing repair name only
  the checkpoint, so they would be refused.
- **Naming only the approved head for an Errand.** Nothing stores an Errand's merge request, so the new one has to carry
  the approved request whole.
- **Accepting any ancestor of the base as the merged-in commit.** A commit from inside another branch is an ancestor
  that was never the base.
- **Redoing the merge with the current checkout's attributes.** The base can bring in a merge rule that hides a
  conflict, so the redo uses the approved side's attributes.

## Open Questions

1. **Does it earn its cost?** It adds a reading of the merge, an input to the checkpoint and an amended invariant.
   Right-sizing counts repeated approvals per landing and reports after its first five landings, and whenever one
   reaches three. That count decides whether to build this now, later or not at all.
2. **How does it fit a rewritten branch?** `history-policy` plans to let a pushed branch be rewritten onto its base by
   default. A rewritten head is not a merge commit, so this reading would then apply only where a project keeps
   append-only history. One rule for both forms is the likely answer, and that unit holds the question as inbound entry
   `92bb23b7`.
3. **What does `autonomy-levels` need from it?** Both change when an approval given once is enough.
4. **When is the settlement the same at a new head?** Rule 2 compares it, but the new checkpoint composes its own
   settlement for the head it reads, and a review can have finished in between. On one head, `host-policy-evidence`
   keeps the approval when a response is added later. Whether a carry does too is not settled.

## Left to the Spec

- how a checkpoint is given the approved one, and what its result says;
- the exact Git calls and settings of the redone merge;
- how the merge's reconcile step names the next command after a limited approval;
- how the result lists the base commits it took in.

## Scope Boundary

- **Not here:** when an approval ends for any other reason, which `host-policy-evidence` settles. This builds after it.
- **Not here:** stack members and delivery landings.
- **Not here:** a host with a merge queue, which already tests and lands without a second approval.

## How We Will Know It Worked

- After a clean base merge, a design unit and an Errand each land under the first approval, and the result names the
  base commits taken in.
- A hand-resolved conflict, an edited merge, a merge of a commit that was never the base, a head no hosted check passed
  on, and a fourth base merge each ask again.

## ADR Dispositions

| Decision                                                  | Disposition                                   |
| --------------------------------------------------------- | --------------------------------------------- |
| An approval carries through a clean base merge, and stops | a new ADR, numbered when this unit formalizes |

## Evidence

Source readings are at `main` `a072d7b51f` and at right-sizing's branch `062a07db5e`.

### Redoing a base merge to prove it was clean

**Question:** can ARC tell a base merge Git made alone from one a person changed, using only Git objects?

**Method:** every merge commit from 2026-10-01 (midnight Central) to `a072d7b51f` that is off `main`'s first-parent line
and whose second parent is on it, redone with `git -c merge.directoryRenames=false --attr-source=<first parent>
merge-tree --write-tree <first parent> <second parent>` and compared with the commit's own tree. That setting is the one
`createBaseMergePort` merges with. Git 2.55.0.

| Result                | Count |
| --------------------- | ----- |
| clean, identical tree | 169   |
| clean, different tree | 4     |
| conflict              | 106   |

The four that differ all carry an added edit:

| Commit       | What was edited in the merge                            |
| ------------ | ------------------------------------------------------- |
| `d94fab23ff` | a test new on `main` used an option the branch removes  |
| `c787a4f150` | a test fixture updated to the branch's schema           |
| `1e7b8096d5` | a fixture from `main` lacked fields the branch requires |
| `0d16dbd592` | wording in a notes file                                 |

The first three are breaks that merged with no conflict. Two are unit tests, which `test:unit` runs at the push gate and
so in `arc check new-head`. The third, in `d94fab23ff`, is an integration test, and `test:integration` runs in hosted CI
only. This is read from `arc-checks.yml`; the checks were not replayed on those commits.

These counts show how often each case occurs, not how accurate the proof is: 110 of 279 base merges would ask again.

**Attributes:** without `--attr-source`, Git reads attributes from the current checkout. In a throwaway repository the
base brought in `merge=union` for a file that conflicted. After a hand resolution the plain redo was clean with the
identical tree, and the redo with the first parent's attributes reported the conflict. The option changed none of the
counts above. A rule in `.git/info/attributes` still made that redo clean, and running it from a separate Git directory
over the same objects reported the conflict again.

**The second parent:** a commit from inside a merged branch is an ancestor of the base and passes an ancestor test,
though it was never the base. In a throwaway repository such a merge gave a head with a setting switched off that `main`
had switched back on. The landed tree was still right.

**At landing:** of 172 landings since 2026-12-01, 13 landed a head that was itself a base merge: 11 clean and identical,
2 conflicts. The 11 end in 13 clean merges, since #1571 has three in a row. This is neither a ceiling nor an estimate of
the approvals saved: one landing can hold several, and a merge made before the first ask saves none.

**Cost of a carried round:** a passing hosted run on a pull request took 18 to 27 minutes across the last 12.

**What an approval binds today,** at right-sizing's branch: `createHandle` stores the head, the target, the lifecycle
version, the settlement plan and the merge method with its policy fingerprint. `ErrandMergeRequestSchema` holds the
claim identity, the target, the lane and the method. Neither records how far the approval reaches.

**Limits:** `readMergeTreeComposition` passes neither `merge.directoryRenames=false` nor `--attr-source`, so the proof
has to. A custom merge driver that differs between machines can change the redone tree.

### Carrying the original request does not work

- `mergeIntegration` runs the saved settlement before it reads the live head, and `resolveResponsePosition` refuses a
  saved response whose target is no longer current. A design unit with approved review responses would stop there.
  Traced at right-sizing's `062a07db5e`, not run.
- `readMerged` accepts only the exact head in the request, so a carried head that landed would not be recognized under
  the original handle.
- `arc check new-head` runs the push checks (`checkRequestDeadline`). The checkpoint runs the merge gate, which includes
  them (`observeHeadMergeGate`).
- A new checkpoint composes its settlement for the head it reads (`composeSingletonSettlement`), and the merge command
  then works from that handle.

---
