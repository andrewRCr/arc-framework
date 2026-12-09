# Draft: frontline-lane-removal

- **Origin:** [internal] — extracted from `local-review-default` on 2026-12-08, by the Owner's decision after three
  design review loops there (3:13 pm CT).
- **Purpose:** Remove the frontline review lane outright, behind a version boundary for stored review state, so that no
  CLI build resumes review state written in another format.
    - **Amended 2026-12-09** (the Owner's decision of 2026-12-08, 3:28 pm CT, relayed by `project-manager.ARC`): the
      boundary is designed for stored state generally, so that `delivery-rebuild-continuity`'s Candidate deletion and
      `review-orchestration-right-sizing`'s shape changes go behind it instead of each designing its own crossing.
- **State:** Draft — the boundary's rules are decided (the Owner, 2026-12-09, 7:34 am CT); its remaining detail and the
  deletion's open points are next.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing. Scope is known; the open items are detail design (Open).
- **Depth and Class:** depth `high`; `Heavy` holds. The design is composed, not invented: the store already keeps an
  ordered format number beside every record, and Git's `repositoryformatversion`, protocol-buffer field rules and
  event-store upcasters are the idioms it follows.
- **Boundary fit:** the forecast crosses the project's 10,000-line mark (`assess-boundary-fit`'s override), so the cut
  is the Owner's. Decided (2026-12-09, 7:34 am CT): design the boundary and the deletion together in this draft, and
  decide the cut at readiness, leaning toward splitting the boundary into its own unit (Delivery shape).
- **Resolved:**
    - The lane is removed ("frontline removal = decided, not a lean any longer", the Owner, 2026-12-08, 11:15 am CT).
    - The removal is its own unit, starting with a version boundary and then deleting the lane (3:13 pm CT).
    - The boundary covers stored state generally (3:28 pm CT).
    - The boundary's five rules: per-kind oldest readable format, older reads as absent, no hard invariant, another
      owner's newer record is not the reader's, the same rules off the store, and a product contract after release
      (the Owner, 2026-12-09, 7:34 am CT, "agree with your leans").
    - The `state-storage` register carries the boundary's row, owned here (same decision).
- **Open:** listed under Open; the largest are the on-branch arm and the per-namespace list off the store.
- **Next:** trace the on-branch arm and the Git-common-directory namespaces this unit and its consumers change; agree
  the `decodeRecord` seam with the store's read-path owners; then the deletion's open points and the 63 moved exports.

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
`review-orchestration-right-sizing`'s record changes (its D1.17), the planning-pass record changes split from it on
2026-12-09, and `delivery-rebuild-continuity`'s removal of the Candidate. The cause holds after the first public release
too, since several builds against one store is any team's normal case.

**Success signal.** `arc review frontline` and the frontline settings no longer exist, and source, tests and shipped
content no longer name the lane. A unit that crosses the boundary in the middle of its review reaches
`candidate-publish-ready` again by attesting and reviewing on the new build, with no hand edit of a record.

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
- **A removed kind becomes malformed paths.** A path under a ref that decodes to no registered kind is a `malformed`
  diagnostic, "The stored path does not name an admitted record" (`decodeCapturedEntry` in `lib/store/ref/read.ts`).
- **Pulls mostly carry formats without parsing.** `reconcileSyncRecords` reads and reinstalls each side's format number
  without `decodeRecord`; a kind with a registered check parses through `observeSyncChecks`.
- **The on-branch arm has no format number.** The in-repo backend returns `formatVersion: 1` for every record
  (`in-repo/read.ts`, `in-repo/list.ts`).
- **Off the store.** Six `review-gate` namespaces (`evidence`, `identity`, `in-flight`, `operations`, `outcomes`,
  `sources`) and three `delivery` namespaces (`plans`, `state`, `authoring`) sit under `<Git common directory>/arc/`
  (`GitCommonStatePublisher`), shared by every worktree of the clone whatever build it runs. Each record carries an
  in-content `schemaVersion` and `semanticsVersion`, and most readers throw on a record they cannot parse. The
  `outcomes` namespace holds frontline outcomes only (`frontline-outcome-store.ts`). Review pins live at
  `refs/arc/review/local/<operation>` and `refs/arc/review/local-scope/<operation>/`, built in
  `review-materialization.ts` and released by `source-sweep.ts`.
- **In-content versions already dispatch.** `decodeReviewIntegrationBoundary` reads both `schemaVersion: 1` and `2`
  integration boundaries; the store's format number for that kind stayed 1.

### The version boundary

Decided by the Owner, 2026-12-09, 7:34 am CT ("agree with your leans").

1. **Each kind declares the oldest format it reads.** The registry gives each kind its current format and the oldest
   format this build reads; raising a kind's format raises both unless the change keeps the older one readable.
    - One number per kind is the whole mechanism. A kind that keeps reading an older format tells the formats apart
      itself, by its content version, as `decodeReviewIntegrationBoundary` does. Handing the format number to a parser
      waits for a kind that needs it, such as a Markdown kind after release.
    - A store-wide epoch was turned down: it would retire metas, drafts and inboxes with the review state.
2. **A record older than the oldest format its kind reads is absent.** It raises no diagnostic in a listing, and a
   point read finds nothing. It still holds its key, and a write at that key, a create-only kind's included, replaces
   it; the owner's history keeps the replaced record.
    - So `nextPassNumber`, which picks one above the highest listed number, may pick a number an absent record holds,
      and its create replaces that record rather than refusing.
    - A removed kind stays registered as retired, reading no format, so its records read as absent rather than as
      malformed paths. `delivery-rebuild-continuity`'s Candidate deletion takes this arm.
3. **Not a hard invariant.** Retiring older records is the default when a kind's format moves. The override is keeping
   the older format readable, decided by the code owner in the change that raises the format. A runtime "resume anyway"
   is not operationally feasible: the new build has no parser for the old shape, and the old shape's saved
   continuations name verbs it no longer has.
4. **Another owner's newer record is not the reader's to judge.** Within a build that carries the boundary:
    - A reader that crosses owners skips such a record and never cleans it up. The source sweep keeps the source and
      its pins when an owner's in-flight record or outcome is newer than its build. `arc status --conflicts`
      (`readStoreConflicts`) already warns and marks its result incomplete, and stays so.
    - The diagnostic's remedy names a newer build instead of the merge base, since before the writer lands no base
      holds that build.
    - A record of the reader's own owner that is newer than its build refuses, as today.
5. **The same rules off the store.** In the Git common directory each record's own `schemaVersion` is its format. Each
   namespace store whose shape changes applies the two rules to its own records; nothing generic is built ahead of a
   store that needs it. A per-format directory was turned down: it would hide an older build's in-flight review from a
   newer build's sweep, which could then release a source still in use.
6. **It reaches `main` before any kind's format is raised.** A build that carries rule 4 is the older reader every later
   raise relies on; one PR cannot put it in base ahead of its own first raise.
    - **Stated limit: a build from before the boundary.** Its sweep stops on another owner's newer record until its
      checkout merges `main`. Loss: one shared source's cleanup waits. Frequency: only while a format-raising branch
      has live review records and a pre-boundary checkout prepares a local review. Route to closing: merging `main`,
      which by then holds the boundary.
7. **A product contract, not development scaffolding.** Before the first public release, any kind whose format moves
   may retire its older records (`DEV-RULES.PROJECT` § Engineering Standards' pre-release posture). After it, authored
   kinds — metas, drafts, specs, task lists, inboxes — keep older formats readable, and only suspended work (review
   and delivery machine state) may retire. `config-migration-registry` is the counterpart for configuration files and
   takes no records. The boundary gets its own ADR, since it fixes a data-model contract with consequential
   alternatives (the case `review-orchestration-right-sizing`'s second design review made, its finding 24).

### Who crosses it

| Unit                                | What crosses                                              | Arm           |
| ----------------------------------- | --------------------------------------------------------- | ------------- |
| This unit                           | Kinds with frontline shapes; `operations` and `in-flight` | raise, retire |
| `review-orchestration-right-sizing` | The kinds in its D1.17 table, on both store arms          | raise, retire |
| The planning-pass records unit      | `review/adversarial-pass`'s key and typed content         | raise, retire |
| `delivery-rebuild-continuity`       | The Candidate record                                      | removed kind  |

- **`store-cross-call-sharing` does not cross it.** A transition record's version stays its own blob (its decision 70),
  and the `aliases` it gives a transition record are read from the registry, not stored, so no stored format moves.

- **This unit's kinds.** `review/evidence` (its stored policy request keeps `lane` and `frontlineActive`),
  `review/integration-boundary` (two `FrontlineResolveRequestSchema` values and a reservation holding routing reasons),
  `review/outcome` (`FrontlineOutcomeBindingSchema`) and `review/decision` (the `lane-skip` choice). Off the store,
  `operations` and `in-flight` (`PortableFrontlineAdmissionSchema`, `BoundFrontlineResponseBindingSchema`), and the
  `outcomes` namespace, which no build reads after the removal. Whether `review/candidate` embeds a frontline shape is
  unread.
- **What a unit in the middle of its review pays at a raise.** It loses the raised records and redoes its review from
  where they began: at most re-attestation and a fresh review, and a hosted request again where its source is hosted.
  Both refusals it meets are recovered by attesting today (`arc publish`'s "The current Candidate identity is absent
  or stale; re-attest it.", the integration checkpoint's `candidate-missing`). The boundary landing alone raises
  nothing, so no unit pays then.

### Delivery shape

- **The cut the seams suggest.** The boundary (store layer and the Git-common-directory stores; estimated 600–1,500
  changed lines, unsized until its detail settles; `Heavy`: a contract others build on, costly if wrong) and the
  deletion (at least 13,400 gross lines; `Heavy` on scale).
- **For the split.** Rule 6: the boundary must be in base before the deletion's first raise.
  `delivery-rebuild-continuity` and the planning-pass records unit can build on it without waiting for the deletion.
- **What the split does not move.** `review-orchestration-right-sizing` lands after the deletion either way (its
  prerequisite "One review lane"); for its design it waits on this draft's boundary only.
- **What the project loses by splitting.** One more review cycle, and the boundary lands proven on fixtures with no
  kind yet raised; the deletion's own raises are its first real crossing.
- Decided at readiness (Grooming Status).

### What goes

- The `arc review frontline resolve` and `arc review frontline run` verbs; the frontline half of `--lanes` and of every
  request, result and record; the `coderabbit-cli` source, the only one `REVIEW_SOURCE_CAPABILITIES` declares for the
  lane, with `providers/coderabbit/executable.ts` and `process.ts`; the settings `review.frontline_sources` and
  `review.frontline_max_passes` and the git config key `arc.frontlineSources`; a decision's `lane-skip` choice; the
  routing reason `frontline-inactive`, the policy request's `frontlineActive`, and the advisory `unrecordedLaneAdvisory`
  writes; the frontline outcome store; the `code-review-frontline` method and the lane's passages in the 18 other
  shipped content files (Size). The standard lane's hosted sources `coderabbit-pr` and `codex-pr` stay.
- **What a surviving file uses from a lane-named file moves.** Surviving files import 63 exports from 27 lane-named
  modules; each goes with the lane or moves under another name, and the spec classifies all 63. Known to move:
  `parseReviewSourceIds`, which parses the standard list too; `readNativeApprovedFixPassJudgment`, which reads
  conditional pass authority for the standard lane; and the response binding, which carries a delivery plan's root
  Candidate head beside the selected member. If `review-evaluator-launch` reuses the frontline process runner, that
  code moves out of the lane-named files under a neutral name, and the classification counts the move.
- **A delivery plan's review target.** `selectDeliveryReviewMember` keeps the plan's last member whenever no frontline
  pass is owed; the removal keeps that result.
- **Nothing takes the lane's place.** A second reviewer is a non-goal with a trigger, recorded in
  `local-review-default`.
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

### Open

- **The on-branch arm.** Records there have no format number, and `review-orchestration-right-sizing` needs to know how
  an on-branch store refuses another format. Candidates: the content's `schemaVersion` as the format there, or a format
  kept beside the tracked file. Where the Candidate and boundary are tracked files (`.arc/system/.internal/candidates/`)
  and operations sit in a shared directory (`LocalReviewOperationStateStore.readOperationSnapshot`). This repository is
  not on that arm.
- **The namespaces off the store, one by one.** Which stores apply rule 5 for this unit and its consumers, and what
  becomes of the `outcomes` namespace's files once no build reads them.
- **The store seam.** Rule 2 changes `decodeRecord` and write admission for create-only kinds. Agree it with the
  store's read-path owners: `store-cross-call-sharing` (parse-once reads), `primary.ARC`'s `store-replay-linear`, and
  the landed git read reuse.
- **References from outside the review family.** The meta's `Candidate` field holds a Candidate id; whether delivery or
  Errand records point at review records is unread.
- **The lane field.** `lane` can be flattened out of requests, results and records in the same change, or kept with one
  value. Either way the kinds above raise.
- **Configs that still name the removed keys.** `validateConfigFile` warns on an unknown key and `readConfigSettings`
  ignores it. Leaning: enough under the pre-release posture (rule 7).
- **How many units pay.** Count the units with live review records at each raise, at readiness.
- **The ADRs.** The boundary's own ADR (rule 7), and the lane removal's disposition (inbound `d8f2bc80`).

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
- The boundary is estimated at 600–1,500 changed lines and is sized once its open detail settles.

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

- A version boundary for stored state: the registry's per-kind oldest readable format, the absent and not-mine rules in
  the store and in the Git-common-directory stores that change, retired kinds, and its ADR.
- The frontline lane's code, tests, settings, record shapes, methods and workflow text (What goes), with what surviving
  files use from it moved.

## Non-goals

- The shipped default and the off value (`local-review-default`).
- A second reviewer on one change (`local-review-default`'s non-goal and trigger).
- Migrating or reading review state written before the boundary (rule 2; after release, rule 7 keeps authored kinds
  readable).
- Configuration files' own migrations (`config-migration-registry`).
- The pages under `docs/` (`docs-content-sweep`).

## Coordination

- `review-orchestration-right-sizing` lands after this unit, and its `Depends On` names it. Its model assumes one lane,
  and its record changes go behind this unit's boundary: its "stored review shapes only gain" rule is withdrawn (the
  Owner, 2026-12-08, 3:49 pm CT). It designs no crossing of its own, raises the format of each kind it changes, and
  accepts that a unit in the middle of a review at its landing redoes that review.
- `delivery-rebuild-continuity` deletes the Candidate record behind the boundary (rule 2's retired kind).
- The planning-pass records unit split from `review-orchestration-right-sizing` (2026-12-09) raises
  `review/adversarial-pass` behind it.
- `review-source-authority` builds after this unit: its three design sections are written against the frontline lane,
  and its inbound entries on frontline targets and outcomes (`c7d9455d`, `26b6845e`) go moot with it.
- The store's read path (Open, The store seam): `store-cross-call-sharing`, `store-replay-linear`, and git read reuse.
- `review-evaluator-isolation` and `review-root-placement` own the review roots and the Git common directory's review
  namespaces' placement; rule 5 changes what those namespaces' stores do with another build's records.
- `review-evaluator-launch` may reuse the frontline process runner (What goes); whichever lands second re-reads the
  other.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second re-reads
  its list against the other's change.
- `naming-conventions`' rename sweep and the 63 moved exports: whichever lands second re-reads the other.
- The read-budget check (`lint:arc:read-budget`): a passage moved into a capped workflow or method file must not grow
  it.
- The rule files' owner changes `AGENT-BRIEF.ARC`'s review-authority paragraph, which names `code-review-frontline`.
- `local-review-default` and this unit both change `arc-config.yml` and the setup workflow's review-sources text;
  whichever lands second re-reads the other's change. Its ADR records the local default; the lane's removal is recorded
  with this unit's own work, at its readiness's ADR dispositions (inbound `d8f2bc80`).

---
