## Description

### `[ ]` **Trim four always-loaded passages that repeat another always-loaded passage or need no rule**
- _Created:_ `2026-12-08`
- _Id:_ `b1595bfb`

- _Observation:_ The guidance audit found four prose-only cuts in the two shipped files every session loads, about
  2.6 KB of their 45.9 KB (line numbers at `2318da7624`; each file loads again after every compaction):
  - `AGENT-BRIEF.ARC` L78–88 (1,197 bytes): the vocabulary entries Default, Invariant and Dischargeable restate
    `DEV-RULES.ARC` § Rule Authority, which the same session always loads.
  - `AGENT-BRIEF.ARC` § Key Documents and § Directory Structure, L101–122 (1,172 bytes): a table of file locations
    and a directory tree. Session start reads each of these files from the path its agenda supplies.
  - `DEV-RULES.ARC` § Task granularity, L296–302 (143 bytes): "break down a task into subtasks if it requires
    multiple interdependent changes or complex debugging". It has no recorded reason since the 03-02 extraction, and
    it tells the agent how to decompose, which is a capability rule by the test in `judgment-authority-model`'s
    D5.1.
  - `DEV-RULES.ARC` § Commit and PR surface language, the sentence beginning "By default, titles and bodies carry no
    ARC process vocabulary" (about 250 bytes): `pull-request-format` states it, and the sentence before it already
    says to load that method.
- _Approach:_ replace the three vocabulary entries with one line pointing at § Rule Authority; delete the two brief
  sections and § Task granularity; cut the restating sentence. Change the shipped and installed copies together.
  Check first for links to the removed headings and for tests that read them. The routing table, § Holding ≠
  execution, § Design before implementation and the anti-rider rule
  stay: each is a trigger or guards a quiet failure.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction to route clear cuts.
