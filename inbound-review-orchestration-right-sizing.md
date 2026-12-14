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

