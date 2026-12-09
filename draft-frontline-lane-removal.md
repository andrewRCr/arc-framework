# Draft: frontline-lane-removal

- **Origin:** [internal] — extracted from `local-review-default` on 2026-12-08, by the Owner's decision after three
  design review loops there (3:13 pm CT).
- **Purpose:** Remove the frontline review lane outright, behind a version boundary for stored review state, so that no
  CLI build resumes review state written in another format.
    - **Amended 2026-12-09** (the Owner's decision of 2026-12-08, 3:28 pm CT, relayed by `project-manager.ARC`): the
      boundary is designed for stored state generally, so that `delivery-rebuild-continuity`'s Candidate deletion and
      `review-orchestration-right-sizing`'s shape changes go behind it instead of each designing its own crossing.
- **State:** Draft — returned to shaping after its first design review (the Owner, 2026-12-09, 8:36 am CT); the
  review's causes are folded into the design, and readiness is checked again before a fresh review.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing. The first design review found four causes that reopened decided rules; their answers are
  folded in (The version boundary, amended 8:36 am CT), and readiness is checked again before a fresh review.
- **Depth and Class:** depth `high`; `Heavy` holds. The design is composed, not invented: the store already keeps an
  ordered format number beside every record, and Git's `repositoryformatversion`, protocol-buffer field rules and
  event-store upcasters are the idioms it follows.
- **Boundary fit:** the forecast crosses the project's 10,000-line mark (`assess-boundary-fit`'s override), so the cut
  is the Owner's. Decided: design the boundary and the deletion together here (2026-12-09, 7:34 am CT); extract the
  boundary as `store-format-boundary` (7:56 am CT, after `project-manager.ARC`'s route-out check passed); make the cut
  after the fresh review of this draft (8:36 am CT) (Delivery shape, The cut).
- **Resolved:**
    - The lane is removed ("frontline removal = decided, not a lean any longer", the Owner, 2026-12-08, 11:15 am CT).
    - The removal is its own unit, starting with a version boundary and then deleting the lane (3:13 pm CT).
    - The boundary covers stored state generally (3:28 pm CT).
    - The boundary's rules: per-kind oldest readable format, older reads as absent, no hard invariant, another owner's
      newer record is not the reader's, the same rules off the store, landing before any raise, and a product contract
      after release (the Owner, 2026-12-09, 7:34 am CT, "agree with your leans").
    - Amended after the first design review (the Owner, 2026-12-09, 8:36 am CT, "ok, yes"): suspended review state
      retires whole; a hold survives its record's format; a record's format travels with its bytes; newer records are
      recognized per ref; raises of one kind land one at a time, with an integration check; the boundary covers the
      ref arm only.
    - The `state-storage` register carries the boundary's row, owned here (same decision).
    - Settled in this draft by trace on 2026-12-09, each reversible and named to the Owner: the on-branch arm's format
      (rule 5); rule 4's wording, present where it holds something and left out where it is only shown; cleanup never
      reading "cannot read" as "missing"; no change moving a record an older sweep reads; a newer kind recognized from
      `formats`; and any change an older parser rejects raising the format. Two gave way at 8:36 am CT: the on-branch
      arm's format (the boundary covers the ref arm only) and recognizing a newer kind from `formats` (recognition is
      per ref).
    - The store's read path, agreed with `store-cross-call-sharing` and `primary.ARC` and checked against git read
      reuse at source (Seams agreed); the records this unit changes off the store, traced (Who crosses it).
    - What waits for the boundary: narrowing and removal only, with the inventory (Delivery shape); in force for the
      project (the Owner, 2026-12-09, 7:48 am CT, on `project-manager.ARC`'s line).
    - The lane field, the removed config keys, the `outcomes` namespace's files and records one person's checkouts
      share (the Owner, 2026-12-09, 7:49 am CT; Details decided).
- **Open:** none; detail under settled rules is carried to the spec with its reasons.
- **Next:** the readiness check and author checks, then a fresh design review (up to two passes) with the first
  review's findings as context, then the cut through `decompose-work-unit`.

## Problem

The frontline lane no longer fits as a core-path concept. Without a hosted pass after publication it is one more pass,
at most a slot for another model, and `local-review-default` makes local review the default with hosted review an
opt-in. The lane's removal was planned there as mostly deletion. Four design review looks showed it is not.

**The root problem.** Two facts about stored state, which every look met from a different side:

- **Stored review records are suspended work, not data.** They hold requests replayed as command input
  (`createLineageReviewComposer` copies `responsePolicyRequest` into its settlement action), saved next actions and
  replay tokens, and a requirement identity hashed over routing reasons. A newer CLI has to resume them, not only parse
  them.
- **The store has no version boundary.** Each checkout runs its own CLI build against one shared store, and each
  worktree of a clone shares one Git common directory. Some readers cross owners
  (`createNativeLocalSourceSweepRecords`), and nothing retires a unit's review state.

Any change that takes something away from a stored shape meets both: this unit's deletion,
`review-orchestration-right-sizing`'s record changes (its D1.17), `planning-review-records`' changes, split from it on
2026-12-09, and `delivery-rebuild-continuity`'s removal of the Candidate. The cause holds after the first public release
too, since several builds against one store is any team's normal case.

**Success signal.** `arc review frontline` and the frontline settings no longer exist, and source, tests and shipped
content no longer name the lane. A unit that crosses the boundary in the middle of its review reaches
`candidate-publish-ready` again by attesting and reviewing on the new build, with no hand edit of a record.

**Success signal for the boundary** (added 2026-12-09 with the wider scope):

- On the boundary's build, before any kind is raised, every record in this repository's store reads as it did,
  the 2026 Q4 archive's review records among them.
- With a kind raised, its older records read as absent with no diagnostic, and a write at an absent record's key, a
  create-only kind's included, succeeds.
- A boundary build that meets another owner's newer record leaves it out of what it only shows, keeps what it holds
  (the sweep keeps the pin), and names a newer build in its remedy; a build from before the boundary fails closed on
  it.
- After the deletion, lifecycle commands on archived units and on a unit that crossed mid-review run without a store
  diagnostic.
- Amended 2026-12-09 after the first design review (the Owner, 8:36 am CT): a raise of any code review kind retires
  the whole review family with it, so a unit that crossed mid-review finds no Candidate and attests a new root; and a
  holding record in an older format still counts as held by the reads that guard its hold, so no pin is released and
  no claim taken while its holder lives.

## Design

### Where formats stand today

Traced at `6ba21605e7`.

- **A format number per record.** The ref store keeps it beside each record in its ref's metadata (`formats`, keyed by
  `refFormatKey`), never in the content. A write stamps the kind's registry number (`applyMutation` in
  `write-build.ts`), and `createKindRegistry` gives every kind `formatVersion: 1`. The number is part of the record
  version (`refRecordVersion`). The storage contract made it "a positive integer that orders its kind's formats", per
  record, "so one newer record never makes an older build refuse the rest".
- **Newer than the build: refused before parsing.** `decodeRecord` returns `unknown-format-version` before
  `readRefContent` runs the parser, with the remedy "Return to the merge base or rebuild with support for this format
  version." A listing carries it as a diagnostic; a point read refuses `record-malformed`; a historical read refuses.
- **Older than the build: no rule.** The current parser reads it. A parser receives only the content.
- **Readers stop on a diagnostic.** `createReviewFactAccess`, `deriveReviewReadinessBinding` and `observeRecords`
  (behind `checkReviewOutcome`) treat a listing with any diagnostic as incomplete, and the write checks then refuse.
- **A removed or unknown kind becomes malformed paths.** A path under a ref that decodes to no registered kind is a
  `malformed` diagnostic, "The stored path does not name an admitted record" (`decodeCapturedEntry` in
  `lib/store/ref/read.ts`), raised before the listing's kind filter; `companionProblem` reserves `review/` paths, so no
  companion absorbs one. Every listing of that ref's family reports it, the projection's inventory among them, which
  then counts itself incomplete (`projectionListingDiagnostics`). A new kind written by a newer build reads the same way
  to an older build. The `formats` map is keyed by kind and logical key (`refFormatKey`), never by path, so an
  unadmitted path cannot be matched to an entry.
- **Writes check the record they replace.** Write admission hands each kind's check the captured prior record
  (`write-checks.ts`), and `review/evidence`'s check refuses a write whose prior does not parse (`evidence/check.ts`).
- **Pulls mostly carry formats without parsing.** `reconcileSyncRecords` reads and reinstalls each side's format number
  without `decodeRecord`; a kind with a registered check parses through `observeSyncChecks`. Content and format merge
  separately (`mergeValue` in `sync-metadata.ts`, `recordInstallation` in `sync-records.ts`), so a pull can install one
  side's bytes under the other side's number.
- **Projection refresh keeps a stale index on a refused change window.** `projection/refresh.ts` keeps its old index on
  any refused `store.changes` read other than `state-unresolvable`, and `changes-records.ts` refuses an unadmitted path
  as `namespace-corrupt`.
- **The on-branch arm has no format number.** The in-repo backend, chosen only when `ARC_IN_REPO_STORE` is set
  (`lib/store/selection.ts`), returns `formatVersion: 1` for every record (`in-repo/read.ts`, `in-repo/list.ts`). Only
  `review/candidate` and `review/integration-boundary` have homes there, as tracked files under
  `.arc/system/.internal/candidates/` whose content carries `schemaVersion: 1`; the other six review kinds are unhomed,
  so reads find nothing and writes refuse `unsupported`. That arm keeps its review operations in the Git common
  directory's `operations` namespace (`LocalReviewOperationStateStore`), where the ref arm uses `in-flight`.
- **Off the store.** Six `review-gate` namespaces (`evidence`, `identity`, `in-flight`, `operations`, `outcomes`,
  `sources`) and three `delivery` namespaces (`plans`, `state`, `authoring`) sit under `<Git common directory>/arc/`
  (`GitCommonStatePublisher`), shared by every worktree of the clone whatever build it runs. Each record carries an
  in-content `schemaVersion` and `semanticsVersion`, and most readers throw on a record they cannot parse. The
  `outcomes` namespace holds frontline outcomes only (`frontline-outcome-store.ts`). Review pins live at
  `refs/arc/review/local/<operation>` and `refs/arc/review/local-scope/<operation>/`, built in
  `review-materialization.ts` and released by `source-sweep.ts`. Integration checkpoints are files in a work unit's
  workspace or the identity root (`checkpoint-store.ts`), and their settlement plans embed strict review requests
  (`response-plan-schema.ts` accepts a `frontline` source).
- **One bad record blocks little off the store.** A locked update reads only its named file. The in-flight snapshot
  ignores another owner's bad record, the operations snapshot reports itself incomplete, and disposition enumeration
  skips one; the receipt ledger is one shared file, so a bad ledger blocks every append.
- **The source sweep releases what it cannot find.** It runs in `arc review local prepare` and `arc review local
  resume`. A pinned operation with no in-flight record for any owner is released as an orphan
  (`createNativeLocalSourceSweepRecords`, then `local-source-sweep.ts`): its materialization worktree, scope refs and
  pin go. An in-flight record it cannot parse throws before anything is released; an outcome it cannot read stops the
  sweep; an absent outcome keeps the pin until its cleanup expiry, which comes from the operation's own record
  (`state.updatedAt` and `state.cleanupTtlMs` in `local-source-sweep.ts`). `arc review local prepare` and `resume` wait
  on the sweep (`local-prepare.ts`, `local-resume-command.ts`). The operations arm behaves the same way, and reads only
  its own arm's operations (`local-source-sweep-composition.ts`).
- **Records that name other records.** A Candidate's review-response transitions name dispositions, and checkpoint
  composition refuses any it cannot find (`lineage-review-composition.ts`); `arc attest` keeps a current, verified
  Candidate unchanged and starts a new root only from a blocked lineage (`attest.ts`). Root selections
  (`review/evidence-root-selection`) name outcomes, and their loader refuses without one. The hosted request index in
  the `identity` namespace matches a request by its content alone (`hosted-request-owner-index.ts`), and replay
  reports `ambiguous-delivery` where the request's lane state is gone (`handlers/review.ts`).
- **Claims hold by presence.** Claim discovery acquires past an absent `claims/groom` or `claims/housekeep` record
  (`store-discovery.ts`); a claim has no expiry and holds until released.
- **Strict shapes.** Most stored schemas are strict objects, so adding a field is as breaking to an older parser as
  removing one, and today it shows as `malformed` rather than as a newer format.
- **In-content versions already dispatch.** `decodeReviewIntegrationBoundary` reads both `schemaVersion: 1` and `2`
  integration boundaries; the store's format number for that kind stayed 1.

### The version boundary

Decided by the Owner, 2026-12-09, 7:34 am CT ("agree with your leans"); amended after the first design review,
8:36 am CT ("ok, yes"), where marked.

1. **Each kind declares the oldest format it reads.** The registry gives each kind its current format and the oldest
   format this build reads; raising a kind's format raises both unless the change keeps the older one readable.
    - One number per kind is the whole mechanism. A kind that keeps reading an older format tells the formats apart
      itself, by its content version, as `decodeReviewIntegrationBoundary` does. Handing the format number to a parser
      waits for a kind that needs it, such as a Markdown kind after release.
    - Any change an older build's parser would reject raises the format: with strict shapes, adding a field does, and
      so does a change to a kind's key grammar. Otherwise an older build sees the change as a malformed record, not a
      newer one.
    - **A record's format travels with its bytes** (amended 8:36 am). A pull treats a record's content and format number
      as one value: where one side changed the bytes and the other only the format, the record conflicts, so no merge
      installs one side's bytes under the other's number.
    - A store-wide epoch was turned down: it would retire metas, drafts and inboxes with the review state.
2. **A record older than the oldest format its kind reads is absent.** It raises no diagnostic in a listing, and a
   point read finds nothing. It still holds its key, and a write at that key, a create-only kind's included, replaces
   it; the owner's history keeps the replaced record. Write admission sees it as absent too: the create-only
   collision check, and a kind's own check of the record it replaces (`write-checks.ts`).
    - So `nextPassNumber`, which picks one above the highest listed number, may pick a number an absent record holds,
      and its create replaces that record rather than refusing.
    - A removed kind stays registered as retired, reading no format, so its records read as absent rather than as
      malformed paths. `delivery-rebuild-continuity`'s Candidate deletion takes this arm.
    - **Suspended review state retires whole** (amended 8:36 am). Review records name one another, so a change that
      retires one code review kind's older records, by raising the oldest format it reads or by removing the kind,
      retires the rest of the family's with them — `review/candidate`, `review/integration-boundary`,
      `review/evidence`, `review/evidence-root-selection`, `review/outcome` and `review/decision` — and the records off
      the store that name them: in-flight operations, the hosted request index and saved integration checkpoints. A
      unit in the middle of its review then finds no Candidate, attests a new root and reviews again, and no surviving
      record points at a retired one. A change that keeps its older format readable, such as an addition, retires
      nothing. `review/adversarial-pass`, a planning record no other record names, retires on its own.
    - **A hold survives its record's format** (amended 8:36 am). Absence applies to what a record says, not to what it
      holds. A record whose presence holds something — an in-flight operation holding a review pin, a claim — keeps the
      fields that say who holds what until when readable in every format: the operation, owner, `updatedAt` and
      `cleanupTtlMs` the sweep judges a pin by (`parseCleanupRecord`, `local-source-sweep.ts`), and a claim's key and
      holder. A read that guards the hold reads those fields from an older record and counts the hold present until its
      holder releases it or, for a pin, its cleanup expiry passes. Every other read finds the record absent.
3. **Not a hard invariant.** Retiring older records is the default when a kind's format moves. The override is keeping
   the older format readable, decided by the code owner in the change that raises the format. A runtime "resume anyway"
   is not operationally feasible: the new build has no parser for the old shape, and the old shape's saved
   continuations name verbs it no longer has.
4. **Another owner's newer record is not the reader's to judge.** Within a build that carries the boundary:
    - **Present where it holds something, left out where it is only shown** (wording settled in this draft,
      2026-12-09). A reader that only shows records leaves such a record out: `arc status --conflicts`
      (`readStoreConflicts`) already warns and marks its result incomplete, and stays so. A reader for which a
      record's presence stops or holds an action counts it as present and never releases, overrides or cleans up what
      it cannot read: a claim that excludes another checkout still excludes it, and the source sweep keeps the source
      and pins of an owner whose in-flight record or outcome is newer than its build. Skipping there would fail open.
    - The diagnostic's remedy names a newer build instead of the merge base, since before the writer lands no base
      holds that build.
    - A record of the reader's own owner that is newer than its build refuses, as today.
    - **Cleanup never reads "cannot read" as "missing."** The sweep releases a pin with no record as an orphan, so
      rule 2's absence must not reach it: it keeps a pin whose owner's record is in an older format until the cleanup
      expiry its holding fields give (rule 2), and a newer one until a build that reads it cleans it up.
    - **Newer records are recognized per ref** (amended 8:36 am). The `formats` map names each record's kind and key but
      not its path (`refFormatKey`), so a path cannot be matched to its entry. A build that carries the boundary treats
      a ref whose `formats` name a kind it does not register, or a format above the one it reads, as holding newer
      records: that ref's unadmitted paths are newer records, not malformed ones, so the projection's inventory stays
      complete, and a key-grammar change is covered too. A ref whose `formats` name nothing newer reports an unadmitted
      path as today. Change windows and historical reads apply the same rule (`changes-records.ts`,
      `history-snapshots.ts`), so projection refresh (`projection/refresh.ts`) leaves a newer record out instead of
      keeping a stale index.
5. **The same rules off the store, on the ref arm** (scope amended 8:36 am). In the Git common directory each record's
   own `schemaVersion` is its format, as it is for records kept as files in a work unit's workspace or the identity
   root, such as integration checkpoints. Each store whose shape changes applies the rules to its own records; nothing
   generic is built ahead of a store that needs it. A per-format directory was turned down: it would hide an older
   build's in-flight review from a newer build's sweep, which could then release a source still in use. A change never
   moves or renames a record an older build's sweep reads to find a pin's holder: that sweep releases a pin whose record
   it cannot find, so a moved record would cost another worktree its review in progress.
    - **Stated limit: the in-repo arm.** The boundary covers the ref arm only. The in-repo arm, selected only by
      `ARC_IN_REPO_STORE` (`lib/store/create.ts`), which no production path sets, is left as it is for
      `cutover-in-repo-removal`, which removes it. Loss: a process on that arm gets no boundary protection; its
      disposition enumeration skips a record it cannot parse (`parseEnumeratedRecord`), and its sweep, which reads only
      that arm's operations, can release a pin the other arm holds, a hazard older than the boundary (that unit's
      inbound `44d76f1a`). Frequency: none today; only four test files set the variable. Route to closing: that unit's
      landing. If a project comes to need the arm first, the boundary extends to it; `project-manager.ARC` measures that
      at the CineXplorer migration call after the holidays.
6. **It reaches `main` before any kind's format is raised.** A build that carries rule 4 is the older reader every later
   raise relies on; one PR cannot put it in base ahead of its own first raise.
    - **One raise of a kind at a time** (amended 8:36 am). Every write stamps the build's registry number into one
      shared store (`write-build.ts`), so two branches raising one kind from the same base would give two shapes one
      number, which no later raise can tell apart. A unit implements a raise of a kind only after any earlier open
      raise of it has landed, and an integration check, which the boundary delivers, refuses a branch that raises a
      kind base has raised since their merge base. Only raises after the boundary are ordered: additions landed before
      it are baseline.
    - **Stated limit: a build from before the boundary.** Its sweep stops on another owner's newer record until its
      checkout merges `main`, and since `arc review local prepare` and `resume` wait on the sweep, that checkout cannot
      prepare or resume a local review meanwhile. Loss: that checkout's local reviews wait. Frequency: only while a
      format-raising branch has live review records and a pre-boundary checkout prepares or resumes a local review.
      Route to closing: merging `main`, which by then holds the boundary.
    - **Stated limit: a pull on a build from before the boundary.** It can still install one side's bytes under the
      other's format (rule 1). Loss: that record reads as malformed on newer builds, and its readers stop, until it is
      repaired. Frequency: only where a newer build rewrote a record with identical bytes at a raised format and a
      pre-boundary clone pulls while holding its own edit of that record. Route to closing: the rollout step's merge of
      `main` before the next pull.
7. **A product contract, not development scaffolding.** Before the first public release, any kind whose format moves
   may retire its older records (`DEV-RULES.PROJECT` § Engineering Standards' pre-release posture). After it, authored
   kinds — metas, drafts, specs, task lists, inboxes — keep older formats readable, and only suspended work (review
   and delivery machine state) may retire. `config-migration-registry` is the counterpart for configuration files and
   takes no records. The boundary gets its own ADR, since it fixes a data-model contract with consequential
   alternatives (the case `review-orchestration-right-sizing`'s second design review made, its finding 24).

### Who crosses it

| Unit                                | What crosses                                                   | Arm           |
| ----------------------------------- | -------------------------------------------------------------- | ------------- |
| This unit                           | The code review family and the records off the store naming it | raise, retire |
| `review-orchestration-right-sizing` | The kinds in its D1.17 table                                   | raise, retire |
| `planning-review-records`           | `review/adversarial-pass`'s key and typed content              | raise, retire |
| `delivery-rebuild-continuity`       | The Candidate record, and with it the code review family       | removed kind  |

- **`store-cross-call-sharing` does not cross it.** A transition record's version stays its own blob (its decision 70),
  and the `aliases` it gives a transition record are read from the registry, not stored, so no stored format moves.

- **This unit's kinds.** `review/evidence` (its stored policy request keeps `lane` and `frontlineActive`),
  `review/integration-boundary` (two `FrontlineResolveRequestSchema` values and a reservation holding routing reasons),
  `review/outcome` (`FrontlineOutcomeBindingSchema`) and `review/decision` (the `lane-skip` choice) lose frontline
  shapes. Under rule 2 the whole code review family retires with them, `review/candidate` and
  `review/evidence-root-selection` included.
- **This unit's records off the store** (traced 2026-12-09). On the ref arm, `in-flight` holds frontline shapes
  (`frontline-run`, its `responseBinding`, lane progress), and saved integration checkpoints embed a `frontline` source
  and the strict policy request; both retire with the review family, as does the hosted request index in `identity`.
  The sweep's cross-owner read (`parseCleanupRecord`) reads an older in-flight record's holding fields (rule 2).
  `sources` carries no frontline shape and stays, and no build reads `outcomes` after the removal. On the in-repo arm
  (rule 5's limit), `operations` and `evidence` carry the same shapes and are left as they are.
- **What a unit in the middle of its review pays at a raise.** It loses its review state and redoes its review from
  attestation: a new Candidate root, a fresh review, its integration checkpoint run again, and a hosted request again
  where its source is hosted. The refusals it meets are recovered by attesting (`arc publish`'s "The current Candidate
  identity is absent or stale; re-attest it.", the integration checkpoint's `candidate-missing`). The boundary landing
  alone raises nothing, so no unit pays then.
    - **Stated limit: a hosted request in flight.** Its index record retires with the family, so a request already
      sent when the unit merges the raise may be sent again. Loss: one hosted review's cost. Frequency: only a unit
      with a hosted request pending when it merges the raise; hosted review is opt-in. Route to closing: the rollout
      step asks units to finish or cancel a pending hosted request before merging `main`.
- **Who pays, today** (a snapshot, 2026-12-09). Two items in the store's live work refs (`refs/arc/work/`) held review
  records other than planning passes, both Errands: `portability-verdict` and `increment-related-tests`. History and
  archive refs hold earlier units' records and are not live work. Each raising unit counts who pays at its own
  integration (the rollout step).

### Delivery shape

- **The cut the seams suggest.** The boundary (store layer and the Git-common-directory stores; estimated 600–1,500
  changed lines before the 8:36 am amendments, which its spec sizes; `Heavy`: a contract others build on, costly if
  wrong) and the deletion (at least 13,400 gross lines; `Heavy` on scale).
- **For the split.** Rule 6: the boundary must be in base before the deletion's first raise.
  `delivery-rebuild-continuity` and `planning-review-records` can build on it without waiting for the deletion.
- **What the split does not move.** `review-orchestration-right-sizing` lands after the deletion either way (its
  prerequisite "One review lane"); for its design it waits on this draft's boundary only.
- **What the project loses by splitting.** One more review cycle, and the boundary lands proven on fixtures with no
  kind yet raised; the deletion's own raises are its first real crossing.
- **The cut** (the Owner, 2026-12-09, 7:56 am CT; `project-manager.ARC`'s route-out check passed: order, not size;
  nothing leaves the cohort). `store-format-boundary` is extracted as a new member of `review-right-sizing`, `Heavy`,
  holding The version boundary's rules 1–7, its ADR, the rollout step and the `state-storage` register row; this unit
  keeps the deletion and depends on it; `delivery-rebuild-continuity`'s Candidate removal and `planning-review-records`
  depend on it; `review-orchestration-right-sizing` keeps its dependency on this unit. Conditions: the register row
  moves with the rules, and the `state-storage` cohort's shared contracts are asked, by an inbound entry to that
  record's owner, to cite the boundary; this session takes `store-format-boundary` through `create-spec` first and opens
  the deletion after it; and the deletion's changed code is measured at its spec, returning to the Owner if it crosses
  the 10,000-line mark.
- **The deletion's size, by kind of change** (measured 2026-12-09 at `6ba21605e7`). Removal: about 12,000–13,000 lines,
  almost all whole lane-named files (4,539 source and 8,607 test lines), less what moves. Changed code: an estimated
  4,000–7,000 lines, the edits around about 890 lane-naming source lines and 1,100 test lines in other files plus the
  moved exports; below the mark.

**What waits for the boundary.** Two classes of change, by whether a newer build can still read the older records:

- **Narrowing or removal** — a field, value or kind taken away, which leaves older records unreadable to the newer
  build. Without the boundary its own readers meet them as malformed and stop. These wait for the boundary.
- **Addition** — an optional member or a new variant, which a newer build reads in older records too (rule 3's
  override arm). A build from before the change stops on the newer record, as `malformed`, until it merges base: it
  fails closed, which `review-evaluator-isolation`'s draft already states as its limit. Landed before the boundary, the
  addition is part of the baseline every boundary build reads; landed after it, it raises the kind's format and keeps
  the older one readable, so a boundary build applies rule 4 instead of reporting a malformed record, and it takes its
  turn among raises of that kind (rule 6).

Inventory of in-flight units and queued Errands (2026-12-09, from their planning documents by three delegated lookups,
verified at the cited passages):

| Work                                         | Stored change                                       | Class     |
| -------------------------------------------- | --------------------------------------------------- | --------- |
| This unit                                    | Four kinds narrow; the review family retires        | narrowing |
| `review-orchestration-right-sizing`          | Its D1.17 table                                     | narrowing |
| `planning-review-records`                    | `review/adversarial-pass`'s key and typed content   | narrowing |
| `delivery-rebuild-continuity`, D12           | Candidate removed; evidence and boundary narrowed   | removal   |
| `delivery-rebuild-continuity`, earlier       | Five additions (below)                              | addition  |
| `review-evaluator-isolation`                 | A receipt member in `review/outcome` and ledger     | addition  |
| `chunk-scope-binding`                        | A receipt member, a finding's chunk label; series   | addition  |
| `stub-mint-to-launch`                        | A `claims/groom` purpose (builder open)             | addition  |
| `naming-conventions`; `decaa049`; `7f8cad9b` | Only the checkout-local projection index            | outside   |
| `local-review-default`, seven others, queues | None                                                | none      |

- **Outside, and why.** The projection index is per checkout and derived: an older build reads an index in another
  format as unusable and rebuilds it. `naming-conventions` keeps every stored key, kind id, ref path and enum spelling
  (its spec, the rename rule). `7f8cad9b` writes no store record (`primary.ARC`, 7:41 am CT).
- **None:** `local-review-default`, `candidate-reroot-recovery-frame`, `ci-cross-platform-hardening`,
  `cli-output-contract`, `decomposition-doctrine`, `test-suite-contention-hardening`, the five Codex Errands of
  2026-12-08, and the guidance Errands. Of those, 5 and 11 have landed (#1492, #1481): #1492 changes only the text of
  an entry field's refusal (`invalidEntryFieldValue`), and #1481 only the recovery audit's result.
- **Undecided, for their owner:** `primary.ARC`'s queued captures named by id only in its queue (`53043086`,
  `14ea0441`, `345ecbea`, `fbf4bdf4`, `a2387e0e`, `2f79d90a`, `cdbc495c`, `afc28597`, `082a6d4e`, `2ef94a77`,
  `dce8b4db`, `ac713620`).
- **`delivery-rebuild-continuity`'s changes** (its session, 2026-12-09, 8:45 and 9:01 am CT, from its schemas after
  its re-scope). Its last deliverable (D12), behind the boundary, retires the Candidate kind and narrows two others:
  `review/evidence`'s `candidate-member` binding arm and `candidateId` in `review/integration-boundary`'s shared
  identity, the delivery arm `review-orchestration-right-sizing`'s D1.17 does not change. Before it, five additions: a
  Delivery State field for a member review fix's acknowledgement, a per-member conflict-outcome record, the authoring
  unit's generation on delivery plans and authoring maps, a private-plan review admission for a member before
  publication, and a member's persisted whole-target review scope choice; none lands before it builds. Its
  `delivery-gates/` rename is dropped.
- **Three retirements of the review family.** This unit's deletion, `review-orchestration-right-sizing`'s D1.17 and
  `delivery-rebuild-continuity`'s D12 each retire the code review family (rule 2) and raise
  `review/integration-boundary` and `review/evidence` among others, so they land one at a time (rule 6), in the order
  `project-manager.ARC` keeps; `review-orchestration-right-sizing` already follows this unit.
- **An addition to check before it builds.** `stub-mint-to-launch`'s claim: claims are one person's records read by
  all their checkouts on different builds, so its stop reaches every older checkout of that person, and it takes the
  boundary's rollout step (Details decided).

- **Two additions to one record.** `review-evaluator-isolation` and `chunk-scope-binding` each add an optional member
  to the local review receipt (`publishLocalReviewReceipt`), which the ref arm keeps in `review/outcome`
  (`project-manager.ARC`, relaying `chunk-scope-binding`'s design, 2026-12-09, 8:13 am CT). Landed before the
  boundary, both are baseline and need no order; landed after it, each is a raise of `review/outcome`, and they land
  one at a time (rule 6).

**Rollout once the boundary lands.** Live worktrees on older builds need not merge base before the first raise to stay
safe: on the ref arm, every path a pre-boundary build takes on a newer record fails closed — `unknown-format-version`
before parsing, `malformed` for an addition, a sweep that throws before releasing anything, a projection that keeps
files for an owner it cannot list completely, and a review listing that refuses as incomplete
(`review.listing-incomplete`, `fact-access.ts`). Merging base is the remedy when one stops, and works then, since base
holds the boundary. **The rollout step:** at the boundary's merge `project-manager.ARC` tells live sessions to merge
`main` before their next local review. Each unit or Errand that changes a stored format says at its opening which class
it is, and for a narrowing checks at its integration that the boundary is in base (in force, the Owner, 2026-12-09,
7:48 am CT). At the merge of a change that retires review records, `project-manager.ARC` also asks live sessions to
finish or cancel a pending hosted request before they merge `main` (Who crosses it, a hosted request in flight).

### What goes

- The `arc review frontline resolve` and `arc review frontline run` verbs; the frontline half of `--lanes` and of every
  request, result and record; the `coderabbit-cli` source, the only one `REVIEW_SOURCE_CAPABILITIES` declares for the
  lane, with `providers/coderabbit/executable.ts` and `process.ts`; the settings `review.frontline_sources` and
  `review.frontline_max_passes` and the git config key `arc.frontlineSources`; a decision's `lane-skip` choice; the
  routing reason `frontline-inactive`, the policy request's `frontlineActive`, and the advisory `unrecordedLaneAdvisory`
  writes; the frontline outcome store; the `code-review-frontline` method and the lane's passages in the 18 other
  shipped content files (Size); and `AGENT-BRIEF.ARC`'s review-authority sentence's mention of
  `code-review-frontline`, an edit the rule files' owner clears. The standard lane's hosted sources `coderabbit-pr`
  and `codex-pr` stay.
- **What a surviving file uses from a lane-named file moves.** Surviving files import 63 exports from 27 lane-named
  modules; each goes with the lane or moves under another name, and the spec classifies all 63. Known to move:
  `parseReviewSourceIds`, which parses the standard list too; `readNativeApprovedFixPassJudgment`, which reads
  conditional pass authority for the standard lane; and the response binding, which carries a delivery plan's root
  Candidate head beside the selected member. If `review-evaluator-launch` reuses the frontline process runner, that
  code moves out of the lane-named files under a neutral name, and the classification counts the move.
- **A delivery plan's review target.** `selectDeliveryReviewMember` keeps the plan's last member whenever no frontline
  pass is owed; the removal keeps that result.
- **Nothing takes the lane's place** (the Owner, 2026-12-08: a second reviewer is "a no-go with a trigger"). Loss: no
  second model reviews one change. It comes back when a project asks for one, the trigger `local-review-default`'s
  spec records.
- **Frontline defects that go moot with the lane:** `70ed5312` and `0811a49e`, both folded in
  `review-orchestration-right-sizing`'s draft; `review-source-authority`'s `c7d9455d` and `26b6845e`.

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
- **A store-wide epoch** and **a per-format directory off the store** (The version boundary, rules 1 and 5).
- **Retiring each review kind on its own** (the first design review, 2026-12-09). Review records name one another
  (Records that name other records), so a retired kind left others pointing at it, and attesting could not recover a
  current Candidate that named retired dispositions (rule 2's family rule replaced it).
- **Re-raising above the other branch at landing** (the same review). Two branches' records already share one number in
  the store by then, and no later raise can tell them apart (rule 6's ordering replaced it).

### Details decided

The Owner, 2026-12-09, 7:49 am CT ("agreed as recommended - yes. we want to keek lane for potential expansion later,
anyway"):

- **The lane field stays,** with its one value, `standard`, kept for a later lane. The word reaches 196 source files
  (1,458 uses, `arc review lane read` and `--lanes` among them), and `review-orchestration-right-sizing`'s spec, which
  redesigns these requests and verbs next, uses it 36 times. The kinds raise either way, for the frontline shapes they
  lose.
- **Configs that still name the removed keys** keep today's handling: `validateConfigFile` warns on an unknown key and
  `readConfigSettings` ignores it, which is enough under the pre-release posture (rule 7).
- **The `outcomes` namespace's files stay in place.** No build after the removal reads them, an older build mid-way
  through a frontline review still can, and they are small machine-local files; deleting them would need a rule for
  when no build uses them, a mechanism for no stated failure.
- **Records one person's checkouts share are a stated limit,** with no more mechanism. Claims and personal records
  belong to a person, and each of that person's checkouts reads them on its own build.
    - A newer claim holds what it claims. An older build fails closed on it: claim discovery counts a claim it cannot
      parse as missed (`acquireStoreClaims`), and the locus checks refuse an incomplete inventory
      (`marker-occupancy.ts`, `unbound-marker.ts`, `derived-evidence.ts`, `store-terminal-basis.ts`). So while a claim
      in a newer format exists, every older checkout of that person that resolves its locus stops until it merges base.
    - An older checkout stops on a newer personal record, as `malformed` or `unknown-format-version`, until it merges
      base.
    - An older claim holds too: after a narrowing of a claims kind, its holding fields stay readable and claim
      discovery counts it held until it is released (rule 2, amended 8:36 am).
    - Loss: those checkouts' commands wait. Frequency: only where one person runs checkouts on different builds, which
      this repository does because each checkout runs its own build; where one installed CLI serves every checkout, an
      upgrade moves them all. Route to closing: merging base, or upgrading the CLI.
    - A change to the claims store is an addition or a narrowing like any other (Delivery shape). Because its stop
      reaches every older checkout of the person, an addition there takes the same rollout step as the boundary.
      `stub-mint-to-launch`'s new `claims/groom` purpose is the first case.

### ADR dispositions

- **The version boundary** (rules 1–7): **a new ADR** this work delivers. It fixes a data-model contract for every
  stored kind, weighed against a store-wide epoch and a per-format directory, and later format changes will ask why it
  is shaped so (criteria 1, 2 and 4). Delivered by the boundary's unit if the cut splits it out.
- **The frontline lane's removal**: **a new ADR** this work delivers (inbound `d8f2bc80`). No ADR records the lane;
  `local-review-default`'s ADR records only the local default. Removing a review lane changes the review model's
  structure, was weighed against an inert lane and against keeping every stored schema, and is the decision a later
  second reviewer would revisit (criteria 1, 2 and 5).
- **The lane field kept with one value**: covered by the removal's ADR, which records it as kept for a later lane.
- **Narrowing waits for the boundary; additions may land**: covered by the boundary's ADR (its rollout).
- **The refinements settled by trace** (rule 4's wording, cleanup never reading "cannot read" as "missing", no record
  moved under an older sweep, newer kinds recognized from `formats`, strict shapes raising the format, the on-branch
  arm's format): covered by the boundary's ADR.
- **The 8:36 am amendments** (the review family retiring whole, a hold surviving its record's format, bytes and format
  travelling together, recognition per ref, one raise of a kind at a time with its integration check, the ref arm's
  scope and its stated limit): covered by the boundary's ADR.
- **Configs naming the removed keys keep today's warning**: `none`, temporary under the pre-release posture.
- **The `outcomes` namespace's files stay**: `none`, a tactical choice.
- **Records one person's checkouts share**: covered by the boundary's ADR, as its stated limit.
- **The delivery shape and the cut**: `none`; a planning decision, recorded here and in the cohort record.

### Inbound dispositions

| Entry      | Outcome                       | Where folded                                                  |
| ---------- | ----------------------------- | ------------------------------------------------------------- |
| `d8f2bc80` | `fold frontline-lane-removal` | ADR dispositions, the lane's removal; Coordination, corrected |

Own-work coverage: the draft records the lane's removal as a new ADR this work delivers (the Owner, 2026-12-09,
7:56 am CT).

### Seams agreed

- **The store's read path.** Rule 2 changes `decodeRecord` and write admission (the create-only collision check and the
  prior a kind's check reads). Agreed with `store-cross-call-sharing` (its session, 2026-12-09, 7:40 am CT):
  `decodeRecord` stays the decode site, its command-held read session keeps "absent" as an outcome like any other, and
  its spec runs the oldest-format check before both the full decode and its new validation of records a placement filter
  excludes, so an excluded older record raises no diagnostic either. A slug lookup still resolves from ref metadata
  (`captureLookupTrees`) to a reference a read may then find absent, as today; the boundary does not change lookups.
  Agreed with `primary.ARC` for `store-replay-linear` (#1494; 7:41 am CT): its change replay never calls `decodeRecord`,
  so a record below the oldest format it reads still appears in `store.changes` with its version and raw content while
  listings and reads find it absent. Before release that touches only unprojected review and delivery kinds. Git read
  reuse (#1487) reads records through `decodeRecord` (`readManyRefRecords`, `read-uid.ts`); only its slug lookup reads
  ref metadata without it, as above, and its in-process lookup capture (`lookup-trees.ts`) predates it and keeps no
  decoded record.

### Carried to the spec

Each is detail under a settled rule, where two engineers would build the same thing once the trace is done.

- **The 63 moved exports' classification** (What goes), with `review-evaluator-launch`'s reuse of the process runner
  and `naming-conventions`' rename sweep re-read by whichever lands second.
- **Each reader's missing-record path.** The rule is settled: an absent record reads as missing, and the unit recovers
  by attesting. Traced so far: `arc publish` refuses and points to `arc attest`; status warns and withholds the
  integration boundary; the checkpoint refuses `candidate-missing` with an attest remedy before composition, whose
  later Candidate read is the same cached read, and reports `composition-unavailable` if composition throws;
  applicability resolution returns `candidate-unavailable`; delivery's entry adapter reads none; a retired integration
  checkpoint is run again. To check: a publication boundary's saved `nextAction.interactionText` naming a removed verb,
  and delivery and Errand records' references, where no reference to a review record was found but the search was not
  exhaustive.
- **The registry field's name and where each store's version check sits,** at the parse sites named above; where each
  holding store reads its holding fields (rule 2); and the integration check's form (rule 6).
- **How the hosted request index retires:** raised with the family by its records' version, or keyed so that a new
  root's request never matches an old one.

## Traced

Read at source on 2026-12-08 in `local-review-default`'s planning, at `a6cb1bece0`; the boundary's facts above at
`6ba21605e7`.

- **What stored records embed.** `ReviewEvidenceObjectSchema` stores the response's whole policy request under
  `ReviewPolicyCommandRequestSchema`, a strict object whose keys include `lane` and `frontlineActive`. The integration
  boundary stores two optional `FrontlineResolveRequestSchema` values and a reservation
  (`StandardReviewReservationV1Schema`) that holds the obligation's routing reasons. The outcome schema embeds
  `FrontlineOutcomeBindingSchema`, and the operation state embeds `PortableFrontlineAdmissionSchema` and
  `BoundFrontlineResponseBindingSchema`. Following schema imports from the stored review kinds and the in-flight record
  reaches seven lane-named modules, 943 lines; the frontline resolve request's module is an eighth.
- **Who reads them.** `deriveReviewReadinessBinding` and `checkReviewOutcome` list every record of a kind for one owner
  and parse before they filter. `prepareLocalReview` runs a source sweep in which `createNativeLocalSourceSweepRecords`
  reads the in-flight record of every pinned local review, whoever owns it, and that owner's outcome by a point read,
  whose failure stops the cleanup. `review/outcome`, `review/decision` and `review/adversarial-pass` are create-only in
  `KIND_MECHANISMS`, and no command removes a live unit's review records.
- **Keys.** Outcome and decision keys hash their admission inputs (`reviewOutcomeKey`, `reviewDecisionKey`), so the
  same inputs give the same key; `nextPassNumber` takes one above the highest listed planning pass.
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
- The boundary was estimated at 600–1,500 changed lines before the 8:36 am amendments, which add an integration check,
  a pull rule and the holding reads; its spec sizes it.

## Evidence

- Four design review reports on `local-review-default`'s draft (three complete passes and one fix check), kept by
  content hash with that unit's notes: `dd16e02f…`, `be945f70…`, `39c606b9…`, `f4f5dca7…`.
- `review-orchestration-right-sizing`'s second design review, findings 11, 13 and 24: old Candidate authority on the
  new model, the shared reader on an older build, and the compatibility policy's ADR.
- The boundary trace of 2026-12-09: this session's read and three delegated source lookups, kept outside the
  repository.
- In this repository on 2026-12-08, one live unit held any review record other than planning passes, no saved action
  named a frontline verb, and no review source was pinned.

## Scope

- A version boundary for stored state on the ref arm: the registry's per-kind oldest readable format, the absent and
  not-mine rules in the store and in the stores off it that change, retired kinds, the code review family retiring
  whole, holds that survive their record's format, a pull that keeps bytes and format together, the integration check
  that orders raises of one kind, and its ADR.
- The frontline lane's code, tests, settings, record shapes, methods and workflow text (What goes), with what surviving
  files use from it moved.

## Non-goals

- The shipped default and the off value (`local-review-default`).
- A second reviewer on one change: the Owner's decided loss, with `local-review-default`'s trigger (What goes).
- Migrating or reading review state written before the boundary (rule 2; after release, rule 7 keeps authored kinds
  readable).
- Configuration files' own migrations (`config-migration-registry`).
- The pages under `docs/`: `docs-content-sweep` holds the configuration page's frontline settings (its inbound
  `8f18c0f4`) and corrects them when it starts.
- The in-repo arm (rule 5's stated limit; `cutover-in-repo-removal`).

## Coordination

- `review-orchestration-right-sizing` lands after this unit, and its `Depends On` names it. Its model assumes one lane,
  and its record changes go behind this unit's boundary: its "stored review shapes only gain" rule is withdrawn (the
  Owner, 2026-12-08, 3:49 pm CT). It designs no crossing of its own, raises the format of each kind it changes, and
  accepts that a unit in the middle of a review at its landing redoes that review.
- `delivery-rebuild-continuity` deletes the Candidate record behind the boundary (rule 2's retired kind), which retires
  the code review family with it.
- `planning-review-records`, split from `review-orchestration-right-sizing` (2026-12-09), raises
  `review/adversarial-pass` behind it.
- `review-source-authority` builds after this unit: its three design sections are written against the frontline lane,
  and its inbound entries on frontline targets and outcomes (`c7d9455d`, `26b6845e`) go moot with it.
- The store's read path (Seams agreed): `store-cross-call-sharing`, `store-replay-linear`, and git read reuse.
- `review-evaluator-isolation` and `review-root-placement` own the review roots and the Git common directory's review
  namespaces' placement; rule 5 changes what those namespaces' stores do with another build's records.
- `review-evaluator-launch` may reuse the frontline process runner (What goes); whichever lands second re-reads the
  other.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second re-reads
  its list against the other's change.
- `naming-conventions`' rename sweep and the 63 moved exports: whichever lands second re-reads the other.
- The read-budget check (`lint:arc:read-budget`): a passage moved into a capped workflow or method file must not grow
  it.
- This unit changes `AGENT-BRIEF.ARC`'s review-authority sentence, which names `code-review-frontline`; the rule
  files' owner (`naming-conventions`' session, from its activation) clears the edit.
- `cutover-in-repo-removal` removes the in-repo arm the boundary leaves (rule 5; its inbound `44d76f1a`).
- `review-evaluator-isolation` and `chunk-scope-binding` add to `review/outcome`; after the boundary they land one at a
  time (rule 6).
- `local-review-default` and this unit both change `arc-config.yml` and the setup workflow's review-sources text;
  whichever lands second re-reads the other's change. Its ADR records the local default; the lane's removal is recorded
  with this unit's own work, at its readiness's ADR dispositions (inbound `d8f2bc80`).

---
