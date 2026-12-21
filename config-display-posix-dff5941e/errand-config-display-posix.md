## Description

### `[ ]` **Show `arc config validate`'s default config path with forward slashes on Windows**

- _Created:_ `2026-12-18`
- _Id:_ `00635ed8`

- _Observation:_ On Windows, `arc config validate` prints `PASS  Config file exists: .arc\system\arc-config.yml` when
  it resolves the default config, because `src/handlers/config.ts` builds `displayPath` with the native `join`
  (printed by `src/commands/config/validate.ts`). `displayLocalPath` (`src/lib/fs.ts`) says relative paths display
  with forward slashes on every platform. `__tests__/e2e/config-validate.e2e.test.ts` "arc config validate resolves
  the default config from a nested project directory" fails on hosted Windows for it; the known-failures list holds
  that case under this capture's ID until the fix lands.
- _Approach:_ Build `displayPath` with `posix.join`, or pass it through `displayLocalPath`, and remove the case's
  known-failures entry in the same change.
- _Captured during:_ `ci-cross-platform-hardening` Task 5.2 (Owner-approved, 10:52 am CT 12-18), from the Windows
  portability proving runs of its `path-spelling` fix.
