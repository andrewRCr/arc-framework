## Description

### `[ ]` **Keep the projection's base stamp out of `arc view`'s presented content and line count**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `aeabc534`

- _Observation:_ On the store, `arc view` presents a work unit's projected file whole whenever it exists
  (`presentStoreArtifact`, `lib/view-artifact.ts`), and every projected Markdown file opens with a
  `<!-- arc-base: <blob> -->` stamp (`lib/store/projection/stamp.ts`). Plain, non-TTY output therefore prints the stamp
  as the artifact's first line, and the header counts it: a one-line spec reads "2 lines". A renderer such as `glow`
  hides the comment; plain output and anything piped from it do not. It becomes visible to every user at the flip.

- _Approach:_ Present the content `parseStampedFile` leaves, counting its lines, while keeping any notice lines in view,
  since they carry conflict and edit-rights messages the reader needs. `--path` and `--editor` keep handing over the
  file whole. The view suite's stamp-shifted expectations (the header's line count, the `bat` anchor) move back with it.

- _Captured during:_ cutover-flip Task 3.4.g, moving `e2e/view.e2e.test.ts` onto the store.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
