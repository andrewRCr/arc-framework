## Description

### `[ ]` **Adopt the Owner's house comment style in arc-framework's own code, never as ARC guidance**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `16f3e1a5`

- _Hold rationale:_ deferred at the 2026-12-02 drain as an Errand series (one rule-and-tooling Errand, then one per
  area), as its own candidate home says; `project-manager.ARC` ranks the held pool.

- _Candidate home:_ an Errand series, not a work unit: one rule-and-tooling Errand, then one Errand per area.

- _Observation:_ The Owner (2026-12-01, 8:13 and 8:16 am CT) wants the comment style of their other repositories adopted
  as an internal house style across arc-framework, CineXplorer, TaskFocus and arc-offload: "purely a house style
  internally, though ARC could enforce that for repo work itself, just not for users/adopters"; and (8:34 am) "I don't
  want to leave the one largest repo out of step stylistically with every other repo of mine". The style (mod-dev's):
  code comments and docstrings are lowercase except proper nouns, acronyms and identifiers; a one-sentence or fragment
  comment has no final period, and a comment of several sentences punctuates all of them; comments say why, not what; no
  dates or test history. Measured on `main` at c2d3569eb3 (heuristic, one count per comment): about 20,600 `/** */` doc
  blocks, 3,900 `//` comments and 260 shell comments, about 2% already in style. The bundled `dist/cli.js` keeps
  comments, so a built-hash check cannot prove a comment-only change.

- _Approach:_
  - The rule-and-tooling Errand adds the rule to `.arc/system/rules/DEV-RULES.PROJECT.md` § Engineering Standards
    (internal-dev-facing under its § Audience Boundaries; never in `packages/arc-framework/arc/**`) and the tooling: a
    token-identity check (source with comments stripped is token-for-token identical, via TypeScript's scanner), a check
    that flags changed words matching identifiers in the repository, and a custom ESLint final-period rule beside
    `arc/module-doc-comment`. ESLint's `capitalized-comments`, with an ignore pattern, is switched on per path as each
    area is swept.
  - Each area's Errand opens only when no open branch or active task list names that area, and lands one at a time with
    full Errand review; whether comment-only changes earn a lighter path is `review-orchestration-right-sizing`'s
    question.
  - Two calls are the Owner's: `project-manager.ARC` recommends that doc blocks keep their content (the sweep changes
    case and final periods only, and "why, not what" applies to `//` comments), since lint requires a doc block on every
    exported function; and whether the shell scripts and Git hooks installed into adopters' checkouts are restyled
    (their edits go through package source and sync).
  - A cheaper model makes the edits only as `DEV-RULES.ARC` § Sub-agent scope allows today: under an explicit,
    user-approved relaxation.

- _Sequencing:_ the rule-and-tooling Errand after the post-canary correction series lands and the Owner settles the
  doc-block call. The sweep after `naming-conventions`' rename sweep: that sweep is on the release path and is itself
  repository-wide, so the comment sweep follows it rather than collide, and before then the in-flight branches (the
  correction series and the four storage follow-ons) cannot absorb a repository-wide comment diff. Ideally before the
  public release, never gating it. `project-manager.AO` holds the cross-repository plan; the other repositories proceed
  on their own.

- _Captured during:_ `project-manager.AO`'s cross-repository comment-style plan, 2026-12-01; placed by
  `project-manager.ARC` at the Owner's ask (8:34 am).
