## Description

### `[ ]` **Name the missing option and its source when `arc delivery plan from-tasks` gets no `--design-inventory`**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `7bab1477`

- _Observation:_ run without `--design-inventory` on a flipped rehearsal copy, `arc delivery plan from-tasks` answers
  only `invalid-command-input`, with no remedy: it doesn't say that the option is required or how the inventory is made,
  so it reads like a store defect. The option is required by the input schema (`handlers/delivery.ts`,
  `DeliveryPlanFromTasksInputSchema`), and the refusal drops the schema's issues. `DEV-RULES.PROJECT` §
  Recovery-complete refusals asks for the observed condition and an actionable remedy.

- _Approach:_ carry the missing field in the refusal, with the verb that prints the inventory's input schema (`arc
  delivery plan inventory schema`); check how an author makes the file. The delivery handlers emit the same bare reason
  in several other places, so fix the family's parse failure if one place does it, and leave the output shape to
  `cli-output-contract`.

- _Sequencing:_ after `cutover-flip` lands, as an Errand within the delivery pause's pull-forward filter
  (`cohort-state-storage.md`); not a reason to open `delivery-rebuild-continuity` (`project-manager.ARC`, 2026-11-25).

- _Captured during:_ `cutover-flip`'s Stage 2 rehearsal (Owner, 2026-11-25, 7:11 am).

- _Hold rationale:_ on the Codex Errand runner's queue of 2026-12-02, item 5; it opens as `--from-inbox
  personal:7bab1477`.
