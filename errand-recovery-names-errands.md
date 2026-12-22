## Description

### `[ ]` **Make the post-compaction recovery audit see a session's Errands in other checkouts**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `566d6b12`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ The page `arc recover audit` prints says to stop for direction when the compacted summary claims an
  open Errand or other transient work, but the audit reads only the checkout it runs in. A session that runs Errands
  in isolated checkouts from a free primary gets "no work is open in this checkout" while `arc locus` lists its
  Errands, so the stop fires after every compaction although durable state and the summary agree. On 2026-12-08
  `guidance.ARC` continued past it twice on `arc locus` evidence.
- _Approach:_ have the audit list the transient claims the session holds in other checkouts (from the locus or the
  compaction seed), so the stop fires only when the summary and durable state disagree.
- _Captured during:_ `guidance.ARC`'s guidance queue, items 4 and 5, 2026-12-08 (Owner-approved friction capture).
