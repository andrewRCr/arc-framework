# Inbound

## Inbound

### `[ ]` **Check two review-policy cases from the host-strictness audit against this unit's design**
- _Shapes:_ `when review is required, when a complete re-review is, and when local checks must rerun`
- _Created:_ `2026-12-14`
- _Id:_ `eb55ffd7`

- _Observation:_ audit of `main` at `2e79aaaa37` (2026-12-14), audit claims, unverified: (1) standard review and
  complete re-review come from ARC's routing policy (`review-gate/policy/routing.ts` about 216–245, the `full-final`
  rule), not from the project's configuration, and a recommended review that can't run stops progress; (2) verification
  and review fixes force local checks, sometimes twice, though `arc check` holds a qualified result for the same inputs.
- _Approach:_ the Owner (2026-12-14, 11:44 am CT): follow the project's configuration where ARC is stricter by its own
  choice, keeping this repository's chosen non-author review. Say which parts this spec already settles, and fold or
  route the rest; anything that widens the charter is a scope call for the Owner.
- _Captured during:_ `project-manager.ARC`, the host-strictness audit, 2026-12-14.

### `[ ]` **Let the fix-check round recommendation stop on findings that only add one more member to a hand-written list**
- _Shapes:_ `§ D2.13 — Reading a planning review's counts`
- _Created:_ `2026-12-15`
- _Id:_ `896c87cd`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ In `cutover-notes-removal`'s task-list review, fix-check rounds did not converge on hand-written lists
  and procedures. Pass 1 ran 15 rounds on Task 6.3's cleanup procedure, and pass 2's held-code boundary drew findings in
  six looks running, each round finding the next missing member or unhandled Git state. `adversarial-review` recommends
  another round after any verified material fix, and its sustained non-convergence rule reaches the Owner only once one
  cause recurs across three looks. What converged was stating the boundary by an existing rule (spec § 4) with the
  census completing its list, or turning procedure branches into run-time stops for the owner.

- _Approach:_ in the exit gate, treat a material finding that adds one member to a list a stated rule and a census
  already govern as fixed by pointing at the rule, and recommend stopping rather than another round.


- _Captured during:_ `cutover-notes-removal` generate-tasks, 2026-12-01 to 2026-12-03.

