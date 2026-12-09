## Description

### `[ ]` **Match full-reference labels literally in the shipped link hook**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `57063f3a`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `validate-links.sh` checks a full reference `[text][label]` by inserting the label unescaped into
  `grep -qiE "^\[${ref}\]:"`. A label holding a regular-expression metacharacter is misread: `[x][qa(1)]` with a matching
  `[qa(1)]:` definition is refused as an undefined reference, and a label `a.b` is satisfied by a definition `[axb]:`.
  Projects meet the false refusal at commit.

- _Approach:_ match the label as literal text, case-insensitively (escape it, or compare with `grep -F` over the
  extracted definition labels), and add the punctuation case to the hook's tests.

- _Files:_ `packages/arc-framework/arc/system/.internal/scripts/validate-links.sh` and its `.arc/` copy.

- _Captured during:_ `adopter-install-authority` task-list review, whose closure check refuses such labels to agree
  with the hook as it stands.
