# Contributing to {project-name}

<!-- ARC Framework contributing template. Adapt this for your project:
     - Replace {project-name} and placeholder commands
     - Add project-specific sections (community channels, recognition, etc.)
     - Link to your CODE_OF_CONDUCT.md if you have one
     - See ARC docs for contributor role details -->

This project uses the [ARC Framework][arc] for development methodology. This guide covers
the ARC-specific setup and conventions you need to know.

## Quick Start

1. **Clone the repository** and install dependencies per the project README.

2. **Join as a contributor:**

    ```bash
    arc join --contributor
    ```

    This sets your role (`arc.role=contributor`) and identity, configures git hooks, and
    sets up your local environment. Use `--yes` for non-interactive mode.

3. **Verify your setup** by requesting the project's merge quality gate. All selected checks should pass on a clean
   checkout.

```bash
arc check gate merge
```

## Commit Convention

This project enforces a commit message format and a `Context:` footer via git hooks. The
format is configured in `.arc/system/arc-config.yml` — check the `commit.format` and
`commit.context_footer` settings for the active rules.

Contributors use the `contribution` context footer:

```text
feat(auth): add password reset endpoint

- Implements POST /api/auth/reset
- Sends reset email via SendGrid integration

Context: contribution (implement password reset per issue #42)
```

The `Context: contribution (...)` parenthetical is freeform — describe what the contribution
addresses (issue reference, feature name, bug description).

## What to Know

**Maintainer-managed records:** task lists, work status, and planning artifacts are ARC records managed by
project maintainers. ARC projects them into `.arc/active/` and `.arc/backlog/`, which Git ignores, so a contribution
never carries them.

**Quality standards are the same** for contributors and maintainers — linting, type checking,
tests, and build verification all apply equally. CI enforces these on every PR.

**Branch from the base branch** (typically `main`) for your work. Check `.arc/system/arc-config.yml` → `branch.base` for
the project's integration branch.

**Personal planning is supported, optionally.** If your contribution is substantial enough to benefit from ARC's full
planning pipeline — plan docs, PRDs, task lists, shift lifecycle, handoffs — you can run it entirely in your personal
workspace at `.arc/user/{identity}/`. Git ignores this workspace, so its records stay out of your code branch and pull
request. `arc sync` asks before it first publishes saved working memory, personal inbox entries, and scratch files to
the designated state remote. Anyone with read access to that remote can read the published records. The contributor
briefing (`.arc/reference/agent-briefs/AGENT-BRIEF.CONTRIBUTOR.md`, loaded automatically for contributor-role sessions)
explains the personal workspace and the session workflow. For casual contributions, personal planning is optional.

## Pull Request Guidelines

<!-- Customize for your project's PR conventions, review SLA, etc. -->

- Reference relevant issues in the PR description
- Ensure all quality gates pass (CI will verify)
- Keep changes focused — one concern per PR
- Add tests for new functionality

---

_This project uses the [ARC Framework][arc] for human-AI development collaboration.
Contributors work on project code while maintainers manage the development pipeline._

---

[arc]: https://github.com/andrewRCr/arc-framework
