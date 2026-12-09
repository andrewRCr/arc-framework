# Draft: Local Gate Admission

- **Origin:** [internal]. Split from `test-suite-contention-hardening` at its draft-design on 2026-12-09, approved by
  the Owner at 7:20 am CT; its inbound entries were folded below at that unit's planning pass.
- **Purpose:** Make ARC's local gate admission weigh what each check uses, and let editing overlap a gate's checks.
- **Cohort:** `test-suite-health`. Read the cohort's shared premise: the hosted timeouts come mostly from limits sized
  for Linux and macOS, not from contention.
- **Readiness:** rough. The concern and its evidence are here; nothing is designed yet.

---

## Local gate admission and execution

- **Purpose:** Make ARC's local gate admission weigh what each check uses, and let editing overlap a gate's checks.
  Today `withLocalHeavyTestAdmission` holds one lock slot that integration, E2E and contract runs take while lint, type
  checks and unit runs take none, and CI bypasses it.
- **From:** `test-suite-contention-hardening`'s split, 2026-12-09. It designs against ARC's own check-runner protocol
  only: how machines place checks (`f13db13e`, `db4fbb2c`, and the placement halves of `c724324a` and `e089c239`) is
  arc-homelab's, held in its backlog for its 12-15 review.
- **Order:** no wait.

### Folded inbound entries

#### `835bd70b` Harden resource-heavy local gates against concurrent exhaustion

- _Created:_ `2026-09-16`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).

- _Observation:_ Three concurrent full-project ESLint runs in detached delivery-gate worktrees each exited nonzero
  without diagnostics; serial reruns of all three passed. Concurrency correlation is established, but the exhausted
  resource or failure mechanism is not.

- _Approach:_ Reproduce concurrent versus serialized full-project ESLint with process exit, stderr, and host-resource
  evidence; then decide whether the existing heavy-test admission guard should generalize to resource-heavy gates or
  gate guidance and dispatch should serialize affected commands. Coordinate any gate-dispatch change with
  `quality-gate-hooks`.

- _Captured during:_ `test-suite-right-sizing` pre-verification discussion, from `evidence-applicability`
  dogfooding, 2026-09-12.

#### `839d3fbd` Right-size CPU admission for artifact-only ARC contracts

- _Shapes:_ `§ Direction, the coordination layer — which lanes take heavy-test admission; this entry is its`
- _Created:_ `2026-10-11`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-10-11).

  artifact-only case.

- _Observation:_ Artifact-only contracts wait minutes for heavy-test admission: the 101-case ARC contract check ran
  in 1.39 seconds after waiting over three minutes; the focused 10-case framework-sync check ran in 0.752 seconds
  after waiting over five minutes behind unrelated runtime lanes.

- _Approach:_ Give the existing artifact-only ARC contract set proportional CPU admission, retaining eligibility,
  artifact ownership, and completed-case safeguards. Keep this bounded to the existing contract set and its subsets.

- _Scope:_ Preserve admission for runtime-heavy lanes and quality outcomes; avoid generic test-tier machinery.

- _Captured during:_ `inbound-routing-method` implementation.

#### `0d3d83cc` Weigh memory in check admission, from the 2026-10-20 suite-timeout diagnosis

- _Shapes:_ `§ Direction, the coordination layer — which lanes take admission, and against what resource; it joins the`
- _Created:_ `2026-10-30`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-30).

  inbound entry "Harden resource-heavy local gates against concurrent exhaustion".

- _Observation:_ seam-decomposition's merge-gate timeouts on 2026-10-20 (five unit, eight integration) were memory
  starvation, not thin budgets. The arc-gates VM (12 GB, 10 cores) swapped over 2,000 pages/s each way while one
  checkout's gate ran its integration tier, unit tests, both typechecks, and `lint:ts` at once; one gate alone was
  enough by 2026-10-19, after the integration tier grew from 3,915 to about 4,900 cases in a week. The failing
  operations were temp-directory deletes, `git init`, and a lock wait over 10 s, so raising budgets would only hide
  the starvation.

- _Observation:_ ARC's admission is a CPU slot taken by the integration, E2E, and contract tiers; unit selections,
  typechecks, and lint take none. A free slot therefore does not mean a free machine: the related feedback that also
  failed had run locally on that signal, beside a game.

- _Observation:_ At idle, 1.7 GB of the VM's memory-backed `/tmp` and `/dev/shm` held tsx's cache, per-run Vitest
  `ssr` directories, and files test runs left behind; the integration tier writes its fixtures to `/dev/shm`. This
  is Direction's temp-tree cleanup ownership audit.

- _Interim:_ host-local, outside the repository. `remote-check` now gives each checkout's turn on the VM three memory
  tokens (integration two; unit tests, typechecks, and lint one each), keeps temp files and tsx's cache on disk and
  clears hour-old leftovers, stops VM commands whose client is gone and a first attempt before its retry, runs each
  check over its own SSH connection, and keeps a log for each run that returned no result. The token weights are
  estimates, not measured peaks, and nothing changes for local runs or CI.

- _Approach:_ once the hold lifts, measure each tier's solo memory peak, then decide whether admission should weigh
  memory per lane and which lanes take it, so the repository rather than one machine's runner carries the budget.
  The runner seam belongs to `machine-check-runner`.

- _Observed, 2026-10-28:_ the interim tokens did not hold. A `storage-ref-backend` push gate placed `typecheck:test`,
  `test:unit` and `lint:ts` on m4-mini at once, one token each and so all three of its tokens, beside another
  session's `test:changed`. The VM thrashed: 294 MB free at the low point, 4 GB swap full (5.8 GB in, 7.4 GB out),
  memory pressure some 89.8% and full 88.9%, I/O pressure 95.6%. Four unrelated unit tests hit their 5 s timeout;
  they passed at the merge gate and in hosted CI, and an immediate retry passed. Run
  `ecb7036640d64fe4aca6f8a5304fd12a` (`arc-offload history <run> --json` holds the resource summary).

- _Interim, 2026-10-28:_ arc-offload `2dc4ef1` charges measured peaks on a runner that declares a memory budget:
  each `command_classes` rule in the machine-local registry records its peak (`memory_mb`), and m4-mini has a
  10,240 MB budget over 20 tokens, so `test:unit` takes 15 and `typecheck:test` 10. The peaks are the 30-hour
  maxima from m4-mini's per-session journal lines; `test:store`, `test:e2e` and non-store reach checks have none
  yet and run alone there. Admission still lives in one machine's registry rather than the repository. That
  machine's local runs have been weighed against its memory since arc-offload `7874f17` and record their own
  peaks since `c525d40`; neither changes ARC's own admission for a project without that runner.

- _Evidence:_ the `suite-timeouts-vm-memory-2026-10-20` investigation (findings, VM journal and sar extracts, runner
  snapshots and SSH configuration) and `seam-decomposition-suite-timeouts-2026-10-20` (the failed gate, focused passes,
  serial retry, and source coordinates), both kept outside the repository.

- _Captured during:_ seam-decomposition pass-5 convergence, 2026-10-20; reduced to its remaining scope after the
  runner investigation.

#### `14d1a14a` Let fix work continue while a gate's checks run

- _Shapes:_ `Purpose, which widens at this work unit's first planning pass from reliability under contention to suite`
- _Created:_ `2026-10-24`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

  cost as well (Owner, 2026-10-24): gate throughput, so editing can overlap a gate's checks.

- _Observation:_ in `storage-ref-backend`'s fix round, each `arc release commit` hook ran about 6.5 minutes on the
  remote, and the edit freeze while it ran blocked the next fix; the final merge gate's store run waited 462 s for VM
  memory, then ran 964 s. The freeze comes from `arc check` running a gate's checks in sequence against the live
  worktree, so an edit made during an early check reaches the later ones, locally or remotely. remote-check itself
  commits its snapshot before any VM wait (`remote-check` in `arc-offload`), so a VM queue wait does not leak edits.

- _Approach:_ run a gate's checks against a snapshot of the tree taken when the gate starts, so editing can overlap
  verification.

- _Evidence:_ `fix-round-1/*-commit.log` and `fix-round-1/final-merge-gate.json` under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24.

#### `c724324a` Match check admission to runner heap requirements

- _Split 2026-12-09:_ how machines place a check (routes, per-runner charges, learning from failed fits) went to
  arc-homelab's backlog through `project-manager.HL`; ARC keeps how a check declares what it needs.
- _Shapes:_ `§ Direction, the coordination layer — which lanes take admission, and against what resource. It pairs`
- _Created:_ `2026-10-28`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

  with the `USER-INBOX` capture "Weigh memory in check admission", which the Owner holds there until the interim
  runner changes have been watched across real merge gates.

- _Observation:_ The fourth storage review's preceding full gate ran lint:ts on air-battery (arc-air-runner).
  V8 exhausted its approximately 2 GB heap and exited 134 after 64.969 seconds; the other 19 selected checks passed.
  The same source passed standalone lint on primary-mini (arc-gates) in 68.003 seconds. A private command-specific
  routing adapter then allowed all 20 checks to pass; lint took 136.529 seconds including waiting. Air also completed
  test:store successfully, so this is a command/heap fit problem rather than evidence that Air is generally unusable.

- _Additional evidence:_ During `machine-check-runner` Tasks 1.1–1.2 on 2026-10-26, repeated increment requests placed
  `typecheck:test` on a runner with `heap_mb: 2048`; V8 exhausted that heap and exited 134 after approximately 26
  seconds. Each reported `arc check run typecheck:test --changed` retry passed when the unchanged pool selected a
  larger-heap runner, and a subsequent unchanged increment reused that pass. No registry, mode or heap limit was
  changed. The failure recurred on later source/test edits, showing that a successful retry does not repair command
  eligibility. The logs (`arc-checks/typecheck%3Atest.*.log` in that work unit's private Git directory) went with its
  checkout.

- _Interim response:_ The Owner's runner-pool session installed arc-offload revision `a70242d` with repository
  `command_routes` for `lint:ts` and `typecheck:test`, preserving the chosen mode, local permission and existing heap
  caps while excluding unqualified remote placements. Its provider API is `Repository.route_for(argv)`. The public
  adapter must preserve these literal-argv routes before preparation/runtime qualification and through execution,
  including grouped-plan intersection and refusal of incompatible pins; no ARC protocol resource fields are needed.

- _Approach:_ Determine how command memory requirements should participate in measured pool selection and admission.
  Preserve the Owner's global mode and shared capacity policy. The implementation may belong in arc-offload, with
  project check declarations supplying requirements; the existing runner work is related but its ownership of this
  decision has not been established.

- _Files:_ arc-offload selection/admission and registry profiles; the check declarations. Evidence:
  `standard-pass-3-fix-check-5/full-gate-run-context-air-lint-failed.json`, `lint-capable-runner.json` and
  `full-gate-run-context.json` under `storage-ref-backend`'s private verification directory (checkout-local).

- _Scope:_ Cross-repository runner admission; deferred design work.

- _Captured during:_ storage-ref-backend review cycle, 2026-10-26; Owner requested capture.

- _Interim mitigation (2026-10-26):_ The approved arc-offload safeguard is installed locally at
  a70242d06ead384607b6e8534ea8bde243023792. Machine-local command_routes restrict whole-project lint:ts and
  typecheck:test to primary-mini plus WSL when the active mode permits local execution. Both passed on frozen current
  sources under WSL's unchanged 3072 MiB heap cap (80.66 and 46.42 seconds). Air and M2 retain other checks. All runner
  limits and the global speed mode remain unchanged; all 121 arc-offload tests passed. General command resource modeling
  remains unresolved. Evidence and the live-adapter coordination message are in `arc-offload-command-routes-20261026`,
  kept outside the repository. The external adapter must preserve these routes before runtime/cache qualification as
  well as execution; its accepted spec already requires preserving host policy.

- _Additional evidence (2026-10-27):_ The storage repair's final full gate at `07e738664` placed `test:unit` on M2
  with a 2048 MiB heap and two workers. Run `e8e0623c2b384d6a9cc45ffe29035bbc` recorded two interrupted attempts
  (`SIGTERM`, SSH status 143) after about 22 and 20 seconds of execution, then automatically selected Intel MBP. The
  M2 VM's user journal proves both were out-of-memory kills inside the attempt's own cgroup: each scope "Failed with
  result 'oom-kill'" at a 3G memory peak under `memory_max_mb: 3072`. The `SIGTERM` is systemd's
  `DefaultOOMPolicy=stop` stopping the scope after the kernel kill, so history records the reaction, not the cause;
  the Air's journal shows the same. From 2026-10-26 19:14, the start of the retained history, `test:unit` was killed
  this way in 29 attempts on M2 and both Air profiles, from four worktrees including main-based Errands, and never
  completed there; `test:changed` was killed twice on the Air. Each placement cost about 45–50 seconds before
  fallback. The profiles admit this by construction: two workers each allowed a 2048 MiB heap exceed the 3072 MiB
  cgroup before V8's own limit can fail gracefully. The same VMs complete `typecheck`, `test:file` and a 24-minute
  run peaking at 2.3G, so the misfit is per command. Exact history is
  `standard-pass-7-fix-check-3/final-unit-m2-interruption-history.json` under storage-ref-backend's private
  verification directory, and `remote-check history e8e0623c2b384d6a9cc45ffe29035bbc --json` holds the full record.

- _Interim mitigation (2026-10-27):_ Machine-local `command_routes` now restrict `test:unit` to m4-mini and
  intel-mbp, with local execution where the active mode permits it, in the same five argv spellings as the lint:ts
  routes. Mode, heaps, workers and cgroup caps are unchanged. The route matches by argv prefix, so it would also keep
  any future `test:unit` shard off M2 and the Air; revisit it once shards run, since a shard may fit there. Backup:
  `~/.config/arc-offload/registry.before-test-unit-route-20261027.json`.

- _Approach additions (2026-10-27):_ arc-offload reports a kernel out-of-memory kill as `oom_kills` on the attempt's
  result and moves that attempt to the next runner without retrying it there. A runner that refuses at admission
  because another check occupies its checkout is held for at most the estimated gap to the next candidate. One gap
  remains. Timing history learns only from successes, so a runner that never completes a command keeps an optimistic
  estimate (M2's for `test:unit` was 49 seconds) and selection keeps choosing it; `oom_kills` is the signal a
  failed-fit rule could learn from, and this is the core of the admission question above. Keep the `test:unit` route
  until selection learns from failed fits.

---
