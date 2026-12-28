## Inbound

### `[ ]` **Set a few shared rules for how commands look, and apply them to the commands people type**

- _Shapes:_ `the unit's purpose and scope: what a person sees and does in ARC's CLI, before launch`
- _Created:_ `2026-12-28`
- _Id:_ `2a3a240d`

- _Observation:_ sixteen common commands were recorded in a new project. They don't look like one tool:
    - `arc locus`, `arc inbox` and `arc status --project` print plain text or raw Markdown, others draw boxes, and
      `arc route` prints raw JSON to a person.
    - Bare `arc status` lists all 36 settings.
    - A long path in a box breaks mid-word, so it can't be copied (`arc status <slug>`).
    - `arc status` calls an unknown unit "nonexistent" and exits 0, while `arc inbox` reports an error for one.
    - `arc start` and most others print nothing for about 0.7 seconds.
- _Approach:_ decide the rules first: layout, width and wrapping, color, errors that say what to do next, when to show
  progress, and how questions are asked. Put them in the shared presentation code, not in each handler. Then sweep the
  commands a person types; most of ARC's commands are run by agents and need no polish. If it has to shrink, keep the
  ones a newcomer runs first: `init`, `start`, `status`, `sync` and `update`.
- _Boundaries:_ human-readable output and prompts only. JSON, codes, exit codes and the output mode belong to
  `cli-output-contract`, which leaves human-readable output out of its contract. The text of the install questions is
  `skill-infrastructure-cleanup`'s where it drops the tools question.
- _Order:_ after `review-orchestration-right-sizing` and `shared-inbox-model`, which both change `handlers/shared.ts`,
  and before `docs-content-sweep` re-records its terminal demos.
- _Captured during:_ a look at how the CLI presents itself, before launch

### `[ ]` **Keep ARC's own timing measurements out of ordinary output**

- _Shapes:_ `which notices a person sees after a command`
- _Created:_ `2026-12-28`
- _Id:_ `ad5ee809`

- _Observation:_ when a checkout's recent refreshes are slow, commands print lines such as `projection: <checkout>:
  fan-out median 924.3 ms exceeds 750 ms.` (`reportProjectionTripwires` in `lib/store/projection/timings.ts`), one for
  each slow checkout. With several checkouts open, one command printed seven. A person can do nothing with them, and
  they bury the command's own result.
- _Approach:_ show them only where someone asks about health, such as `arc health` or the projection status, which
  already formats the same text. If one should still reach a person unasked, say in plain words what is slow and what to
  do. Check ADR-049 for who the notice was meant for before moving it.
- _Captured during:_ a look at how the CLI presents itself, before launch
