## Description

### `[ ]` **Pass a named review source through a stacked delivery's status**

- _Created:_ `2026-12-22`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which is changing the same file
- _Id:_ `0f715b31`

Someone checking whether a named hosted source reviewed a stack can be told review is settled based on local reviews,
even after the head moves.

- _Observation:_ `arc review status --source <id>` on a stacked delivery reads each pull request's review state without
  the named source (`status-composition.ts`, the `deliveryTargets.map` call to `readDischarge`), and applies the name
  only to a pull request still outstanding. A single pull request's status passes it through (`status-singleton.ts`).
  At a local review's own commit the name was therefore already ignored. Since #1580 it is also ignored after the head
  moves: with a plan that lists `codex-pr` first and reviews that ran locally, naming `codex-pr` now answers settled,
  where it used to ask for the hosted review. The merge checkpoint names no source, so it is not affected.

- _Approach:_ decide what a named source means for a pull request whose review another source already settled, then
  pass it to every read the answer covers, and to the work-unit form of the discharge reader. Test the default, the
  local source and a hosted source by name on a two-member delivery after a head move that changes nothing reviewed.

- _Files:_ `scripts/review-gate/status-composition.ts`, `scripts/review-gate/policy/hosted-reservation-discharge.ts`.

- _Captured during:_ Errand `settled-local-pass-discharge` (#1580), deferred at its second complete review pass.
