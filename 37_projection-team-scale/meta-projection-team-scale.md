# Metadata: projection-team-scale

| **State** | **Owner** | **Branch**                   | **Class** | **Priority** |
| --------- | --------- | ---------------------------- | --------- | ------------ |
| `Shipped` | `andrew`  | `feat/projection-team-scale` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-projection`
- **Depends On:** [none]

- **Origin:** [internal] — the split of `projection-worktrees`' scale changes (2026-11-07)
- **Design:** `spec-projection-team-scale.md`
- **Task List:** `tasks-projection-team-scale.md`
- **Review Rubric:** [none]
- **Candidate:** `sha256:ee58bfbe450544275cb7a548c8691bb1bde66db9363e3058f594a0886d4ca21d`

- **Current Workflow:** [none]
- **Blockers:** Waiting for the storage cutover's window to close; this unit lands second after it, the Owner present.

- **Next Action:** [none]


- **PR URL:** <https://github.com/andrewRCr/arc-framework/pull/1413>
- **Completed:** 2026-11-30

## Release Notes Entry

Archived work in a checkout is now read-only, and a correction to it starts with `arc edit`. `arc save` reads only the
archived files someone opened, so its cost no longer grows with the size of the archive.

### Added

- `arc edit <path>` opens one file under `.arc/completed/`, or a new file at an archived path, for an in-place correction
  in the current checkout. `arc save` records the edit and lays the file read-only again.
- `arc status` lists the archived files a checkout has open.

### Changed

- Files under `.arc/completed/` are laid read-only, with a notice naming `arc edit` then `arc save`. Who may correct
  archived work is unchanged.
- `arc save` reads only opened archived files, rather than every file and index partition in the archive. Each checkout
  rebuilds its projection index once after upgrading, since the index format changed.
- An archived file edited without `arc edit`, or a new file made under `.arc/completed/`, is named in `arc sync`'s
  report, and removing the checkout refuses over it until it is opened with `arc edit` and saved.
- `arc sync` repairs an archive index partition whose contents no longer match its name.
- The post-release errata convention opens the archived meta with `arc edit` before editing its Release Notes Entry.

## Completion Notes

Delivered the read-only archive and `arc edit`. The projection lays every archived file read-only, as a lay mode rather
than an edit right, with a notice naming the two commands; `arc edit` opens one file, or a new file at an archived path,
under the same rights, and marks the opening on its entry's index partition, which moves the index to format 3. A
command's start takes opened edits in, and `arc save` reads only the opened, unsettled, and resolved entries and the
partitions the header marks, then re-locks what it landed. `arc sync` names forced edits and new archived files and
repairs a mismatched archive partition; the removal check and the persist and release steps refuse over an unopened edit
and persist an opened one. `arc status` lists opened files, and ADR-035 carries item 6's amendment.

The design was amended forward 21 times. A1 to A16 came from review, each adding a mechanism to the archive's commands:
receipts, journals, a path check, access and inventory holds, and a rule keeping waiting edits out. A17 withdrew all of
them, since each patched one site of code every projected root shares, returning the build to the design as activated
with the earlier fixes that serve it; Success Criteria 14 to 29, which those amendments added, are marked superseded.
A18 and A19 restate what lands an unsettled correction, and A20 and A21 settle a save that changes only an archived text
file's line endings. The storage cutover landed first, so the merge of `main` resolved six conflicts keeping both sides,
gave `arc edit` the cutover's new refusal for an unwritable Git directory, opened the archived file first in a save test
the cutover added, and ran this unit's pre-switch `arc edit` end-to-end test under the in-repo store override; as § 10.4
provides for that order, the errata convention was rewritten onto `arc edit`. The cutover's PR-URL backfill guidance
still describes an in-place edit and is captured for an Errand.

On each reference, a no-change `arc save` over 60,320 archived files took no longer than over 800, with paired
differences of −1.117 ms on Linux, −5.826 ms on Windows, and −1.214 ms on macOS against growth limits of 5, 10, and 10 ms;
opening one archived file added +1.450, −0.536, and +6.525 ms to a start, within its margin. The macOS absolute start
budget, missed intermittently, is inherited and captured for its owner. Pre-publication review ran five complete passes
and a series of fix checks, then closed by Owner acceptance at the merged head with frontline skipped; one finding graded
major and four minor findings from the last fix check are deferred to an Errand. At `5672de90c4` the forced merge gate
passed 22 checks, including 472 of 488 store suites, and hosted run `46513309991` passed every job it ran; the merge's
residual was settled by a targeted run of 230 projection, help, and edit test files.

---
