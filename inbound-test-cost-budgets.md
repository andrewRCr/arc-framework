## Inbound

### `[ ]` **Carry the near-limit test list to a session that acts on it, beside stage-budget breaches**
- _Shapes:_ `` the Purpose's "reach a session that acts on a breach" (`54b6b816`) ``
- _Created:_ `2026-12-09`
- _Id:_ `ab78103a`

- _Observation:_ `test-suite-contention-hardening` makes each test limit a hang detector: one of a few named classes
  times a derived factor per platform. Its nightly step lists the cases whose passing time used more than a set share
  of their limit, both as a machine-readable file and in the run summary. Each listed case is to be sped up, split, or
  moved up a class with measured evidence in a reviewed change. That unit produces the list and does not route it
  (Owner, 7:53 am CT 2026-12-09). Until this unit carries it to sessions, the list sits in the nightly summary, where
  only someone looking finds it.
- _Approach:_ route the list through the same surface this unit designs for stage-budget breaches, as a ready item
  carrying its run IDs.
- _Captured during:_ `test-suite-contention-hardening` draft-design, 2026-12-09.
