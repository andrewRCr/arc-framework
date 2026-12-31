## Description

### `[ ]` **Say how much end-to-end testing a session runs before it pushes**

- _Created:_ `2026-12-30`
- _Id:_ `890624aa`

- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

People waiting on the shared check runners wait longer because sessions run end-to-end tests that the pull request runs
again.

- _Observation:_ `DEV-RULES.PROJECT` § Increment feedback tells a session to run an end-to-end test when it changes code
  that the test drives, and to plan broader feedback as the change grows. It sets no upper bound, so sessions search for
  every end-to-end file that names a changed term and run them all, often several times over one change. In 17 hours
  ending 2026-12-30, end-to-end files picked by hand were 58% of this repository's check time off GitHub. The pull
  request then runs the whole tier anyway, and it is where a failure is recorded.
- _Approach:_ add the bound to § Increment feedback. Before a push, run the end-to-end files the change edits and the few
  that drive the changed command, once at the version to be pushed. Don't run every file a search finds: the pull request
  runs the whole tier. Reproducing a failure may take as many runs as it needs. The declared checks and every gate stay
  as they are. Make room by shortening what the section already says about broader runs.
- _Files:_ `.arc/system/rules/DEV-RULES.PROJECT.md`. `shared-inbox-model` and `test-suite-contention-hardening` change it
  too, in other sections: check before opening.
- _Captured during:_ a look at which checks run when, 2026-12-30.
