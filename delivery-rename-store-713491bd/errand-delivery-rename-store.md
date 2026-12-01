## Description

### `[ ]` **Read delivery's rename history from the store, and say why a plan can't be authored when that read refuses**
- _Created:_ `2026-11-25`
- _Id:_ `bd0fbdfa`

- _Observation:_ in a flipped checkout, `arc delivery plan from-tasks` refuses with only `substrate-unreachable`, with
  and without `--task-list`, over a valid meta, spec and task list (probed on a rehearsal copy, 2026-11-25, 8:22 am). It
  gives no condition and no remedy, so nothing says that delivery waits on this move. `DEV-RULES.PROJECT` §
  Recovery-complete refusals asks for both.

- _Cause, read in source at `02ae93bc98`:_ off the branch, `GitDeliveryRenameTransitionSource`
  (`lib/delivery/plan-resolution.ts`) refuses a ref without the transitions folder, which is every base after the
  untrack (`spec-cutover-flip.md` § 4.3). With no plan stored, plan resolution answers `no-match` before it reads
  transitions, so the refusal then comes from `DeliveryAuthoringManager.create`
  (`lib/delivery/authoring-resolution.ts`), which always reads them. With a plan stored, resolution refuses first.
  Either way every authoring refuses, `from-branch` included. The source writes a condition, but the resolution and
  manager results have no field to carry it.

- _Approach:_ off the branch, take the transitions from the store. `readStoreUserReferenceTransitions`
  (`lib/store/user-reference-authority.ts`) already returns them in the type the source returns, with a condition and
  remedy on refusal; carry both to the command. Two constructors and one factory build the source
  (`repository-entry.ts`, `handlers/delivery-execution.ts`, `createCheckoutDeliveryRenameTransitionSource`). Then take
  off the in-repo override from the delivery tests that keep it for this reason (authoring, transfer, delivery entry,
  closeout and landing readiness; `notes-cutover-flip.md`, Tasks 3.4.c.3 and 3.4.d).

- _Review findings it takes_ (Owner, 2026-11-25, 2:17 pm, the flip's disposition set; each reproduced at
  `d6065b2448`): the condition both resolvers drop (`2.5__delivery-rename-diagnostic`, the observation above);
  `2.5__delivery-rename-snapshot`, where `GitDeliveryRenameTransitionSource.enumerate` checks the folder and lists the
  records in two reads of a mutable ref, so an advance between them reads as no-match (moot if the source goes, else
  resolve the tree once); and `S2__delivery-lookup-store`, where `RepositoryDeliveryMemberLookup`
  (`hosts/local/delivery-member-lookup.ts`) takes its rename source from the process default, not the store review
  holds (have it accept the bound store, with an explicit `transitionSource` first).

- _Check first:_ that `enumerate(ref)`'s callers need nothing the store read drops, since it takes no ref and skips a
  terminal unit's former name that is in use again; and that no second cause sits behind the refusal. No authoring step
  past it has run on the store, so if one refuses, stop and report it rather than widen the Errand.

- _Not in it:_ rebuilding a chain after the base moves (`delivery-rebuild-continuity`); how a stacked delivery's members
  treat the specification's review copy, open with `delivery-observe-attest` and live here, since this repository sets
  `storage.track_design_docs: specs`; and the first native run of the two hosted paths (§ Work Unit, "Run native
  delivery's hosted member admission…").

- _Sequencing:_ right after both of `cutover-flip`'s canaries, by `primary.ARC` (Owner, 2026-11-25, 12:07 pm), the first
  step of Gate B's small-landing slice. The Owner wants delivery available as soon as possible after the window. This
  move leaves `delivery-rebuild-continuity`, which § 4.3 gives it to, and answers `cutover-in-repo-removal`'s draft
  question about where it belongs.

- _Evidence:_ `~/dev/agents/arc-framework/runs/cutover-flip/delivery-probe/README.md`, and `repro/jobs/` beside it for
  the review findings (`report.json` in each finding's folder); `notes-cutover-flip.md` § Stage 2, "Delivery authoring
  on a flipped copy".

- _Captured during:_ `cutover-flip`'s Stage 2 rehearsal (Owner, 2026-11-25, 10:14 am).
