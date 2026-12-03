## Description

### `[ ]` **Name joining in the remedy for a clone's missing project identity record**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `835b4170`

- _Hold rationale:_ on the Codex Errand runner's queue of 2026-12-02, item 6; it opens as `--from-inbox
  personal:835b4170`.

- _Observation:_ under the ref default, a clone that has not joined the published store reports "Project identity
  record is missing." in each session-init slot that reads the project ID (`readProjectIdentityBinding`,
  `lib/store/project-identity.ts`), with the remedy "Restore the project's unique, valid identity record from its
  authoritative state source, then retry." It never names `arc join`, which is the step such a clone takes.

- _Approach:_ when no identity record exists and the clone has not joined, name `arc join`; keep the restore remedy for
  a record that exists but is damaged or ambiguous.

- _Captured during:_ `cutover-flip`, Task 3.4.a's classification of the session-init end-to-end files, where the
  remote-boundary clones met it before their fixtures joined.
