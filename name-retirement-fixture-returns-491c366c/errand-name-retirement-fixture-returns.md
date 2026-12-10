## Description

### `[ ]` **Clear the six TS4058 errors in the projection retirement test helper**
- _Hold:_ `true`
- _Created:_ `2026-11-20`
- _Id:_ `1211325d`

- _Observation:_ `__tests__/helpers/store/projection-retirement.ts` has six TS4058 errors, at lines 52, 95, 130, 156,
  176 and 183: each exported function's return type refers to the unnameable `WorktreeMarkerBase`. They appear only
  under the unsharded test config, which emits declarations; the shard configs turn declarations off.
  `projection-team-scale` changes that file in four lines.

- _Approach:_ name the return types, or export the type they refer to, so the unsharded config compiles clean.

- _Captured during:_ the Codex runner's item 17, `~/dev/agents/arc-framework/runs/typescript-toolchain-bench/benchmark.md`
  § Compiler gates; Owner decision 2026-11-20.

- _Hold rationale:_ after `projection-team-scale` lands, since it changes the same file.
