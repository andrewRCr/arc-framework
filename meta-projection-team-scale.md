# Metadata: projection-team-scale

| **State** | **Owner** | **Branch**                   | **Class** | **Priority** |
| --------- | --------- | ---------------------------- | --------- | ------------ |
| `Active`  | `andrew`  | `feat/projection-team-scale` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-projection`
- **Depends On:** [none]

- **Origin:** [internal] — the split of `projection-worktrees`' scale changes (2026-11-07)
- **Design:** `spec-projection-team-scale.md`
- **Task List:** `tasks-projection-team-scale.md`
- **Review Rubric:** [none]
- **Candidate:** `sha256:ee58bfbe450544275cb7a548c8691bb1bde66db9363e3058f594a0886d4ca21d`

- **Current Workflow:** `prepare-work-unit`
- **Blockers:** Waiting for the storage cutover's window to close; this unit lands second after it, the Owner present.

- **Next Action:** prepare-work-unit Step 2 — after the window, merge the flipped `main`, verify at that head, and
  take the Owner's review terminus before publishing.

- **Commit at Handoff:** `51d84cee97`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

All tasks are closed; what remains is the path from pre-publication to integration, after the storage cutover's
window. Code review of this unit has stopped by the Owner's decision (2026-11-25, 7:03 am CT, at `123af1b4f8`). Start
no review pass, fix check, or code fix unless the Owner asks.

1. **Wait for the window.** The stop is Monday 11-30 at 10:30 am CT (Owner, 11-29, 1:29 pm CT, relayed by
   project-manager.ARC), and the close is expected between about 1:30 and 3 pm. From the stop, write nothing to this
   branch or checkout until project-manager.ARC says the window has closed. During the window this checkout is an
   authorized deferral (Owner, 11-27, 6:53 pm CT; A42 in the flip's specification): the driver gives the branch its
   deletion commit and comparison, tries the merge of the flipped `main`, aborts it on the conflicts, and leaves the
   workspace folder in place. Expect the head to be past `51d84cee97` afterwards.
2. **Land second.** This unit is the flip's second canary (Owner, 11-25, 11:51 am CT): it goes after the first canary,
   an Errand on a `Context:` footer's task list, has landed, with the Owner present, and no other work unit lands
   until it has. Resume with a fresh `arc-session` on the rewritten workflows; where a command in these notes differs
   from them, the workflows govern. The first act in that session (project-manager.ARC, 11-29): resolve the conflicts,
   rebuild, run `npx arc materialize projection-team-scale --here`, then bind. Do not hand off between this unit's
   archive and its merge: hand off before `integrate-work-unit` Step 8, or hold the session through the merge (Owner,
   11-27, 4:57 pm CT).
3. **Merge the flipped `main`** with `git merge --no-commit`, never a rebase. Six code paths conflict; their
   resolutions are below. A hand-resolved merge is an ordinary change: stop at a structured approval gate before
   committing it (`WORKING-MEMORY`, the base-conflict entry), then run
   `npx arc check new-head --from <pre-merge head>` and push.
4. **Verify at the merged head:** mark Success Criteria 14 to 29 `[~]` as superseded by A17 where verification asks,
   run `. ~/.memcap.sh && nicecap npx arc check gate merge --force`, then dispatch hosted CI with no diagnostic inputs
   (`gh workflow run ci.yml --ref feat/projection-team-scale`).
5. **Re-enter pre-publication.** If it refuses `candidate-unexplained-delta`, render its three applicability texts
   verbatim and wait for the Owner's choice. Then expect `approval-required / obtain-ceiling-override` for pass 34,
   which the Owner does not want: ask once for the Owner's acceptance of the review terminus at that exact head, and
   only then carry `lanes.frontline.invocation: { mode: "skip" }` with
   `lanes.standard.terminus: { mode: "owner-accepted" }` (`WORKING-MEMORY`, the terminus entry). The acceptance has
   not been given yet.
6. **Convergence verification, `arc publish`, then `integrate-work-unit`.** If a landing step fails and the cause is
   not clear, stop and take it to the Owner before retrying; anything the flip owns goes to project-manager.ARC.
7. **After landing:** tell `primary.ARC` the held Errand capture "Bind the archive re-lock's close to the file it
   checked" (`USER-INBOX § Errand`) is ready, and revisit the ten older deferral captures listed below.

### Additional Context

- **The conflicts with the flipped `main`,** read from a dry merge (`git merge-tree`) against `feat/cutover-flip` at
  `6554513151` on 11-29, which holds `main` through `1a7c596190`; `main` alone still merges clean. Seven paths
  conflict, one region each: five in code, ADR-035, and `ROADMAP.md`. Each keeps both sides; none needs a design
  choice. The dry merge was not type-checked or tested, and the branch may move again before the window, so read the
  conflicts again before resolving.
    - ADR-035: keep this unit's 2026-11-17 amendment (the read-only archive) and the flip's two (2026-11-14 notes ref,
      2026-11-17 sync push order), in date order.
    - `cli-help.test.ts`: keep this unit's test for `arc edit` help, and take the flip's new title for the next test.
    - `cli-help-content.ts`: keep `edit` in the errands group and take `store` in the setup group.
    - `projection/materialization.ts`: take the flip's refusal when Git's exclude cannot be updated (drop the `throw`),
      and keep `format: PROJECTION_INDEX_FORMAT` in place of the literal `2`.
    - `projection/sync-materialization.ts`: import both `type ProjectionRootState` and `projectionSwitchedOff`.
    - `sync-materialization.test.ts` (integration, new since 11-25): keep both sides' imports, which are `SlugSchema`
      beside `ArchiveQuarterSchema`, this unit's three removal imports (check, persist, release), and the flip's
      `AuditEntrySchema`.
    - `.arc/backlog/ROADMAP.md`: generated. If the driver's deletion commit has not already removed it from this
      branch, regenerate it once every other path is staged (`npx arc hook-remedy-roadmap-conflict`).
- **Watch the index format at landing.** This unit sets `PROJECTION_INDEX_FORMAT` to 3; the flip's branch has 2. Once
  this unit lands, every checkout's flip-laid index is at the older format. The specification covers it (the read-only
  lay over an archive the flip laid writable), and it is the part of this canary most worth watching.
- **Keep an open ask of the Owner in view** (`~/.codex/host/messaging.md`; Owner, 11-27, 11:04 am CT). While this
  unit waits on the Owner, as at the merge's approval gate and the terminus acceptance, end every reply to them with
  the whole ask: what is ready, numbered steps, and what to send back, under "Also still open:" when the reply is
  about something else.
- **`main` is merged through `5dcc3b29ae`** (`32d12e4d72`, 11-25, clean, Owner-approved). ARC asked for no
  applicability selection over that clean merge. `main` has since moved (`1a7c596190` on 11-26).
- **Where review stands.** Complete pass 33 (five fresh Fable evaluators over the right-sized unit) found 0 critical,
  0 major, 19 minor; all fixed in `e0a97f786e` and recorded with ARC (`15f0d29f2a`). Three Astra xhigh fix checks
  followed, outside ARC's lane record. Their fixes are `8c982a7c27` and `123af1b4f8`, with records in `9d4ecf6165`;
  the Owner selected `targeted-check` applicability over them (`ab8a815e4a`). The third check left one finding it
  graded major (`closed-entry-keeps-the-previous-inodes-stat`) and four minor code and test findings: the Owner
  deferred all five to the Errand capture, overriding their own "no major" stop rule on the PM's recommendation. The
  Owner rejected `opened-marker-replay-and-held-output-unverified` and
  `case-alias-remedy-test-conflates-checkout-and-cwd`.
- **Do not reopen the line-ending case here.** Three repairs to one narrow case (a save changing only the line endings
  of an archived text file other than Markdown) each opened another round. `main`'s archive held 602 files on 11-25,
  none of them other than Markdown. The settled behavior is A20 and A21 in the specification.
- **ARC refuses handoff and session start while applicability is unresolved** ("Candidate target requires
  request-authority"). After any commit that leaves a delta the Candidate cannot explain, get the Owner's selection,
  commit it, and only then hand off. A handoff's own meta commit does not reopen it.
- **No new captures in the primary's `USER-INBOX.md` until the window closes** (Owner, 11-27, 12:41 pm CT): the file
  is near the import's size cap. Keep a capture here or in the runs folder and place it after the window.
- **Pre-publication inputs.** Under `~/dev/agents/arc-framework/runs/projection-team-scale/rescue-2026-11-24/`:
  `pass33/facts.json` (`--change-set`), `pass33/lanes-approved.json` (`--lanes`, carrying pass 33's spent ceiling
  override, so rebuild the lanes value for the terminus), and `merge-5dcc3b29ae/prepub-result.json`, whose
  `nextAction.command` holds the last `--resume` token. The lane read stands at five complete passes against a
  ceiling of two.
- **Post-compaction recovery stops.** The Owner's blanket approval of `head-lineage-mismatch` and seed `load-set-drift`
  stops (2026-11-24, 10:47 am CT) covered that session only. A new stop needs the Owner's acknowledgement again.
- **Owner's model choices for this unit:** Astra xhigh for fix checks, fresh-context Fable evaluators for a complete
  review, Sol for a delegated build, and delegation of work that lands only with the Owner's approval naming the
  scope. The registry's default for a fix check is Sol; the Owner's choice overrides it here.
- **Inherited hazards** in `main`'s projection code, found by this unit's review and not fixed here, are with the PM:
  `rescue-2026-11-24/inherited-hazards.md` in the runs folder. The PM expected fixes for two of them on `main`; #1407
  and #1408 landed there on 11-25 and are merged here, but were not checked against that file.
- **Older deferrals, each with a `USER-INBOX § Errand` capture,** several about mechanisms A17 withdrew:
  `clash-drawing-swap-refusal-not-kept-for-command`, `command-end-copy-settlement-ignores-archive-selection`,
  `archive-change-refusal-skips-command-answer`, `refused-move-destination-still-removes-old-path`,
  `edit-foreign-checkout-remedy-for-archived-operand`, `path-refusal-mark-survives-repaired-lay`,
  `retirement-names-nested-checkout-git-internals`, `sweep-fallback-selection-test-only`,
  `archive-refusal-naming-conflation`, and `timing-inherited-macos-absolute-start-round8`.
- **Every Owner decision of 11-24 to 11-27** is in `~/dev/agents/DECISIONS.md` with its time and quoted words. The
  runs folder holds no clone of the repository and is removed when this unit archives.

### Blockers

Waiting for the storage cutover's window to close; this unit lands second after it, the Owner present.

---
