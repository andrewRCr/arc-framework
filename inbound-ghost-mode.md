# Inbound

## Inbound

### `[ ]` **Declare ghost mode's two families in the ref conformance fixture when it places them**
- _Shapes:_ `its § Settled inputs, "The split" and "The profiles".`
- _Created:_ `2026-10-11`
- _Id:_ `072484f2`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: ghost-mode`), housekeep drain (2026-10-11).


- _Observation:_ the ref backend's conformance fixture runs with no exclusions beyond the reference backend's, but for
  `project-machinery` and `constitution`, which stay tracked in the standard profile and get a ref only when ghost mode
  stores them (`profiles` in `FAMILY_REGISTRY`) (`draft-storage-ref-backend.md` § Decisions, Verification).

- _Approach:_ when ghost mode places the two families on refs, it adds them to the ref fixture's declared families.

- _Captured during:_ `storage-ref-backend` draft close, 2026-10-10.

### `[ ]` **Wire the state-remote designation's ghost cases, so a ghost install never designates the code remote**
- _Shapes:_ `` its § Coordination, "`storage-ref-backend` — the state remote's per-clone designation and the local-only ``
- _Created:_ `2026-10-11`
- _Id:_ `eb26891d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: ghost-mode`), housekeep drain (2026-10-11).

  backend (C7)", and § Settled inputs, "The install profile".

- _Observation:_ in `storage-ref-backend`'s designation rule, a tracked pointer to a backing repository makes the
  store's own remote the only candidate, so nothing sets `push` on the code remote or asks about it. Ghost mode's
  local-only pointer, read from `config-storage-architecture`'s per-machine tier, and a ghost install without one take
  the same rule, since ghost storage is always the separate directory (D19) (`draft-storage-ref-backend.md` § Decisions,
  Layouts and remotes).

- _Approach:_ wire both cases with the install profile and the per-machine pointer, and add their tests beside the
  ref backend's "who designates, case by case" integration tests.

- _Captured during:_ `storage-ref-backend` draft close, 2026-10-10.

### `[ ]` **Take pull-request titles and bodies off ghost mode's inventory, and split the surface-language rewrite**
- _Shapes:_ `§ Open, "The footprint inventory" (pull-request titles and bodies), and § Settled inputs, "Making it true"`
- _Created:_ `2026-10-15`
- _Id:_ `d4dba9c1`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: ghost-mode`), housekeep drain (2026-10-15).

  (the `DEV-RULES.ARC` rewrite).

- _Observation:_ `pull-request-surface-policy` makes pull-request titles and bodies meet D19 by default, before ghost
  mode lands, so it is the inventory row's answer. It rewrites the pull-request half of `DEV-RULES.ARC` § Commit and PR
  surface language; the commit half and the boundary ADR stay with ghost mode.

- _Approach:_ record the row as answered by `pull-request-surface-policy`, and scope the rule rewrite to commits.

- _Captured during:_ `pull-request-surface-policy` draft-design close, `draft-pull-request-surface-policy.md` §
  Coordination (2026-10-14).

### `[ ]` **Carry or contest the commit-pinned design link as content under D19 in the boundary ADR**
- _Shapes:_ `§ Settled inputs, "Making it true" (the boundary ADR).`
- _Created:_ `2026-10-15`
- _Id:_ `15ecc4fb`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: ghost-mode`), housekeep drain (2026-10-15).


- _Observation:_ `pull-request-surface-policy` replaces the `Design:` field with one line in `Notes for Reviewers`
  linking the design document in the pull request's diff (the tracked spec before the cutover, the D18 export after) by
  a commit-pinned permalink. It reads that link as content rather than an ARC artifact reference, for the one artifact
  that exists to be reviewed, and adds the matching exception to `DEV-RULES.ARC` § `.arc/` artifact references. That is
  its own reading of D19, not the contract's.

- _Captured during:_ `pull-request-surface-policy` draft-design close, `draft-pull-request-surface-policy.md` §
  Coordination (2026-10-14).

### `[ ]` **Correct the claim that the Release Notes Entry is the pull-request body's input**
- _Shapes:_ `§ Settled inputs, "Making it true" ("the Release Notes Entry ... is the ready input for the pull-request`
- _Created:_ `2026-10-15`
- _Id:_ `8f4a51b4`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: ghost-mode`), housekeep drain (2026-10-15).

  body").

- _Observation:_ D19 (`spec-storage-contract.md`) and ghost mode's draft both call the Release Notes Entry the body's
  input, but `integrate-work-unit.md` opens the pull request at step 1 and composes that entry at step 5. Both are
  composed from the same facts and neither derives from the other. D19 is shipped text, so the correction belongs here.

- _Approach:_ correct the draft's line, and state the sibling relationship in the boundary ADR.

- _Captured during:_ `pull-request-surface-policy` draft-design close, `draft-pull-request-surface-policy.md` §
  Coordination (2026-10-14).

### `[ ]` **Update the delivery filename example now that D19 corrected it**
- _Shapes:_ `§ Settled inputs, "Making it true" (the inventory's first example).`
- _Created:_ `2026-10-15`
- _Id:_ `07cce552`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: ghost-mode`), housekeep drain (2026-10-15).


- _Observation:_ The draft says delivery's pull-request body names the design by its `draft-*` filename
  (`lib/delivery/materialization.ts`). D19 corrected that: `describeDeliveryMemberPresentation` renders a
  caller-supplied `designReference` and constructs no filename. The leak is the supplied reference, and
  `pull-request-surface-policy` changes `deliver-stack.md`'s guidance to omit it until delivery adopts the pinned link.

- _Captured during:_ `pull-request-surface-policy` draft-design close, `draft-pull-request-surface-policy.md` §
  Coordination (2026-10-14).

### `[ ]` **Validate commit messages across a pull request's range in CI, under the footer policy**
- _Shapes:_ `§ Settled inputs, "The footer policy".`
- _Created:_ `2026-11-10`
- _Id:_ `90f4866d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ commit messages are validated only client-side, in `commit-msg`, so a commit made without hooks
  reaches the pull request unchecked. The TypeScript validator now ships in the installed CLI (`arc check
  commit-msg`), so CI can run the same module over the range rather than duplicate the grammar. The footer grammar
  changes under ghost mode (register row "The `Context:` footer grammar…", owner `ghost-mode`), so a range check built
  before it would be rebuilt.

- _Approach:_ build it with the footer policy; settle whether each commit or the pull request title is authoritative
  under the repository's merge method, and how a CI checkout degrades.

- _Captured during:_ `quality-gate-hooks` draft close, 2026-10-07 (first captured during `commit-message-submission`
  design review).

