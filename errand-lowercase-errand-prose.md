## Description

### `[ ]` **Lowercase "errand" in ARC's prose, and check that it stays that way**

- _Created:_ `2026-12-26`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`
- _Waits on:_ `review-orchestration-right-sizing`, which changes 18 of the 33 shipped files and adds about 60 such lines
- _Id:_ `2f614b55`

In shipped guidance, readers keep seeing “errand” capitalized mid-sentence, which makes it read like a proper noun.

- _Observation:_ shipped prose under `packages/arc-framework/arc/` writes "Errand" with a capital mid-sentence 237 times
  out of 300, up from 129 out of 233 in October. "Design unit" is lowercase there, so the capital reads as a proper
  noun.

- _Decided:_ `c9d595ec`, in `prose-conventions`' inbound list, holds the rule, its exceptions and its reasons: defined
  terms are lowercase in running prose, and capitalized only at a sentence start, in a heading and as a glossary entry's
  bold label. The enumerated list that keeps its capital is `Owner`, `Candidate` and `Class`; `Class` is new, since it
  names a metadata field and "class" alone is ambiguous. This entry takes that part of the unit and nothing else.

- _Approach:_ state the rule and its list in `DEV-RULES.PROJECT` § Documentation Standards. Sweep the package's shipped
  files, their `.arc/` copies and this repository's own briefs, rules and strategies. Add a check that flags an unlisted
  term capitalized mid-sentence outside headings, code spans and quoted literal names, with a mode that fixes what it
  flags, so a branch open during the sweep can merge the base and run it. Count again on the landed text first.

- _Leave alone:_ literal names, such as the personal inbox's `Errand` section; code identifiers and stored values; ADRs,
  `supplemental/analysis/`, archived records and `docs/`; code comments and test names.

- _Also:_ close `c9d595ec` when this lands, since nothing of it remains for that unit but the CLI's text, a separate
  entry.
