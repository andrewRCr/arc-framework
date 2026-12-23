## Description

### `[ ]` **Keep a work-unit slug from reading as another unit's UID**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `809c71b5`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ the slug grammar admits any lowercase UUID, and `arc archive`, `arc rename` and `arc teardown` read a
  UUID-shaped operand as a UID before a slug. A unit whose slug is another unit's UID is therefore checked by slug and
  acted on as the other unit: the archive workflow runs `arc status {name}` (slug only), then `arc archive {name}`,
  which archives the unit that holds that UID. The malformed-metadata archive refusal also retries by
  `arc archive <current name>`, and, as before UID operands, its retry drops `--pr-url` and `--completed`.

- _Approach:_ refuse UUID-shaped slugs where slugs are minted and renamed, or have every UID-accepting verb refuse when
  an operand is both a slug holder and a different unit's UID; name the UID in the malformed-metadata retry and keep
  the original options, as the archive admission retries do.

- _Files:_ `src/lib/kernel/schema/slug.ts`, `src/handlers/archive-operand.ts`,
  `src/lib/work-unit/verbs/archive-store.ts` (malformed-metadata refusal), `archive-work-unit.md` Steps 1–2.

- _Captured during:_ Errand `archive-generation-operands`.

- _Folded in:_ at the 2026-12-15 drain, `f4fef1a8`: `findPrimary` in `src/lib/inbox/lists.ts` also resolves a list
  selector as a UID first, so `arc inbox <slug>` for a UUID-shaped slug refuses or returns another unit's inbound list;
  it proposed the same refusal of UUID-shaped slugs where slugs are minted and validated.
