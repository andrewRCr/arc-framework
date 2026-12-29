## Description

### `[ ]` **Make local review this repository's reviewer, as ARC ships it**

- _Created:_ `2026-12-29`
- _Id:_ `16741d5c`

- _Kind:_ Improve
- _Area:_ Review

- _Observation:_ this repository's `.arc/system/arc-config.yml` still reads
  `review.standard_sources: [codex-pr,delegated-agent]`. ARC's shipped default has been `[delegated-agent]` since #1577,
  which left this repository's own value for later. So its reviews open a pull request first and don't exercise what a
  new project gets.

- _Approach:_ set the value to `[delegated-agent]`. A hosted review still runs when someone names one. Check whether any
  document in this repository describes the hosted order as its own, and correct it in the same change.

- _Sequencing:_ before the branches that still have to take in #1664 do so, since each needs a new review then. A branch
  finishes or cancels a hosted review in progress before it takes this in.
