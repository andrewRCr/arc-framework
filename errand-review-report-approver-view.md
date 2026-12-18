## Description

### `[ ]` **Number findings in the review disposition report by their IDs**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `f4d49c40`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `arc review respond`'s `dispositionReportText` labels findings with numbers that need not match the
  producer's finding IDs: for the `in-flight-by-kind` Errand's pass 2, IDs `…-2-F4`, `…-2-F5` and `…-2-F6` showed as
  F6, F4 and F5, while the reviewer's report used F4 to F6 for them. The approver reads the report beside the
  reviewer's, so mismatched numbers misdirect the approval.

- _Approach:_ take each row's label from its finding ID (or show the ID), keeping the rows' severity order; test a set
  whose severity order differs from its ID order.

- _Captured during:_ the `in-flight-by-kind` Errand's review (pass 2).
