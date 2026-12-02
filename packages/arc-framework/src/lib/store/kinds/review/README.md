# Review record kinds

The review family holds portable producer results and the decisions and evidence that apply to them.
Each kind owns its content schema, codec, storage identity, and any checks that need other records.

- `outcome/` stores one ended local, frontline, or hosted attempt and derives producer identity, pass counts, and
  settlement from stored responses.
- `decision/` stores immutable extra-pass grants, termini, lane skips, and withdrawals.
- `evidence/` stores an approved response with its exact result binding, monotonic performance, and settlement.
- `adversarial-pass/` records advisory review over exact planning and verification artifacts.
- `candidate/` validates the complete managed Candidate, including canonical identities and evidence references.
- `integration-boundary/` reads retained and current continuation formats, admits current writes, and derives the
  standard-lane readiness binding.

`index.ts` exposes schemas, codecs, identities, and derivations. Kind-owned registrations stay private to the store
and join its complete production list. The repository adapter uses a separate registration list and defers its
existing Candidate and boundary codecs until those records are read or written.

`paths.ts` resolves Candidate and boundary record paths through the semantic layout addresses.

`candidate/access.ts` and `integration-boundary/access.ts` provide typed reads and version-checked writes. Calls use
an explicitly supplied store, or open the checkout's store with the supplied Git runner. An explicit file port,
directly or under `fs`, retains filesystem-adapter behavior. Their prepared puts join the caller's own atomic batch.
The shared error constructors preserve version-conflict identity across typed access and filesystem adapters.

`outcome/access.ts`, `evidence/access.ts`, and `decision/access.ts` bind portable facts to one supplied store and work
item. Creates and evidence advances also expose prepared puts for an invocation's atomic batch. Listings distinguish
complete results from missed entries and unavailable observations, retaining the reported repair guidance.
`evidence/composed-record.ts` reconstructs native approved-disposition reads from a producer's evidence chain and
outcome, preserving optional tags, authorizations, and performed responses. Local and frontline command references
resolve to outcome keys; hosted references keep their acknowledged producer identity and lane-operation binding.

The review gate's `runtime/family-ports.ts` selects these ports from the invocation's backend capability. Repository
adapters remain selected before off-branch storage; working-state publication retains its separate numeric CAS port.

Boundary access reads and writes version-one content in the repository and accepts version two natively; its public
versioned shape can select a content version through its type parameter. Store versions remain opaque, while
repository-backed versions remain byte digests.

`candidate/history.ts` reads supersession chains and exact record revisions natively through stored record versions,
and in the repository through its plain path log, retaining Candidate versions introduced by merge commits that
rename-following history can omit.

`mapping-outcomes.ts` turns an ended lane attempt into a portable outcome using its original admission and recorded
facts. The review gate uses it to publish ended local and hosted attempts before clearing their pending state. The
gate checks completed frontline attempts against outcomes already published by the frontline producer.

`mapping-hosted.ts` and `mapping-frontline.ts` convert hosted and frontline admissions and results.
`mapping-sources.ts` resolves the local operation or decodes the frontline outcome for an exact operation ID.
`mapping-error.ts` attributes a failed mapping step to its source and retains the cause and any supplied join details.
