## Description

### `[ ]` **Remove a check's kept source copy once its runner plan is settled**

- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `566506bc`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ With a check runner configured, ARC copies the checked source to a temporary `arc-check-source-*` folder
  for each routed check (`lib/checks/runner/source-io.ts`), about 185 MB here, and deletes it when the runner closes. Two
  paths leave the folder behind for good. (1) The runner does not prove settlement: `closeCapturedExecution`
  (`execution-lifetime.ts`) keeps the folder on purpose, as ADR-039 asks while work may still use it, and the remedy says
  to settle the plan and retry, but no later command looks at the folder again and the remedy never says to delete it.
  Seen on a pre-push gate on 2026-12-18 at 12:06 pm CT (`typecheck:test` "couldn't run", plan `bcb30c02`); that evening
  the adapter reported the plan settled and the folder was still there. Two folders from 2026-12-15, 12:33 pm, match an
  increment check that reported two checks that couldn't run. (2) The command is killed: a folder from 2026-12-15,
  4:05 pm, matches an increment check ended by a 590-second `timeout` (exit 143). One Linux machine held ten such folders
  from eight days, 1.9 GB, on a memory-backed temporary folder, so they use memory, not disk. Nothing in a folder names
  its plan or its owning process, so a cleanup by hand cannot tell a leftover from a running gate's copy: five live
  copies sat beside the ten when they were counted. Trigger class: seen, normal use. Loss: none to work; memory or disk
  until someone clears it.

- _Approach:_ Record the plan ID and the owning process beside each copy. When a later runner-backed command starts, remove
  copies whose plan the adapter reports settled, and those whose owner is gone and never launched a plan; keep any other,
  so ADR-039's rule holds. Have the remedy end with the removal step. Check first whether the runner contract lets ARC ask
  for a plan's status, or only print the adapter's own recovery command. Read with held `1e5b406d` (share one source
  capture across a gate's routed checks), which changes the same files and cuts the copies per gate.

- _Captured during:_ a report from the host's maintainers to the project manager (2026-12-18).
