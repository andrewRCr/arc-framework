## Description

### `[ ]` **Commit a hand-resolved base merge without a prior Owner approval unless the resolution is a design question**
- _Created:_ `2026-12-08`
- _Id:_ `5dba2d8a`

- _Decision:_ the Owner, 12:54 pm CT 2026-12-08 ("yes"), in `draft-design.ABHM`: this rule lands as an Errand through
  `guidance.ARC`, and `applicability-by-head-movement` retires. The Owner's test (11:42 am): "what matters is if's the
  equivalent of a design fork ... these things could combine in more than one way, with behavior consequences that are
  nontrivial".

- _Rule:_ at the integration checkpoint, a hand-resolved base merge commits without a prior Owner approval unless the
  resolution is a design question: more than one defensible resolution, differing in something a user, a test or
  another unit would see. Whether the resolution combines both sides or lets one yield does not decide it. The session
  names the alternatives it set aside and why each is strictly worse; where it cannot, it stops and asks.

- _Edits,_ in the package source, then synced to the laid copies:
  - one sentence in `DEV-RULES.ARC` § Review-Increment Invariant, so the third excepted operation ("a typed base
    reconcile ...") takes a hand-resolved reconcile on the typed reconcile's terms;
  - one arm in `integrate-work-unit.md` Step 10, which today ends at `conflict / stop`.

- _Disclosure and read:_ the resolution is disclosed and read at the applicability stop that already follows the push,
  where `assess-evidence-applicability.md` favors the movement check for "a merge whose resolution departs from Git's
  automatic merge". No read before the push is built. One Owner ask where there are two today.

- _Workaround home:_ working-memory `3edf4733`'s stop for approval before the commit is what this replaces; its by-hand
  merge steps stand until `history-policy`'s `90907993` lands. Its edit is the Owner's to approve in this Errand.

- _Not in scope:_ any ADR edit. The carry rule stays as binding design in `review-orchestration-right-sizing`, whose
  build delivers the ADR-029 amendment. The review classifier's path filter is that unit's inbound `ec5588f8`.

- _Captured during:_ `project-manager.ARC`, from `draft-design.ABHM`'s retirement, 2026-12-08.
