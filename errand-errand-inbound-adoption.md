## Description

### `[ ]` **Let an Errand's owner add its inbound list from another checkout**

- _Created:_ `2026-12-15`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`
- _Id:_ `1ae5f140`

An Errand owner who saves a new inbound list beside the Errand's description in another checkout gets a refusal saying
no record owns the file.

- _Observation:_ A new `inbound-<slug>.md` saved beside the owner's projected Errand description in another checkout
  is refused with "No record owns": adoption sends only the description to the Errand lookup, and needs a design
  unit's meta for any other file, while an Errand's primary is its record. An inbound list already in the store
  saves and moves as it should. Behavior on `main`; found by the `in-flight-by-kind` review's pass 2.

- _Approach:_ resolve a new inbound list against the work item's actual primary (meta or Errand record) in adoption;
  test owner and non-owner attempts from another checkout.

- _Captured during:_ the `in-flight-by-kind` Errand's review (pass 2).
