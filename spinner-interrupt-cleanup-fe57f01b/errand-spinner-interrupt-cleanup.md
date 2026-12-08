## Description

### `[ ]` **Make Ctrl-C during a spinner exit non-zero and run cleanup**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `65c3e82d`

- _Observation:_ Read in source, not run: the spinner from `@clack/core` 1.4.1 handles Ctrl-C itself and calls
  `process.exit(0)`, so a command interrupted while its spinner runs reports success and no `finally` runs. On `main`
  today Ctrl-C during `arc init`'s "Installing ARC framework..." would then leave `.arc-init.lock`, and the next init
  fails `INIT_IN_PROGRESS`. `cutover-flip` fixes the narrower case, the identity question asked inside a spinner.

- _Approach:_ Reproduce with a pseudo-terminal on a command with a spinner and a lock. Then have the shared wrapper in
  `lib/terminal.ts` own the interrupt: stop the spinner, run the command's cleanup, exit non-zero. Cover the callers
  that start a spinner, `runWithSpinner` included. After the flip's window.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
