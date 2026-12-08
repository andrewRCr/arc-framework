---
name: arc-recover
description: Restore ARC operating context after harness compaction from the latest compaction seed.
disable-model-invocation: false
---

# ARC Recover

Run `arc recover audit` and follow the page it prints: on ready it lists the files to read and the
workflow to resume; on a stop, follow `.arc/system/workflows/arc/session-lifecycle/session-recover.md`.

Use this as the manual fallback when a harness does not inject recovery automatically, or when
the developer notices that compaction erased ARC operating context. The audit checks the latest
machine-local seed against live recovery state and names the recovery load set.

Do not use this for a normal session start, after a `clear` event, or to start new work. Those
paths run `arc-session`. Recovery does not sync, discover next work, relocate, commit, push, or
run gated release operations; it resumes directly unless the audit stops on a seed, locus,
dirty-state, or task-pointer mismatch.
