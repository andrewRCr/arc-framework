# Ref backend

Private implementation of operational state in repository refs. The composition boundary is `lib/store/create.ts`;
tests use its `createRefStore` export. Runtime imports of this directory stay inside `lib/store/`.

`RefStorePorts` supplies filesystem and Git access, identity and actor resolution, clock and sleep controls, randomness,
and lock acquisition. Construction binds pure defaults and failure-time Git checks without consulting those ports.
Operation modules share the resolved context, while identity remains callable for each operation.

`rollback.ts` notices saves a state ref lost outside ARC, as to a forced fetch. `refs/arc-lost/` holds them until a
person restores them or sets them aside under `refs/arc-kept/`. Meanwhile `ref-transaction.ts` has Git refuse a write to
that record and a push leaves it out. A move of the store looks for losses on behalf of every checkout before it copies
anything, and stops until they are settled. Send every state ref move through `updateStoreRefTransaction`, which also
has Git log it.
