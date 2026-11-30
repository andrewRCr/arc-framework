# Inbound

## Inbound

### `[x]` **Distinguish eager method loading from active-gated extension checking**
- _Created:_ `2026-06-10`
- _Id:_ `cba6c079`

- _Disposition (2026-07-02):_ Routed to `composable-workflows` D1 — the declaration-family schema rewrite
  of `strategy-workflow-authoring.md` states the split verbs (`methods` load eagerly, `extensions` are
  checked at fire points) as part of settling the family; the `DEV-RULES.ARC` wording fix rides the same
  change. Original capture preserved below.

- _Routed from:_ `USER-INBOX § Atomic`, housekeep drain (2026-06-10); captured during `init-work-unit` for
  `decomposition-machinery`.
- _Concern:_ Two load-bearing statements use the blanket verb "load" for declared methods and extensions:
  `DEV-RULES.ARC` § Method and extension loading, and `strategy-workflow-authoring.md` § Author-side Declaration
  Rule. The intended model is split: declared methods load eagerly, while declared extensions are checked at their
  fire points and load / execute only when they appear in the active-extensions list. The frontmatter verbs
  (`methods` = loads, `extensions` = checks), fire-point directives, and session-init active list already encode
  that split.
- _Scope:_ Reword the statements so method dependencies load eagerly while extension dependencies remain
  active-gated. This neighbors `arc.templates` because it sharpens the declaration/load family before introducing
  another declared content class.

### `[ ]` **Rebase template loading on the surviving declaration family**
- _Shapes:_ `Opening re-scope; § Scope (When Triggered); frontmatter example.`
- _Created:_ `2026-10-15`
- _Id:_ `c2456965`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: workflow-template-loads`), housekeep drain (2026-10-15).


- _Observation:_ The templates executor mirrors a declaration family that includes fire-point-gated extensions.
  Retirement removes that family member and related loading shape.

- _Approach:_ Keep the templates executor and three-role model; update its schema assumptions and example against the
  surviving methods/templates/conditional-entry contract.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

