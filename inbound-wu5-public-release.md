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

### `[ ]` **Remove machine names, session names, other repositories' names, private folder paths and personal scheduling from what this repository publishes, before the public release**
- _Shapes:_ `§ Scope and § Open Questions; its boundary keeps the pre-public history public`
- _Created:_ `2026-12-03`
- _Id:_ `52a73b5a`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ on 2026-11-30, 100 tracked files on `main` at `1a7c596190` carried such names: 40 under
  `.arc/backlog`, 38 under `.arc/completed`, 13 under `.arc/system`, 6 under `.arc/reference`, 2 under
  `packages/arc-framework/arc` and 1 test. After the cutover 22 stay in the tree (the 13, 6, 2 and 1); the other 78 are
  state records that now sit under `refs/arc/*` on `origin`. The import of 2026-11-30 also published the personal
  files as they were (Owner: "as is"): the inbox with 71 session-name, 44 other-repository and 20 machine-name
  mentions and 17 private-folder paths; about 50 more across working memory, session notes and review pass logs; and
  272 review result files and 38 review records, mostly machine paths. The repository was public with no forks, stars
  or watchers that day.

- _Approach:_ three parts. (1) An ordinary change cleans the 22 tracked files, shipped content first (the 2 package
  files). (2) A rule or check so captures and records stop taking such names. (3) A release-readiness decision: scrub
  forward only, or publish the first public release from fresh history, which is the only way to remove what Git and
  store history already hold.

- _Captured during:_ `cutover-flip`'s pre-import tidy (Owner, 2026-11-30, 8:27 am).

### `[ ]` **Publish only from a commit that has passed every test on every platform**

- _Shapes:_ `Scope, "Release automation": which commit a release is cut from.`
- _Created:_ `2026-12-30`
- _Id:_ `48f94407`

- _Observation:_ no single run covers everything. A push to `main` runs the build, lint, types, unit tests, every store
  suite and the landing review tests, but not the integration tier or the other end-to-end tests. The nightly
  `Full portability` run covers Windows and macOS only.
- _Requirement:_ every npm publication, the first prerelease included, is cut from one `main` commit that has both a
  green nightly `Full portability` run and a green full CI run on Linux, dispatched at that same commit. The release
  notes name what the nightly excused: listed known failures and cases stopped at a time limit.
- _If `main` has moved:_ use the nightly's commit, not the newest one. A later fix waits for the next such commit.
- _Captured during:_ release planning, 2026-12-30.
