# .arc — ARC Framework

Development methodology for human-AI collaboration. ARC structures how you and your AI agent
plan, execute, verify, and preserve context across work sessions — expressed as markdown
documents that work with any agent platform.

## Getting Started

After running `arc init`, restart your AI agent and run the `arc-setup` skill to walk through
verification and project definition. See the [Getting Started guide][getting-started] for the
full installation and setup walkthrough.

## Directory Structure

```text
.arc/
├── active/                    # Active work items' stored records, projected into this checkout
│   ├── current/               # This checkout's work item: meta-*.md, draft-*.md, spec-*.md, tasks-*.md, companions
│   │                          # (directly under active/ when layout.active is flat)
│   └── in-flight/             # Other active work items selected by this checkout's in-flight view or pins
│       ├── design-units/<slug>/ # Design units, grouped apart from Errands
│       └── errands/<slug>/    # Errands
├── backlog/                   # Future work, present once a stub, the project inbox or the project's order exists
│   ├── DIRECTION.PROJECT.md   # The project's order of work, with the reason for each place
│   ├── INBOX.PROJECT.md       # Decided Errand-shaped work that waits for someone to start it
│   ├── provisional/<slug>/    # Captured design-unit stubs, not yet committed-to
│   └── planned/[<cohort>/]<slug>/ # Committed-to design units, optionally grouped by cohort
├── completed/                 # Completed work by quarter, present once something is archived
├── reference/                 # Stable, long-lived documentation
│   ├── QUICK-REFERENCE.md     # Environment context and command patterns
│   ├── agent-briefs/          # Agent briefings loaded at session-init (ARC, PROJECT, CONTRIBUTOR variants)
│   ├── strategies/            # Codified implementation patterns
│   │   ├── arc/               # Framework methodology (ships with ARC)
│   │   └── project/           # Your project-specific patterns
│   ├── adr/                   # Architecture Decision Records
│   ├── supplemental/         # Supporting investigations and research
│   │   ├── analysis/          # Internal investigation and synthesis
│   │   └── research/          # External technical research
│   └── templates/            # Document and configuration templates
├── user/                      # Personal workspace: each developer's working memory, inbox, and scratch files
└── system/                    # Agent-facing operational files
    ├── arc-config.yml         # Project settings (base branch, protection mode)
    ├── rules/                 # Development standards and domain rules
    ├── methods/               # Reusable workflow behavior
    ├── .internal/             # Managed hooks, scripts, and canonical skills
    │   ├── githooks/          # Git hook scripts
    │   ├── harness-hooks/     # Agent harness lifecycle hooks
    │   ├── scripts/           # Shared support scripts
    │   └── skills/            # Canonical skill definitions
    └── workflows/             # Development process workflows
        ├── arc/               # ARC framework workflows (setup, session lifecycle, supplemental)
        └── project/           # Project-specific workflows
```

## Learn More

- [Getting Started][getting-started] — installation, setup, and first session
- [How ARC Works][the-framework] — session lifecycle, skills, and task execution
- [Document Audiences][audiences] — who reads what in `.arc/`
- [Updating ARC][updating] — file classifications and update behavior

---

[getting-started]: https://andrewrcr.github.io/arc-framework/getting-started/
[the-framework]: https://andrewrcr.github.io/arc-framework/the-framework/
[audiences]: https://andrewrcr.github.io/arc-framework/the-framework/#document-audiences
[updating]: https://andrewrcr.github.io/arc-framework/reference/updating/
