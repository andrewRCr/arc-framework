---
purpose: Act on a stopped post-compaction recovery audit; a ready audit's page is the whole recovery procedure.
audience: agent
arc:
  methods:
    - read-load-set
---

# Workflow: Session Recovery

Recovery restores ARC operating context after a harness compaction. It starts with `arc recover audit`, run whenever a
compaction injection fires or from the manual `arc-recover` fallback, even when your remaining context feels
sufficient: compaction loss is silent, so you cannot tell from inside what was dropped · `[invariant]`. Run the exact
command the recovery injection supplies, keeping any `--seed-path <path>` operand: it binds the audit to one registered
checkout, whatever directory it runs from. Never reconstruct a seed from the harness summary.

On `ready`, the audit's page names the checkout, the files to read in order and the workflow to resume; follow it, and
nothing here is needed. From a checkout with no work open, it lists the Errands and other transient work open in other
checkouts instead. No record says which session opened one, so match them against the compacted summary. Load this
workflow when the audit stops, fails or prints something malformed, or when its page says to stop. `--json` returns the
typed report, and `--roster` adds every registered checkout's row to it.

Recovery belongs to the session that compacted and owns the work. An agent spawned to carry out a delegated task never
runs it: that compaction erased nothing it was given, and if its own context compacts, it re-reads the task inputs it
was given instead.

## When Recovery Stops

A stop does not decide the project or work-item Owner's next action. Keep any recovery marker in place; do not claim a
ready audit, load guessed context, or resume project work. Bounded diagnosis or repair and a retry of the exact audit
may proceed within existing authority. A task instruction given before the stop is not authorization to resume project
work with unresolved recovery. Subject to higher-priority harness instructions, only a fresh Owner acknowledgement of
the disclosed stop, given in this session and not relayed by another, may authorize a fresh-session re-entry or another
named continuation; disclose that recovery remains unverified. Otherwise ask for direction.

Report each stop reason the page prints. When the command fails or its output is malformed, recovery cannot establish
live state: report that and stop the same way. In a local review's root, recovery does not apply and every ARC command
is refused: whether the audit was refused or failed, clear a pending recovery marker with the command the recovery text
printed, and continue the review whether or not that succeeds. Remedies by reason:

- `seed-locus-unresolved` — the seed path and the registered checkout topology did not select one exact recovery
  checkout. Report its message; do not retry from another directory or treat it as `seed-missing`.
- `seed-missing`, `seed-unreadable` or `seed-invalid` — when the recovery injection reports a seed issue, follow its
  instruction; otherwise report the stop and ask.
- `locus-unresolved`, or a failure of the identity basis — report the page's `Locus:` line as printed. Do not choose
  another checkout row or repair the checkout graph in workflow prose.
- `task-cursor-missing`, `task-cursor-unresolved`, `task-cursor-malformed` or `task-cursor-mismatch` — a stop whatever
  the harness summary says: the summary explains the work in progress, not durable task-list drift. Outside integration,
  the audit has already accepted a cursor moved on by task closes since the seed, so a mismatch is a change no close
  explains. Never fall back to the active meta's `Next Task`.
- `integration-correction-unresolved` — the audit could not prove the closed forward transition, and it stays a stop.
- A page `Stop:` line for a task list without a verified anchor, or a task section the [read-load-set][read-load-set]
  method cannot locate — never substitute another anchor or section.
- Any other reason — its message names the condition. Diagnose or repair it within existing authority, then retry the
  exact audit.

Do not stop solely because the seed is old or `HEAD` moved: the audit's verdict is the authority, and seed age or head
movement is supporting detail only when another reason stops it.

---

[read-load-set]: ../../../methods/read-load-set.md
