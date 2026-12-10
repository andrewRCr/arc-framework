## Description

### `[ ]` **Make the indexed-checker alignment check follow Git's line-ending conversion**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `ea606bf1`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `assertIndexedMarkdownCheckerAlignment` (`lib/markdown/checker-alignment.ts`) compares a checker's raw
  working-tree bytes with its indexed blob. With `core.autocrlf=true`, `.ts` files (`* text=auto`; `.gitattributes`
  forces LF only for `.md` and `.sh`) check out with CRLF while the index holds LF, so an unedited checker refuses with
  `markdown.checker-misaligned`, and the printed remedy, stage or revert, cannot clear it. It already guards
  `lint:md:staged` and `lint:md:underwrap` at the commit gate, and `adopter-install-authority`'s closure check will use
  it too.

- _Approach:_ compare what Git would store for the working-tree file (`git hash-object --path=<path>`, or the clean
  conversion) with the indexed blob instead of raw bytes; test a clean CRLF checkout, then a real partially staged edit.

- _Captured during:_ `adopter-install-authority` task-list review, pass 2.
