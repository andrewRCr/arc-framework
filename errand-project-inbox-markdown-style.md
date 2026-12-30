## Description

### `[ ]` **Leave the project inbox out of the Markdown style checks, like the other inboxes**

- _Created:_ `2026-12-22`
- _Id:_ `7c406ce0`

- _Observation:_ `lint:md:selection`, `lint:md:underwrap:selection` and their gate forms in `arc-checks.yml` leave out
  `INBOX.USER.md` and every `inbound-*.md`, but not `INBOX.PROJECT.md`. Its entries come from many sessions through
  `arc route`, which checks no line length, so one long entry fails the increment check of the next session that edits
  the file by hand, as adding labels after a move requires. It showed 22 style errors, none from the session that ran
  the check.
- _Approach:_ add `INBOX.PROJECT.md` to the same exclusions, in this repository's file and in the shipped copy if that
  one has the same gap. Keep the link and structure checks on it.
- _Captured during:_ project planning, from a report by `host-policy-evidence`'s design session.
