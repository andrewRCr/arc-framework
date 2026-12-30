## Description

### `[ ]` **Tell a compacted Claude Code session that its kept messages came before the compaction**

- _Created:_ `2026-12-29`
- _Id:_ `19026383`

- _Kind:_ Fix
- _Area:_ Session start and status

- _Observation:_ Sessions often report that they ran the recovery audit late, after more edits, commits or reviews, when
  they ran it first. Of 84 compactions since the tool hold landed (#1655), 81 had no held-type call before the audit.
  The hold turned back early calls in two, and one ran on a branch that didn't have the hold yet. In 23 of the 81 the
  session still told its user that the audit was late.

- _Cause:_ Claude Code keeps the newest messages word for word and shows them after the summary, with the recovery
  message last. The work in those messages then reads as if it followed the compaction. The recovery message says that
  the audit is required before continuing and doesn't say when that work was done.

- _Approach:_ Add two sentences to the text `session-start-compact.mjs` injects: the messages shown after the summary
  were written before this compaction, and an audit sent as the first command is on time and isn't reported as late.
  Consider also having `arc recover audit` print whether the hold turned any call back, since that is recorded and the
  session's own account isn't. Keep the injected text short.

- _Verify:_ The hook's test holds the new text. In a real Claude Code session that edits a file just before a
  compaction, the first reply afterward runs the audit and doesn't say it was late.

- _Left out:_ having `arc recover audit` print whether the hold turned a call back. It would add a read of the hold's
  record and new output to the audit page, more than a small change, and the new message was enough on its own: none of
  12 trial sessions reported the audit as late, against 6 of 14 with the old message.
