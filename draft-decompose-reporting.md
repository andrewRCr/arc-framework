# Draft: decompose-reporting

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `384df645`, `7c726e75`.
- **Purpose:** Make the decompose CLI report what approval and recovery need, including the flip's per-cut identity and
  history findings F16, F17 and F23.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Make the decompose CLI report what approval and recovery need

Captured as `384df645`.

- _Shapes:_ `decompose-work-unit.md` steps 2, 5 and 6; `src/lib/decompose/finish-report.ts`, `landed-extraction.ts`,

- _Observation:_ `decompose-work-unit.md` asks the operator to approve and recover a cut from state the CLI does not
  report, so text-level corrections kept finding new failure paths (the decomposition-corrections Errand's review
  reached its ceiling on them). Open classes: the terminal preview shows drops but not the source-to-target transfer
  allocations an approval binds; the increment evidence misses a specification another checkout saved after step 4,
  since fan-out marks it changed only in the writer's checkout; a `landed` extraction returns only origin and members,
  not the approved transfer and drop set a resumed session needs for task reconciliation; a `landed` retirement report
  cannot tell a started origin from a stub, and names no unfinished cleanup (its checkout, branch, or a husk whose
  projection release did not finish), so the workflow now leaves that cleanup to session start's sweeps; discard can
  list only the dependency settlements this session saw, not those another session's revision made; a member's
  untargeted companion specification is not bound by terminal approval (capture `05c9d5c1`); and in-flight pins
  (`arc.inflightPin`) have no per-cut ownership, so overlapping cuts that pin the same destination can lose or leak
  one, and the workflow now leaves pin removal to the operator.

- _Approach:_ Have the CLI carry what each step needs: transfer allocations and drops in the terminal preview from the
  authority-bound map; increment evidence covering the revised destination bytes; `landed` results carrying the
  approved set, the origin's kind and any outstanding cleanup with its exact command; settlements recoverable by cut and
  revision; per-cut pin ownership. Related: cutover-flip's F16, F17 and F23 (cut history, former allocations'
  destination identity, resume member identity: a cut map that carries member UIDs and per-cut history), assigned to
  `decompose-core-hardening`. Flexibility: these are lost-update and recovery guarantees, so an override of the
  reporting would let an approval or recovery act on state it cannot see; say so where a default does not fit.

  `discard.ts`; per-cut pins absorb Errand capture `4f431bed`.

- _Captured during:_ the decomposition-corrections Errand's review (complete pass 2 of 2, findings F2, F3, F6, F8;
  fix check 3's local-4-F1 landed half).

### Carry the flip's decomposition findings F16, F17 and F23 into `384df645`'s work unit

Captured as `7c726e75`.

- _Observation:_ `cutover-flip`'s formal review assigned three findings to the decomposition hardening cohort
  (`decompose-core-hardening`), which has no member unit and whose closure moves to `cutover-decompose-removal`
  (`f45d4d7d`):
    - F16 `5.5/wu-revision-cut-history`: merged history can supply revisions from a different cut;
    - F17 `5.5/wu-revision-destination-identity`: former allocations lose their destination identities;
    - F23 `5.7/decompose-resume-member-identity`: resuming authoring can edit a different work unit that took a member's
      name.

  The cohort's stated remedy for all three: a cut map that carries member UIDs and per-cut history. The Owner
  (2026-12-02 9:30 am CT, "yes, that works") made Work Unit capture `384df645` ("Make the decompose CLI report what
  approval and recovery need", which already names them as related and folds `4f431bed`) their home.

- _Approach:_ merge into `384df645` at its placement: one work unit owns per-cut identity and history (F16, F17, F23,
  `4f431bed`) and what the CLI reports for approval and recovery. Drop this capture then.

- _Captured during:_ the Owner's placement decision with `project-manager.ARC`, 2026-12-02 9:30 am CT; source
  the local evidence entry 46.

## Related

- Depends on `cutover-decompose-removal`, whose inbound list records F16, F17 and F23 as moved here.
