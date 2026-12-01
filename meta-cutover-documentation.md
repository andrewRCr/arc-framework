# Metadata: Cutover Documentation

| **State** | **Owner** | **Branch**                   | **Class** | **Priority** |
| --------- | --------- | ---------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `plan/cutover-documentation` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-documentation.md`
- **Task List:** `tasks-cutover-documentation.md`
- **Review Rubric:** [none]

- **Current Workflow:** `process-task-loop`
- **Blockers:** `cutover-flip`'s window, until it closes; the task list review's round 3 dispositions await approval

- **Next Action:** activate-work-unit Step 4 — Publish the work branch
  Complete activate-work-unit Step 4 for origin branch plan/cutover-documentation at 22100e17d1ff6e11efe2117f7075f3087797c6ab.

- **Commit at Handoff:** `94d471c071`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Additional Context

- **Stay stopped until the PM says `cutover-flip`'s window has closed** (expected about 1:30 to 3 pm CT 2026-11-30; the
  stop is about 10:30 am). Then resume with a fresh `arc-session` on the rewritten workflows, and follow the rewritten
  `generate-tasks` finalize where it differs from the commit-based one. No captures into the primary's `USER-INBOX`
  until the window closes (Owner, 12:41 pm 11-27); hold any for these notes and place them after.
- **Round 3's dispositions await approval.** The table is in `ADVERSARIAL-PASSES.md` § "Fix check, round 3 since task
  list pass 1". The proposal is J1–J7 as listed there, then settling with no round 4. The Owner's "save, then handoff"
  (7:34 am CT 11-30) approved only the progress save `5e3bf6d3dd` and this handoff, not these. The proposed fixes:
    - J1: notes § At landing, "Before an archive that would close the cohort", calls the archive-timing row the
      Owner's decision; the row reads "Decision required", and flip § 17.2 keeps it open. Correct the sentence. The
      row's fate stays the Owner's cohort-level call.
    - J2 (the Owner's decision): while the cohort line stands, every member's integration stops for the Owner before
      `arc archive`, not only the one whose archive would close the cohort.
    - J3: the cohort line names the saves after the merge and before teardown; the merged tail's reading nothing is
      accepted as residual risk.
    - J4: keep the cohort line until the push confirms, then remove it with its own save and `arc sync`.
    - J5: task 5.5 records the commit it searched, and the re-run before the merge approval starts from it.
    - J6: the re-run before the merge approval re-tests 4.2.b's and 5.3.a's ownership checks.
    - J7: drop "A failed or blocked push publishes nothing"; a retry runs `arc sync` alone.

  After approval: apply them to notes § At landing and task 5.5; run markdownlint and `lint:md:underwrap` with the file
  paths, the segmentation check, and `arc check increment`; record the outcome in `ADVERSARIAL-PASSES.md`; then run
  finalize from the pre-save checklist.
- **Owner rejections to carry:** ADR-035 item 7 stays a dated amendment, the brief's work-unit definition stays, and
  G7's remainder is not taken. Reject a finding that asks for any of them again unless it brings new evidence.
- **Review runs:** the review clone was removed on 11-28. The task list's review commits are in
  `review-subjects-tasks.bundle` (tag `tasks-review-subjects` at `2a02c01089`, prerequisite `5b71e66a1d`), beside the
  spec's bundle in this unit's `runs/` folder in the agents repository. A further pass would need a fresh push-disabled
  clone and `agent-run --which review` first.

### Blockers

`cutover-flip`'s window, until it closes; the task list review's round 3 dispositions await approval

---
