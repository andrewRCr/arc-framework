---
purpose: Establish the project documents that guide development and orient your agent.
audience: collaborative (human and agent)
---

# Workflow: Define Project

Some of these documents are loaded every session — the agent operates on whatever they say. Others
are reference material consulted during planning and architecture decisions.

**When to use**:

- **Initial setup**: After ARC verification ([01_verify-and-configure.md][init-arc])
- **Maintenance**: See [Maintaining Project Documents](#maintaining-project-documents) below

**Prerequisite**: ARC framework verified — run [01_verify-and-configure.md][init-arc] first.

---

## Project Definition

Work through these steps when setting up a new project. Each document has inline guidance —
the questions below help you think through what matters before filling it in.

### Step 1: Define PROJECT-PRD

Your project's problem statement, scope, and guiding principles — the "what" and "why" that
guide all other decisions. This is the canonical source for what the project is and why; subsequent
documents distill from it.

**Template**: [PROJECT-PRD.md][project-prd] → goes in `reference/`

**Think through**:

- What problem does this project solve? What makes the status quo insufficient?
- What's in scope? What's explicitly out of scope?
- What principles will guide decisions on this project? (3-5 named; scaffold-time TBD is acceptable.)
- Which optional sections (Mission, Design Tradeoffs, Success Criteria, References) have content worth capturing now?

Focus on product direction, not implementation — technology choices belong in
TECHNICAL-OVERVIEW (next step).

### Step 2: Define TECHNICAL-OVERVIEW

Your technology stack, architectural patterns, and technical constraints — the "how" behind
the project.

**Template**: [TECHNICAL-OVERVIEW.md][tech-overview] → goes in `reference/`

**Think through**:

- What technologies best serve the project goals?
- How is the codebase structured?
- What are the critical performance and infrastructure requirements?
- What testing and build infrastructure exists?

### Step 3: Define AGENT-BRIEF.PROJECT

Your project's executive summary for the agent — loaded every session. This distills
PROJECT-PRD (what the project is) and TECHNICAL-OVERVIEW (how it's built) into a concise
briefing: project type, primary goal, technology stack, repository layout, and common
friction points.

**Template**: [AGENT-BRIEF.PROJECT.md][agents-project] → stays in `reference/agent-briefs/`

**Think through**:

- What does the agent need to know every session to make good decisions?
- What are the gotchas that waste agent time — things not obvious from the code?
- What's the one-paragraph summary of what this project is?
- Which stack categories fit? Web apps: language, framework, frontend, database, infrastructure. CLI tools: language,
  package manager, distribution. Libraries: language, build system, test framework, documentation tool.
- Which top-level directories must the agent find quickly?
- Friction examples include tests that need a database, unexpected configuration locations, two coexisting build
  systems, and commands that require a particular working directory.

Keep it concise — this is loaded every session, not a comprehensive reference.
PROJECT-PRD and TECHNICAL-OVERVIEW carry the detail.

### Step 4: Define QUICK-REFERENCE and the check declaration

QUICK-REFERENCE records command patterns and environment context: platform tools, runtime requirements, and paths.

**Template**: [QUICK-REFERENCE.md][quick-ref] → goes in `reference/`

**Think through**:

- What command patterns does the agent need for everyday operations?
- What runtime environment is required? (containers, services, tool versions)
- What does a fresh checkout need before its checks can run? (dependencies, gitignored files such as `.env`)

Author `.arc/system/arc-checks.yml` with the person from the project's existing checks. Define each command and its real
inputs, and assign the earliest event it must pass before: `commit`, `push`, or `merge`. Leave a check's gate unset when
it should run only by id. Keep executable checks in this declaration and their standards in DEV-RULES.PROJECT.

Start the declaration with its editor reference:

```yaml
# yaml-language-server: $schema=./.internal/schemas/check-declaration.schema.json
checks: {}
```

Validate the authored declaration and inspect its selected checks before continuing:

```bash
arc check gate merge --dry-run
```

A dry run executes nothing, and a commit that changes the declaration runs every commit-gate check over all its inputs,
not only the files that commit touches; a check with `widen: false` keeps to its changed inputs. Install every tool
those checks call before committing the declaration, or the pre-commit hook cannot run them.

Each design unit runs in its own worktree, which starts with only what Git tracks, so prepare one for these checks:

- Set `worktree.post_create` in `.arc/system/arc-config.yml` to the command that installs what the checks call, such as
  `npm ci`, then check it with `arc config validate`.
- List in a `.worktreeinclude` file at the repository root, in gitignore syntax, the gitignored files a check or service
  reads, such as `.env`; a file Git does not ignore is not copied.
- Go through the rest of [Concurrent Work][concurrent-work] § What each checkout needs its own of with the person:
  services, ports, databases, and toolchain versions stay the project's to arrange.

### Step 5: Define DEV-RULES.PROJECT

Your project's quality standards and development protocols — loaded every session. The rules
specific to your codebase, tech stack, and team.

**Template**: [DEV-RULES.PROJECT.md][dev-rules] → goes in `system/rules/`

**Note on scope:** ARC already provides framework-level development methodology — commit
standards, session management, verification protocols, task execution rules — via
[DEV-RULES.ARC.md][dev-rules-arc]. This is loaded automatically each session and applies
universally across ARC projects. Your DEV-RULES.PROJECT complements this with
project-specific content: quality gate definitions, testing requirements, architecture
rules, and any project-specific protocols.

**Think through**:

- Which checks must pass before each gate's event — commit, push, and merge?
- What testing strategies will provide confidence?
- What architecture rules are specific to this project?
- Where do deferred issues go? (Capture Routing section)

<!-- arc:if pm.mode == arc-in-git -->

### Step 6: Plan Backlog

Your execution strategy — what gets built in what order, and why. Backlog stubs hold the work and its dependency chains,
and the project's direction document holds the order, each place with its reason. Add its first entry with
`arc route --to project-direction`, whose `--template` prints the shape. `arc status --project` opens with that order
and renders the project's live status below it.

**Think through**:

- What work must happen first to unblock everything else?
- What are the major phases or milestones?
- What dependencies exist between pieces of work?
- What's explicitly deferred and why?

<!-- arc:endif -->

---

## Maintaining Project Documents

Three of these documents are loaded every session — your agent operates on whatever they
say. When they drift from reality, the agent works from wrong assumptions.

**Session-loaded documents — keep current:**

- **AGENT-BRIEF.PROJECT** — when the project's scope, stack, or friction points change. Stale
  content here directly degrades every session's starting context.
- **QUICK-REFERENCE** — when command patterns, paths, or environment requirements change. Keep operational
  instructions aligned with the tools the project uses.
- **DEV-RULES.PROJECT** — when quality gates change (new tooling, retired checks, adjusted
  thresholds) or when team process evolves. Stale gates produce false confidence or false
  failures.

**Check declaration — keep executable checks current:**

Update `.arc/system/arc-checks.yml` when check commands, inputs, or deadlines change, and validate it with
`arc check gate merge --dry-run`. Committing it runs the commit gate over all inputs, as in Step 4, so install a new
check's tool first. Update `worktree.post_create` and `.worktreeinclude` with it when a check needs a new dependency or
local file.

**Reference documents — keep honest:**

- **PROJECT-PRD** — when the project's documented problem, scope, or principles shift. A
  pivot, a scope boundary redrawn, or a new constraint changes what work gets planned.
<!-- arc:if pm.mode == arc-in-git -->
- **Backlog stubs** — when a design unit's priority, commitment, or dependencies change. Stale backlog metadata
  misguides discovery of the next design unit; `arc status --project` renders it live.
- **Project direction** — when what the project wants first changes, or the reason for it. Discovery of the next design
  unit starts from that order.
<!-- arc:endif -->

TECHNICAL-OVERVIEW evolves naturally alongside the code — update it when architectural
decisions are made, not on a schedule.

---

## Next Step

Project definition is complete. Three of these documents — AGENT-BRIEF.PROJECT, QUICK-REFERENCE,
and DEV-RULES.PROJECT — are loaded by the agent at the start of every session.
<!-- arc:if pm.mode == arc-in-git -->
The rest (PROJECT-PRD, TECHNICAL-OVERVIEW) are reference material for consulting during planning and
architecture decisions. Use `arc status --project` plus backlog source artifacts for live project status.
<!-- arc:endif -->
<!-- arc:if pm.mode != arc-in-git -->
The rest (PROJECT-PRD, TECHNICAL-OVERVIEW) are reference material for consulting during
planning and architecture decisions.
<!-- arc:endif -->

<!-- arc:if pm.mode == arc-in-git -->
Clear your context and start a fresh session by invoking the `arc-session` skill (invocation
syntax is agent-specific). With no active design unit yet, session initialization enters
discovery mode: the agent renders the live project status view, checks the matching backlog
artifacts, and helps you create a PRD and task list for your first design unit. From there, the normal session rhythm —
`arc-session`, task execution, `arc-commit`, `arc-handoff` — takes over.
<!-- arc:endif -->

<!-- arc:if pm.mode == none -->
Clear your context and start a fresh session by invoking the `arc-session` skill (invocation
syntax is agent-specific). With no active design unit yet, session initialization reports the
empty state and awaits your direction. When ready to begin your first design unit, follow
[create-spec.md][create-spec] to define it from your project docs, then [generate-tasks.md][generate-tasks] for the task
list. From there, the normal session rhythm — `arc-session`, task execution, `arc-commit`, `arc-handoff` — takes over.
<!-- arc:endif -->

<!-- arc:if pm.mode == external -->
Proceed to [03_configure-external-integration.md][configure-external] to connect ARC
workflows to your tracker.
<!-- arc:endif -->

---

[init-arc]: 01_verify-and-configure.md
<!-- arc:if pm.mode == external -->
[configure-external]: 03_configure-external-integration.md
<!-- arc:endif -->
[project-prd]: ../../../../reference/PROJECT-PRD.md
[tech-overview]: ../../../../reference/TECHNICAL-OVERVIEW.md
[agents-project]: ../../../../reference/agent-briefs/AGENT-BRIEF.PROJECT.md
[quick-ref]: ../../../../reference/QUICK-REFERENCE.md
[dev-rules]: ../../../../system/rules/DEV-RULES.PROJECT.md
[dev-rules-arc]: ../../../../system/rules/DEV-RULES.ARC.md
[concurrent-work]: ../../../../reference/strategies/arc/strategy-concurrent-work.md
<!-- arc:if pm.mode == arc-in-git -->
<!-- arc:endif -->
<!-- arc:if pm.mode == none -->
[create-spec]: ../create-spec.md
[generate-tasks]: ../generate-tasks.md
<!-- arc:endif -->
