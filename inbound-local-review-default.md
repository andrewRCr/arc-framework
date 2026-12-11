## Inbound

### `[ ]` **Change the parts that assume the frontline lane if its removal lands first**
- _Created:_ `2026-12-10`
- _Id:_ `20954b7d`

- _Observation:_ No order is set between this unit and `frontline-lane-removal` (`project-manager.ARC`, 2026-12-10). If
  this unit lands first, nothing here changes. If the removal lands first, six passages assume a lane that is gone. The
  removal keeps the lane field, with `standard` the one value written.
- _Approach:_ If the removal is on `main` when this unit activates or merges it: the spec's non-goal "The frontline
  review lane stays" lapses, and with it the claim that the lane's verbs, settings and records are unchanged. D2's rule
  stands, but the refusal it quotes ("frontline invocation override cannot be applied to the standard lane") is reworded
  or goes with the lane, so quote what the code then says. D4's origin limit stands, with "before either lane" read as
  before the review. In the task list, drop the case that rejects `review-off` on the frontline lane; leave the native
  frontline pass judgments out of `resolveLocalPolicyTarget`'s other callers, so only the lane read remains; and take
  the frontline stop out of the stops that precede `delivery-member-local-review`, which leaves the author review and
  the pending response. The config and setup-text reread in both units' coordination stands.
- _Captured during:_ `frontline-lane-removal`'s fifth design review (the Owner, 2026-12-10, 12:15 pm CT)

### `[ ]` **Re-point the task list's verification pointer to `verify-design-unit.md`**
- _Shapes:_ `the task list's verification task (line 401 at the sweep's landing)`
- _Created:_ `2026-12-11`
- _Id:_ `230bcee6`

- _Observation:_ `naming-conventions` landed on 2026-12-11 (#1511, `a66eed069b`). The task list's executable pointer to
  `verify-work-unit.md` names a workflow now at `design-unit-lifecycle/verify-design-unit.md`, and other current
  references follow the renames ("design unit", `reference/agent-briefs/`, `test-sequencing`, `INBOX.USER.md`).
  Stored values such as `Current Workflow` keep their spelling.
- _Approach:_ update the pointer before this unit's verification; update other current references when the record is
  next worked, leaving dated history as written. On resuming, update the checkout as the sweep's landing notice says
  (`notes-naming-conventions.md` § Landing notice, in `.arc/completed/2026-q4/46_naming-conventions/`).
- _Captured during:_ `project-manager.ARC`, forwarding the sweep's landing notice to parked units, 2026-12-11.

