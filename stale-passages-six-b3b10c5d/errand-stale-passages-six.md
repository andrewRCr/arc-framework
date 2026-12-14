## Description

### `[ ]` **Correct six stale or garbled passages in the shipped workflows, methods and strategies**
- _Created:_ `2026-12-10`
- _Id:_ `68050ec5`

- _Observation:_ read during the design-unit wording sweep, and older than it:
    - `in-flight-scope-check.md` § Data input describes `arc active in-flight` as reading identity-filtered remote refs
      and pull requests, and step 1 gives every entry a `branch`. The command takes membership from the store, and an
      entry may have no branch (`lib/git/in-flight-store.ts`). Step 2 already calls it store-backed.
    - `drain-inbox.md`'s opening says the handoff between design units dispatches the drain. `session-handoff.md` does
      not mention it.
    - `adversarial-review.md`, at the owning stage's `high` level: "Follow loop and readiness again before a fresh loop"
      has lost the name or link of what to follow (`aa0d6894f2`).
    - `run-errand.md`, after a target movement: "request complete pass the review status offers" lacks "the".
    - `strategy-work-organization.md` writes `Class` values in lowercase throughout. The stored values are `Light`,
      `Heavy` and `Novel`.
    - The same strategy's heading "`Spec` field generalizability" covers the `Design` field.
- _Approach:_ correct each against the code or the document it names, in both copies, with the install hashes. Start after
  `naming-conventions` merges, since it changes the same lines. `run-errand.md` and `adversarial-review.md` are held at a
  recorded size, so offset any growth there.
- _Captured during:_ `naming-conventions`, the prose sweep. The Owner approved the capture, 2026-12-10, 11:57 am CT.
