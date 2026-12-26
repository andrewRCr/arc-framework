## Description

### `[ ]` **Have `arc sync` say when it set one of your changes aside**

- _Created:_ `2026-12-22`
- _Id:_ `fd366017`

- _Kind:_ Fix
- _Area:_ Storage and sync

- _Observation:_ when two clones change the same thing, the version already on the remote stays current and the other goes
  into a conflict record. The clone whose change was set aside is not told: `arc sync` prints "State pushed. Done.",
  its JSON reports success for the pull and the push, and it exits 0. `reconcileSyncRecords`
  (`lib/store/ref/sync-records.ts`) discards the references `appendRefConflicts` returns, and `PullNoticeSchema`
  (`lib/store/sync.ts`) has no kind for an ordinary conflict. Only a conflict on an ended item is announced
  (`ended-with-conflicts`).
- _Reproduced:_ with two clones of a new project on a local bare remote, for an edited project inbox entry, a planned
  unit's meta and the Errand queue. The set-aside version is kept each time. The inbox file shows conflict markers and the
  meta a one-line notice, for someone who opens them. The queue has no file: `arc errand queue --json` and
  `arc status` say nothing, so only `arc status --conflicts` shows it, and the next `arc errand queue set` settles the
  conflict without naming it.
- _Loss:_ a person or an agent goes on believing their change is current. It takes two clones, or two people, changing
  one entry or record before either syncs.
- _Approach:_ return the conflict references from the reconcile, add a pull notice that names each record, says whose
  version is current, and gives the `arc status --conflicts <id>` and `arc save --resolve <id>` commands, and print it in
  `arc sync` and in its JSON. Every other command that pulls first should pass it on. Whether the exit code changes is a
  choice to state; a notice alone keeps today's callers working. Test each merge kind: entry, line and whole record.
- _Neighbor:_ `shared-inbox-model` makes the queue's own listing show its conflicts and makes a set name the ones it
  settles. This entry is the sync's report, which that change does not cover.
- _Captured during:_ a read-through of the store's sync path.
