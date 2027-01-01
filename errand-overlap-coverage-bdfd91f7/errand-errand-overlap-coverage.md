## Description

### `[ ]` **Have `arc errand check` report every overlap it can see**

- _Created:_ `2026-12-23`
- _Id:_ `eaf24b5e`

- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

Someone about to start an Errand can be told that nothing overlaps when it does, for example with another owner's work
or the unit they are working from.

- _Observation:_ the overlap check run before an Errand opens can answer "no overlap" when there is one, in four ways.
    - **Other owners in team mode.** `handleErrandCheck`'s store path passes `team.mode` to `runStoreErrandOverlap`, and
      `keepOwner` (`lib/git/in-flight-store.ts`) then keeps only the caller's and unowned work. `assess-parallel-fit`
      asks for overlap with other owners above all, since that is the case that needs coordinating.
    - **Paths Git quotes.** `foreign-artifact-detection.ts` splits the text of `git diff --name-only` and
      `git status --porcelain`. Git quotes a path with non-ASCII or special characters, such as `café.md`, so it never
      matches the target and nothing warns.
    - **No identity.** With `arc.identity` unset, the check returns no overlaps and `reachable: true`, with only a note.
    - **The work the session came from.** Run from a design unit's checkout before an Errand opens, the check takes that
      design unit for the caller (`entryIsCaller`, `lib/errand/store-overlap.ts`) and leaves it out, although its
      changes are other work to the new Errand.
- _Approach:_ read every owner's entries for this check, and leave out only the Errand it is run for, once that is open;
  read paths with `-z`, renames included; give a missing identity a result that can't be read as clean. Test each with a
  real overlap.
- _Related:_ `errand-merge-release` relies on this read before a merge given ahead, and holds the rest: complete
  coverage, how fresh the refs are, and both probes reading one tip.
- _Captured during:_ `autonomy-levels` draft-readiness review.
