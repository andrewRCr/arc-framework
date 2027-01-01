# Autonomy grant

The stored grant says what a person handed over for one Errand: every term their answer covers, and the run it starts.
`index.ts` exposes the schema, the codec and the version-checked access; the registration installs the parser behind the
store's raw-state import boundary.

- `grant-schema.ts` is strict at every depth. A missing member, one this build does not know and a newer format version
  each make the grant unreadable, and a value a grant does not have is stored as `null`.
- `readAutonomyGrant` never throws. It gives the whole grant, or an unreadable one with what is wrong and the remedy to
  update ARC. An unreadable grant releases nothing.
- `replaceAutonomyGrant` names the version it replaces. Where another writer came first it applies nothing and returns
  the grant that stands.

A store write of a grant this build can't read whole is refused. One that a newer build stored stays readable as text:
a point read returns its content with no parsed fields, and a listing that includes it names it in `diagnostics`.

No checkout lays the record as a file. `src/lib/autonomy/terms.ts` lists the terms and what a change to each does.
