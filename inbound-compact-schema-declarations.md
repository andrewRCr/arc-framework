# Inbound

## Inbound

### `[ ]` **Correct the figures `compact-schema-declarations`' draft carried over before their correction**
- _Shapes:_ `` § Problem — the measured figures, and the `src`-floor rate given as the reason for P1. ``
- _Created:_ `2026-11-10`
- _Id:_ `f92dae4e`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ the draft on `main` (`a2e478eb59`) repeats three figures from `draft-test-typecheck-heap.md` that
  its adversarial review corrected on 2026-11-05:
    - "612k lines (35 MB)": the emitted declarations total 29.5 MB; 35 MB is their size on disk.
    - "about 4.6 GiB" for the tests checked against `src` declarations: that run ran out of memory at 4.81 GiB RSS
      (5,046,272 KiB in `e6b-test-ref-cold-local.txt`).
    - "the `src` floor every source-based shard pays, which grew about 0.24 GiB a week": 0.24 is `typecheck`'s rate,
      declaration pass included. The shards drop that pass; over the same fortnight they grew 0.06 (e2e) to 0.15
      (unit) GiB a week, their own tests included.

- _Approach:_ correct the three against `test-typecheck-heap`'s measurement summary and its raw results, kept outside
  the repository. The third changes the stated reason: the declaration pass costs `typecheck` 0.38 GiB of end-of-run
  heap (2.19 against 1.81 GiB), while the shards' `src` share grows more slowly than 0.24 a week.

- _Captured during:_ `test-typecheck-heap` draft-design, adversarial review pass 2, 2026-11-05 (Owner-approved;
  the target has no checkout, so no session to message).

### `[ ]` **Re-date `compact-schema-declarations`' need from `test-typecheck-heap`'s landed peaks**
- _Shapes:_ `§ Sequencing — the need date and the reason for P1.`
- _Created:_ `2026-11-10`
- _Id:_ `b7ade20a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ `test-typecheck-heap` landed on 2026-11-06 (#1291): five test shards on TS 7, each process printing
  its peak, and a shard split when its peak reaches the 2,765 MiB cue (ADR-041). Cold on `m4-mini` at landing:
  `typecheck` 1,931 MiB; the shards 1,189–2,028 MiB; `lint:ts`, one TS 6 process over the `src` program, 3,697 MiB RSS
  under a 4,192 MiB heap. Test growth is now absorbed by splitting, so the shards' test share no longer sets this
  unit's need, which the draft dates before the finer shards reach 6144 MiB, late January to mid-February. What
  remains is `src`'s growth, paid by the source check, typed lint and every shard's floor (the smallest shard, 1,189
  MiB, bounds that floor from above). The nearest ceiling is `lint:ts`: it passed at a 3,072 MiB heap on 11-05 against
  CI's 4096 MiB, at least about four weeks at `typecheck`'s 0.24 GiB a week (an upper, TS 6 rate), and the landed spec
  names a larger heap as its first remedy. The native source check (1.9 GiB against 6000 MiB) has months. TS 7's
  growth is unmeasured.

- _Approach:_ re-date the need from CI's TS 7 peak lines, first read at `projection-write-back`'s landing
  (`project-manager.ARC`): the shards' `src` floor against the 3 GiB target, and typed lint's heap. If that reading
  holds, P1 → P2 (PM recommendation; the Owner agreed on 2026-11-06, conditional on that reading), the design after
  the storage chain's crunch rather than right after `test-typecheck-heap`. No work unit depends on this one.

- _Captured during:_ `project-manager.ARC`, the at-landing re-read of `test-typecheck-heap`, 2026-11-06
  (Owner-approved; the target has no checkout, so no session to message).

