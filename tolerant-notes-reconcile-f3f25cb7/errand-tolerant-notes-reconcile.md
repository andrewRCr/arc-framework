## Description

### `[ ]` **Let the personal notes reconcile tolerate a tied or non-work-unit name instead of refusing whole**

- _Hold:_ `true`
- _Created:_ `2026-10-24`
- _Id:_ `d1ae4513`

- _Hold rationale:_ nothing reaches these sites before the flip; run it after `cutover-flip` lands.

- _Observation:_ from the flip, the store arm's personal notes reconcile (`arc user reconcile-references`, and the
  session-start `userReferenceReconcile` slot through `createStoreUserReferencePrepareContext`) refuses or throws on a
  lookup tie or an unexpected holder type at five sites: `resolveAliases` and `resolveTerminalAliases`
  (`lib/store/user-reference-authority.ts`), `planFolder` (`lib/user-reference-scratch.ts`), `capturedLookup`
  (`lib/store/user-reference-targets.ts`), and `acquireSessionContext` (`lib/user-reference-reconcile-store.ts`). A work
  unit's or retired origin's former name that two live holders tie on, or that a cohort or Errand holds, makes it
  unavailable for every person until the tied holders complete or the other holder closes. Such states only predate
  `lifecycle-slug-selection`'s creation admission (a cutover import, or a work unit renamed off a pre-existing mixed
  clash), so it is rare; its spec § 4.2 records the behavior as an accepted residual. Before the flip the in-repo arm
  gives each slug one holder, so nothing reaches it.

- _Approach:_ give each site a per-name answer — record no rename, or raise an `inspect-history`-style advisory
  (`{ kind: "conflict", reason: "ambiguous-history" }` already exists) — rather than refusing the whole reconcile;
  decide silent versus advisory per site.

- _Related:_ the `state-storage` register's user-reference reconciliation row owns the post-flip notes reconcile.

- _Captured during:_ `lifecycle-slug-selection` create-spec, fresh-loop fix check round 2 (2026-10-23); the spec's scope
  expansion to cover it was retracted in favor of this capture. Moved from § Work Unit at the 2026-10-24 housekeep drain
  as Errand-shaped.
