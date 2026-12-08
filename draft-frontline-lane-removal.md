# Draft: frontline-lane-removal

- **Origin:** [internal] — extracted from `local-review-default` on 2026-12-08, by the Owner's decision after three
  design review loops there (3:13 pm CT).
- **Purpose:** Remove the frontline review lane outright, behind a version boundary for stored review state, so that no
  CLI build resumes review state written in another format.
- **State:** Draft — the direction is decided; the boundary's design has not started.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** rough. The direction is settled and traced once; four points are open (Open points).
- **Depth and Class:** `Heavy`, seeded by the cut; the entry read confirms it and resolves depth.
- **Resolved (the Owner, 2026-12-08):** the lane is removed ("frontline removal = decided, not a lean any longer"); the
  removal is its own unit; it starts with a version boundary and then deletes the lane outright.
- **Open:** the four open points, and the boundary's design.
- **Next:** the draft-design entry read, then the open points by trace.

## Problem

The frontline lane no longer fits as a core-path concept. Without a hosted pass after publication it is one more pass,
at most a slot for another model, and `local-review-default` makes local review the default with hosted review an
opt-in. The lane's removal was planned there as mostly deletion. Four design review looks showed it is not.

**The root problem.** Two facts about stored review state, which every look met from a different side:

- **Stored review records are suspended work, not data.** They hold requests replayed as command input
  (`createLineageReviewComposer` copies `responsePolicyRequest` into its settlement action), saved next actions and
  replay tokens, and a requirement identity hashed over routing reasons. A newer CLI has to resume them, not only parse
  them.
- **The store has no version boundary.** Each checkout runs its own CLI build against one shared store, some readers
  cross owners (`createNativeLocalSourceSweepRecords`), nothing marks which build wrote a record, and nothing retires a
  unit's review state.

Any change that takes something away from the review model meets both. `review-orchestration-right-sizing` chose "stored
review shapes only gain" for that reason, and withdrew it once this unit's boundary existed to build behind (the Owner,
2026-12-08, 3:49 pm CT).

**Success signal.** `arc review frontline` and the frontline settings no longer exist, and source, tests and shipped
content no longer name the lane. A unit that crosses the boundary in the middle of its review reaches
`candidate-publish-ready` again by attesting and reviewing on the new build, with no hand edit of a record.

## Design

The direction is the Owner's (2026-12-08, 3:06 and 3:13 pm CT). Everything below it is this unit's to design.

### The boundary, then the deletion

- **The property.** A CLI build never resumes review state written in another format. With that held at the storage
  layer, the removal is deletion: the new format has no frontline shape, and no path that continues an old record is
  kept.
- **Old build meets a newer record: it stops, as today.** `decodeRecord` returns the diagnostic `unknown-format-version`
  when a record's stored format is newer than the build's, with the remedy "Return to the merge base or rebuild with
  support for this format version."
- **New build meets an older record: the missing half.** Today it parses the record with the current parser. The
  direction is that an older record of a kind whose format moved reads as absent, so the unit redoes its gate from
  attestation.
- **Only kinds whose shape changes move.** Planning pass records (`review/adversarial-pass`) keep their shape and their
  format.

### What the trace found (2026-12-08, at `a6cb1bece0`)

A bounded read by this session with two partial source inventories. Treat it as leads; the design re-reads each.

| Place                  | What is there                                        | Where a boundary applies            |
| ---------------------- | ---------------------------------------------------- | ----------------------------------- |
| Each unit's ref        | Eight `review/` kinds, the Candidate among them      | `decodeRecord`; the registry format |
| Git's common directory | Six `review-gate` namespaces, two more directories   | `namespaceRoot`; two direct sites   |
| Review pin refs        | `refs/arc/review/local/`, `local-scope/`; not synced | the two files that build them       |
| Outside the store      | Hosted comments; the meta's Candidate id             | cannot be reset                     |

- Every stored record carries a format number in its ref's metadata; writes take it from the registry, where
  `formatVersion: 1` is set for every kind in one line.
- `namespaceRoot` resolves `<Git common directory>/arc/<root>/<namespace>`; `operation-locks` and `materializations` are
  addressed directly.
- A unit that crosses loses its Candidate. `arc publish` then refuses with "The current Candidate identity is absent or
  stale; re-attest it.", and the integration checkpoint blocks with `candidate-missing`. Both are recovered today by
  attesting again, so the unit redoes its attestation and its review; a hosted request is spent again.

### Open points

- **Key collisions.** `review/outcome` and `review/decision` are create-only. Whether a second review at the same head
  can produce a key an older record already holds is unread.
- **Projects with state on the branch.** There the Candidate and the boundary are tracked files
  (`.arc/system/.internal/candidates/`) with no format number, and operations live in a shared directory
  (`LocalReviewOperationStateStore.readOperationSnapshot`). This repository is not on that arm.
- **References from outside the review family.** The meta's `Candidate` field holds a Candidate id; whether delivery or
  Errand records point at review records is unread.
- **A skipped record must not raise a diagnostic.** Review readers treat a listing with diagnostics as incomplete and
  stop (`fact-access.ts`, `readiness.ts`).
- **The lane field.** With a boundary, `lane` can be flattened out of requests, results and records in the same change,
  or kept with one value. Undecided.
- **Configs that still name the removed keys.** Today `validateConfigFile` warns on an unknown key and
  `readConfigSettings` ignores it. Whether that is enough under the pre-release posture, or `config-migration-registry`
  takes the keys' removal, is undecided.
- **An older checkout that has no newer build to merge.** Before a format-raising unit lands, base holds no build that
  reads its records, so the decoder's remedy ("Return to the merge base or rebuild…") leads nowhere. An older checkout
  can still meet those records: its cleanup sweep for a shared review source parses another owner's pinned in-flight
  record and reads that owner's outcome (`createNativeLocalSourceSweepRecords`). This unit's own build has the same
  exposure while it is unlanded. Reported from `review-orchestration-right-sizing`'s second design review (its finding
  13); not re-read here.
- **The storage contract.** The boundary changes how the store reads records; its register row in the `state-storage`
  cohort is to be found before design.

### What goes

- The `arc review frontline resolve` and `arc review frontline run` verbs; the frontline half of `--lanes` and of every
  request, result and record; the `coderabbit-cli` source, the only one `REVIEW_SOURCE_CAPABILITIES` declares for the
  lane, with `providers/coderabbit/executable.ts` and `process.ts`; the settings `review.frontline_sources` and
  `review.frontline_max_passes` and the git config key `arc.frontlineSources`; a decision's `lane-skip` choice; the
  routing reason `frontline-inactive`, the policy request's `frontlineActive`, and the advisory `unrecordedLaneAdvisory`
  writes; the `code-review-frontline` method and the lane's passages in the 18 other shipped content files (Size). The
  standard lane's hosted sources `coderabbit-pr` and `codex-pr` stay.
- **What a surviving file uses from a lane-named file moves.** Surviving files import 63 exports from 27 lane-named
  modules; each goes with the lane or moves under another name, and the spec classifies all 63. Known to move:
  `parseReviewSourceIds`, which parses the standard list too; `readNativeApprovedFixPassJudgment`, which reads
  conditional pass authority for the standard lane; and the response binding, which carries a delivery plan's root
  Candidate head beside the selected member.
- **A delivery plan's review target.** `selectDeliveryReviewMember` keeps the plan's last member whenever no frontline
  pass is owed; the removal keeps that result.
- **Nothing takes the lane's place.** A second reviewer is a non-goal with a trigger, recorded in
  `local-review-default`.
- **Frontline defects that go moot with the lane:** `70ed5312` and `0811a49e`, both folded in
  `review-orchestration-right-sizing`'s draft.

### Turned down, with what showed it

- **Narrowing the schemas under a landing rule,** then under a quiet cutover with no review in progress. The readers and
  writers of these records have no closed list: the removal branch's own review runs the new parsers before it lands;
  lifecycle commands outside `arc review` read and write the same records; an archived unit with an open pull request
  still reads its own.
- **Keeping every stored schema and ignoring frontline records.** Parsing was never the whole problem. A pending
  frontline finding keeps its response obligation (`resolveReviewPolicy`); an approved frontline fix is read again at
  merge; a saved continuation can name a removed verb; a stored request is replayed as strict command input; and the
  reason `frontline-inactive` follows the `code-review-frontline` method's on/off flag, which is on in this repository,
  so it is not constant across records.
- **An inert lane** (remove what starts frontline work, keep every continuation, delete later): unneeded once a boundary
  exists, and `frontlineActive` on every standard record never drains.

## Traced

Read at source on 2026-12-08 in `local-review-default`'s planning, at `a6cb1bece0`.

- **What stored records embed.** `ReviewEvidenceObjectSchema` stores the response's whole policy request under
  `ReviewPolicyCommandRequestSchema`, a strict object whose keys include `lane` and `frontlineActive`. The integration
  boundary stores two optional `FrontlineResolveRequestSchema` values and a reservation
  (`StandardReviewReservationV1Schema`) that holds the obligation's routing reasons. The outcome schema embeds
  `FrontlineOutcomeBindingSchema`, and the operation state embeds `PortableFrontlineAdmissionSchema` and
  `BoundFrontlineResponseBindingSchema`. Following schema imports from the stored review kinds and the in-flight record
  reaches seven lane-named modules, 943 lines; the frontline resolve request's module is an eighth.
- **Who reads them.** `deriveReviewReadinessBinding` and `checkReviewOutcome` list every record of a kind for one owner
  and parse before they filter. `prepareLocalReview` runs a source sweep in which `createNativeLocalSourceSweepRecords`
  parses the in-flight record of every pinned local review, whoever owns it. `review/outcome` and `review/decision` are
  create-only in `KIND_MECHANISMS`, and no command removes a live unit's review records.
- **The routing reason is not constant.** `bindReviewMethodActivity` reads the `code-review-frontline` method's `active`
  flag, and `applyAssuranceAndActivity` adds `frontline-inactive` only when that flag is off. The packaged method ships
  off; this repository's copy is on, with `review.frontline_sources: []`, so its standard reviews do not carry the
  reason.
- **Seen in `local-review-default`'s walk.** On a default install every standard review's requirement carried
  `frontline-inactive` and its stored policy request `frontlineActive: false`; `arc review pre-publication` printed "The
  frontline lane has no durable progress at this head…" on calls that found frontline progress unrecorded and went on to
  succeed (`unrecordedLaneAdvisory`).
- **A corpus for the boundary's check.** In this repository's store on 2026-12-08 the 2026 Q4 archive held 458 review
  records, all parsing at `a6cb1bece0`, among them frontline outcomes and decisions. The count is one session's
  measurement.

## Size

Measured at `a6cb1bece0`.

| Surface                                               | Files | Lines                |
| ----------------------------------------------------- | ----- | -------------------- |
| Source files named for the lane                       | 37    | 4,539                |
| Test files named for the lane                         | 43    | 8,607                |
| Other source files that name the lane                 | 117   | 1,062 matching lines |
| Other test, fixture and helper files that name it     | 188   | 1,770 matching lines |
| Shipped methods, workflows, strategies and config     | 19    | not sized            |

- The first two rows plus the two provider files (249 lines) are about 13,400 gross lines. Matching lines under-count an
  edit, so the total is unknown above that floor, and what surviving files use moves and is not deleted.
- 36 of the 117 shared source files import a lane-named module, and 16 name the lane more than 15 times
  (`handlers/review.ts` 158, `review-command-envelope.ts` 62, `pre-publication-request.ts` 60).
- The boundary is not sized.

## Evidence

- Four design review reports on `local-review-default`'s draft (three complete passes and one fix check), kept by
  content hash with that unit's notes: `dd16e02f…`, `be945f70…`, `39c606b9…`, `f4f5dca7…`.
- The boundary trace: this session's read and two source inventories, kept outside the repository.
- In this repository on 2026-12-08, one live unit held any review record other than planning passes, no saved action
  named a frontline verb, and no review source was pinned.

## Scope

- A version boundary for stored review state, at the three places the trace names.
- The frontline lane's code, tests, settings, record shapes, methods and workflow text (Design, What goes), with what
  surviving files use from it moved.

## Non-goals

- The shipped default and the off value (`local-review-default`).
- A second reviewer on one change (`local-review-default`'s non-goal and trigger).
- Migrating or reading review state written before the boundary.
- The pages under `docs/` (`docs-content-sweep`).

## Coordination

- `review-orchestration-right-sizing` lands after this unit, and its `Depends On` names it. Its model assumes one lane,
  and its record changes go behind this unit's boundary: its "stored review shapes only gain" rule is withdrawn (the
  Owner, 2026-12-08, 3:49 pm CT, as that unit's session reports). It designs no crossing of its own, raises the format
  of each kind it changes, and accepts that a unit in the middle of a review at its landing redoes that review. So the
  boundary has a second consumer, and its design covers a later unit raising a kind's format, not only this unit's one
  crossing.
- `review-source-authority` builds after this unit: its three design sections are written against the frontline lane,
  and its inbound entries on frontline targets and outcomes (`c7d9455d`, `26b6845e`) go moot with it.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second re-reads
  its list against the other's change.
- The rule files' owner changes `AGENT-BRIEF.ARC`'s review-authority paragraph, which names `code-review-frontline`.
- `local-review-default`'s ADR records the lane's removal as decided; this unit's own ADR dispositions are made at its
  readiness.

---
