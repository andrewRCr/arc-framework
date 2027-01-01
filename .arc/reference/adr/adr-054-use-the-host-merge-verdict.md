# ADR-054: Use the Host's Merge Verdict

## Status

Accepted (2026-12-30)

Delivered with the change that completes `host-policy-evidence`.

## Context

The Git host computes whether a pull request can merge under the target branch's rules. ARC used to judge required
checks by name and ask for approval even when a required review was missing. A merge request could then fail. An
account with bypass rights could land it past an unmet rule. Copying more of the host's rules would still leave ARC
to match checks by app, trigger, attempt and test merge.

A failed check or a change to an unused merge method could cost a second approval on the same head. A needed merge
from the base branch could also come after the ask and create a head the approval did not cover.

A reconcile brings the target branch into the working branch. ARC once used overlap and base history as evidence
in place of a merge test. It treated squashed, rebased and directly pushed commits outside archived design units as
unexplained. That rule blocked sound reconciles. ARC no longer requires an account of the base's history. Git tests
the exact base and head and catches the conflicts that matter to the reconcile.

### Alternatives considered

- **Keep judging required checks, more precisely.** It means copying the host's rules on apps, triggers, attempts and
  test merges, and each new kind of rule would leave the copy further behind.
- **Let the merge request find out.** An account that may bypass the rules gets no refusal, so the merge would land.
- **Ask without a missing review when the approver says so.** The verdict does not say how many rules are unmet, and a
  merge request cannot limit a bypass to the review. A person can still do it knowingly on the host.
- **Ask for an Errand's merge before its base merge or while its checks run.** The base merge makes a new head, and a
  failed check usually does, so the first approval is spent and ARC asks twice.
- **Use the host's own words in the shared code.** Other hosts give the same answer in other words, so each host's
  adapter translates its states into ARC's.

## Decision

These rules cover design units delivered as one pull request and Errands with pull requests. An Errand is a small
change outside a design unit.

1. **Use the host's verdict for branch rules.** ARC checks the base and its own review closure before it reads the
   verdict. If the host holds the merge, ARC uses its own readings to explain the hold and decide whether to wait or
   stop. Where the branch names a required check, the host decides whether it is met. Where the branch names none,
   ARC still waits for the pull request's own runs and stops on failures. If no run has reported, ARC can proceed
   with a note. An unknown verdict gives no permission.
2. **Bind approval to the exact merge.** It covers the pull request, target branch, exact head and chosen merge
   method. For a design unit it also covers the unit's record, lifecycle version and the checkpoint's saved review
   settlement. For an Errand it also covers the claim and lane that identify the active work. ARC asks again if
   any of these change, if the saved settlement no longer matches its target or if the host forbids the chosen
   method. Any new head needs approval, including one from a clean base merge. A failed check, failed read or merge
   refusal on the same approved terms holds the attempt and leaves the approval in force. The same approval can
   work again if the change that made it inapplicable is undone.
3. **Hold the ask while a required review is missing.** ARC neither asks for nor sends the merge, even for an
   account with bypass rights. A bypass could skip other unmet rules as well. If the review goes missing after
   approval, ARC holds the merge and keeps the approval. For an Errand, the approver can direct ARC to lift the
   draft lock so a reviewer can be asked.
4. **Reconcile and check an Errand before asking.** Once review is settled, a needed clean base merge takes no
   separate approval. ARC checks the new head, determines whether review still covers it and names the overlap in
   the merge ask. A conflict resolved by hand still needs approval before the resolution commit. ARC waits for the
   host's required checks, or the pull request's own runs where none are required, before asking to merge.

## Consequences

### Positive

- A check that the host accepts cannot hold a merge just because ARC reads it differently.
- A check rerun can clear a hold on the same head. A policy change that still permits the chosen method leaves the
  approval in force.
- An Errand that merges its base before the ask can get one approval for the head that will land.

### Negative

- The Errand's merge ask comes later when CI is still running. ARC cannot predict when an optional run will appear.
- A project that relies on bypassing a required review must merge on GitHub or drop the rule. ARC can close an Errand
  merged there. A design unit merged there without an ARC checkpoint has no recorded landing link, so its integration
  confirms the merge on GitHub before it archives the unit.
- A person adds a pull request to a merge queue on the host. Stacked deliveries keep their existing merge path, which
  can still land past an unmet rule on an account with bypass rights. ARC has a host adapter for GitHub only.

### Risks

- A rule, base or target can change after the last read. The host can also report a stale verdict or omit a rule.
  An account with bypass rights can land past an unmet rule. Lifting the draft lock can restart a check, and the
  host can accept the merge on the earlier pass. The last read also leaves out optional runs on a branch with no
  required checks. CI on the base is the backstop.
- A failure can hide a simultaneous change to something the approval covers. The next attempt compares the approval
  with the live state before it sends a merge. The first attempt can cost one extra retry.

**Amendment (2027-01-01):** [ADR-055](adr-055-let-an-errands-merge-be-approved-ahead.md) lets a person approve an
Errand's merge before it is ready. For such an approval it replaces what this record says about when an approval stays
in force. A host policy that changed but still permits the chosen method, a failed check and a missing required review
each bring the merge question again, since nobody has looked at the pull request since the approval was given. An
approval given at the merge ask still follows this record.
