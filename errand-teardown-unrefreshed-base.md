## Description

### `[ ]` **Keep the store teardown from deleting a remote branch against an unrefreshed base**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `558d9b28`

- _Observation:_ The store teardown (`runStoreTeardown`, `lib/work-unit/verbs/teardown-store.ts`) proves a retiring
  branch landed against `resolveLifecycleBase` (`lib/git/lifecycle-ref-refresh.ts`), which prefers a freshly fetched
  `origin/<base>` but falls back to the clone's own `refs/heads/<base>` when the fetch fails; `reapRetiringRemote` then
  deletes `origin/<branch>` once its advertised tip is contained in that base. The in-repo teardown under
  `branch.protection: full` refuses unless the fetched remote base resolves. So a merge present only in a local base
  could let the store teardown delete the remote branch, closing its change request, while the host's base lacks the
  merge. Read from the code, not reproduced; `spec-cutover-flip.md` § 4.14 lists the store teardown's departures from
  the in-repo one and does not name this.

- _Approach:_ Reproduce first: a shipped work unit whose merge is in the local base only, with the base fetch failing.
  Then either prove the remote leg only against a base refreshed in the same run, keeping `origin/<branch>` with the
  arm's "Kept origin/…" notice otherwise, or refuse under full protection as the in-repo teardown does.

- _Captured during:_ cutover-flip Task 3.4.f.2, moving `teardown-base-movement` onto the store.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
