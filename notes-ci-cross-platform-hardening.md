# Notes: ci-cross-platform-hardening

## Planning review

### Design review

Artifact `draft-ci-cross-platform-hardening.md`. Rubric: `assess-draft-readiness`, `assess-design-proportionality`,
`design-audit` and `source-grounding` at artifact scope, fold verification on. Passes ran on gpt-6.2-astra and fix
checks on gpt-6.2-sol, headless on a disposable clone, independent, with no session files loaded. Each pass's stored
record (`review/adversarial-pass`, activity `draft-readiness`) holds every finding's account, its rounds' complete sets,
and the hashes of its prompts, reports and reviewed versions. The prompts and reports are kept by hash under
`adversarial-review/` in this unit's scratch folder.

**First loop** (2026-12-09 to 2026-12-10), ended as re-entered:

| Look        | Critical and major causes | Settled (Owner, CT)                                                       |
| ----------- | ------------------------: | ------------------------------------------------------------------------- |
| Pass 1 of 2 |                         7 | 22 fixed, 8:36 am 12-09                                                   |
| Fix check 1 |                         5 | 12 fixed, one rejected, 7:23 am 12-10                                     |
| Fix check 2 |                         3 | 7 fixed, 7:43 am                                                          |
| Fix check 3 |                         1 | Return to shaping on how a failing case is settled, two rejected, 7:56 am |

The return was settled at 8:03 am CT as the known-failures list (D9).

**Fresh loop** (2026-12-10), ended as Owner-accepted:

| Look                 | Critical and major causes | Settled (Owner, CT)                                                   |
| -------------------- | ------------------------: | --------------------------------------------------------------------- |
| Pass 1 of 2          |                         8 | 16 fixed, 8:38 am                                                     |
| Its fix check        |                         5 | 7 fixed, three left to the build, one rejected, 10:36 am              |
| Pass 2 of 2          |                         4 | The check's rule rewritten; 11 fixed, two left to the build, 11:41 am |
| Its fix check        |                         5 | 4 fixed, two left to the build, one not supported, 11:57 am           |
| Pass 3, over the cap |                         5 | 5 fixed, two left to the build, 12:16 pm                              |
| Its fix check        |                         4 | 3 fixed, three accepted, and the review stopped, 12:54 pm             |

Critical and major findings in the full passes fell from 14 to 9 to 5. No full pass came back without one, so the stop
is the Owner's and not a converged result. What no independent look has read: the last three fixes (D1's cleanup
condition, the summary naming each test in a group, and D9's wording), which the author's closing reread covered.

### Spec review

Artifact `spec-ci-cross-platform-hardening.md`. Rubric: `spec-review` at the `detailed` form,
`assess-design-proportionality`, `design-audit` and `source-grounding` at artifact scope, fold verification on. Same
reviewers, runners and kept files as the design review; each pass's stored record (activity `spec-finalization`) holds
every finding's account and its rounds' complete sets.

| Look        | Critical and major causes | Settled (Owner, CT, 2026-12-11)                                         |
| ----------- | ------------------------: | ----------------------------------------------------------------------- |
| Pass 1 of 2 |                        11 | 21 fixed (the record cut back to one property), three rejected, 8:22 am |
| Fix check 1 |                         9 | 11 fixed, one rejected, 8:41 am                                         |
| Fix check 2 |                         4 | 7 fixed, three rejected, no round 3, 8:56 am                            |
| Pass 2 of 2 |                         7 | 11 fixed, one of them new design, 10:34 am                              |
| Fix check 1 |                         2 | 5 fixed, one cut back, 12:16 pm                                         |
| Fix check 2 |                         3 | 3 fixed, one as a wider stated limit, 12:28 pm                          |
| Fix check 3 |                         1 | 2 fixed, 12:46 pm                                                       |
| Fix check 4 |                         1 | § 9 cut back to its requirement; one rule per night, 12:55 pm           |
| Fix check 5 |                         2 | 2 fixed, one restoring a rule the cut-back dropped, 1:06 pm             |
| Fix check 6 |                         2 | both cut to fail-closed rules, no seventh round, 7:48 am on 12-14       |
| Pass 3      |                         4 | 7 fixed, one fix check, then the review stops, 9:23 am on 12-14         |
| Fix check 1 |                         2 | 6 fixed; the review stopped there, 9:35 am on 12-14                     |

Fix check 2 found three causes at their third look: a failure recorded with no error, matching a time limit to a hang's
entry, and when one of several entries leaves. The Owner chose to state what the record cannot tell apart as limits and
cut the retirement clause back to "report it, and read before removing", not to repair again.

Pass 2 found four material causes that would hide a failure rather than show it red, two of them in text earlier looks
had read. At 12:00 pm the Owner approved a third pass beyond the cap: the review stops after its fixes, unless it finds
a hidden defect that lets a whole class of failures pass, which goes back to the Owner first.

Its fix check drew a fifth look at matching a time limit to its entry; the Owner cut § 9 back to the requirement and
left the mechanism to the change that counts time limits. `naming-conventions` landed at 12:03 pm (`a66eed069b`), so its
passages left the spec, and later looks read that commit. Rounds 3–6 kept finding edges in two rules for work after
landing: how the verification Errand reads a rerun night, and matching a time limit to a hang. The Owner cut both to
fail-closed rules and sent the spec to pass 3 without a seventh round.

Pass 3 found four material causes, none a hidden defect that lets a whole class of failures pass. Its fix check found
two more in those fixes: a missing report can leave an earlier attempt's verdict standing, and a cleanup hook that
reaches its time limit cuts off the removal failure it would report. The review stopped after their fixes by the
Owner's 12:00 pm rule, an accepted risk, not convergence: the last six fixes had no fix check, and the post-settle
reread reads them.

### Left to the spec and build

Real cases the review raised and the Owner left here, each with its likelihood and loss in the pass records:

- **How a time limit is recognized.** The rule is the first error recorded. An assertion that only mentions "timed out"
  is a failure, and four tests assert on those words. A helper such as `startRefWriter` can also drop an earlier error
  when its own limit fires.
- **The runner's own errors.** `closeVitestController` logs a close error and sets the exit code without keeping it, and
  `checkVitestUnitLaunchFloor` runs before the close. `afterClose` runs before the artifact lease is released. The draft
  requires a test for each kind of error.
- **A hook that hangs** has no test name. Two hooks in one file can report the same message.
- **A capped shard** names no case, so it is no evidence that a case hung.

Accepted as they are: a shard that crashes without a record and passes on a rerun, a timing job that passes on a rerun,
and a new test that both hosted platforms filter out.

### Measurement evidence

The full per-shard reports of runs `48028489830`, `48270535003` and `48514273673` are kept with the unit's run files,
since GitHub drops them after 90 days. D3's skip comparison reads `48270535003`. The per-case extracts beside them hold
only each test's first error.

## From the design

- **Cause labels.** The design and its review records name the shared causes S1–S10. In the spec: S1
  `posix-keyed-fake`, S2 `posix-root`, S3 `fake-program`, S3b its review "unexpected-failure" cases, S4
  `path-spelling`, S5 `repository-file-parent`, S6 `restricted-path`, S7 `unreadable-acl`, S8 `linked-git-file`, S9 the
  filesystem limits, S10 `real-program`.
- **Three nights** is the Owner's 2026-12-07 definition of a steady suite.
- **The rule file's sentence** (spec § 11) changes through the rule files' owner, as the agents directory's
  `arc-framework/IN-FORCE.md` names it when the build reaches it.
- **`store-ref-adoption-existing`'s** mid-test rename failure is not `linked-git-file`'s; it goes to `per-file`.
- **Folded at the design's inbound pass** (2026-12-09): `c42fc517` into `path-spelling`, `unreadable-acl`,
  `fake-program` and the product questions; `edec6112` into `path-spelling` (eight cases); `3ebac08b`, the cleanup half
  of `edd3e5b5`, into `linked-git-file`'s failed removals after a time limit.
