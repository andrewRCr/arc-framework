## Description

### `[ ]` **Hold Claude Code's tools after a compaction until the recovery audit has run**

- _Created:_ `2026-12-26`
- _Id:_ `a36798de`

- _Kind:_ Improve
- _Area:_ Session start and status

- _Observation:_ after a compaction, Claude Code gets one instruction to run `arc recover audit`, and nothing repeats or
  enforces it. Sessions skipped it after 8 of about 375 recent compactions and worked on without their rules, most of
  them for more than 80 tool calls. All 8 began with shell commands, and only 3 ever used an edit or write tool.
  `recovery-hardening`'s inbound entry `afa6b70f` has the counts, and `242e3c13` the earlier evidence.

- _Approach:_ a hook before each tool call. While the audit is owed, file reads and searches pass, and any other tool is
  refused with the command to run. It opens once the audit has run, whatever the audit reports, so an audit that stops
  or fails can't lock the session. It binds only the session that compacted, never its subagents (`4ddfe751`).

- _Scope:_ Claude Code only. The audit, its stops, the seed's binding to a checkout and Codex stay with
  `recovery-hardening`, and so does anything that makes this more than a small change.
