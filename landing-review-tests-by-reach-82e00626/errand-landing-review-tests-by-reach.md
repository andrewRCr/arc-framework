## Description

### `[ ]` **Run the review and landing matrix tests on a pull request only when it changes that code**

- _Created:_ `2026-12-29`
- _Id:_ `652c4da6`

- _Kind:_ Improve
- _Area:_ Tests and CI

- _Observation:_ A pull request's CI run now takes 27 to 34 minutes (#1666, #1667), up from about 17, since the review
  and landing tests landed with #1664. Their 45 end-to-end files are 259 of the tier's 377 test-minutes in #1667's run,
  and the eight `landing-review-*` files alone are 102. `landing-review-singleton-after-reads` takes 22 minutes and
  `landing-review-singleton-after-limits` 18, so no even split of the eight jobs brings the slowest one below that.

- _Approach:_ Two parts, one Errand.
    1. Run the eight `landing-review-*` files on a pull request only when the change reaches review or landing code. A
       push to `main` and a dispatch by hand always run them. `test:store` already works this way
       (`scripts/run-reach-check.mjs` with `__tests__/reach/store-suites.json`), so extend that rather than add a second
       mechanism. These tests start the built CLI, so check that reach follows what the CLI runs, not only what the test
       files import. The files' own helpers and fixtures count as reaching them.
    2. Split the two longest files so that each part takes about 10 minutes or less, with no case dropped.

- _Verify:_ A change to review code, one to landing code and one to the matrix helpers each select all eight files; a
  change to unrelated code selects none, and the run says that it left them out and why. A full run on `main` executes
  every case that runs today. Compare the slowest end-to-end job before and after.

- _What it costs:_ a change elsewhere that breaks one of these tests is seen on `main` after the merge, as with the
  store suites. `DEV-RULES.PROJECT` § Test execution describes that trade for the store suites and needs a sentence for
  these.
