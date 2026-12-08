## Inbound

### `[ ]` **Five rule-wording tests pin passages that restate the CLI or duplicate a method (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `8dd7f7dd`

- _Observation:_ The guidance audit cut 30.3 KB from scratch copies of `DEV-RULES.ARC`, `DEV-RULES.PROJECT` and
  `AGENT-BRIEF.ARC` at `bab79775fd`: every line it classed as restating a check or command, mechanically enforceable,
  procedure a command could own, or a duplicate of text loaded at the point of use. It then ran the 44 test files that
  mention those rule files against the cut copies. 1,237 of 1,248 tests still passed. The 11 failures:
  - ten in `__tests__/integration/dev-rules-contracts.test.ts`, five tests each run over the shipped and the installed
    copy: "routes to a live unit's inbound list only when its lifecycle admits the concern", "bases inline routing on
    record edit rights and allows planning before the work branch exists", "allows fragment-only links and bars paths
    into fixed as well as movable projections", "requires a commit before task close only for tracked changes", and
    "limits ceremony timing to authored meta content and lets task close maintain capture links";
  - one in `__tests__/e2e/init.e2e.test.ts`, "installed markdown passes linting", most likely link definitions the
    cut left unused (not diagnosed).
  The five pinned passages are the routing table that `route-discovered-work` repeats, the `.arc/` reference rules
  that end "A save refuses a record write that adds a link breaking these rules", and the task-list and meta rules
  that `arc task close` and `arc save` enforce.

- _Approach:_ these five are prose pins over behavior a command owns. Test the command's refusal or the method's
  table once, and drop the pin, so the prose can shrink without a test change. The other 1,237 tests show how little
  of the suite depends on the wording of the passages the audit would cut.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file; the cut was
  made in a scratch clone and merged nowhere.
