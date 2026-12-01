# Notes: Cutover Notes Removal

## A1 — the notes-concurrency strategy cut

The Owner decided on 2026-12-01 (1:13 pm CT) that this change takes the cut of `strategy-user-notes-concurrency.md` and
its `STRATEGY-INDEX.md` entry. Its deletion of notes sync is what makes the cut possible, and `cutover-documentation`'s
specification (§ 5) leaves the cut to this change. The approach follows the inbound capture that carried the work: cut
the strategy to the notes lock's disciplines, and retire it only once the lock leaves.

Superseded text of § Non-Goals ¶4:

> **Strategy and ADR rewrites** stay with the change that rewrites ARC's documentation to the store model,
> `cutover-documentation`. That covers the notes prose in the shipped strategies and the ADRs, `arc join`'s notes
> message, `strategy-user-notes-concurrency.md`, and `TECHNICAL-OVERVIEW.md` § Cross-Machine User State. This change
> removes only the references to the surfaces it removes (§ 1).

Superseded text of D6:

> **D6. References follow § 1's rule.** The strategy that governs user-notes concurrency
> (`strategy-user-notes-concurrency.md`) is project-internal. It still governs the notes lock D3 keeps, through its lock
> and stale-break disciplines, so it stays live doctrine. This change edits only the references in it to the surfaces
> it removes, and leaves its rewrite to the documentation rewrite (§ Non-Goals). _ADR:_ `none`, tactical.

`cutover-documentation` adds a note at the strategy's head saying that notes writes, loads, and publication refuse once
the store is imported, and that the lock's disciplines still hold. If that change lands first, the cut takes the note
with the rest: Success Criterion 11 leaves nothing in the strategy that names a removed writer.

---
