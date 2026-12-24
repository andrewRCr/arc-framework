## Description

### `[ ]` **Run spec creation's project alignment checks over a later spec amendment that changes scope or technology**

- _Created:_ `2026-12-22`
- _Id:_ `01ebfd39`

- _Kind:_ Fix
- _Area:_ Guidance and skills
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ `create-spec.md` halts on PROJECT-PRD misalignment and on technology new to the project, but a spec
  amended after spec creation skips both: a `fold` at `generate-tasks.md`'s opening inbound entry check and its
  finding propagation into the spec run only the specification-write reviews, which keep the caller's alignment checks
  without adding any, and a `fold` at `activate-work-unit.md`'s Owner's pass amends the spec while activation's own
  alignment checks fire only on project-document edits.

- _Approach:_ State once that a spec amendment changing scope or technical choices reruns create-spec's PROJECT-PRD
  and TECHNICAL-OVERVIEW checks over the amended spec before its save, and point the three sites at it; mirror both
  copies and pin it in `routing-workflow-contract.test.ts`.

- _Captured during:_ the `planning-inbound-checks` Errand's review fix check (deferred finding).
