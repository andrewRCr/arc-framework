## Description

### `[ ]` **State the commit release where the agent acts on it: wait for the answer, name the prefix, define `on-workflow`**

- _Created:_ `2026-12-23`
- _Id:_ `5f092303`

- _Kind:_ Improve
- _Area:_ Guidance and skills
- _Sequencing:_ `queue.ARC`'s queue, after its item 5e.

- _Observation:_ three small text fixes that `interlock-release-refinement`'s old draft held and no unit now builds.
  First, the task loop tells the agent to wait for approval at its stop, but nowhere says outright that the commit is
  invoked only after the person's answer; that draft records three occurrences in May 2026 of a commit ahead of the
  answer, and the `arc-commit` skill goes from staging and verification to committing without naming the slip. Staging
  is not part of it: it commits nothing and is undone in one command. Second, the task loop's pre-report checklist has
  four items and none names the prompt's prefix, which twice came out as `Proceed` under a releasing commit setting.
  Third, `strategy-session-operations.md` § Commit-Interlock Release opens with `on-task-approval` alone, though
  `on-workflow` extends it (ADR-018); an agent reading that subsection inferred the opposite and used plain Git for four
  task commits.
- _Approach:_ in `process-task-loop.md` § Completion protocol, one line that the commit is invoked only after the
  person's answer, while staging may precede it, and a fifth checklist item that names the prefix from the resolved
  commit setting. In the `arc-commit` skill, name committing as part of post-task verification as the slip. In
  `strategy-session-operations.md` § Commit-Interlock Release, a defining opener that `on-workflow` extends
  `on-task-approval`, with a cross-reference from `DEV-RULES.ARC` § Commit Discipline. Package source first, mirrors
  identical. `review-orchestration-right-sizing`'s tasks change other sections of the first and third files, so recheck
  for overlap before opening. Each line is right under every version of `autonomy-levels`' model, whose part 2 later
  replaces the hand-chosen prefix.
- _Captured during:_ `autonomy-levels` draft-design, placing `interlock-release-refinement`'s old draft
