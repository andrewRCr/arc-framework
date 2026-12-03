## Description

### `[ ]` **Name a missing task-list record in the store verbs' refusals**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `68397ed5`

- _Observation:_ on the ref store, `arc attest` for a work unit whose task-list record is absent refuses with the
  store's generic `not-found`: "The record is not present in local state", remedy "Pull state or create the record,
  then retry." (`absentRefRecord`, `lib/store/ref/record-absence.ts`). `readTasks` in `lib/store/attest-input.ts`
  passes the condition and remedy through, so the refusal never names the task list or the work unit. Reopen, task
  close, and delivery review read the task list the same way and appear to pass the same refusal through; only attest
  was observed.

- _Approach:_ where each verb reads the bound task list, map a `not-found` refusal to a typed condition naming the work
  unit's task list, with a remedy to restore or recreate it, ideally through one shared reader so the four verbs
  refuse alike.

- _Captured during:_ `cutover-flip` Task 3.4.c.1, moving `e2e/attest.e2e.test.ts`'s missing-task-list case onto the
  store.

- _Also (folded from `05dee658` at the 2026-12-02 drain):_ `absentRefRecord` defaults its condition to "The record is
  not present in local state" with no closing period, and `StoreRefusalError` (`lib/store/refusal.ts`) joins condition
  and remedy with a space, so delivery's `execution-unavailable` output reads "… in local state Pull state or create the
  record, then retry." End the default condition with a period, name the record's kind and owner from the reference it
  holds, check the join's other callers for the same run-on, and update the tests that pin the text.

- _Hold rationale:_ on the Codex Errand runner's queue of 2026-12-02, item 3; it opens as `--from-inbox
  personal:68397ed5`.
