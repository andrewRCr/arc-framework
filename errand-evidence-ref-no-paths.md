## Description

### `[ ]` **Keep machine paths out of the evidence references a verified-fix replay commits**
- _Hold:_ `true`
- _Created:_ `2026-11-16`
- _Id:_ `52fed835`

- _Hold rationale:_ waits for `cutover-flip` to land: its diff edits `prepare-work-unit.md` and `code-review.md`
  (2026-11-16 drain).

- _Observation:_ the verified-fix replay of `arc review respond -` copies `verifiedFix.verificationEvidenceRefs`
  verbatim into the work unit's committed Candidate record (`.arc/system/.internal/candidates/<wu>.json`,
  `transitions[].verificationEvidenceRefs`), an append-only log later records keep. Neither the CLI nor the workflow
  text that asks for "a fresh verification evidence reference" (`prepare-work-unit.md`, `code-review.md`) says a
  reference must not be a path on the local machine, so `projection-worktrees`' first replay committed eight absolute
  paths to that machine's evidence logs (`74d87732e5`, pushed), against the rule that committed files cite no local
  path. Its later replay used check summaries naming the head instead.

- _Approach:_ say in the shipped workflow text that an evidence reference names a commit, a CI run ID, or the check
  and its result at a named head, never a local path; consider having `arc review respond -` refuse an absolute path
  in `verificationEvidenceRefs` with that remedy. The committed transition stays as it is.

- _Captured during:_ `projection-worktrees` standard fix check 1, 2026-11-14 (approved capture).
