## Description

### `[ ]` **Collect the Candidate subject without Git rename detection**
- _Created:_ `2026-12-07`
- _Id:_ `be7027cd`

- _Observation:_ `collectGitCandidateSubject` (`src/lib/work-unit/git-candidate-subject.ts`) lists changed paths with
  `git diff --cached --name-only <base>` and `git diff --name-only <base> <head>`, both with rename detection on. When
  a branch deletes a file whose content resembles the spec review copy, Git reports a rename and lists only the copy's
  path; the copy is evidence-neutral and dropped, so the reviewable deletion leaves the subject digest. Reproduced with
  plain Git 2.55: a branch deleting `docs/design.md` and a review copy of the same content lists only the copy, staged
  or committed; `--no-renames` lists both. A re-export that makes the copy resemble a deleted file turns a current
  Candidate into `staged-change / establish-new-root` at the same HEAD, and an initial attestation in that state binds
  a subject without the deletion. Found by review of the `prepare-review-copy` Errand (its pass 1, F3 there).

- _Approach:_ pass `--no-renames` to both listings (and any sibling subject read that names paths from a diff), and
  pin the deleted-design case through convergence re-entry.

- _Captured during:_ the `prepare-review-copy` Errand's review, 2026-12-07.
