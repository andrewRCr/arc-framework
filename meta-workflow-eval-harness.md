# Metadata: workflow-eval-harness

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Light`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `draft-workflow-eval-harness.md`
- **Task List:** [none]

- **Current Workflow:** `draft-design`
- **Last Completed:** Planned stub created from the release-gates behavioral-evaluation capture.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** draft-design § Draft in the resolved level — bring every round's results and the audit method into the draft, then settle its § Open

- **State at Handoff:** `5ab9fc702ce616a731f1eef6d2b1ad870d3d21ce`
- **Commit at Handoff:** `03ae737e69882b749e931cf0ef2151d8a86cfe8c`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

No task list yet. Before the draft can close:

1. Bring the results into the draft; none are in it yet: the plain-agent screen, the three comparisons on the planted
   handoff mismatch, batch 1, the price-weighted view of real sessions, and the check of the plan reviews' unmatched
   findings.
2. Write the audit method into the draft as the unit's approach: session records first, then a plain-agent screen,
   then a retest in real context where the error is costly, then a cut with a named tripwire, with the screen run
   again at each model change. The retest, a session started from a real compaction summary with the cut text, is not
   built or tried.
3. Settle the draft's § Open, drain the inbound record, then continue `draft-design` through readiness, review and
   approval, and create the follow-on unit `workflow-eval-coverage`.

### Blockers

- No trial may start without a new approval from the Owner: every approval given so far is used up. Drafting is not
  blocked.

### Additional Context

- Read `context/README.md`, § Resume here, in this unit's run folder first. The folder is outside the repository, at
  `runs/workflow-eval-harness/` in the host's agent-files area for this project. It holds the approvals, usage limits,
  other sessions' requests and every result; `analysis/where-tokens-go.md` there is the price view.
- The method has registered a loss: with two sections removed, 9 of 10 fresh sessions left a planted handoff mismatch
  out of the opening report, against 0 of 10 with the full text. The same text moved behind a pointer lost nothing in
  8.
- A clean result does not show a cut is safe: no failures in ten sessions still allows a true rate near one in four.
  Only a failure without the text is decisive.
- Use the price-weighted figures only. The first, token-count version overstated ARC's commands, because it counted a
  whole shell command as an `arc` command when one appeared anywhere in it.
- Batch 1 fired two rules, on the design conversation and on the plan review. The Owner held both while the token and
  truth checks ran, and neither has been acted on or released.
- Three ideas from the closing discussion are routed: the rule for where a rule loads, to `loadset-composition`'s
  inbound list (`99b485b7`); a light entry point for short tasks (`709733cd`) and a rules audit for projects
  (`bbbe60fb`), to the personal inbox.

---
