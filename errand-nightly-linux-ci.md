## Description

### `[ ]` **Run the whole Linux suite on `main` every night**

- _Created:_ `2026-12-30`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`
- _Id:_ `386096c9`

People building on `main` can meet a break between two merged changes that no Linux run has shown for up to a week.

- _Observation:_ a push to `main` runs the build, lint, types, unit tests, every store suite and the landing review
  tests. The integration tier and the other end-to-end tests run on `main` only in Monday's scheduled run, or by hand.
  Each pull request runs both, but two changes that pass alone and break together can stay unnoticed on Linux for a
  week. The nightly `Full portability` run covers Windows and macOS only.
- _Approach:_ run `ci.yml`'s Linux jobs every night at about the time `Full portability` runs, so that both usually test
  the same commit, and keep the scheduled Windows and macOS pair and the Git floor jobs weekly. Each run names its
  commit, since a release is cut only from one that passed both. A failure shows as a failed scheduled run, as the
  weekly one does.
- _Cost:_ about 260 job-minutes a night on standard hosted runners, which are free for this repository.
- _Files:_ `.github/workflows/ci.yml` and its tests, `.arc/system/rules/DEV-RULES.PROJECT.md` § Test execution. It
  follows `project:228d28ba`, which changes the same jobs' conditions.
- _Captured during:_ a look at which checks run when, 2026-12-30.
