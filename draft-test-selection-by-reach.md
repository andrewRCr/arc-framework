# Draft: Test Selection by Reach

- **Origin:** [internal]. Split from `test-suite-contention-hardening` at its draft-design on 2026-12-09; its inbound
  entries were folded below at that unit's planning pass.
- **Purpose:** Select integration and E2E tests by what a change reaches, including the files they read at run time.
- **Cohort:** `test-suite-health`. Read the cohort's shared premise: the hosted timeouts come mostly from limits sized
  for Linux and macOS, not from contention.
- **Readiness:** rough, and set aside. The savings are measured below and don't justify the build for now; nothing is
  designed yet.

---

## Measured savings

Measured on 2026-12-23 over the 130 full pull-request runs since 2026-12-12, with each test file weighted by its
recorded duration and compared with real job timings. Scripts and data: `savings-2026-12-23`, kept outside the
repository.

The baseline assumes the E2E shards are evened out first: about 135 runner minutes a run and a median wait of 15.3
minutes.

| Option                                                | Runner minutes saved a run | Median wait saved |
| ----------------------------------------------------- | -------------------------- | ----------------- |
| Store selection, with ideal import boundaries         | 12                         | none              |
| Integration and E2E, by traced reach                  | 22 to 30                   | 0.7 to 1.4 min    |
| Both                                                  | 34 to 42                   | 0.9 to 2.2 min    |

The lower traced figure selects on the modules a test loads, the higher on the code it executes. Both are estimates from
45 sampled test files.

- **Store selection.** The tier costs about 50 runner minutes when it runs in full; that is its cost, not the saving.
  Selection already skips about 30% of its time and ideal boundaries would skip about 55%. 32 of the 130 runs change
  `lib/store` itself. Cutting only the imports in `605f07bf`, with those from `lib/git` and `lib/*.ts` left in place,
  saves about 3 minutes.
- **Import closures can't select E2E.** Nearly every E2E test runs the built CLI, so following imports as `ReachGraph`
  does selects 98% of that tier's time. For integration and E2E together it saves about 8 runner minutes and no real
  wait. 175 places build a path that `ReachGraph` can't resolve, and each would need a declaration first.
- **Even traced reach stays broad.** It selects 62% of integration time and 72% of E2E time. 17 of 24 sampled E2E tests
  read over 100 shipped text files; if shipped text selected nothing, E2E would fall to 54%.
- **A backstop costs something.** A push to `main` runs neither integration nor E2E. A full run of both takes about 79
  runner minutes: about 10 hours a day on every push, against 4 to 5 saved, or 1.3 hours a day as one nightly run. The
  nightly form means the merge gate no longer runs the complete suite, which `strategy-quality-gates` asks for, and that
  decision is still open.
- **Coverage held in a backtest.** Of 23 failing test files from pull requests since 2026-12-01, traced selection would
  have run 21. One miss was a folder renamed since, the other a timing flake. Two very short tests couldn't be traced.
- **Not measured:** the value of catching integration and E2E breakage locally before a push (`fe725742`), and of a
  narrower content tier (`b7d0d092`).

The median wait rose from about 14 minutes to about 22 when #1567 added two long E2E files with no recorded duration.
`HeavyFirstSequencer` gives such a file the fallback in `PROJECT_DURATION_ESTIMATES` and starts it last. A push to `main`
skips both tiers (run 51432367282), so a new file stays unrecorded until the weekly run or a full dispatch. Evening the
shards is separate work: an Errand takes the ordering, and `test-cost-budgets` takes recording new files sooner.

### Taking this up again

`project-manager.ARC` brings the unit back after launch. Measure again first, since the shares come from two weeks of
changes and the shards and time limits will have moved. The case then rests mostly on local feedback before a push, so
price that beside the runner minutes.

### Inbound dispositions

| Entry      | Outcome                  | Where                                                               |
| ---------- | ------------------------ | ------------------------------------------------------------------- |
| `4aac5d71` | Errand, with `90b30429`  | Project inbox: `ERRAND_ID`                                          |
| `90b30429` | Errand, with `4aac5d71`  | Project inbox: `ERRAND_ID`                                          |

## Test selection by reach

- **Purpose:** Select integration and E2E tests by what a change reaches, including the files they read at run time,
  so increment feedback reaches the tests a change affects and gates stop paying for the whole tier.
- **From:** `test-suite-contention-hardening`'s split, 2026-12-09.
- **Order:** builds after `test-suite-contention-hardening` lands, since both change the same runner code. Errand
  `e61f3900` has landed: `arc check increment` runs the increment's related unit and local E2E tests. Whether a whole-suite backstop on `main` may stand in for the complete suite that
  `strategy-quality-gates` places at the merge gate is the Owner's call.

### Folded inbound entries

#### `0a5cd175` Make the suites cheaper to run at every gate, and select them by what a change reaches

- _Shapes:_ `Purpose, which widens at this work unit's first planning pass from reliability under contention to suite`
- _Created:_ `2026-10-24`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24); split from "Promote
  `test-suite-contention-hardening` from provisional to planned", whose promotion ran at the same drain, ahead of the
  Commitment Boundary's reproduction condition (Owner, 2026-10-21).

  cost as well (Owner, 2026-10-24): the cost half's evidence and options.

- _Evidence (storage-ref-backend):_ the work unit roughly tripled the integration tier. Local, same host and 12 workers
  (`notes-storage-ref-backend.md` § Final tier and job measurements): integration 207 s → 747 s (+260%), unit 20 s →
  29 s. Hosted integration shards summed about 1,120 s → 3,015 s. On the check VM the merge gate's integration tier took
  1,194 s at `50a2f12f1`, about 20 minutes, against 2.5 minutes for every other check; its summed file work was 4,777 s
  over 583 files, of which the 161 `store-ref-*` files hold 2,684 s (56%). The two native conformance files hold 695 s
  of that (`store-ref-conformance` 388 s, `store-ref-separate-conformance` 307 s, 1,128 cases each); the other 159
  `store-ref-*` files average about 12 s each, mostly spent on real repositories and remotes. Base merges added some
  growth, so not every second is the backend's. Per-file ranking: `integration-file-times-50a2f12f1.txt` under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/`.

- _Owner concern (2026-10-21):_ whether all of this is worth running at every gate. Upcoming `state-storage` members
  change `lib/store/` and `lib/git/`, so change-based selection alone would not spare them; making the suites cheaper
  would.

- _Options to evaluate:_ run one layout's full conformance per change and the other on dispatched or scheduled runs, or
  a layout-sensitive subset per change; reuse prepared repositories across the `store-ref-*` files; select the store
  suites by changed paths for work outside `lib/store/` and `lib/git/`, under `strategy-quality-gates`' rule against
  inferring coverage from imports alone; split the slowest files so shards finish closer together.

- _Taken in storage-ref-backend (A29, 2026-10-21):_ the store-ref share of those options. Prepared multi-clone
  snapshots, a declared separate-layout conformance subset with the full separate suite in one hosted dispatch before
  landing, verified value cuts, identity resolved once per ref-store operation, a split default conformance file, and
  selection of the `store-ref-*` suites by what a change reaches, at the merge gate and in pull-request CI, with full
  runs on every push to `main` and weekly.

- _Generalize (Owner, 2026-10-21):_ extend A29's selection rule to the whole suite, the `store-ref-*` selection being
  its forcing and worked instance. Audit each integration and E2E file for inputs no import graph shows (Markdown read
  from disk, spawned scripts, configuration) before it joins. `strategy-quality-gates` places the complete suite at the
  merge gate; weigh a whole-suite backstop on `main` and on schedule against that doctrine.

- _Selection precision:_ treat it as a measured goal — per-file static import closures replayed against recent merges to
  `main`. At `212f6432e` all 164 `store-ref-*` files share an 845-file closure core, and 60 of the last 80 merges would
  have reached none of them. Barrel modules such as `lib/git/index.ts` widen closures suite-wide. Scripts and findings:
  `selection/` beside the per-file ranking above.

- _Located content counted as every suite's reach (2026-10-22):_ `lib/paths.ts` sits in every store suite's closure and
  locates the packaged `arc/`, `templates/`, and `init-recipe.json`, so the store reach declaration
  (`__tests__/reach/store-suites.json`) counts them for every suite. Only the `init`, `start`, `decompose`, `user`, and
  `join` handlers call those locators; no `lib/store/` module or store test helper does. Replayed at `bfdc9cc05` through
  the store check's own selection, the last 80 merges to `main` (2026-10-15 to 2026-10-22) split 41 selecting no suite,
  38 nearly all, and 1 some; 10 of those that selected changed only packaged ARC content. Declare the finds per consumer
  rather than per locating module, or trace what each suite reads at run time, keeping any suite that drives those
  handlers on the content it reads. Replay: `replay-80.txt` under `storage-ref-backend`'s review and measurement
  evidence (kept outside the repository), `verification/measure/`.

- _Store coupling, after `storage-cutover`'s deletion pass:_ the shared core enters through the meta kind's registration
  into `lib/store/create.ts` and the in-repo backend, through the in-repo sync's import of `commands/user/save-load.ts`
  and the `lib/git/index.ts` barrel, and through the kinds' write checks (the cut map into `lib/decompose/`). The first
  two leave with the cutover's deletions. Re-measure after them; the remainder — the default ports' static
  production-registry import and the write-check imports — then reads as an Errand or a work unit.

- _Captured during:_ storage-ref-backend verification preparation, 2026-10-21.

#### `b7d0d092` Select the integration content tier by the Markdown a change reaches

- _Shapes:_ `"Make the suites cheaper to run at every gate, and select them by what a change reaches", its "Generalize"`
- _Created:_ `2026-11-10`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  bullet — already recorded there; this adds the content tier as the first case.

- _Observation:_ `test:integration:content` runs the whole integration tier (512 files, about 43 minutes of summed
  test time) whenever a change touches ARC Markdown, because integration tests read Markdown from disk and no import
  graph shows which. A one-file method edit pays the same as a sweep: on 2026-11-02 the `successor-pass-yield` Errand
  ran it twice, about 9½ minutes each on m4-mini. 387 of the 846 integration files name ARC paths somehow, so a
  reach-based selection narrows a single-file edit a lot and a broad change little.

- _Approach:_ select the integration files whose runtime reads reach the changed Markdown, plus those that read
  whole trees (init, manifest, update), in the shape of the store suites' data-driven reach check
  (`scripts/run-reach-check.mjs` with a reach file), failing closed on an unresolvable read. Weigh it against the
  routed shards the tier gains first, which cut its wall time without narrowing it.

- _Captured during:_ primary.ARC content-tier review after PR #1238, 2026-11-02.

#### `fe725742` Reach the integration and E2E tests a change affects in increment feedback

- _Shapes:_ `the buffered "Make the suites cheaper to run at every gate, and select them by what a change reaches".`
- _Created:_ `2026-11-16`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

- _Observation:_ increment feedback (`test:changed`) selects unit tests only, so a change whose effect shows only in an
  integration test goes unseen until someone runs that tier. On `cutover-flip`, a first-phase commit added a setup
  step to `.github/workflows/ci.yml` (`07dc8ef778`, 2026-11-13). `integration/classify-change.test.ts`, which parses
  that workflow's setup steps, then failed 10 cases for the next 27 commits, until a full integration-tier run two
  phases later. A new integration test from the first phase also failed on one runner only, because its output
  carried color codes, and went unseen the same way. `DEV-RULES.PROJECT` § Increment feedback asks for broader
  feedback as the affected surface grows, but nothing at a phase or segment boundary prompts it.

- _Observation:_ local E2E selection has the same gap. `test:e2e:local --changed` selects only E2E test files whose
  own inputs changed (`.arc/system/arc-checks.yml`: the E2E tree, its runner, the declaration), so a change to shipped
  Markdown never selects an E2E test that installs and reads it. On `cutover-flip`, Task 5.7 rewrote
  `decompose-work-unit.md` (`2429820e51`); `e2e/init.e2e.test.ts`, which reads the installed copy's stops, failed
  from then until a hand run two tasks later (fixed in `8f35ae9e14`), with every local check green in between.

- _Approach:_ either select integration and E2E tests by the files they read (the CI workflow, ARC Markdown and the
  installed `arc/` tree, fixtures), or have the task loop request the integration tier and the E2E files that read
  installed text at a phase or segment boundary.

- _Captured during:_ cutover-flip execution, Tasks 3.1 to 4.4, 2026-11-14 (approved capture); widened at Task 5.10,
  2026-11-14 (approved capture).

---
