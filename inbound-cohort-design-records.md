# Inbound

## Inbound

### `[ ]` **Give a cohort's shared decisions one live place to change after their owner ships**
- _Shapes:_ `"Give a cohort's group-level design a record form of its own", its "dated history section or forward`
- _Created:_ `2026-10-24`
- _Id:_ `eaffe66f`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

  relations in place of inline amendments".

- _Observation:_ the state-storage program records changes to shipped members' decisions as "Forward amendments to
  shipped specifications" sections in later members' specs: `spec-seam-lifecycle.md` § 18 began it (2026-10-13), and
  seam-locus § 15, seam-status-roadmap § 11, seam-decomposition § 17, seam-delivery-review § 13, storage-projection
  § 16, and storage-ref-backend's spec ("a forward amendment to D10") followed; `cohort-identity-verbs`'s draft carried
  11 entries "as `spec-seam-lifecycle.md` § 18 and `spec-seam-decomposition.md` § 17 do theirs". The cause is the
  record's shape: `cohort-storage-seam.md` § Shared contracts keeps each shared decision in its owner's draft through
  its spec and points there, "never the design itself", so once the owner ships, its frozen spec is the only place the
  decision is written, and a later change has nowhere to land but another spec. Two costs followed. A reader finds a
  decision's current form only by chasing amendment chains across archived specs. And review treats the list as
  complete, so every behavior change needs an entry or reads as a propagation gap (`cohort-identity-verbs` pass 3 F1
  named a missing closeout-rule amendment). A spec is binding only within its own work unit, and it describes what that
  unit builds with no reference to what another built, so the relation between members' decisions belongs to the live
  cohort record, which stays live while any member is.

- _Approach:_ PR #1100 added the interim rule: both state-storage cohort documents say a shipped member's spec is not
  amended, and a change to a shared decision is recorded in the cohort document beside the item, stating the decision as
  it stands. The record form should make that the shape rather than a paragraph: shared decisions stated in the cohort
  record itself, or in an ADR where the decision is architectural, with a dated change history. The approved
  forward-amendment sections in live and archived specs stay as written.

- _Captured during:_ `cohort-identity-verbs` draft-design pass 3, 2026-10-23.

### `[ ]` **Close a cohort at archive only when its closeout criteria hold, not when its last member leaves**
- _Shapes:_ `"Give a cohort's group-level design a record form of its own" (its closeout assertion)`
- _Created:_ `2026-12-03`
- _Id:_ `035da73c`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ at the flip's head (`2faaba6c9a`), `prepareObservedCohorts` (`lib/work-unit/verbs/archive-store.ts`)
  moves a cohort to `completed` once its holdings are empty, and `archive-work-unit.md` Step 3 then writes its Closeout.
  Nothing reads the cohort's own closeout criteria. `storage-cutover`'s require every register row it owns closed, and
  some rows close only after a member's merge, so a member archiving before its merge under `with-integration`, or a
  sibling archiving after it, can close the cohort while those rows stay open. `cutover-documentation`'s task-list fix
  check found it (graded critical by the reviewer). That unit works around it with a pending line in the cohort record
  and an Owner stop before the archive that would close the cohort.

- _Approach:_ a design to record, affecting every cohort: let archive read a cohort's closeout state before closing
  it, such as an open-obligation field members save to the cohort record, or stop for the Owner whenever an archive
  would close a cohort whose criteria the CLI cannot evaluate.


- _Captured during:_ `cutover-documentation` generate-tasks, the task list's fix check round 2 (Owner approved the
  capture, 8:35 pm CT 2026-11-25).

