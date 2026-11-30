# Inbound

## Inbound

### `[ ]` **Consider an edge on storage-cutover for the public release**
- _Created:_ `2026-09-30`
- _Id:_ `b69ebdbe`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: wu5-public-release`), housekeep drain (2026-09-30); captured
  during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan carries no edge on `storage-cutover` and ignores `refs/arc/*` history. After the cutover,
  state history rides the code remote by default, and the default backend gives no privacy on a public repository
  (ADR-035; storage-coupling register row 43, now owned by `storage-cutover`).
- _Approach:_ Decide at next planning whether release follows the cutover, and how state refs are treated when the
  repository goes public.
- _Reconciled 2026-10-14:_ the repository has been public in place with its full history since 2026-10-06.
  The 2026-10-10 backend decision publishes this repository's personal state with its project state;
  `storage-cutover` owns the interim `user.notes_push: manual` until notes retire. The remaining planning question is
  release timing relative to the cutover.

### `[ ]` **Cut releases only from commits that passed the full suite on Linux, Windows and macOS**
- _Shapes:_ `§ Release Automation.`
- _Created:_ `2026-11-16`
- _Id:_ `f46f51b8`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).


- _Observation:_ nothing in `release-readiness`' drafts requires a release commit to have passed CI, and the
  repository has no publish workflow yet. A push to `main` runs CI on Linux only; the Windows/macOS pair runs weekly
  over a fixed list of about 70 files, so nothing records which commits passed everything on all three platforms.
  `main`'s `errand open` path comparison (on `main` since 2026-07-30) and session-init's checkout selection (since
  2026-10-16) fail on Windows, and no run tested them there until 2026-11-16 (runs 43917592586, 43925523017).

- _Approach:_ (Owner, 2026-11-16) cut a release only from a commit with a recorded full pass on all three platforms,
  the record coming from the post-merge full run in "Run every retirement, teardown and park suite on hosted
  Windows". Settle where the release path reads that record before ARC first publishes for adopters.

- _Captured during:_ `project-manager.ARC`, from a quote on validation tiers the Owner shared, 2026-11-16.

