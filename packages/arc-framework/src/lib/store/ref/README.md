# Ref backend

Private implementation of operational state in repository refs. The composition boundary is `lib/store/create.ts`;
tests use its `createRefStore` export. Runtime imports of this directory stay inside `lib/store/`.

`RefStorePorts` supplies filesystem and Git access, identity and actor resolution, clock and sleep controls, randomness,
and lock acquisition. Construction binds pure defaults and failure-time Git checks without consulting those ports.
Operation modules share the resolved context, while identity remains callable for each operation.

`manifest.ts` builds the state token, a tree that names the tip of each ref the token covers. A family marked
`outsideToken` in `FAMILY_REGISTRY` has a ref that no token names, since an older build in the same clone cannot read a
token that names a ref it does not know. The project's direction document is such a family, and so is each person's own.
A change to one alone leaves the token as it was, `changes` never names it, a listing of it carries no token, and a read
of it at one is refused. `versionWithDocuments` returns the token with the tip of each such document's ref and the name
of its owner, from the one listing `version` makes.

Three questions about a ref follow. `isManifestRef` asks whether a token names it, and decides what a manifest holds and
what a saved one may hold. `isLiveStateRef` asks whether it holds state as it stands, in a token or outside every one,
and decides what a write's checks see and whether a pull brought a ref the command had not read. `isStateRef` also
admits retained history, and decides what is locked, published, fetched, migrated and checked for health.

A person's own refs are published by that person's answer. `PERSONAL_FAMILIES` in `../personal-answer.ts` lists the
families that the one answer covers: the personal records, the claims and the direction document. What a push may send,
what a fetch asks for, what the question covers and what each message names all come from that list, so a family with a
person's ref that is left out of it is neither sent nor fetched.
