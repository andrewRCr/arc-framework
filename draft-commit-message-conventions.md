# Draft: Commit Message Conventions

- **Origin:** [internal]. Split from `naming-conventions`' inbound list at its draft-design owner's pass
  (2026-12-01), which kept that unit to the decided visible renames.
- **Purpose:** Make the commit-message rules agree across the `commit-format` and `commit-footer` methods, the
  commit-msg validator and its tests, and bring the enforced grammar in line with the conventional-commit standard
  it names.

---

## Problem / Motivation

The commit-message rules live in three places: the two methods, the validator in `lib/commit-check/`, and its tests.
They have drifted apart. Footer categories that one workflow prescribes are missing from the method and the hook, some
record kinds (`notes-*` companions, `cohort-*` records) have no valid footer at all, the validator rejects a
parenthetical the method allows, and the `standalone` anchor's set has never been reviewed. Separately, the enforced
`conventional` grammar departs from the standard it is named after: scope is mandatory, the `!` breaking-change marker
is rejected, and the `build`, `ci` and `style` types are missing. In this repository, the `(arc)` scope and the
`docs` type are also used more widely than the method allows.

## The open questions

The inbound list holds each capture in full. In brief:

- **Meta-footer categories:** reconcile the `Context: meta-*.md (...)` set across method, hook and tests, including
  the lifecycle-ceremony markers (promote, park, resume) and an init/activate split that also covers `arc start`.
- **Anchor coverage:** give `notes-*` companions and `cohort-*` records a valid footer, and settle whether a
  parenthetical is anchor-neutral.
- **`standalone` anchor:** review its parenthetical set as its own enum.
- **Standard conformance:** decide each divergence from the conventional-commit standard deliberately.
- **Adherence here:** whether this repository's `(arc)` and `docs` overuse needs a check or only clearer guidance.

## Scope boundary (Won't Do)

- No prose or vocabulary conventions beyond commit messages; `prose-conventions` holds those.
- No term renames; `naming-conventions` applies the decided ones, including in commit-related prose.
