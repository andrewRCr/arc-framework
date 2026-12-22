# Strategy: Package-Project Sync

**Purpose:** Document the two-copy architecture, edit flow rules, and safeguards that prevent
content drift between the package source (`packages/arc-framework/arc/`) and the project
instance (`.arc/`). Project-level strategy — not shipped to adopters.

**Scope:** Files under `.arc/reference/` and `.arc/system/` that have counterparts in the
package source. Does not apply to `active/`, `backlog/`, `user/`, or `completed/` —
those are project-owned with no package counterparts.

---

## Two-Copy Architecture

This repo has two copies of the ARC framework content:

| Copy                 | Location                      | Role                                                                         |
| -------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| **Package source**   | `packages/arc-framework/arc/` | Authoritative. What adopters receive via `arc init` and `arc update`.        |
| **Project instance** | `.arc/`                       | Rendered output of the package source, plus project-specific customizations. |

The package source is what ships. The project instance is a self-hosted installation — this
project uses ARC to develop ARC. Edits to methodology content must flow through the package
source to reach adopters.

### Harness skill directories

The harness-local skill directories (`.claude/skills/`, `.codex/skills/`, `.gemini/skills/`, and their siblings —
all gitignored) are a third, derived surface. `arc update` regenerates them deterministically from the canonical
`SKILL.md` sources under `system/.internal/skills/`, so adopters get a fresh copy on every update. This repo does
not run `arc update` against itself. Instead, each skill in its `.claude/skills/` and `.codex/skills/` is a link to the
same checkout's canonical skill in `.arc/system/.internal/skills/`, so a harness reads the current text.

`npm run setup` makes those links in each harness folder that exists: it links a missing skill and replaces a copied
skill folder or a link that resolves elsewhere. A linked checkout copies the primary's harness folders when it is
created. After a canonical skill is added, or when a skill's behavior surprises you, run `node scripts/link-skills.mjs`
in the primary. To repair other checkouts in the same run, name `.` for the primary alongside their paths, as in
`node scripts/link-skills.mjs . <checkout>...`: once any path is given, the script links only the checkouts named.
Never hand-copy a `SKILL.md` into a harness folder: the copy stops following the canonical text.

## Edit Flow Rules

Edit direction depends on file classification (per [strategy-file-classification.md][file-class]):

| Classification    | Edit direction    | Rationale                                                                             |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------- |
| **Framework**     | Package → `.arc/` | `.arc/` copy should match package. Edits here are methodology changes that must ship. |
| **Configurable**  | Both (by section) | Framework sections from package; project-specific sections in `.arc/` only.           |
| **Scaffolded**    | `.arc/` only      | Project-owned after init. Package has template, `.arc/` has rendered content.         |
| **Project-Owned** | `.arc/` only      | No package counterpart exists.                                                        |

**When uncertain which copy to edit:** Default to package source for anything in `reference/`
or `system/` that isn't clearly project-specific content. Check the manifest
(`.arc/system/.internal/manifest.json`) for classification.

**When `.arc/` has a better version** (intentional edit not propagated): Check `git log` on
both copies to confirm the `.arc/` edit was intentional. Propagate to package source. If
ambiguous, ask.

**Configurable file sync — never `cp`.** Schema, key, or comment changes that need to land in
both copies of a Configurable file must be applied with targeted edits, not `cp`. Configurable
files diverge by design: the package source carries template defaults; the `.arc/` instance
carries this project's overrides. A blind `cp` from package to instance silently regresses
every project-specific value (`branch.protection`, interlock policies, custom `hooks.*_patterns`, etc.).

**To propagate a schema change correctly:**

1. Edit the package source first (the change ships to adopters via `arc update`).
2. Edit `.arc/` separately with the same diff, preserving the project-specific lines untouched.
3. Verify with `diff <package-copy> <instance-copy>` — the remaining diff should show only
   project overrides, never schema, key, or comment differences.

The `cp` shortcut is the highest-frequency failure mode for Configurable files. The pre-commit
hook (see Safeguards) catches it at staging time, but the blast already touched the working
tree by then. Use targeted edits from the start.

## Template Counterparts

8 files in the package use a `.template.md` suffix, stripped at init time. One contains
`<!-- arc:if -->` conditionals resolved during rendering:

| Template file                   | Conditions          |
| ------------------------------- | ------------------- |
| `02_define-project.template.md` | pm.mode (10 blocks) |

**Editing template files:** When editing a workflow that has a `.template.md` counterpart,
edit the template in the package source. The `.arc/` rendered copy reflects this project's
config (`team.mode: false`, `pm.mode: arc-in-git`) — conditional blocks for other modes are
absent. Don't copy `.arc/` content back to the template without re-adding the conditionals.

The remaining templates use token substitution, static rendering, or scaffold/configurable installation semantics;
they contain no conditional blocks. `init-recipe.json` is authoritative for template membership.

## Safeguards

### Pre-commit hook (automated)

`scripts/check-package-sync.sh` is declared at the commit gate and dispatched by ARC's hook. Its supplied paths,
checked index, exported base, and merged-in parents define the content range. Two checks use `manifest.json`
classification:

1. **Framework wrong-direction** (warning): a Framework file is selected in `.arc/` without its
   package-source counterpart also selected.
2. **Configurable blind-`cp`** (error, blocks commit): a Configurable file in the checked index is
   byte-identical to its package-source counterpart after diverging at the exported base. Files already identical
   at that base do not trigger. Content inherited from a merged-in parent is accepted, and an override that an
   incoming parent's two copies already removed is not attributed to the base.

**What it catches:**

- Wrong-direction edits to Framework files (editing `.arc/` instead of package source).
- Blind `cp` of Configurable files from package source to `.arc/` (clobbers project overrides).

**What it can't catch:**

- Editing package source without syncing to `.arc/` (reverse direction — less dangerous,
  caught on next `arc update` self-test).
- Section-level drift within Configurable files where the file remains non-identical to the
  package source (too nuanced for byte-equality).
- Manual `cp` then manual partial-edit that leaves the file non-identical but still missing
  some overrides. Same nuance gap as the previous bullet — discipline > tooling here.

### Install audit (automated)

`npm run -s lint:arc:install` runs at the commit gate over the checked index. Besides the package's install claims and
links, it checks each `pristine_hash` in `manifest.json` against the content the package now installs. `arc health` and
`arc update` read that hash as the file's unmodified default. A stale one makes an unmodified file look modified, or hides
the baseline an update merges from.

- **Repair:** run `npm run -s manifest:hashes` and stage the manifest. `render:framework`, `format:tables` and
  `format:prose` record the hash of each Framework copy they write, so the repair is needed mainly after editing a copy
  by hand or merging.
- **Merges:** two branches that edit the same file conflict on its hash. Take either side, then run the repair.
- **What it can't check:** a Configurable file this project has customized. Its hash names the package content the copy
  last took in, which its text cannot show, so the audit and the repair both leave it alone. Update it by hand once the
  copy carries the package's change.

### DEV-RULES.PROJECT guard (session-loaded)

A short section in DEV-RULES.PROJECT reminds every session that methodology edits go through
package source. Points here for the full architecture.

### Hook separation pattern

Project checks live in repository scripts and `.arc/system/arc-checks.yml`. Husky delegates to ARC's pre-commit hook,
whose universal dispatcher reads that declaration. The project-specific check implementations remain outside the
Framework hook shipped to adopters.

## Documentation Architecture

**Strategy documents** and **ADRs** serve complementary roles in ARC's documentation system:

| Aspect     | Strategy documents                            | ADRs                                                      |
| ---------- | --------------------------------------------- | --------------------------------------------------------- |
| Content    | Synthesized approaches to problem domains     | Specific decisions made at a point in time                |
| Style      | "How we think about X"                        | "What we chose for X situation"                           |
| Mutability | Updated as understanding evolves              | Immutable once the accepting change merges (supersession) |
| Origin     | Extracted from multiple experiences/decisions | Raw material that can inform strategies                   |

Multiple related ADRs may reveal patterns worth extracting into a strategy. This separation
operationalizes a widely-recognized principle: ADRs should remain point-in-time records, not
evolve into prescriptive design guides. See [ADR Methodology Strategy][adr-methodology] for
the full ADR lifecycle.

## File Inventory

The package claims table (`packages/arc-framework/init-recipe.json`) defines which files install and how they are
classified. The self-hosting manifest (`.arc/system/.internal/manifest.json`) records the resolved install inventory
and each file's classification. Manifest paths are relative to `.arc/`.

[File Classification Strategy][file-class] explains how each classification determines update behavior.
`framework-sync.test.ts` checks the manifest against the resolved claims and verifies installed Framework files
against rendered package sources. The install audit checks the recorded hashes.

---

[file-class]: ../arc/strategy-file-classification.md
[adr-methodology]: ../arc/strategy-adr-methodology.md
