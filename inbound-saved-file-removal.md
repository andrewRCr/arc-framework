## Inbound

### `[ ]` **Decide whether a companion saved by mistake needs a verb that removes it**

- _Created:_ `2026-12-02`
- _Captured by:_ `andrew`
- _Shapes:_ `Scope`
- _Reviewed:_ `2026-12-31`
- _Id:_ `500576ea`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ on a flipped rehearsal copy, a file added to a planned stub's projected folder and saved became a
  `work-item/companion` record. Deleting the file and saving again left the record listed. Seen once, not reproduced
  with the save's report read.

- _Assessment:_ by design, not a defect (`project-manager.ARC`, 2026-11-25). Write-back sends no removal, since a
  deleted projected file is rebuilt (`spec-projection-write-back.md` § 7.2, D13; `arc sync` rebuilds it). The flip's
  spec § 8.7 says no verb deletes a companion, and a file removed from disk reads as unedited and returns at the next
  refresh. What is open is the product question: a file saved by mistake stays in the store with no verb to remove it.

- _Approach:_ first check what `arc save` reports after the delete. Then decide whether a removal verb, a refusal to
  adopt an unexpected name, or the present behavior with a plain report is wanted. A verb is design work, so a yes
  becomes a stub.

- _Sequencing:_ after the flip's window; nothing in it depends on this.

- _Captured during:_ `cutover-flip`'s Stage 2 rehearsal (Owner, 2026-11-25, 7:11 am).

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).
