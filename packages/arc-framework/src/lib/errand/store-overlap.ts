/** store-aware state and code overlap composition at the Errand advisory boundary, and the whole read a run relies on */
import { isDeepStrictEqual } from "node:util";
import type { Store } from "../store/contract.js";
import { boundedGitInvocation, type GitExec } from "../git/exec.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";
import { runDerivedLocusStateProbe } from "../../handlers/derived-locus-state-probe.js";
import { deriveStoreInFlight, storeInFlightLocationUnavailable, unknownCheckoutEvidence,
  type StoreInFlightEntry, type StoreInFlightResult } from "../git/in-flight-store.js";
import { detectForeignArtifactOverlap, isOverlapCandidate, preferRemoteBaseRef, projectInFlightToOverlapRoster, readCandidatePaths,
  type ForeignArtifactDetectionResult, type ForeignArtifactOverlap, type OverlapCandidateEntry } from "../git/foreign-artifact-detection.js";
import type { UnreadPlace, WorkPlaces } from "../git/in-flight-paths.js";
import type { InFlightWarning } from "../git/in-flight-derivation.js";
import { gitFailureText } from "../git/process-error.js";
import { PASSIVE_REMOTE_INTERACTION, readLocalInFlightRefSnapshot } from "../git/remote-ref-reader.js";
import { scanRegisteredWorktrees } from "../git/worktree-roster.js";
import { MATERIALIZING_FETCH_TIMEOUT_MS } from "../git/worktree-sync.js";
import { resolveCheckoutLayoutContext } from "../store/checkout-layout.js";
import { SlugSchema } from "../kernel/index.js";
import type { ProjectionIndexRead } from "../store/projection/index-file.js";
import { readOverlapIndex } from "./overlap-index.js";
import { resolveOverlapTargets, type OverlapStateTarget } from "./overlap-targets.js";

/** the remote whose tracking refs every read of work in flight uses */
const CODE_REMOTE = "origin";
/** a write that lands once during a pass is over by the next */
const READ_PASSES = 2;

/** invocation-bound overlap evidence, with optional acquisition ports for one captured frame */
export interface StoreErrandOverlapOptions {
  store: Store; exec: GitExec; cwd: string; identity: string; baseBranch: string; targetPaths: string[];
  projectId?: () => Promise<string>; readFrame?: () => Promise<DerivedLocusFrame>;
  readIndex?: () => Promise<ProjectionIndexRead>;
}

/** what a caller asks about the other work in flight */
export interface InFlightOverlapOptions {
  readonly store: Store;
  /** reads the store's version as it stands, needed where `store` answers from one captured state and can't show a later write */
  readonly live?: Pick<Store, "version">;
  readonly exec: GitExec;
  /** the root of the checkout that asks; the Errand that holds it is never read */
  readonly cwd: string;
  readonly identity: string | null;
  readonly baseBranch: string;
  /** repository-relative paths, each compared as code whatever folder it is in */
  readonly targetPaths: readonly string[];
  /** bring the code remote's branches here first, which nothing does unasked */
  readonly fetch?: boolean;
  readonly projectId?: () => Promise<string>;
  readonly readFrame?: () => Promise<DerivedLocusFrame>;
}

/** one work item in flight, as its record names it and as this clone holds it */
export interface OverlapWorkItem {
  readonly kind: StoreInFlightEntry["kind"]; readonly workItem: string; readonly uid?: string; readonly owner?: string;
  readonly branch?: string; readonly worktreePath?: string;
}

/** another work item that changes some of the caller's paths */
export interface InFlightOverlap extends OverlapWorkItem { readonly paths: readonly string[] }

/** why part of the read is missing */
export type OverlapGapReason = UnreadPlace["reason"] | "location-unknown" | "path-unreadable" | "warning"
  | "caller-unknown" | "checkouts-unreadable" | "moved";

/** one thing the read could not show, with a sentence that says it to a person */
export interface OverlapGap { readonly reason: OverlapGapReason; readonly detail: string; readonly item?: OverlapWorkItem }

/** whether the remote was asked. a failed fetch leaves the answer true of what this clone already had, and of no more. */
export type OverlapFetch = { readonly status: "none" | "done" } | { readonly status: "failed"; readonly detail: string };

/**
 * whether other work in flight changes the caller's paths. only `clean` says that none does, at every tip and checkout
 * this clone can see. an overlap that a partial read found comes with what is missing.
 */
export type InFlightOverlapAnswer =
  | { readonly state: "clean"; readonly items: number }
  | { readonly state: "overlap"; readonly overlaps: readonly InFlightOverlap[]; readonly missing: readonly OverlapGap[] }
  | { readonly state: "incomplete"; readonly missing: readonly OverlapGap[] }
  | { readonly state: "unavailable"; readonly reason: "identity-unset" | "store-unreadable"; readonly detail: string };

/** the answer, and what became of the fetch it may have asked for */
export type InFlightOverlapRead = InFlightOverlapAnswer & { readonly fetch: OverlapFetch };

/**
 * read whether any other work item in flight changes the caller's paths, and say what the read could not see.
 *
 * the refs, the records and the checkouts are looked at before and after each pass, and only a pass during which none of
 * them moved counts as one observation. nothing is thrown for a record, a ref or a checkout that can't be read.
 */
export async function readInFlightOverlap(options: InFlightOverlapOptions): Promise<InFlightOverlapRead> {
  const { identity, cwd } = options;
  if (identity === null) return { state: "unavailable", reason: "identity-unset", fetch: { status: "none" },
    detail: "No ARC identity is set, so the work in flight can't be told apart. Set it with git config arc.identity <slug>, then read again." };
  const fetch: OverlapFetch = options.fetch === true ? await fetchCodeBranches(options.exec, cwd) : { status: "none" };
  // a partial clone otherwise fetches what it lacks in the middle of a read
  const exec: GitExec = (command, args, controls) => options.exec(command, args,
    { ...controls, cwd: controls?.cwd ?? cwd, ...(command === "git" ? { objectAccess: "local-only" as const } : {}) });
  return { ...await readSettledOverlap({ ...options, identity, exec }), fetch };
}

type BoundOverlapOptions = Omit<InFlightOverlapOptions, "identity"> & { readonly identity: string };

async function readSettledOverlap(options: BoundOverlapOptions): Promise<InFlightOverlapAnswer> {
  for (let pass = 1; ; pass += 1) {
    const before = await observeClone(options, options.store);
    if (before.records.kind === "unread") return storeUnreadable(before.records.detail);
    const answer = await readOverlapOnce(options), after = await observeClone(options, options.live ?? options.store);
    const moved = (["records", "refs", "checkouts"] as const).filter((part) => !isDeepStrictEqual(before[part], after[part]));
    if (moved.length === 0 || answer.state === "unavailable") return answer;
    if (pass === READ_PASSES) return withMissing(answer, { reason: "moved",
      detail: `The ${moved.join(" and the ")} changed while the work in flight was being read, each time it was read. Read it again.` });
  }
}

/** everything that says which work is in flight and where, as it stands now */
async function observeClone({ exec, cwd }: BoundOverlapOptions, store: Pick<Store, "version">) {
  const [records, refs, checkouts] = await Promise.all([
    readRecordsVersion(store), readLocalInFlightRefSnapshot(exec, CODE_REMOTE, cwd), scanRegisteredWorktrees(exec)]);
  return { records, refs, checkouts };
}

async function readRecordsVersion(store: Pick<Store, "version">): Promise<{ kind: "read"; version: string } | { kind: "unread"; detail: string }> {
  try {
    const version = await store.version();
    return version.status === "ok" ? { kind: "read", version: version.result }
      : { kind: "unread", detail: `${version.refusal.condition} ${version.refusal.remedy.text}` };
  } catch (error) { return { kind: "unread", detail: failureText(error) }; }
}

async function readOverlapOnce(options: BoundOverlapOptions): Promise<InFlightOverlapAnswer> {
  const { exec, targetPaths } = options;
  let frame: DerivedLocusFrame;
  try { frame = await readOverlapFrame({ ...options, store: withoutFinishedUnits(options.store) }); }
  catch (error) { return { state: "incomplete", missing: [{ reason: "checkouts-unreadable", detail: `This clone's checkouts can't be read: ${failureText(error)}` }] }; }
  const asking = readAskingClaim(frame.entering);
  if (asking.kind === "unknown") return { state: "incomplete", missing: [{ reason: "caller-unknown", detail: asking.detail }] };
  let work: OtherWork;
  try { work = await readOtherWork(options, frame, asking.claimId); }
  catch (error) { return storeUnreadable(failureText(error)); }
  const items = work.items.filter(({ candidate }) => isOverlapCandidate(candidate));
  const reads = await readCandidatePaths({ exec, candidates: items.map(({ candidate }) => candidate), targetPaths,
    baseBranch: await preferRemoteBaseRef(exec, options.baseBranch), snapshot: work.inFlight.snapshot });
  const overlaps: InFlightOverlap[] = [], missing = [...unreadablePaths(targetPaths), ...warningGaps(work.inFlight)];
  for (const [index, { entry }] of items.entries()) {
    const item = describeItem(entry), read = reads[index];
    if (storeInFlightLocationUnavailable(entry)) missing.push({ reason: "location-unknown", item,
      detail: `ARC can't tell which checkout holds ${item.workItem}, so its uncommitted work may be missing from this read.` });
    missing.push(...(read?.unread ?? []).map((place): OverlapGap => ({ reason: place.reason, item, detail: describeUnread(item.workItem, place) })));
    if (read !== undefined && read.paths.length > 0) overlaps.push({ ...item, paths: read.paths });
  }
  if (overlaps.length > 0) return { state: "overlap", overlaps, missing };
  return missing.length > 0 ? { state: "incomplete", missing } : { state: "clean", items: items.length };
}

/** check state ownership directly and code paths through the existing Git probes */
export async function runStoreErrandOverlap(options: StoreErrandOverlapOptions): Promise<{ result: ForeignArtifactDetectionResult; warnings: InFlightWarning[]; reachable: boolean }> {
  const { inFlight, items } = await readOtherWork(options, await readOverlapFrame(options));
  const entries = items.map(({ entry }) => entry);
  const active = await resolveCheckoutLayoutContext(options.cwd);
  const index = options.readIndex === undefined ? await readOverlapIndex(options.cwd, options.targetPaths) : await options.readIndex();
  const classified = await resolveOverlapTargets(options, active, index);
  const code = classified.code, notes = classified.notes, state: ForeignArtifactOverlap[] = [];
  for (const item of classified.state) {
    if (item.target.entryList) continue;
    const overlap = await stateOverlap(options.store, entries, item.path, item.target, notes);
    if (overlap !== null) state.push(overlap);
  }
  const result = code.length === 0 ? { overlaps: [] } : await detectForeignArtifactOverlap({ exec: options.exec,
    roster: { entries: items.map(({ candidate }) => candidate), warnings: [] }, targetPaths: code,
    baseBranch: await preferRemoteBaseRef(options.exec, options.baseBranch), snapshot: inFlight.snapshot });
  return { result: { ...result, overlaps: mergeOverlaps([...result.overlaps, ...state]),
    ...(notes.length === 0 ? {} : { notes: [...(result.notes ?? []), ...notes] }) }, warnings: inFlight.warnings, reachable: true };
}

/** the work in flight beside the caller's own, each item with every place to read it from */
interface OtherWork { inFlight: StoreInFlightResult; items: { entry: StoreInFlightEntry; candidate: OverlapCandidateEntry }[] }

type OtherWorkOptions = Pick<StoreErrandOverlapOptions, "store" | "exec" | "cwd" | "identity" | "baseBranch" | "projectId">;

function readOverlapFrame(options: OtherWorkOptions & Pick<StoreErrandOverlapOptions, "readFrame">): Promise<DerivedLocusFrame> {
  return options.readFrame === undefined ? runDerivedLocusStateProbe(options) : options.readFrame();
}

/** list only live design units where a listing asks for all of them, as the roster's own check for missed records does,
 * since that grows with every unit ever finished. a checkout that holds a finished one still finds it by its claim. */
function withoutFinishedUnits(store: Store): Store {
  return {
    capabilities: store.capabilities,
    list: (input) => store.list(input.kind === "work-item/meta" && input.filter === undefined
      ? { ...input, filter: { locations: ["active", "planned", "provisional"] } } : input),
    read: (input) => store.read(input), version: () => store.version(), lookup: (input) => store.lookup(input),
    history: (input) => store.history(input), changes: (input) => store.changes(input),
    write: (input) => store.write(input), batch: (input) => store.batch(input),
    pull: (input) => store.pull(input), push: (input) => store.push(input), maintain: () => store.maintain(),
  };
}

/**
 * read which other work is in flight and where this clone holds it
 *
 * @param askingClaim - the caller's own claim. without it, the caller's Errand is known only by its checkout
 */
async function readOtherWork(options: OtherWorkOptions, frame: DerivedLocusFrame, askingClaim?: string): Promise<OtherWork> {
  const inFlight = await deriveStoreInFlight({ ...options, teamMode: false, roster: frame.roster, askingClaim });
  const entering = frame.entering.kind === "selected" ? frame.entering.row : null;
  const callerPath = entering?.subject?.kind === "errand" ? entering.checkout.path : undefined;
  const entries = callerPath === undefined ? inFlight.entries : inFlight.entries.filter(
    (entry) => entry.kind !== "errand" || entry.worktreePath !== callerPath,
  );
  const candidates = projectInFlightToOverlapRoster(entries, true).entries;
  return { inFlight, items: entries.flatMap((entry, index) => {
    const candidate = candidates[index];
    return candidate === undefined ? [] : [{ entry,
      candidate: { ...candidate, also: findOtherPlaces(entry, inFlight.snapshot.refs, frame, options.baseBranch) } }];
  }) };
}

/** the places beside an item's branch and checkout that hold work of it: the other copy of its branch, a commit checked out
 * on neither, and a checkout on its branch that no marker claims */
function findOtherPlaces(entry: StoreInFlightEntry, refs: StoreInFlightResult["snapshot"]["refs"], frame: DerivedLocusFrame, baseBranch: string): WorkPlaces {
  const { branch } = entry, trackingRef = `${CODE_REMOTE}/${branch}`;
  const local = branch === undefined ? undefined : refs[branch], tracking = branch === undefined ? undefined : refs[trackingRef];
  const held = frame.roster.find((row) => row.checkout.path === entry.worktreePath)?.checkout;
  const asking = frame.entering.kind === "selected" ? frame.entering.row.checkout.path : frame.entering.checkoutPath;
  const unclaimed = branch === undefined ? [] : frame.roster.filter((row) => row.subject === null && row.checkout.folderPresent
    && row.checkout.branch === branch && row.checkout.path !== entry.worktreePath && row.checkout.path !== asking);
  return {
    tips: [
      ...(entry.remoteOnly || tracking === undefined || tracking === local ? [] : [{ ref: trackingRef, sha: tracking }]),
      // commits on the base branch itself are the base's and no item's
      ...(held === undefined || held.branch === baseBranch || held.head === local || held.head === tracking ? []
        : [{ ref: `HEAD of ${held.path}`, sha: held.head }]),
    ],
    checkouts: unclaimed.map((row) => row.checkout.path),
  };
}

/** name the claim that holds the asking checkout, if any, or say that it can't be told which work asks */
function readAskingClaim(entering: DerivedLocusFrame["entering"]): { kind: "known"; claimId?: string } | { kind: "unknown"; detail: string } {
  const unknown = entering.kind === "unresolved" ? entering.diagnostics.map(({ message }) => message).join(" ") : unknownCheckoutEvidence([entering.row]);
  if (unknown !== null) return { kind: "unknown", detail: `ARC can't tell which work the asking checkout holds, and so which item to leave out: ${unknown}` };
  const subject = entering.kind === "selected" ? entering.row.subject : null;
  return subject !== null && "claimId" in subject && subject.claimId !== null ? { kind: "known", claimId: subject.claimId } : { kind: "known" };
}

/** bring every branch of the code remote, since a clone set to fetch only some would succeed and leave others stale */
async function fetchCodeBranches(exec: GitExec, cwd: string): Promise<OverlapFetch> {
  const unattended: GitExec = (command, args, controls) => exec(command, args, { ...controls, interaction: PASSIVE_REMOTE_INTERACTION });
  const fetched = await boundedGitInvocation(unattended, ["fetch", "--no-tags", "--no-recurse-submodules", CODE_REMOTE,
    `+refs/heads/*:refs/remotes/${CODE_REMOTE}/*`], MATERIALIZING_FETCH_TIMEOUT_MS, { cwd });
  if (fetched.outcome === "ok") return { status: "done" };
  return { status: "failed", detail: fetched.outcome === "timeout"
    ? `${CODE_REMOTE} did not answer within ${MATERIALIZING_FETCH_TIMEOUT_MS / 1000} seconds.` : failureText(fetched.error) };
}

/** every warning but that of a branch no record names, which is no work in flight */
function warningGaps({ warnings, residue }: StoreInFlightResult): OverlapGap[] {
  const unnamed = new Set(residue.filter(({ reason }) => reason === "no-active-work").map(({ branch }) => branch));
  return warnings.filter(({ code, branch }) => {
    if (code === "branch-residue") return branch === undefined || !unnamed.has(branch);
    // the item's own branch is then a tip that could not be read, and is reported as that
    return code !== "errand-record-branch-missing";
  }).map(({ rendered }) => ({ reason: "warning", detail: rendered }));
}

/** a name that isn't valid UTF-8 reaches here altered, so Git would find no such file */
function unreadablePaths(paths: readonly string[]): OverlapGap[] {
  return paths.filter((path) => path.includes("\uFFFD")).map((path) => ({ reason: "path-unreadable",
    detail: `The exact name of ${path} can't be read, likely because it isn't valid UTF-8, so it was compared with nothing.` }));
}

function describeUnread(workItem: string, place: UnreadPlace): string {
  switch (place.reason) {
    case "tip-unreadable": return `The commits of ${workItem} at ${place.ref} can't be read here: ${failureText(place.error)}`;
    case "checkout-unreadable": return `The checkout of ${workItem} at ${place.checkout} can't be read: ${failureText(place.error)}`;
    case "hidden-edits-unreadable": return `ARC can't tell whether ${place.checkout}, which holds ${workItem}, has edits that Git hides: ${failureText(place.error)}`;
    case "checkout-changed": return `The checkout of ${workItem} at ${place.checkout} changed while it was being read.`;
    case "merge-in-progress": return `A merge is unfinished in ${place.checkout}, so the changes of ${workItem} there can't be told from the incoming ones.`;
  }
}

function describeItem(entry: StoreInFlightEntry): OverlapWorkItem {
  return { kind: entry.kind, workItem: entryName(entry), ...(entry.kind === "work-unit" ? { uid: entry.uid } : {}),
    ...(entry.owner === undefined ? {} : { owner: entry.owner }), ...(entry.branch === undefined ? {} : { branch: entry.branch }),
    ...(entry.worktreePath === undefined ? {} : { worktreePath: entry.worktreePath }) };
}

function withMissing(answer: Exclude<InFlightOverlapAnswer, { state: "unavailable" }>, gap: OverlapGap): InFlightOverlapAnswer {
  return answer.state === "overlap" ? { ...answer, missing: [...answer.missing, gap] }
    : { state: "incomplete", missing: [...(answer.state === "incomplete" ? answer.missing : []), gap] };
}

function storeUnreadable(detail: string): InFlightOverlapAnswer {
  return { state: "unavailable", reason: "store-unreadable", detail };
}

function failureText(error: unknown): string {
  return gitFailureText(error).trim() || (error instanceof Error ? error.message : String(error));
}

async function stateOverlap(store: Store, entries: readonly StoreInFlightEntry[], path: string, target: OverlapStateTarget,
  notes: string[]): Promise<ForeignArtifactOverlap | null> {
  if (target.workItem === undefined) return null;
  let reference = target.reference;
  if (reference === undefined) {
    const lookup = await store.lookup({ kind: "slug", slug: SlugSchema.parse(target.workItem) });
    if (lookup.status === "refused") {
      if (lookup.refusal.code !== "not-found") notes.push(`${lookup.refusal.condition} ${lookup.refusal.remedy.text}`);
      return null;
    }
    reference = lookup.result.reference;
  }
  const targetOwner = reference.owner;
  const targetUid = targetOwner.type === "work-item" ? targetOwner.uid : undefined;
  const entry = entries.find((item) => targetUid === undefined
    ? entryName(item) === targetOwner.name
    : item.kind === "work-unit" && item.uid === targetUid);
  if (entry === undefined) return null;
  return { workItem: entryName(entry), ...(entry.owner === undefined ? {} : { owner: entry.owner }),
    ...(entry.branch === undefined ? {} : { branch: entry.branch }),
    ...(entry.worktreePath === undefined ? {} : { worktreePath: entry.worktreePath }), remoteOnly: entry.remoteOnly, matchedPaths: [path] };
}
function entryName(entry: StoreInFlightEntry): string { return entry.kind === "work-unit" ? entry.name : entry.slug; }
function mergeOverlaps(overlaps: readonly ForeignArtifactOverlap[]): ForeignArtifactOverlap[] {
  const byWork = new Map<string, ForeignArtifactOverlap>();
  for (const overlap of overlaps) {
    const key = JSON.stringify([overlap.workItem, overlap.branch, overlap.worktreePath, overlap.owner]);
    const previous = byWork.get(key);
    byWork.set(key, { ...overlap, matchedPaths: [...new Set([...(previous?.matchedPaths ?? []), ...overlap.matchedPaths])] });
  }
  return [...byWork.values()];
}
