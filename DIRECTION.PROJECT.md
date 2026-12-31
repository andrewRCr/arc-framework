# Direction: the project's order

_What this project wants, in order, each with the reason for its place. ARC shows where the work stands, so don't write
that here._

- _Order confirmed:_ `2026-12-31`

## Ready for outside eyes by the end of February

- _Why here:_ The working deadline: it orders everything until then.
- _By:_ `2027-02-28`
- _Done when:_ the repository, its docs and the roadmap page are presentable, the package installs cleanly in a new
  project, and CI on `main` is green
- _Id:_ `62625c46`

### A shared project inbox, in use

- _Work:_ `shared-inbox-model`
- _Why here:_ Work worth doing sits where everyone can see it. Several later pieces build on it.
- _Id:_ `ab351229`

### Approve a change once, and ARC merges it when it's clean

- _Work:_ `errand-merge-release`
- _Why here:_ Every small change asks for a second yes today. This removes the most waiting for the least work.
- _Id:_ `53c91c28`

### Routine errands run with fewer stops

- _Work:_ `autonomy-levels`
- _Why here:_ The two entries after it build on the level it sets.
- _Id:_ `db4e9b7c`

### Routine review fixes on an errand need no ask

- _Work:_ `errand-review-release`
- _Why here:_ Review rounds are the stops left once errands have a level.
- _Id:_ `46daf1ab`

### No stop at every commit in a new project

- _Work:_ `interlock-release-refinement`
- _Why here:_ Without it, an errand cleared to run on its own still stops at each commit in a fresh install.
- _Id:_ `da407283`

### Evals that catch ARC getting worse

- _Work:_ `workflow-eval-harness`
- _Why here:_ Later changes to ARC's instructions can be checked against them, starting with the entry below.
- _Id:_ `4c00b8b5`

### A lighter session start

- _Work:_ `loadset-composition`
- _Why here:_ The first cuts to what every session reads, each checked for what it would lose.
- _Id:_ `8cae62c0`

### An npm page that says what ARC is

- _Work:_ `cli-readme`
- _Why here:_ The page is blank today, and the prerelease is the next version to appear on it.
- _Id:_ `4ad9897d`

### A prerelease that installs cleanly in a new project

- _Why here:_ A fresh install shows what this repository can't, while there is still time to fix it.
- _Id:_ `113d41be`

### A merge ask only when the host would accept it

- _Work:_ `host-policy-evidence`
- _Why here:_ A retry shouldn't cost a second approval.
- _Id:_ `055a01ee`

### A recorded confirmation before a merge

- _Work:_ `merge-confirmation`
- _Why here:_ Some teams need someone to say on record that they read the change. It rests on the entry above.
- _Id:_ `d35decd8`

### ARC says what the project is steering toward

- _Work:_ `goal-aware-direction`
- _Why here:_ So an order has a reason, and the reason sits beside the work.
- _Id:_ `d9a59c3b`

### Teammates see a start at once

- _Work:_ `errand-queue-lists`
- _Why here:_ So two people don't start the same entry. It follows the shared inbox.
- _Id:_ `61b6e6fe`

### Small tasks reviewed by default

- _Work:_ `partial-errand-review`
- _Why here:_ A project with light branch protection gets no review of its small changes today.
- _Id:_ `e3bde5e7`

### A short, clear first install

- _Work:_ `skill-infrastructure-cleanup`
- _Why here:_ It changes what the docs describe, so it comes before they're rewritten.
- _Id:_ `de808781`

### Commands that look like one tool

- _Work:_ `cli-presentation`
- _Why here:_ The docs show command output, so it comes before they're recorded. What a newcomer runs first counts most.
- _Id:_ `45bbf457`

### Current docs

- _Work:_ `docs-content-sweep`
- _Why here:_ Written once, after the changes above, so it starts late on purpose.
- _Id:_ `a9d4905e`

### A public release, with a README, a roadmap page and the eval results

- _Why here:_ The last step: each describes what has landed by then.
- _Id:_ `de1950ee`

### Stacked pull requests that recover when one changes

- _Work:_ `delivery-rebuild-continuity`
- _Why here:_ Large changes land in smaller steps. The deadline holds without it.
- _Id:_ `c464e91c`

### Large reviews split by ARC, not by hand

- _Work:_ `chunk-scope-binding`
- _Why here:_ Splitting by hand works, slowly. The deadline holds without it.
- _Id:_ `f363ecb5`

## Green `main` on Linux, Windows and macOS, every night

- _Why here:_ Until it holds, a green night means nothing new broke, not that everything passes.
- _Done when:_ the whole suite passes on all three, three nights in a row, with nothing excused and a time limit
  counted as a failure
- _Id:_ `6a3e4920`

### Time limits set from measured times

- _Work:_ `test-suite-contention-hardening`
- _Why here:_ Most of what still fails is a test cut off by a limit set by guess.
- _Id:_ `56750f85`

### The remaining Windows and macOS failures, fixed file by file

- _Why here:_ Each fix takes a case off the list of known failures, which has to be empty.
- _Id:_ `7213578e`

## ARC in use beyond this repository

- _Why here:_ Next after February. Use elsewhere is what shows whether ARC works for anyone else.
- _Done when:_ a few other repositories run ARC from the published package
- _Id:_ `1a90b3f0`

### Stored state that is safe to carry elsewhere

- _Work:_ `storage-ref-release-hardening`
- _Why here:_ Due before the first other project moves onto an installed ARC.
- _Id:_ `9b0aba9e`

### ARC's files pass another project's Markdown checks

- _Work:_ `adopter-markdown-contract`
- _Why here:_ Due before that move if the prerelease shows a problem, and otherwise beside the settings work below.
- _Id:_ `39839274`

### A first other project on an installed ARC

- _Why here:_ The first real test of the package outside this repository.
- _Id:_ `39937cda`

### Squash merges and rewritten branches, fully supported

- _Work:_ `history-policy`
- _Why here:_ Squash is common in practice, so it shouldn't slip.
- _Id:_ `ea76c3b5`

### What waits on what, as data

- _Work:_ `work-item-relations`
- _Why here:_ The recommender and the status view both read it.
- _Id:_ `1f42f87f`

### ARC suggests what to start next, and why

- _Work:_ `next-work-recommender`
- _Why here:_ It turns this order and those relations into an answer.
- _Id:_ `1f2adca5`

### Design units run with fewer stops

- _Work:_ `unit-scoped-review`, `merge-ready-and-design-delegation`
- _Why here:_ Larger work gets the levels errands have by then.
- _Id:_ `124b02e3`

### One contract for what the CLI prints

- _Work:_ `cli-output-contract`, `composable-workflows`, `loadset-composition`
- _Why here:_ Designed together: how instructions load and what commands print meet at session start.
- _Id:_ `4a2a77c9`

### Knowledge documents an agent finds when it needs them

- _Work:_ `knowledge-architecture`
- _Why here:_ It builds on how instructions load, so it follows that set.
- _Id:_ `74dbefe0`

### One review protocol, local and hosted

- _Work:_ `review-source-authority`, `review-activity-contracts`, `review-request-contracts`
- _Why here:_ Each finishes a step the next one needs.
- _Id:_ `a9495548`

### A review's history, its setup and its guidance, finished

- _Work:_ `planning-review-records`, `review-root-placement`, `review-evaluator-launch`, `review-guidance-cut`
- _Why here:_ What right-sized reviews left for later.
- _Id:_ `e2d3f684`

### Large changes corrected and observed after they're split

- _Work:_ `delivery-correction-convergence`, `delivery-observe-attest`
- _Why here:_ It follows stacked pull requests in use, which show what is needed.
- _Id:_ `c8d8945a`

### Settings and customization with clear roles

- _Work:_ `config-storage-architecture`, `customization-arch-realign`
- _Why here:_ Easier to change before many projects have settings of their own.
- _Id:_ `7684a237`

### Settings that can be renamed safely

- _Work:_ `config-migration-registry`
- _Why here:_ Small. Due before the first setting renamed after the prerelease.
- _Id:_ `d283db24`

### Planned work ready before anyone starts it

- _Work:_ `wu-lifecycle-state-model`, `operational-state-docs`
- _Why here:_ Work can wait, fully planned, until someone has time for it.
- _Id:_ `bed97592`

### A project status view with one standard

- _Work:_ `roadmap-tooling`
- _Why here:_ It draws the relations above, so it follows them.
- _Id:_ `e5ed96e2`

### ARC's own files read from the package

- _Work:_ `framework-core-from-package`
- _Why here:_ An update stops touching files in every project.
- _Id:_ `25881ea2`

### Code and stored names that say "design unit"

- _Work:_ `internal-naming`
- _Why here:_ The visible names are done. Older records stay readable, so it can wait.
- _Id:_ `fa0d09eb`

### Rules for splitting a large design

- _Work:_ `decomposition-doctrine`
- _Why here:_ To be read again against the store and the new review rules before it resumes.
- _Id:_ `972d8882`

### Quieter routine messages

- _Work:_ `operational-advisory-registers`
- _Why here:_ Worth having once several sessions run side by side elsewhere.
- _Id:_ `cc264c0a`

### ARC on native Windows

- _Work:_ `storage-native-windows-bulk-transport`
- _Why here:_ Due before anyone uses ARC there.
- _Id:_ `82edade8`

## No outcome

### Keep a merge approval when only the base was merged in

- _Work:_ `merge-approval-carry`
- _Why here:_ Worth building only if repeated approvals prove common.
- _Id:_ `6b44958a`

### Several sessions share one set of errands

- _Work:_ `errand-launchpads`
- _Id:_ `82f5042f`

### Someone else can take over stalled work

- _Work:_ `stalled-work-handover`
- _Why here:_ Matters once a team uses ARC.
- _Id:_ `3c64155e`

### Evals for every rule and more models

- _Work:_ `workflow-eval-coverage`
- _Why here:_ Until then, a rule whose loss would be costly stays loaded.
- _Id:_ `887db077`

### Tests selected by what a change reaches

- _Work:_ `test-selection-by-reach`
- _Why here:_ The measured saving is small.
- _Id:_ `5d7a2bbe`

### Start planned work from any checkout

- _Work:_ `stub-mint-to-launch`
- _Why here:_ To be read again against the store before it resumes.
- _Id:_ `35cef0c3`

### The old storage path removed

- _Work:_ `cutover-in-repo-removal`
- _Why here:_ Nothing uses it. It only costs upkeep.
- _Id:_ `c180caa4`

### A checkout that holds only what one person works on

- _Work:_ `projection-narrowed-views`
- _Why here:_ Matters at a larger team's size.
- _Id:_ `b1b4cfab`
