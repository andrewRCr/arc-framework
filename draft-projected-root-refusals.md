# Draft: projected-root-refusals

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `4e331186`, `d9d0ffea`.
- **Purpose:** Settle what every projected root guarantees at a symbolic-link ancestor and at a refused path, including
  what a retirement refusal names.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Decide whether every projected root re-checks a symbolic-link ancestor just before a write

Captured as `4e331186`.

- _Observation:_ Projection writes into `active/` and `backlog/` check for a symbolic-link ancestor only when the
  command selects the path, through the shipped link boundary (`readProjectionLinkBoundary`). The swap's move into
  place, a move aside, a folder created, and a mode changed do not check again just before they change the path, so a
  link made at or above a projected path during a command can redirect that write outside the checkout.

- _Approach:_ `projection-team-scale`'s amendment A2 added that just-before-change check for archive paths only (Owner,
  2026-11-19 6:48 pm), and its amendment A17 withdrew it, so no projected root has it now. Decide whether the check
  belongs in the shared change primitives for every projected root, and if so add it there, a refusal stopping the work
  on that path, reported, while the command finishes its other paths.

- _Scope cut:_ after its review fix check 8, `projection-team-scale` defers here any later finding about a folder link
  or nested checkout inside the archive, unless it loses an edit or writes outside the checkout (Owner, 2026-11-20
  10:51 am). Design those refused-path guarantees once, for every projected root, with the change primitives.

- _Files:_ `swap.ts`, `aside-moves.ts`, `lay-folder.ts`, and the mode change in `lib/store/projection/`.

- _Also:_ twelve of the 19 findings open at `projection-team-scale`'s look 32 ask that a denied `stat`, a missing
  parent, or a directory at a cleanup name hold one path while siblings continue. `main` stops the command with the
  error and loses nothing. Decide them here with the link-ancestor question (evidence folder
  `projection-inherited-hazards-2026-11-24`, § Also inherited).

- _Case to decide:_ a refresh's store-read refusal at a moved archive record (`refresh.ts`): whether the old path stays
  in place until the record can be laid at its destination.

- _Captured during:_ `projection-team-scale`'s design amendment A2 (prepublication review).

### Name the refused folder, not a nested checkout's `.git` internals, in a retirement refusal

Captured as `d9d0ffea`.

- _Observation:_ The retirement walk descends into a nested checkout (`engine-walk.ts` does not stop at a folder holding
  `.git`, and the retirement selection sorts `.git` paths first), so its refusal names a path such as
  `<folder>/.git/HEAD` (`removal-files.ts`, `removal-persist.ts`).

- _Approach:_ Confirm it with a reproduction first, then name the refused folder, within the refused-path design of
  "Decide whether every projected root re-checks a symbolic-link ancestor just before a write".

- _Findings:_ `projection-team-scale` review, deferred under the Owner's scope cut (2026-11-20 10:51 am):
  `retirement-names-nested-checkout-git-internals` (complete pass 2, nit).

- _Captured during:_ `projection-team-scale`'s prepublication review, at its handoff to the final complete pass.
