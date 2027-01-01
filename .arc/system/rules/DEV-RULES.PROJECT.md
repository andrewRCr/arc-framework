# Development Rules (Project)

Project-specific development standards for the ARC framework. Quality gates, testing requirements,
documentation style, file organization, and architecture rules.

---

## Quality Gates

**Zero Tolerance Policy:** Every declared gate is zero-tolerance: all checks due at that commit, push, or merge
must pass. Failed enforcement holds that gate, no exceptions · `[invariant]`.

Checks and deadlines live in `.arc/system/arc-checks.yml`. `arc check` owns selection, reuse, and re-run decisions
and reports measured cost. See [Quality Gates Strategy][quality-gates] for deadline guidance.

These gate behaviors prevent misleading results:

- `lint:md:staged` certifies the **git index**, not the worktree — the false-green trap is index-versus-worktree
  bytes, not a second rule set; **re-stage after every fix**, or findings target already-corrected lines.
- Run **both** type checks before declaring types green. Vitest's esbuild transpile skips type-checking, so a
  test-only type error passes a source-only check and surfaces only at commit.
- `test:changed` must select at least one affected unit test. An empty selection is its own non-passing outcome,
  not evidence that the changed code passed; `arc check` reports it as `no evidence`.
- All supported run-mode tier and focused commands require completed cases. All-skipped selections and unmatched
  name filters are non-passing, and closing or final worker errors retain failure status.

### Size and complexity baseline

Violations that predate the size gate are recorded in `packages/arc-framework/eslint-suppressions.json`, which the
lint run reads automatically; `eslint.config.js` alone sets the thresholds.

That record is a **floor — "no worse than this" — not a backlog.** It bounds new debt; reducing what it already
holds is separate, owned work, and nothing about the record's size is a commitment.

Four behaviors decide whether the gate tells the truth:

- **Run it through the npm scripts.** Baseline keys are relative to the directory ESLint runs in, so a bare
  `npx eslint <path>` from the repository root finds no baseline and reports every recorded violation as new.
  `lint:ts` and `lint:ts:file` both run with the package as their working directory.
- **Shrink the record when you fix a recorded violation.** A run that lints the fixed file exits 2 and says to
  re-run it with `--prune-suppressions`; do so and commit the smaller record. Entries for deleted files drop only in
  a whole-project `lint:ts -- --prune-suppressions`.
- **A new violation surfaces its whole bucket.** Suppressions count violations per file per rule, never per
  line, so exceeding a recorded count reports _every_ violation of that rule in the file. Attribute by diff:
  the violations on lines the branch changed are its own, and the rest are pre-existing. The count delta
  against the recorded entry is only the minimum the gate will accept — it under-reports a change that fixed
  one violation while adding two.
- **Never re-run `--suppress-rule` to clear a red gate.** That records the new violation as permanent debt,
  which is the one thing the record exists to prevent.

The record cannot see a recorded unit growing worse at the same count, or a swap that fixes one violation of a rule in
a file while adding another of that rule there; remediation, not more gate, closes both.

### Increment feedback

Keep commits atomic, and push coherent checkpoints regularly when authorized. Keep publication, review spending, and
merge behind their existing approval boundaries.

Authorized CI qualification and retries on [standard GitHub-hosted runners][standard-hosted-runners] in this public
repository need no additional spending approval. Verify repository visibility and runner class before asserting a
monetary cost; paid runner usage retains its spending approval.

Plan wider regression runs by segment or phase, elapsed work, suite cost and known selection gaps, not by push timing.
Continue frequent automated feedback during deferred human review.

Report which checks passed for the current change and which broader tiers have not run.

At each increment boundary, run `arc check increment`, which also runs the related unit tests and local E2E tests as
feedback. Source-only changes select no E2E test. Before a push, run the E2E files the change edits and the few that
drive the changed command, once, at the version to push: `npm run test:file -- <repository-relative-e2e-tests>`. Leave
out any the increment check already ran at that version. Don't run every file a search finds, since the pull request
runs the whole tier. Reproducing a failure may take more runs.

`test:changed` never reaches integration tests, and CI runs that whole tier on every pull request that changes code or
ARC Markdown. Request it locally only when a failure after the push would cost more than the run:

```bash
arc check run test:integration:content --range
```

Report feedback failures and handle them under [DEV-RULES.ARC][dev-rules-arc] § Quality gate failure. Checks assigned
to gates still have to pass by their declared deadlines.

### Platform feedback at phase close

Windows and macOS defects otherwise surface only after merge, in `main`'s nightly whole-suite run. At each phase close
of a work unit that changes tests or platform-sensitive code (paths, processes, the file system, Git or shell
invocation, line endings), start a Windows and macOS run of that phase's changed test files and the tests that import
its changed source. Do not wait for it: carry on with the next phase and report the result at the next approval.

- List them from the package directory with `npx vitest list --filesOnly --changed <phase-start>`, and add by search
  any integration test that reaches the change through a file it reads, which no import graph shows. Each listed line
  names a project and a package-relative path: drop the project label and prefix `packages/arc-framework/` to name
  the file from the repository root. When nothing is selected, report that the phase has no platform evidence.
- When the selection is nearly the whole suite, as when the phase changes a module almost every test imports, select
  instead the phase's changed test files, the tests of its changed modules and the tests that read its changed
  fixtures. Say so in the phase report and leave the whole suite to `main`'s nightly run; this needs no stop.
- Push the phase and dispatch them on the hosted pair with `gh workflow run ci.yml --ref <branch> -f
  portability_files="<files>"`, naming repository-relative paths in at most 32,000 characters. Each platform takes as
  many of the job's seven shards as the files' recorded time needs, and a shard stops at 60 minutes. A selection that
  reaches most store suites can outgrow that, and the run's setup warns when it will: leave to `main`'s nightly run the
  files already failing there, and dispatch the rest. A local Windows runner may stand in for Windows on files that
  pass there on `main`, with the dispatch still covering macOS.
- For quick native macOS feedback during the phase, run `arc-offload --runner m4-mini-macos npm run -s test:file --
  <file>` from the repository root for one test file. The hosted macOS dispatch supplies phase-close evidence.
- When the phase changes test configuration or the lockfile, which no import graph bounds, say so in the report and
  leave the whole suite to `main`'s nightly run.

Read a red dispatch with `npm run -s portability:verdict -- <run-id>` from the branch's checkout. It matches each
failing case with `main`'s newest nightly `Full portability` run that the branch contains, and reports it as the
branch's, pre-existing with `main`'s run ID, or unattributed with the reason; cite what it prints in the phase report.
Two calls stay with the reader. When the nightly's head is not the branch's merge base, the script lists the files
changed between them beside each case: the case keeps its verdict only if none of them lies on the path it runs. A
case failing on both with different text is compared before it is called pre-existing.

A `portability_files` dispatch attests nothing (§ Hosted CI before verification attests). `ci.yml` cancels a dispatch
when another starts on the same ref, so never dispatch while a verification run is in progress on the branch, and when
a phase closes while the previous phase's dispatch still runs, dispatch both phases' files together, leaving out any
the later phase renamed or deleted.

### Hosted CI before verification attests

The local merge gate skips the `ci_only` checks, `test:integration`, `test:store` and `test:e2e` among them, and a
feature-branch push starts no CI. The pull request's own run covers them at the published head, before the merge, so
verification waits for no hosted run and dispatches none. A failure there is fixed on the open pull request; where one
would cost more than the run, request the check locally first, as § Increment feedback shows.

**A work unit with a private delivery plan still dispatches,** since its attestation and private preparation start from
that run. Once the merge gate passes, dispatch CI at the pushed verified head (`gh workflow run ci.yml --ref <branch>`).
Its verification attests only on a passing run whose `headSha` is that head, recorded by run id in the verification
record's `_Quality gates:_` entry, and in the verification commit body when verification makes one. Dispatch again after
any later code change; planning-only commits need no new run.

**A run dispatched with a diagnostic input attests nothing.** The `run_portability_pair` input runs the targeted pair
and the timing job, `portability_timing_only` runs the Linux, Windows and macOS timing job alone, `store_per_change`
narrows the store run to its per-change form, `portability_files` runs only the named files on the Windows/macOS pair,
and `run_full_portability_pair` adds the whole-suite pair for measurement.

### Test execution

Root `test:file` runs exact repository-relative files or directories given after one npm separator; broad tier and
package-local filters stay native and package-relative. Focused execution does not replace the complete selected
quality gate. Test preparation may reuse a qualifying build, but the full `npm run build` declaration gate and both
type checks remain required.

The Linux job `Portability (concurrency guards) (linux)` runs after successful setup and build on pull requests with
`heavy` CI weight and on workflow dispatches. Each night the `Full portability` workflow runs the whole suite on Windows
and macOS at `main`'s head, and `gh workflow run full-portability.yml` takes a run on demand; each completed run's
conclusion records whether its commit has a non-timeout failure the known-failures list
(`packages/arc-framework/portability-known-failures.json`) does not hold, a listed failure that has passed three
scheduled nightlies in a row, or a failing timing suite, or that the run could not reach a verdict. Green does not mean
the suite passes: the check job's summary opens with what the list excused (ADR-050). The weekly schedule and an
explicit `run_portability_pair=true` dispatch run the targeted pair and the timing job. For a platform-sensitive change
outside a work unit's phase-close process, run `gh workflow run ci.yml --ref <branch> -f run_portability_pair=true` after
pushing the branch. Check both platforms' results on the pushed head before the integration interlock. Use the pull
request's Linux results alongside the pair dispatch. The pull request's store job selects suites by reach and leaves
out the full-only conformance suites. A plain dispatch includes them in its store job and can also exercise reached
burst suites in its Linux portability job. The pair's Linux timing job covers the two store timing files.

CI's `test:store` check runs the store suites, every `store-ref-*` integration file. A pull request runs those the
change reaches. A push to `main` or a plain dispatch runs all but the timing and burst suites. This departs from the
quality-gates strategy's complete suite at the merge gate, so a suite the reach misses can fail first on `main`, after
merge. `arc check run test:store --range` gives earlier feedback on a change to the store itself. The integration tier
and the Linux pull-request portability job leave the store suites out. The Windows/macOS targeted pair selects store
suites by reach. `ARC_STORE_CHECK=full` asks for a full run, and `ARC_STORE_CHECK=every` for every suite in its per-change
form.

CI's `test:e2e:landing` check runs the landing review tests, every `landing-review-*` E2E file, on the same terms: a pull
request runs them all when it changes review or landing code, their own helpers, or build and test settings, and none
otherwise. A push to `main` or a plain dispatch always runs them all. The folders and file names that count are listed
in `__tests__/reach/landing-review-suites.json`, and a source file only they use counts too. Code that other commands
also use does not, so a break in storage or Git handling can fail first on `main`, after merge. The E2E tier leaves them
out. `ARC_LANDING_CHECK=full` asks for them all.

## Testing Requirements

**Coverage expectations:** Business logic and core libraries should have unit test coverage.
Commands are validated through integration and E2E tests. No hard coverage percentage target —
meaningful assertions over line counting.

## Engineering Standards

**Pre-public-release compatibility posture:** ARC is currently pre-public-release. Until its first public release,
unpublished project-owned contracts and development-only persisted state may change in place. Do not add
backward-compatibility aliases, migration readers, or data migrations for them; clear or regenerate development state
instead. Stored records that hold work in progress or history are not that state: they stay readable across builds
([ADR-047][adr-047]).

**External-seam enforcement test:** At a host or provider seam, claimed or demanded external authority must match the
enforcement the platform actually offers. Keep stronger exactness in ARC-controlled validation — derive the authorized
expectation, observe fresh external state, refuse mismatches, and disclose any residual race — and do not disable a
capability merely because the platform cannot enforce a guarantee ARC does not require at comparable seams. This does
not relax distrust of agent self-attestation or exactness over ARC-owned single-writer records.

**Stop routing:** ARC follows the tools it sits beside — git, the stacked-change CLIs, CI — in when to stop, what to
record, and how a continue resumes. Where they send every stop to a person, ARC routes each to the lowest layer that
can resolve it safely. The CLI takes what recorded state determines, with no stop. The agent takes what the CLI cannot
decide but one reasonable, checkable answer settles; there a typed stop carrying the facts and the continuation is the
right result, not friction. The Owner takes only what changes something a person approved or owns, or has more than
one defensible outcome with product consequences. A CLI that guesses what its continue should carry, or makes a
judgment that belongs to the agent, is a layer error; so is escalating to the Owner what the agent can settle. The aim
is to spare the agent's attention by having the CLI determine all it can, and the Owner's by having the agent take
what is reasonably safe — never to take control from an Owner who wants more of it.

**Recovery-complete refusals:** An operational refusal is incomplete unless it distinguishes terminal failure from a
recoverable stop. A recoverable refusal must preserve a safe retry or restart route, report the observed condition,
name an actionable remedy, and keep the normal success path reachable after repair. At material boundaries,
verification must cover both the refusal and successful continuation after the condition is repaired. Do not add
guard-only dead ends.

**Cost at scale:** a change, whatever its purpose, must not add work that grows with a project's history to session
start, `arc status`, `agenda`, `locus`, `inbox`, `save`, `sync` or any projection refresh, and a one-time step must cost
nothing once it has run. Growth already there ([ADR-049][adr-049]) is no license to add more. A design or completion
report that adds work there names what makes it grow (finished units, live units, checkouts, inbox entries) and what
bounds it. Test that a one-time step does nothing on a later run, including after more work finishes.
`store-cli-counts.e2e.test.ts` measures how work grows with the number of finished units, in two projects. In one it holds
nine read commands to recorded counts; raising one of those rows needs the Owner's approval, given both counts and the
reason. In the other, which has a queue, waits and old receipts, the project inbox, the queue's offer, a move and the
triage read must cost the same at both sizes. A review finding about cost names the command, what grows and the code path.

**Execution relaxation** (project-wide): the implementation work of a work unit's or Errand's
task list — code, tests, and the documentation that lands with them — may be built by a delegated agent of another
model. Planning artifacts (drafts, specs, task lists) and every judgment step stay with the primary. Ends at the
prerelease, when the Owner re-reads it, or sooner if the Owner revokes it. [DEV-RULES.ARC][dev-rules-arc] § Sub-agent
scope says what the primary still does under it.

**House comment style:** comments and doc blocks in code and tests, and in the scripts and Git hooks ARC installs, are
lowercase except for identifiers, acronyms and proper names, later sentences included. A comment of one sentence or a
fragment has no final period; one of several sentences ends each with one. A `//` comment says why, not what; a doc
block says what its export does, since lint requires one. Comments carry no dates or test history. Directives keep their
exact text, and text a program prints, such as a usage line or an error, keeps conventional capitalization. New and
edited comments follow the style; other comments change only in an area's sweep, which keeps each doc block's content
and changes only its case and final periods. The [ESLint rules README][eslint-rules] describes the lint rule and the
sweep's check.

**TypeScript standards:**

- Strict mode with `noUncheckedIndexedAccess` — no `any` types except at validated system boundaries
- Prefer explicit return types on exported functions
- Use `unknown` over `any` for external data; validate and narrow before use
- Shared helpers return only what they establish; each caller applies its own failure policy
  (never bake one consumer's "safe default" into a shared resolver — e.g. identity helpers)
- In TSDoc, add `@param` and `@returns` only where they say what the name and type do not
- Write inside the size gate rather than against it: in `src/**`, functions ≤100 lines and cognitive
  complexity ≤15, files ≤1000 lines, nesting depth and nested callbacks ≤4; in `__tests__/**`, files
  ≤1500 lines and nothing else — blank lines and comments do not count, and `eslint.config.js` is the
  authority

## Self-Hosting Defects

This repository uses ARC to build ARC, so an ARC refusal or workflow dead end may expose an unfinished or defective
control, not a final veto. Diagnose it and make safe, in-scope repairs and retries. If the repair is not already owned
or planned, propose a proportionate Errand or work-unit capture at the next natural report boundary; routing the defect
does not itself halt the present task. Continue by the narrowest sound path. Before crossing a failed ARC control,
disclose why it appears defective and what remains unverified, then obtain explicit Owner direction for that specific
workaround. Never report a failed check as passed or bypass higher-priority instructions or independently required
quality and merge gates.

## Documentation Standards

### Markdown quality

- Template-first documents with comprehensive inline guidance and framework defaults
- READMEs required for each directory
- **Line length**: 120 characters — wrap at natural phrase boundaries near the target width. Linting catches
  overflow but not underfill — consistently short lines (60-90 chars) are the more common failure than overflow.
  Bullet continuations, multi-line field values, and SESSION-NOTES entries follow the same target.

The commit check `lint:md:underwrap` checks changed indexed Markdown files without widening to the full corpus. It flags
non-final paragraph lines below 75 columns when the next word would fit within 120; it never rewrites content.

### Documentation style

- **Collaborative voice**: Commits, task lists, and project docs read as the work's author would write them — an
  author or team perspective, never a transcript of human-AI interaction. "Approved after review", "Pending
  review", "Decided to defer this" — not "The user approved the approach", "Pending user review".

- **Spelled-out terms**: `DU`, like `WU`, is internal shorthand only. User-facing surfaces (shipped prose and CLI
  output) spell out "design unit", or say "work item" where either a design unit or an Errand is meant.

- **Reference-style links**: Prefer reference-style links for cross-file references, with the definitions collected
  after one trailing `---` per file — the separator doubles as the EOF indicator, since link definitions render
  invisibly. Names are lowercase, descriptive, hyphenated (`[dev-rules]`); short links (same directory or one level
  up) may stay inline; movable ARC WU artifacts use filename-only references per [DEV-RULES.ARC][dev-rules-arc].

### Workflow prose economy

Write workflow prose for the executing session — full convention in [strategy-workflow-authoring][workflow-authoring].

### Verbs over mechanics — the framework-author degree of freedom

A mechanics-narrating line no verb covers is a **verb-gap signal** — surface it for `arc-inbox` capture.

## Commit Conventions (self-hosting)

The universal format lives in the [commit-format][commit-format] and [commit-footer][commit-footer] methods. Here
`(arc)` names no locus, since everything is ARC: the commit-message hook refuses it outside lifecycle-ceremony subjects
and names the narrower scopes to use.

## Package-Project Sync

This repo has two copies of ARC framework content: `packages/arc-framework/arc/` (authoritative
source, ships to adopters) and `.arc/` (project instance). Methodology edits to Framework files
go through the package source and sync to `.arc/` — not the other way around. Configurable files
are edited in `.arc/` (project-specific sections) or package source (framework sections); never
`cp` between copies — that overwrites project-specific overrides silently.

Pre-commit hooks catch the two mechanical failures of that rule. See [Package-Project Sync Strategy][package-sync]
for what they check, harness skill-directory drift, and template handling. The self-hosting manifest
(`.arc/system/.internal/manifest.json`) records installed files and their classifications. The package claims table
(`packages/arc-framework/init-recipe.json`) defines which files install and how they are classified.

**npm spikes rewrite the root `package.json` under workspaces:** a throwaway `npm init` / `install` run from the
repo root rewrites the workspaces root `package.json` (injecting the flattened dep tree and a wrong
`"type": "commonjs"` — this project is ESM), and `--prefix <dir>` does **not** isolate it. For an out-of-tree spike,
`cd` fully outside the repo tree (or avoid npm); recover a stray edit with `git restore package.json` before it lands
in a commit.

## Audience Boundaries

The two-copy architecture (see § Package-Project Sync) creates two distinct audiences. Content
appropriate for one is often inappropriate for the other.

### Surface taxonomy

A file's audience follows what ships, and `packages/arc-framework/init-recipe.json` alone decides what a project
installs; location in either copy does not.

**Adopter-facing** — read by users of ARC:

- every package file the recipe installs, including the package copy or template of a configurable file
- the `.arc/` mirror of an installed framework file, such as `.arc/system/rules/DEV-RULES.ARC.md`, the workflows and
  methods under `.arc/system/`, `.arc/reference/strategies/arc/**`, and `.arc/reference/templates/**`

State what is. Don't describe how the methodology arrived at its current shape, what's
in-flight, or what's coming.

**Internal-dev-facing** — read only by people developing ARC:

- this repository's own filled-in copy of a configurable file: `.arc/system/rules/DEV-RULES.PROJECT.md` (this file),
  `.arc/reference/QUICK-REFERENCE.md`, `.arc/reference/agent-briefs/AGENT-BRIEF.PROJECT.md`, and
  `.arc/reference/PROJECT-PRD.md`
- what the recipe does not install: the ADRs in `.arc/reference/adr/`, the project strategies in
  `.arc/reference/strategies/project/`, `.arc/active/**`, `.arc/backlog/**`, `.arc/user/**`, and any `notes-*.md`
  companion to a WU

These reference internal WU names, in-flight scope, transitional state, and project-internal concerns freely. ADR bodies
meet `strategy-adr-methodology.md`'s reader-independence rule; planning references stay in their Status sections.

### Leak patterns to avoid in adopter-facing content

- Transitional framing ("under the old model", "until X ships", "pre-CLI", "now hand-maintained")
- Project-internal migration concerns for ARC's own evolution ("forward-only migration",
  "backward-compat tooling")
- Forward-pointers to internal-roadmap scope (active or backlog WUs — planned or provisional) —
  adopters don't share ARC's internal roadmap
- `adopter`/`adopters` — framework-author POV on the reader. Use neutral framing ("projects",
  "teams", actor-omitted). Internal-dev surfaces keep it (their audience).

Route such concerns to internal-dev surfaces instead: WU notes for in-flight context; ADR or
PROJECT-PRD for directional decisions; project strategies for conventions that don't apply to
adopters.

### Referencing across the boundary

Adopter-facing content cannot reference an internal-only surface — an ADR, a `strategies/project/` document — because
the reader doesn't have it and the link goes nowhere. `strategies/arc/**` is packaged via `npx arc update`, so it is
bound by this too; `strategies/project/` ships as an empty surface and may reference internal material freely.
Operational rationale adopters need must stand alone in the adopter-facing source; rationale that doesn't earn that
placement stays in the ADR itself, or routes to whatever capture surface the project uses for docs-site content.

ARC concepts are domain vocabulary here when they are the change's subject. Naming this repository's work-unit or
Errand identities to narrate how a change was made remains process.

### Relationship to DEV-RULES.ARC § Documentation Boundaries

DEV-RULES.ARC § Documentation Boundaries and § Audience Boundaries above both apply, on orthogonal concerns.

---

## Capture Routing

Using `pm.mode: arc-in-git` — deferred work routes through ARC's built-in capture surfaces.
See [DEV-RULES.ARC][dev-rules-arc] § Discovered Work Routing for the full routing table.

Before capturing a dependency advisory, read [SECURITY.md § Dependency dispositions][dependency-dispositions] and
compare the finding's advisory, versions, dependency path, and usage with the recorded assessment. Do not recapture
an unchanged assessed finding; new evidence, including a compatible fix, reopens triage.

### Surface agent-side friction and idiom divergence

**Dev-internal to this repository only** — elsewhere an ARC-improvement observation is something the reader cannot
act on. Two trigger classes, both floored at systemic or likely-recurring rather than one-off trivia: **friction**
(factual — the harness or methodology made the job measurably harder) and **idiom divergence** (marked as judgment,
stricter floor — ARC departs from established industry idiom _at an observable cost_ or leaves unhandled a case the
norm covers, never aesthetic preference, and never before engaging the recorded rationale in ADRs and strategies).

**Protocol:** batch to the next natural report boundary (completion report, handoff) as one proposed line each —
"hit friction X — capture?" — never a mid-execution interrupt. On confirmation, route via `arc-inbox`. When
running unattended (deferred review), capture directly and note it in the report, so a missing approval moment
never loses the thought.

## Architecture Documentation

### Architecture Decision Records (ADRs)

Document significant architectural decisions as ADRs in `.arc/reference/adr/`. See [ADR Methodology
Strategy][adr-methodology] for decision criteria, the three-tier stability model, and amendment vs. supersession.
Number a new ADR when you write its file: after a `git fetch`, `npm run -s lint:adr -- next` prints the next number free
on every branch this clone holds.

---

[dev-rules-arc]: DEV-RULES.ARC.md
[eslint-rules]: ../../../packages/arc-framework/eslint/README.md
[quality-gates]: ../../reference/strategies/arc/strategy-quality-gates.md
[adr-methodology]: ../../reference/strategies/arc/strategy-adr-methodology.md
[adr-047]: ../../reference/adr/adr-047-keep-stored-records-readable-across-builds.md
[adr-049]: ../../reference/adr/adr-049-check-store-latency-and-work-counts.md
[commit-format]: ../methods/commit-format.md
[commit-footer]: ../methods/commit-footer.md
[package-sync]: ../../reference/strategies/project/strategy-package-project-sync.md
[workflow-authoring]: ../../reference/strategies/arc/strategy-workflow-authoring.md
[dependency-dispositions]: ../../../SECURITY.md#dependency-dispositions
[standard-hosted-runners]: https://docs.github.com/en/actions/reference/runners/github-hosted-runners
