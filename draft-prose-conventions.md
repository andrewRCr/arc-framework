# Draft: Prose Conventions

- **Origin:** [internal]. Split from `naming-conventions`' inbound list at its draft-design owner's pass
  (2026-12-01), which kept that unit to the decided visible renames.
- **Purpose:** Settle how ARC's shipped prose uses its vocabulary, casing and emphasis, then apply the result in one
  sweep after `naming-conventions` lands.

---

## Problem / Motivation

ARC's shipped prose has no stated rules for several recurring choices: when a defined term is capitalized, which verb
names which kind of check, how many coined terms a project should have to learn, which emphasis markup to use, and
whether short forms like "spec" and "housekeep" appear in titles and running prose. Each choice has been made locally,
so usage drifts. Seven captures held for `naming-conventions` raise these questions; that unit now renames only
the terms already decided, so they need their own design.

## The open questions

The inbound list holds each capture in full. In brief:

- **Defined-term casing:** lowercase defined terms in running prose and keep an enumerated capitalized list. The Owner
  has decided the direction (2026-10-06); the sweep and the list remain.
- **Verb standard:** codify `audit`, `review`, `assess`, `verify` and `check` as distinct kinds of check.
- **Vocabulary budget:** bound the coined terms a project must learn, defaulting to renaming a coined term to a
  standard one.
- **Emphasis:** italicize narrative-preamble blockquotes only, and use underscores rather than asterisks for emphasis.
- **"Specification" in titles:** uniform full word in titles and prose or uniform "spec"; not a mix.
- **`housekeep` as a modifier:** keep "housekeep drain" or move the prose form to "housekeeping".
- **`Owner` field:** whether the meta field becomes `DRI`.

## Coordination

- **`Owner` → `DRI`** (inbound entry `5ca48309`): weigh it together with `USER-INBOX` capture `a859a0d2`, which keeps
  "the Owner" as the method's role term and addresses the person by name in what ARC shows them. That capture names
  `naming-conventions` as a possible home for its vocabulary half; this unit takes it instead.
- **Defined-term casing** (inbound entry `c9d595ec`): relate it to the house comment style in `USER-INBOX` capture
  `16f3e1a5` (lowercase code comments and docstrings in arc-framework's own code). That style governs code comments,
  not shipped prose, so the two rules sit side by side and must not contradict each other.
- **Vocabulary budget** (inbound entry `2bd7d354`): coordinate placement of any glossary check with
  `knowledge-architecture`.

## Scope boundary (Won't Do)

- No term renames already decided by `naming-conventions`; this unit applies its own conventions on top of that sweep.
- No commit-message rules; `commit-message-conventions` holds them.
- Not `docs/`, which is rewritten as a whole near 1.0.

Depends on `naming-conventions`, whose sweep touches the same prose.
