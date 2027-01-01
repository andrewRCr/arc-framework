# ARC Framework Technical Overview

This document outlines the technical architecture of ARC Framework — the technology choices, component structure,
and infrastructure that shape how the project is built and maintained. Both human contributors and AI agents
reference this to make decisions consistent with the architecture.

> [!IMPORTANT]
> **Update Discipline.** This document updates on two triggers — never on cadence.
>
> - **Organic**: When a PR surfaces conflict or ambiguity against documented architecture, components, or
>   infrastructure (a new pattern doesn't fit any documented component; recorded tooling commands don't match
>   reality; a directory structure has drifted), resolve it here as part of that PR. The conflict is the signal.
> - **Event-driven**: Tech-stack changes (language or framework added or retired), major refactors (component
>   boundaries redrawn), dependency upgrades (significant version jumps), or infrastructure shifts (new
>   deployment target, build-system change, CI/CD reshape). These edits ride a dedicated commit with rationale.
>
> Cadence-driven reviews are not used; they drift the document from real decisions.

## 1. Overview

The ARC Framework is a development methodology for human-AI collaboration, delivered as documentation and a CLI
tool. The methodology is expressed as workflows, templates, strategies, and constitutional documents. The CLI
(`@arc-framework/cli`) manages installation, configuration, and updates of these files in adopter projects.

_Key characteristics:_

- **Hybrid project** — Documentation system (`.arc/`) plus TypeScript CLI (`packages/arc-framework/`)
- **Template-first** — Rich, copy-ready documents with inline guidance and framework defaults
- **Self-hosting** — Framework development follows its own ARC methodology, providing continuous real-world
  validation of workflows and conventions
- **Customization surfaces** — Adopters override behavior without forking via `arc-config.yml` (project settings),
  `system/methods/` (overridable defaults), and `system/arc-checks.yml` (project checks and their deadlines)

## 2. Architecture Components

### Deployable Template System (`.arc/`)

Git tracks the installed framework, project configuration, and project reference material. ARC also uses `.arc/`
to project records from the store into ignored, untracked files. The directory contains these five surfaces.

- **Constitutional rules** (`system/rules/`) — `DEV-RULES.ARC.md` (methodology rules) and
  `DEV-RULES.PROJECT.md` (per-project standards). These define the baseline behavior contract.
- **Project-level rendered documents** (`reference/` root) — `PROJECT-PRD.md`,
  `TECHNICAL-OVERVIEW.md`, `QUICK-REFERENCE.md`. Rendered once at `arc init` / `arc join` from `.template.md`
  sources; adopter-owned thereafter.
- **Reference material** (`reference/`) — `strategies/` (codified pattern guidance, indexed by
  `STRATEGY-INDEX.md`; `arc/` ships with the framework, `project/` is team-created), `adr/` (architecture
  decision records), `research/` (technical research with lasting reference value), and `templates/` (artifact
  skeletons).
- **System layer** (`system/`) — `workflows/` (numbered lifecycle workflows plus supplemental ones), `methods/`
  (overridable defaults), `agent-briefs/` (session-init orientation by role), `githooks/`
  (commit message validation), `arc-config.yml` (flat key-value project settings), `skills/`
  (canonical skill sources rendered to harness-specific subdirectories).
- **Work surfaces** — The default nested layout projects this checkout's work under `active/current/` and selected
  peers under `active/in-flight/`, grouped by kind. `backlog/` projects planned and provisional work, live cohort
  documents, and the project inbox. `completed/` projects archived work by quarter (`YYYY-qN`). Use
  `arc status --project` for live project status and readiness.

### CLI Package (`packages/arc-framework/`)

The `@arc-framework/cli` npm package — a TypeScript CLI that installs, updates, and manages ARC framework files
for adopters, plus inspects and orchestrates state in existing installations. Published under the
`arc-framework` npm organization.

- **Entry point**: `src/cli.ts` — Commander-based
- **Build**: tsup (ESM output, Node ≥24 target, shebang injection, declaration files)
- **Tests**: Vitest with three test tiers (unit / integration / E2E)
- **Templates**: `arc/` is the canonical source — bundled into the package at build time. `src/templates/` holds
  CLI-internal resources (user templates) not in `arc/`

_Command surface — three categories:_

- **Lifecycle** — Install, join, and refresh ARC in projects
- **Inspection** — Probe installed state: identity, configured settings, active work, file diffs, commit history
- **Orchestration** — `arc save` persists projection edits. `arc sync` exchanges store records and then handles the
  branch leg. `arc release` validates and audits interlock-gated Git operations.

See `arc --help` for the full command list.

_Architecture_ — standard three-layer CLI with downward data flow (`cli → commands → prompts + lib`):

- **`src/lib/kernel/`** — Bottom-of-graph runtime contracts: Zod-backed shared schema vocabulary, a versioned
  registry, extensible error primitives, and byte-stable canonical-data utilities. Kernel
  modules import only Node builtins and approved external libraries; every other CLI layer may depend downward on
  the kernel.
- **`src/lib/`** — Pure logic and injectable utilities (render, hash, manifest, git, files). No direct side
  effects — filesystem and process dependencies are passed in for testability.
- **`src/commands/`** — Command handlers. Orchestrate lib modules with real dependencies.
- **`src/prompts/`** — Interactive UI via @clack/prompts. Collects input, feeds it to commands.
- **`src/cli.ts`** — Entry point. Commander routing, dispatches to command handlers.

Lib modules compose horizontally (e.g., `files.ts` imports `render.ts`) but never reach up to commands or prompts.

### Customization Surfaces

Three orthogonal mechanisms let teams adapt ARC without forking:

- **`arc-config.yml`** — Flat project settings for branch protection, hooks, PM mode, session-entry refresh, and
  store layout and backing destination. Developers set autonomy interlocks in Git config. State publication follows
  the clone's state remote roles. The project settings live in `system/arc-config.yml`.
- **Methods** (`system/methods/`) — Per-file overridable defaults for codified behaviors (commit format, test-first
  assessment, session state, branch format, and similar). Each method ships a default and an override slot; teams
  replace the default in place. See `system/methods/README.md` for the full set.
- **Check declaration** (`system/arc-checks.yml`) — Project-owned checks with commands, dependency inputs, explicit
  environment inputs (`environment_inputs`), runner eligibility (`runner: true`), and earliest event deadlines.
  `arc check` resolves selection and content-based reuse; hooks, workflow requests, and CI use the same declaration.

Project strategies, workflows, and domain rules supply additional content channels. Project workflows may run
beside ARC workflows and use methods; ARC supplies no supported workflow-step insertion or tracker notification
mechanism. QUICK-REFERENCE tool commands and harness-native lifecycle hooks retain their separate roles.

### Cross-Machine User State

The store keeps each identity's inbox, working memory, and saved personal documents under `refs/arc/user/<identity>/`.
Eligible checkouts project them under `.arc/user/<identity>/`. `arc save` persists edits locally, and `arc sync`
exchanges saved project records and the current identity's personal records with the designated publisher, and
refreshes project records from any read sources, before its separate branch leg. Personal records publish once the
person has answered for the clone and the state remote's address. Work-unit handoff travels with the
work unit's meta. `arc handoff write` records its Session Context and Next Action for the next session. See
[State Storage][state-storage] for remote roles and edit rights.

### Release Wrappers

`arc release commit` and `arc release push` are interlock-validating wrappers around `git commit` and
`git push`. Each invocation validates configured commit/push-interlock state before executing and writes a
per-invocation audit entry regardless of opt-in. With `arc.releaseOptedIn: true` plus harness allowlist entries,
the wrapper additionally bypasses the per-invocation harness prompt for workflow-driven invocations — the
canonical commit/push path under workflow guidance. Off-workflow commits use raw `git` even when opt-in is on.

### Self-Hosting Review Gate

Self-hosting integration runs one configured review loop through the shipped `arc review` command tree. Standard
review resolves one ordered source per pass. The `delegated-agent` source uses the local prepare/attest/resume boundary,
while `coderabbit-pr` and `codex-pr` use the hosted request/await/settle boundary. Fix checks run locally on
`delegated-agent`; hosted sources run complete passes with bare provider commands. After material fixes, a local fix
check converges before another hosted pass. Chunking and source resolution return typed actions, so the workflow
dispatches mechanics without reconstructing provider state or asking which source to try next.

The CLI owns deterministic mechanics: immutable target and guidance bindings, ordered safe fallback, bounded awaiting,
result normalization, thread settlement, and, for an Errand or a design unit landed as one pull request, the comparison
that decides whether a read still covers a head that moved. The operating agent owns bounded judgment about finding
disposition. A delivery stack's member keeps its review applicability stop, where the Owner may first choose a fresh
local check of the movement; typed continuations carry verification and complete-review routes. Confident in-scope
choices proceed and are disclosed; mutations, durable commitments, material uncertainty, exceptional cost, and final
integration remain human-authorized.

For an Errand or a design unit landed as one pull request, the host's merge verdict decides whether a merge can go
through (ADR-054). ARC reads it after the base and review closure, before the ask and again before it sends the merge,
and once more after it lifts a draft lock. Three branch rules decide before that verdict: one that requires the latest
base calls for a base merge, and a merge queue, or a merge method the branch forbids, stops the merge. ARC's other
readings of the branch's rules, checks and reviews explain a hold, and decide only where the branch requires no check.
The approval covers the pull request, its target branch, the exact head and the merge method, with the unit's record and
settlement or the Errand's claim and lane. A failed check or read keeps it.

When `merge.lock: draft` is enabled, the final exact candidate head may invoke `arc merge lock release` only from
the combined disposition and integration interlock. An Errand's lock can also be lifted on its own, on the approver's
direction, so that a missing review can be asked for. Draft-state lock is a per-PR structural hold on host
mergeability; provider evidence and merge authorization stay separate — the integration interlock remains the sole
merge authority.

## 3. Infrastructure

_Runtime & environment:_

- **Version Control**: Git (primary runtime dependency)
- **Node Engine**: ≥24 (declared in `packages/arc-framework/package.json`)
- **Development Environment**: Cross-platform (Windows/WSL/Linux/Mac), all work at repo root
- **Package Manager**: npm with workspaces — root `package.json` delegates build / test / typecheck to the CLI
  workspace at `packages/arc-framework/`

_Language & build:_

- **TypeScript**: Strict mode (`noUncheckedIndexedAccess`), ES2022 target, Node16 module resolution. The two type
  checks use TypeScript 7 through `src/scripts/run-typecheck.ts`: one source process and five test shards.
  TypeScript 6 remains for compiler-API tooling, typed linting and declaration generation.
- **Runtime contracts**: Zod 4 is the runtime-schema and static-type authority; plain discriminated unions
  represent success and failure outcomes
- **Git process execution**: execa 10 provides the ESM-native subprocess runtime behind the injectable Git executor
- **Build**: tsup — ESM output, shebang injection, declaration generation

_Testing & quality tooling:_

- **Test Framework**: Vitest — unit, integration, and E2E test tiers
- **Documentation Linting**: markdownlint-cli2 (pinned local) — `npm run -s lint:md`
- **Code Linting**: typescript-eslint (strict-type-checked) — `npm run lint:ts`
- **Shell Linting**: shellcheck (system-installed) — `npm run lint:sh`

_CI & configuration:_

- **CI/CD**: GitHub Actions (`.github/workflows/ci.yml`) — markdown linting, TypeScript type checking, test
  suite, build verification, template structure validation, internal link checking
- **Merge gating**: `ci-ok` rolls up the CI job results. CI computes `weight` so docs-only changes or already-verified
  code trees can skip heavy code/test/portability work while keeping documentation lint. A change to ARC prose or other
  content the integration suite reads still runs that suite, which runs at merge rather than at push. With
  `merge.lock: draft`, work-unit PRs open locked (draft) and release only at the lifecycle-ready exact-head interlock.
  `.github/CODEOWNERS` names the code owner of every path. Planning and backlog grooming save state to the ARC store.
- **Runners**: every Linux job runs on GitHub-hosted `ubuntu-latest`, and the scheduled portability pair adds
  `windows-latest` and `macos-latest`. The repository is public, so no job routes to a self-hosted runner while fork
  pull requests run CI. The repository variable `ARC_CI_VITEST_MAX_WORKERS` retunes Vitest's worker count without a
  code change.
- **Configuration**: `.markdownlint-cli2.jsonc` for lint rules, `.gitattributes` for line ending normalization,
  `tsconfig.json` for TypeScript, `tsup.config.ts` for build, `vitest.config.ts` for tests

## 4. Testing Infrastructure

### CLI Package Testing

- **Framework**: Vitest
- **Execution**: `npm test` (routine unit + integration lane), `npm run test:full` (all projects),
  `npm run test:unit` (unit projects only)
- **Structure**: Four Vitest projects across three isolation tiers:
    - **Unit** and **unit-mocks** (`__tests__/unit/`) — Functions and modules, including temporary filesystem
      fixtures; no child processes, real builds or git repositories beyond the explicit legacy spawn allowlist.
      Mock-heavy files are isolated in their own project.
    - **Integration** (`__tests__/integration/`) — Real module interactions, git repositories and child processes
    - **E2E** (`__tests__/e2e/`) — Full CLI invocation against real (temporary) git repos
- **Command**: `npm test` (unit + unit-mocks + integration); `npm run test:full` also includes E2E

See `strategy-testing-methodology.md` for TDD decision tree, tier boundaries, mocking rules, and vertical-slice
workflow.

### Workflow Evaluations

`evals/` tests what no static check can: what an agent does when it follows ARC's workflows and rules. It runs jobs with
a real model in a contained copy of a project and scores what happened. It runs only when a person starts it, never in
CI, and nothing in it ships or is used by an `arc` command.

- **Harness**: a Python package, `python3 -m evals.harness`, that uses the standard library only. It builds ARC from the
  commit under test.
- **Tool set**: the runner (Coder Eval), the Claude Agent SDK with its Claude Code, and every package they need are
  pinned with their hashes in `evals/requirements.lock`. They install into a work folder outside the repository.
- **Containment**: Linux only. It needs bubblewrap and `socat`, nested unprivileged user namespaces, and a memory limit
  on the whole run.
- **Its own tests**: `python3 -m unittest discover evals/tests`, with no model call. They are outside the declared
  checks.

`evals/README.md` says how to run it, how to add a job and what a result can't show.

### Quality Gates

- **Markdown linting** — `markdownlint-cli2` with zero-tolerance policy
- **TypeScript type checking** — TypeScript 7 through `src/scripts/run-typecheck.ts`, with strict mode: `typecheck`
  runs one source process and `typecheck:test` runs five sequential shards. TypeScript 6 remains for tooling.
- **Code linting** — typescript-eslint (strict-type-checked) and shellcheck
- **Test suite** — Vitest with all tests passing
- **Build verification** — tsup produces working CLI output
- **CI validation** — GitHub Actions validates all gates on push and PR
- **Check execution** — `checks.runner` in machine-local `~/.arc/config.yml` names the subprocess adapter for
  `runner: true` checks; a missing key retains native execution. ARC owns selection, fixed input capture, reusable
  passes, and results; the adapter owns dependency preparation, admission, placement, execution, and settlement.
- **Event deadlines** — The commit gate, push gate, and merge quality gate require declared checks to pass before
  their respective events. Increment and segment requests provide earlier feedback; verification and attestation
  requests force fresh results at their required scope.

---

[state-storage]: strategies/arc/strategy-state-storage.md
