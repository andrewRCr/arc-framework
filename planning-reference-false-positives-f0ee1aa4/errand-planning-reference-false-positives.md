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

### `[ ]` **Stop the meta-reference commit check from flagging Git's rename status as a requirement ID**

- _Created:_ `2026-12-22`
- _Id:_ `b9cc71e6`

- _Kind:_ Fix
- _Area:_ Checks and hooks
- _In the personal inbox since:_ `2026-12-21`

- _Observation:_ The pre-commit meta-reference check's strict pattern (`hooks.strict_meta_ref_patterns`, default
  `(^|[^._a-zA-Z0-9])[RB][0-9]+\b` in `.arc/system/.internal/githooks/pre-commit`) refused a test assertion on
  `git diff --name-status --find-renames` output, `` `R100\tdraft\t...` ``, reading Git's rename status and
  similarity score as a requirement ID. A test that pins rename detection has to avoid Git's own output format to
  commit, which is friction with no reference to guard against.
- _Approach:_ Narrow the default pattern so a Git name-status token (`R` or `C` with a similarity score, followed by a
  tab or a `\t` escape) does not match, or require a context requirement IDs actually appear in (prose or a comment),
  with a hook test covering both the refusal of a real requirement ID and the rename status passing.
- _Captured during:_ `review-orchestration-right-sizing` Task 1.2.b, whose test was rewritten to assert with
  `--diff-filter=R --name-only` instead (the Owner approved the capture, 2026-12-16, 4:03 pm CT).
