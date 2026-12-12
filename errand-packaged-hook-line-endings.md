## Description

### `[ ]` **Install packaged hooks with LF endings whatever the source checkout holds**
- _Created:_ `2026-12-03`
- _Id:_ `10fee757`

- _Observation:_ The packaged Git hooks (`pre-commit`, `commit-msg`, `pre-push`) have no extension, so until the package
  templates took an LF attribute only `*.md` and `*.sh` kept LF in every checkout. A Windows checkout made before that
  attribute keeps CRLF hooks until it is refreshed, and init copies hooks verbatim (`src/commands/init.ts`, the
  rendered-files loop), so a project initialized from such a checkout gets a hook Bash rejects. npm ships LF, so a
  registry install is unaffected.

- _Approach:_ normalize CRLF to LF when init and update install hooks and shell scripts, and cover an upgraded CRLF
  checkout.

- _Captured during:_ the `windows-main-failures` Errand's standard review pass 2 (major finding deferred with the
  Owner's approval, 2026-12-03 9:19 am CT).
