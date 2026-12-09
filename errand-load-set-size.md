## Description

### `[ ]` **Report the size of the session load set**
- _Created:_ `2026-12-08`
- _Id:_ `beb51aa2`

- _Observation:_ Nothing shows what ARC's guidance costs a session. The guidance audit had to mine transcripts to
  learn that this repository's six start-of-session files total 97,098 bytes (53 KB of it shipped to every
  installation), that they load again after each compaction, and that the state-selected workflow adds 33 to 52 KB.
  Both rules files grew by appending between deliberate compression passes, with no number to notice it by.
- _Approach:_ have the CLI report bytes for each entry of the load set it already compiles, and the total, for
  session start and for recovery: in the agenda's and the recovery audit's JSON, and as a short human-readable
  listing on request. An estimated token count at a stated bytes-per-token ratio helps a person read it. With the
  size check in `5522c096`, the same figures give CI a regression signal.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction.
