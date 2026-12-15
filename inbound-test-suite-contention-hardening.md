# Inbound

## Inbound

### `[ ]` **Give four evidence-probe Git calls a limit the portability check can name**
- _Shapes:_ `§ Hosted time limits § Decided: every declared limit takes a class, and the read of a case ended by a helper the time-limit error does not reach`
- _Created:_ `2026-12-15`
- _Id:_ `2b7f645d`

- _Observation:_ Four test call sites pass a fixed `AbortSignal.timeout` to `createExecaGitExec` inside the Git
  callbacks they hand to evidence probes: `ref-host-backend-evidence.test.ts` (5 s, into `probeBackend`),
  `ref-host-race-evidence.test.ts` (two, 5 s) and `store-ref-host-lease-races.test.ts` (3 s), into
  `probeReceiverLeaseRaces`. When the signal fires, the production executor cancels the process and throws a
  `GitProcessError` of kind `canceled`. The probes record that as evidence: the contender's rejection is the race
  probe's own subject (`__tests__/benchmarks/ref-host-lease-races.ts:63`, kept as `receipt.processFailure`), and
  `ref-host-backend.ts:68` treats a refusal the same way. So the limit never reaches the test as
  `TestTimeLimitError`. `ci-cross-platform-hardening`'s helper sweep recorded these sites as handling their own limit
  (Owner, 4:18 pm CT 2026-12-15), since rethrowing the class would change what the probes report, including on the
  real-host evidence runs. The loss: a hosted limit at these sites shows as an ordinary failure, red in the
  known-failures check and listable only by its message text, not as a time-limit case. Who reads that red reopens
  this: `ci-cross-platform-hardening`'s nightly check until that unit lands, then the known-failures check's reader.
- _Approach:_ These are helper limits in this unit's inventory. Passing the case's abort signal, as the helper default
  decided here does, or a named class at the call site, settles them only if the probes keep a limit apart from a
  rejection they measure. That is a probe-design choice this unit makes with the inventory.
- _Captured during:_ `ci-cross-platform-hardening` Task 1.3.c, the sweep for helper time-limit sites.

