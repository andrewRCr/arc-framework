## Description

### `[ ]` **Stop an inbound `arc sync` from merging a different remote branch**

- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `06d11042`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ F2 `2.3/sync-inbound-upstream` (`src/handlers/sync.ts:618`, major): an inbound sync can merge a
  different remote branch than the checkout's own. The defect predates the flip on `main`.

- _Approach:_ merge only the branch's own upstream (or refuse with a remedy when it is ambiguous); cover a checkout
  whose upstream differs from its name.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's
  dispositions 2026-11-27 4:57 pm CT); row F2 in `~/dev/agents/arc-framework/runs/cutover-flip/review-residue.md`;
  routed by `project-manager.ARC` from `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entry 46.
