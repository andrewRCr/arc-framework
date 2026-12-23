## Description

### `[ ]` **Let the pre-commit meta-reference scan pass Vitest snapshot files**

- _Created:_ `2026-12-22`
- _Id:_ `e40a17b5`

- _Kind:_ Fix
- _Area:_ Checks and hooks
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ the pre-commit scan for meta-project references applies its strict patterns (`§ `, bare requirement
  and behavior ids) to every staged file whose extension it does not skip, and `.snap` is not skipped. A snapshot of a
  rendered shipped template, whose prose legitimately cites sections with `§`, was refused as "Meta-project references
  found in production code". The work-around was a `.txt` file snapshot (`toMatchFileSnapshot`), since `txt` is
  skipped.

- _Approach:_ skip `.snap` files, or files under `__snapshots__/`, as the scan already skips `md` and `txt`.

- _Captured during:_ `adopter-install-authority` Task 1.1 (2026-12-02), pinning `02_define-project.template.md`'s
  render per `pm.mode`.
