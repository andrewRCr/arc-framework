## Description

### `[ ]` **Clone worktree provisioning copies where the filesystem supports copy-on-write**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `40dc7585`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ the copies a spawn makes, `.worktreeinclude` matches (`copyFileIfAbsent`) and registered harness
  directories (`copyDirectory`), go through Node's `cp` with no copy mode, so they copy bytes even where the
  filesystem can clone them (APFS, Btrfs, XFS with reflink). They are small today (`.env` files, about 72 KB of
  harness directories here), but dependencies are not: this repository's `node_modules` is about 213 MB in about
  11,000 files, which `worktree.post_create` reinstalls at every spawn.

- _Approach:_ pass `mode: constants.COPYFILE_FICLONE` at both copy sites, which clones where the filesystem supports
  it and copies otherwise, with a test that the mode reaches `cp`. If a trial shows `npm install` reconciles a cloned
  `node_modules` correctly, add a line to the concurrent-work strategy's § What each checkout needs its own of: on a
  copy-on-write filesystem, listing dependency directories in `.worktreeinclude` lets `worktree.post_create`
  reconcile rather than install. Keep `git worktree add` as the primitive: cloning the whole checkout would carry the
  locus marker, personal state, locks and projected files that the locus model and `projection-worktrees` § 11.6
  keep out of a new worktree.

- _Files:_ `packages/arc-framework/src/lib/git/worktree-include.ts`,
  `packages/arc-framework/src/lib/git/linked-worktree-setup.ts`, the concurrent-work strategy (package source, then
  its `.arc/` copy).

- _Timing:_ after the portfolio deadline (Owner, 2026-11-16): nothing measured shows spawn time or disk as a
  bottleneck, and this host's ext4 cannot clone. The drain sets the hold.

- _Related:_ `review-checkout-lifecycle` (held) holds the dependency-provisioning evidence; a neighbor, not a home,
  since the copy mode shapes none of its decisions.

- _Captured during:_ `project-manager.ARC`, from the Owner's question on copy-on-write worktrees, 2026-11-16.
