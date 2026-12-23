## Description

### `[ ]` **Match an archived selector diagnostic only within the requested owner's archive folder**

- _Created:_ `2026-12-02`
- _Id:_ `afc28597`

- _Observation:_ A refused review root-selection read is classified by the selector's own listing diagnostic: a live key must equal the selector's stored path, and any key shaped `refs/arc/archive/<quarter>:<folder>/<path>` is read as the archived form. A malformed live entry whose own path takes that shape is taken for the selector, so a newer-format selector gets the restore remedy instead of the rebuild one. No store write produces such a path, and the earlier inventory reads already report it.

- _Approach:_ Apply the archive-key form only when the owner's listing comes from its archive folder, for example from the owner's archive placement, or have the listing carry each diagnostic's owner-relative path so callers compare it directly.

- _Captured during:_ the `archived-candidate-parse` Errand's third fix check (finding `archived-candidate-parse-local-4-F1`), deferred on the Owner's approval.
