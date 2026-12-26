## Description

### `[ ]` **Pass a `post_create` hook's quoted arguments through `cmd.exe` intact on Windows**

- _Created:_ `2026-12-22`
- _Id:_ `6dbbe84b`

- _Kind:_ Fix
- _Area:_ Checks and hooks
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ `postCreateShellCommand` (`lib/git/linked-worktree-setup.ts`) runs the hook as
  `cmd.exe /d /s /c <script>` without `windowsVerbatimArguments`, so Node escapes the script's double quotes as `\"`,
  which `cmd.exe` does not read as escapes. On `desktop-windows`, `errand-open-provisioning-recovery.e2e`'s "cleans up
  capability-off failed setup and opens after setup repair" failed its retry with `worktree.post_create failed:
  cmd.exe /d: nonzero-exit (exit 1)` while the hook was `node scripts/personal-setup.cjs "<path>"`, and passed once the
  path moved into the script, the only change (arc-offload runs `66ded52b` and its rerun, 2026-11-17). The mechanism
  is suspected, not yet isolated.

- _Approach:_ reproduce with a Windows case whose hook passes a quoted argument containing a space, then launch with
  `windowsVerbatimArguments: true`, as Node does for `shell: true` under `cmd.exe`.

- _Captured during:_ the Errand `e2e-pty-windows-path` (Owner-approved capture, 2026-11-17).
