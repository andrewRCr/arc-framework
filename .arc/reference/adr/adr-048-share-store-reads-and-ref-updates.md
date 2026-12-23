# ADR-048: Share Store Reads and Ref Updates

## Status

Accepted (2026-12-15)

## Context

ARC's operational store keeps records in Git refs. A report assembled from several store calls can list the same refs,
open several object readers and decode the same records repeatedly. A single store call can also start a Git process
for each of several consecutive ref transactions. Process startup is significant on Windows, and repeated decoding
costs more as the store grows. Reusing work must preserve the live observations that protect a write or detect movement.
[ADR-043](adr-043-reuse-git-answers-within-one-command.md) established command-bounded reuse and batched point reads,
leaving sharing across store calls and ref transactions open. This record supersedes it.

### Alternatives considered

- **Batch or hoist reads at each caller.** Each remaining store call can still pay for its own capture, reader and
  decoding. Each new probe would need the same treatment.
- **Keep a command-wide capture in the backend.** This silently pins all reads, including reads on write paths, so
  movement checks and revalidation would need a bypass.
- **Persist an index across commands.** Checking an index against current tips could reduce cost at larger store sizes.
  The read API and the dependency keys leave room for that decision.
- **Restart the report automatically after a store move.** A restart would have to account for the first attempt's
  pull. A recoverable refusal lets the next command start cleanly.
- **Join observations from before and after a pull that moves state.** The report could describe a state that never
  existed, and a compaction seed could preserve that result under a version that describes only part of it.
- **Walk history as a second source of former names.** The walk costs work per ended unit and can disagree with the
  registry when the two sources cover different renames.
- **Refresh configuration before every retained transaction.** A Git start per transaction would remove most of the
  saving to detect a configuration change during one store call.
- **Reuse sync ref captures within a store call.** The additional savings did not justify sharing these observations.

## Decision

We will share eligible in-memory answers within one command and let consecutive ref transactions share a Git process
within one store call. We will keep movement checks and write authority on live evidence.

### Reuse and freshness

1. **Reuse.** Later reads may use an answer only while the command's own actions leave it valid. The command drops
   answers its fetches or ref, configuration or replacement-ref writes can change. Identical reads may share an
   in-flight read. A failed read is discarded so a later read can try again.
2. **Accepted staleness.** Within a command, a reused answer may miss another process's change when the read serves
   no movement check. This includes configuration changes outside locks, and changes to object replacement, shallow
   history or object availability. A reader already open can still return content from a pack another process removed.
   A fresh reader can then report the object missing, including on a later read at the same version. A read session
   also uses its captured refs, lookup evidence and saved manifests without rechecking those captures.
3. **Always fresh.** Use live evidence for each read in a movement check or endpoint observation, revalidation of
   acquired records, re-reads under a held lock or after the command's own write, and the ref captures a store write
   acts on. Every object read under a review lock acquires fresh evidence. Read-only report checks that corroborate
   two store answers can compare answers from the same capture. Checks against the checkout still observe it live.
4. **Exact forms.** Key any reused immutable Git answer by its repository, every argument including global options,
   and every execution option that affects it. Diffs are ineligible because configuration and options can affect
   rename detection and path quoting.
5. **Ownership.** A reader's call, one public store operation scope, or an explicit command read session can own the
   answer. Each lasts at most one command. Keep these answers out of module state, executor-keyed caches and ambient
   context. The existing tip-keyed process lookup cache and per-executor `merge-tree --write-tree` capability probe
   sit outside this rule. A persisted index checked against current tips would be a separate decision.
6. **Batched point reads.** The store contract offers optional `readMany` and `lookupSlugs`. One store operation gives
   each item its single-call result, in input order. Items that need a tip listing share one per attempt, with a retry
   for a torn listing. A live work-item or cohort UID reads its own ref, and missing conflict evidence can require the
   same extra listing as a single read. Slugs share a lookup capture. A thrown failure fails the batch so the caller can
   retry item by item. A store or view that changes, pins, observes or retries either single read omits the batched
   methods and uses the per-item path.

### Command read session

- **Lifetime.** A command opts in through its store handle. The ref backend opens a read-only view on first use, after
  the startup write-back and any initial store pull have settled. A command without a pull can open it at its first
  read. The in-repository backend reads live. The command closes the session after composing its results, before it
  emits them or writes a compaction seed, and before the projection end hook. Pulls, writes and revalidation for an
  apply use the live store. Delivery-position observations also stay live. The session shares store reads only.
- **Writes and pulls.** A live write through the handle retires the capture for new reads, which wait for the write
  to settle before opening a new view. In-flight reads can finish on the retired view. A later pull, such as handoff's
  saved-state history retry, also retires the view. The handle recaptures after the pull settles. The command can
  continue only at the same store location with the same live and archive state refs. It allows newly fetched history
  refs and refuses changed or removed existing history refs. A delivery landing fetch uses an empty refmap to avoid
  moving state or replacement refs. When a session is open, its executor closes the object reader before that fetch
  and keeps the capture and decodes.
- **Location.** The session binds the common Git directory and the selected store directory, when present. It checks
  the selection before retaining a version, before passing a write or pull to the live store, and at the end. A detected
  location move or a state change across a pull gives the whole command a recoverable `store-moved` refusal. A move
  out and back to the same path between checks can go unseen.
- **Snapshot.** One listing supplies the tips for unversioned store reads, including point reads by UID, lookup and
  history. The files ref backend can expose part of a multi-ref change in that listing. The session builds its own
  lookup capture and uses the captured tips for its own version. Other named versions use their saved manifests.
  Incomplete lookup or manifest acquisition can be retried. Failure to open the session stays visible for that handle's
  current view, and unavailable evidence within the view surfaces as a refusal or diagnostic.
- **Version.** The first unversioned listing to reach retention or the first `version()` call retains the captured
  manifest. Concurrent callers share that attempt and reuse its success. The caller that started a failed attempt
  receives the failure, and a waiter or later call can retry. A listing at a named version does not retain it. History
  refs are outside the version, so adding them in a pull leaves the version unchanged.

### Reads sized by need

- Use the store's name, claim, placement and owner queries. The session indexes current and former slugs from acquired
  lookup metadata. A placement filter selects from metadata before producing records, while excluded records still
  undergo validation and report diagnostics, including unreadable conflicts.
- Share value-like decode results by their full inputs, including record identity, object IDs, path, conflicts,
  placement, read mode and live or saved source. Share metadata parses by blob ID and content parses by blob ID and
  record kind or check. Keep content and parsed fields from the same bytes. Freeze shared values and return copies of
  raw archive path bytes. Selected objects are acquired again on each read, with archive lookup entries supplied by
  the capture. Try missing acquisitions again and parse non-value-like results on each read. Historical replay has its
  own memo for the walk. These query boundaries and tip- and blob-based keys give a later index places to attach.
- Use the project registry as the record of ended units' former names. Listed transition records expose the registry's
  names as `aliases`. The map skips an alias equal to the terminal owner's name and groups each former name by distinct
  terminal owner names. Consumers decide whether their query is ambiguous. Reports and applies use this same source.

### Store ref-update session

- The operation scope lazily owns one `git update-ref --stdin` session per physical repository. Reuse its process for
  consecutive transactions with matching execution settings. Each transaction crosses the store executor with its
  expected values and complete `start`, `prepare` and `commit` exchange. Git releases ref locks between transactions,
  and a prepared transaction never waits for more work from the caller. The sync deadline admits an uninterruptible
  transaction while its signal is live, including when the clock end has passed and the signal has yet to fire.
- A failed transaction closes its process and leaves earlier commits in place. The existing failure path reads the
  refs back for a lost race and classifies remaining failures. A later transaction can start another process. A scope
  refresh, including the store's directory switch, closes and awaits the affected processes. The operation drains and
  closes its processes on return or error, including cancellation. Retaining a version uses a one-shot transaction,
  as does a transaction without a scope.
- **Configuration limit.** The scope closes the retained processes when it handles a change to Git configuration.
  Another process's change to `core.hooksPath` can leave subsequent transactions in the call using the startup hook
  path. This is an accepted limit on write admission within one store call, separate from staleness of read answers.
- **Reflog time limit.** Where a store ref has a reflog, Git can timestamp a later entry with a time from earlier in
  the same call. An as-of-time reflog query can therefore see a later state. A fresh process per transaction would
  remove this skew.

## Consequences

### Positive

- Read-only reports share a view across store calls without borrowing evidence for movement checks or write admission.
- Name and placement queries and shared decoding reduce repeated work. A store call can commit several transactions
  with fewer Git starts while preserving each transaction's expected-value check.

### Negative

- A capture or an already-open reader can delay a missing-object refusal. The command can also require a rerun when
  its store changes during a pull or moves to another location.
- The captured ref listing and initial acquisition of lookup metadata still grow with the store. A ref transaction's
  hook path and reflog time can reflect an earlier point in its call.
- A former name missing from the registry stays undiscoverable through terminal aliases even if history contains it.
