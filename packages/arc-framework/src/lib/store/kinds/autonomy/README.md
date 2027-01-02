# Autonomy grants

A stored grant says what a person handed over: every term their answer covers. An Errand's grant
(`work-item/autonomy-grant`) also names the run it starts. A queue entry's grant (`personal/autonomy-grant`) waits in the
giver's own records, under the entry's ID, until an Errand starts from that entry. `index.ts` exposes the schemas, the
codecs and the version-checked access; the registrations install the parsers behind the store's raw-state import boundary.

- `grant-schema.ts` is strict at every depth. A missing member, one this build does not know and a newer format version
  each make a grant unreadable, and a value a grant does not have is stored as `null`.
- The two grants share their members' schemas, so a later term is added to both at once. An entry's grant has no subject,
  clone, generation or starting commit. It lists the one entry it was given for, with the version approved, and its
  concern is that entry's whole text.
- `readAutonomyGrant` and `readEntryGrant` never throw. Each gives the whole grant, or an unreadable one with what is
  wrong and the remedy to update ARC. An unreadable grant releases nothing. An entry's grant stored under another entry's
  ID is unreadable too.
- `replaceAutonomyGrant` is the one way to write an Errand's grant. It writes the grant and the run's log in one batch,
  since the grant's generation is the ID of the log entry that gave it. It takes both records as the caller read them and
  settles the conflicts the grant had then. Where either record or its conflicts have changed since, it applies nothing
  and returns the grant that stands. The caller composes the log's text, and decides whether to ask again. Given no
  grant, it writes the log alone and the stored grant stays as it is. An act is logged that way, over what its check read.
- `planAutonomyGrantWrite` gives the same writes and observations to a caller with a batch of its own, as the resume of
  an Errand has.
- `readClashingGrants` reads each version of a grant that a sync kept. One this build can't read comes with its text, and
  a caller that only needs whole grants leaves it out.

`entry-access.ts` holds the access to an entry's grant:

- `readStoredEntryGrant` answers none, usable, unreadable or in conflict, from the configured identity's records alone.
  Where one clone removed the grant and another changed it, the conflict stands with no grant beside it. No read of the
  record shows that, so where there is no grant the read also lists the person's open conflicts.
- `replaceEntryGrant` and `removeEntryGrant` take what the read gave. They settle the conflicts it named in the same
  write, and apply nothing where the grant or its conflicts have changed since.
- A batch over several entries takes its writes from `planEntryGrantPut`, `planEntryGrantRemovals` or
  `planEntryGrantWithdrawal`, and adds `observeEntryGrant` for each entry. Without that observation, a write under
  another identity lands in the giver's records.
- `sameEntryGrant` says whether two reads found the same grant with the same conflicts. A start uses it to hold the grant
  to its first read.
- `holdsApproval` says whether a person's records hold an approval of their own for an entry, usable or not. An offer goes
  by it, and only a start judges the approval.
- `listEntryGrants` and `findEntryGrants` also give the conflicts with no grant beside them, which no read of the grant
  shows. The queue's own write uses the second on a listing it makes for the queue as well.
- A conflict with no grant beside it is named in another write's `resolves`. Only a batch with no other write removes it
  as a record, under the verb `resolve`.

A store write of a grant this build can't read whole is refused. One that a newer build stored stays readable as text:
a point read returns its content with no parsed fields, and a listing that includes it names it in `diagnostics`.

No checkout lays either record as a file. `src/lib/autonomy/terms.ts` lists the terms and what a change to each does.
