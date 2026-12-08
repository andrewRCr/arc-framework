# Draft: Review Root Placement

- **Origin:** [internal] — found in `review-evaluator-isolation`'s entry read (2026-12-08); takes the live half of
  `review-checkout-lifecycle`, retired the same day.
- **Cohort:** `review-right-sizing`
- **Purpose:** Place a local review's root where an evaluator's file search and Git history reach only the reviewed
  source, and where a killed review leaves nothing registered behind.
- **State:** Draft — rough (2026-12-08). The evidence is gathered; no placement is chosen.

---

## Problem / Motivation

A local review's evaluator works in a root ARC builds for it. Today that root exposes more than the reviewed source,
and nothing removes it when the review's process is killed.

- **The root sits beside the review records.** `createLocalReviewSourceDescriptor` places it at
  `<git-common-dir>/arc/review-gate/materializations/<operationId>`. The sibling directories hold operation, evidence
  and outcome records as plain JSON a file search can read. In this repository on 2026-12-08 that was 1,393
  operation, 702 evidence and 421 outcome files, and each evidence file had a `findings` key.
- **The root is a linked worktree of the same repository.** `ensureCheckout` runs `git worktree add --detach`, so the
  root shares the repository's refs: `git log --all` from a root lists the store's commits beside the code's.
- **A chunked pass shares one root.** `code-review.md` § Chunk gate runs the chunks, the seam and the aggregate
  against one root, and `verifyCheckout` reads status with `--untracked-files=no`, so a file one evaluator leaves
  there is visible to the next and unseen by the check.
- **A killed review leaves its worktree registered.** `review-checkout-lifecycle` found this on the frontline path:
  cleanup sits in a `finally` a killed process never runs.

`review-evaluator-isolation` covers these by disclosure: an evaluator states what it loaded, and the Owner weighs
it. This unit removes the exposure ARC itself places.

## Evidence (2026-12-08)

From probes on throwaway projects built with the CLI at fc3d5274b3. The raw results are kept outside the repository.

- **Three placements.**
    - Today's worktree, moved away from the records. Keeps shared refs and the author's packages.
    - A clone under `.git/arc/`. Hides the store's history; still resolves the author's `node_modules`.
    - A clone outside the repository. Hides both; a module import from the root fails.
- **A standalone clone.** A plain clone at the reviewed head had one ref, and `git log --all` listed only the code's
  commits. `arc recover audit` there answered `stop` (`seed-missing`). The only file ARC left in the clone was local
  state under `.arc/system/.local/`; no work-unit record was projected there.
- **Headless harnesses in a directory never seen before.** Codex (`codex exec`) ran and disabled the project's
  tracked configuration. Claude Code 2.1.339 (`claude -p`) ran and fired the tracked hooks, which its documentation
  states for a folder never trusted. Neither stopped on a trust prompt.
- **Whether reviewers run tests.** Of 203 kept reviewer logs on this project, none ran the project's tests; four ran
  `npm install` or `npm ci`.
- **The pins a clone can fetch.** `createLocalReviewSourceDescriptor` names the head's pin as
  `refs/arc/review/local/<operationId>`, with predecessor and basis pins for a correction scope, and `ensurePins` writes
  them when the source is materialized. A published descriptor alone does not show the refs exist yet.

## Not yet proven

- A subagent's read of a directory outside the workspace. Claude Code prompts for it under the default permission
  mode and allows it with an added directory or a read rule; a subagent always starts in the parent's directory.
- Whether the local path re-derives its target from inside the root. On the frontline path it did, which is why
  `review-checkout-lifecycle` rejected a clone there: repository identity resolves through the checkout's own Git
  common directory, so a clone minted a fresh identity and every run read as a stale target; and base resolution
  needed a local branch ref, which a clone maps to a remote-tracking one.
- The cost of a clone. A local clone hardlinks only when it shares a filesystem with the repository; elsewhere Git
  copies the object store.
- LFS objects, which a linked worktree shares and a clone must fetch.
- macOS and Windows.
- Where a sandboxed session lets ARC create the root. Under Claude Code's sandbox that is the temp directory by
  default and anywhere else only by setting.
- Whether any project's evaluator depends on running tests in the root.

## Carried from `review-checkout-lifecycle`

Its design for a worktree a killed review leaves registered, written for the frontline checkout and kept here as the
starting point for the local root:

- The next materialization reaps what an earlier one abandoned, instead of relocating the registration.
- Before `git worktree add`, the materialization writes a lease to one locked repository-common record: lease
  identifier, checkout path, owner process, creation time, phase and reap time. A lease is removable only after its
  reap time, so a review running concurrently is never reaped.
- Release removes the registration first, and the root and lease only after that succeeds.
- A root an outside actor already deleted has its lease removed; ARC does not run a repository-wide
  `git worktree prune`.
- A review checkout stays visible in `git worktree list` while its review runs, and session-init's sweep offers it
  for manual removal. That draft accepted the noise for the frontline path and left the chunked path's case open.

Its other half, keeping a failed provider run's diagnostics, served the CodeRabbit CLI frontline path that
`local-review-default` removes, and is not carried.

## Scope boundary

- **In:** where the root sits, what it is made of, what it exposes, and how an abandoned one is removed. Keeping
  `review-evaluator-isolation`'s recognition of a review root working once the placement changes.
- **Not here:** the disclosure, the run's label, the void and recovery's recognition itself
  (`review-evaluator-isolation`). Chunk identity, the chunk-series driver, where a chunked pass keeps its reports,
  and the cap on concurrent review checkouts (`chunk-scope-binding`). Launching an evaluator
  (`review-evaluator-launch`). Sandboxing one, decided out there.

## Coordination

- `review-evaluator-isolation` lands first. Its recovery change recognises a root by the path the source descriptor
  records.
- `chunk-scope-binding` owns the chunked path's checkouts and their cap (its inbound entry `bbb12236`).
- `review-orchestration-right-sizing`'s chunked review is the first user that gains from a clean root; this unit is
  not on `local-review-default`'s path.

---
