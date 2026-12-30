## Description

### `[ ]` **Report a landed Errand merge as landed when other state changes during the command**

- _Created:_ `2026-12-30`
- _Id:_ `92d290f9`

- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

Someone who merges an errand while another session saves its work is told that the merge failed when it landed, and
running it again, as the result suggests, can make things worse.

- _Observation:_ After the host merges, `arc errand merge` pulls state, and `checkPulledState` refuses if any state ref
  changed since the command read it. Another session's save does that, so with several sessions open it happens on most
  merges. The catch-all in `errand-merge.ts` then reports `operation-failed / provider-operation-failed / retry` and
  says the merge stopped before it compared the approved binding. It doesn't read the pull request again. The pull
  request has merged, the Errand stays open, and running the merge again, as the result suggests, can remove the
  checkout and fail once more. Seen on #1669, #1670 and #1672.
- _Approach:_ Once the host confirms the merge, report it as landed whatever fails afterward. Then finish the close from
  a fresh read of the state, or print the `arc errand close` command that does. Where the outcome isn't known, read the
  pull request again before reporting a failure.
- _Files:_ `packages/arc-framework/src/handlers/errand-merge.ts`,
  `packages/arc-framework/src/lib/store/ref/session-movement.ts`
- _Captured during:_ landing `state-remote-naming` and `adr-number-clash`
