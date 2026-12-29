/** End-rule ref-set cleanup over version-bound operational retirement evidence. */
import { ownerHolderRequest, type HoldingCheckoutResult } from "../locus-ports.js";
import { resolve } from "node:path";
import { isHeldLocally, isLandedInBase, isContainedIn, readAdvertisedTip } from "../../git/branch-containment.js";
import { deleteRemoteBranch } from "../mutators/reconcile-branch.js";
import { localLifecycleTip, resolveLifecycleBaseWithSource } from "../../git/lifecycle-ref-refresh.js";
import { decodeWorktreeMarkerOwnership, readWorktreeMarker, removeWorktreeMarker, resolveWorktreeMarkerPath, type WorktreeMarker } from "../../git/worktree-marker.js";
import { classifyUnboundMarker } from "../../locus/unbound-marker.js";
import { sameOwner, type OwnerIdentity } from "../../store/identity.js";
import type { Store } from "../../store/contract.js";
import { scanRegisteredWorktrees, type RegisteredWorktree } from "../../git/worktree-roster.js";
import { clearMissingWorktreeRegistrations, removeWorktreeCheckout, releaseWorktreeCheckout, describeRemovalRefusal } from "../../git/worktree-removal.js";
import { reapZeroDeltaBranch } from "../../errand/abandon-runtime.js";
import { selectWorkBranchLink, workBranchName } from "../../store/lifecycle-branch.js";
import { readStoreRetirementEvidence, resolveTeardownSubject, teardownSubjectOperand, type StoreRetirementEvidence } from "../store-retirement-evidence.js";
import { StoreRefusalError, type Remedy } from "../../store/refusal.js";
import { nativeHuskOwnerMatches, selectStoreRetirementHusk, type SelectedStoreRetirementHusk } from "../store-retirement-husk.js";
import { returnRetiringCheckout } from "../return-retiring-checkout.js";
import { missingRegistrationActions } from "../../session-init/missing-worktree-folders.js";
import { withWorktreeOperationLock } from "../worktree-operation-lock.js";
import { nodeReconcileWorkUnitWorktreeFs, isSelfTeardown } from "../mutators/reconcile-work-unit-worktree.js";
import type { TeardownContext, TeardownParams, TeardownResult } from "./teardown.js";
import { createStoreSelfTeardownHusk, releaseStoreTerminalHusk } from "../store-self-teardown-husk.js";
import { unlockTerminalHusk } from "../terminal-husk-unlock.js";
import { quoteShellArgument } from "../../release/commit-message-retry.js";
import { runTerminalReviewCleanup } from "../../store/terminal-review-cleanup.js";

type RetirementLink = StoreRetirementEvidence["branches"][number];
type RetiringGeneration = { localHead: string | null; trackingHead: string | null; container: { ref: string; oid: string } | null };
type Bound = TeardownContext & { store: Store; evidence: StoreRetirementEvidence; baseOid: string; baseRefreshed: boolean; baseBranch: string; worktrees: RegisteredWorktree[]; primaryPath: string; notices: string[]; selectedHusk?: string;
  retiringBranch: string | null; releasedCheckout?: string;
  husk?: NonNullable<Extract<TeardownResult, { status: "torn-down" }>["husk"]> };
/** Teardown reads the selected end's rule; force flags never grant discard authority. */
export async function runStoreTeardown(ctx: TeardownContext, params: TeardownParams): Promise<TeardownResult> {
  if (ctx.store === undefined) return { status: "rejected", reason: "Teardown requires its operational store." };
  let cleanupStarted = false;
  let bound: Bound | undefined;
  try {
    const subject = await resolveTeardownSubject(ctx.store, params.subject);
    const evidence = await readStoreRetirementEvidence(ctx.store, subject);
    const roster = await (ctx.scanWorktrees ?? scanRegisteredWorktrees)(ctx.exec);
    if (!roster.ok) throw new Error(roster.message);
    const primaryPath = roster.worktrees.find((item) => item.primary)?.path;
    if (primaryPath === undefined) throw new Error("The primary checkout could not be resolved for retirement.");
    const exec: TeardownContext["exec"] = (command, args, options) => ctx.exec(command, args, { cwd: primaryPath, ...options });
    const notices: string[] = [];
    const { links, retiring } = selectRetiringLinks(evidence, await ctx.projectId?.(), notices);
    await preflightRetiringHolder(ctx, params, roster.worktrees, links, retiring);
    const base = await resolveLifecycleBaseWithSource(ctx.exec, ctx.cwd, params.base);
    if (base === null) throw new Error(`No base ref resolves; run git branch ${params.base} <commit> or fetch the configured base, then retry teardown.`);
    const baseOid = base.oid;
    bound = { ...ctx, store: ctx.store, exec, cwd: primaryPath, evidence, baseOid, baseRefreshed: base.refreshed, baseBranch: params.base, worktrees: roster.worktrees, primaryPath,
      notices, selectedHusk: params.huskPath, retiringBranch: retiring };
    const generation = await readRetiringGeneration(bound, retiring);
    const selected = params.huskPath === undefined ? undefined : await selectStoreRetirementHusk({ ctx: bound, evidence, baseOid, path: params.huskPath }, bound.worktrees);
    cleanupStarted = true;
    if (selected !== undefined) await releaseSelectedHusk(bound, selected);
    let worktreeRemoved = selected === undefined ? await retireHolder(bound, ctx.cwd) : null;
    const { branchDeleted, remoteBranchDeleted } = await reapRetirementLinks(bound, links, retiring, generation);
    if (selected !== undefined) worktreeRemoved = await retireHolder(bound, ctx.cwd, selected);
    const branch = await reportRetirementReplay(bound, generation);
    const reviewNotice = await runTerminalReviewCleanup(ctx.cleanReview, { store: bound.store, exec, cwd: primaryPath,
      owner: evidence.record.reference.owner, projectId: ctx.projectId, lineageEnded: evidence.evidence.kind === "lineage" });
    if (reviewNotice !== undefined) notices.push(reviewNotice);
    return { status: "torn-down", mode: evidence.rule === "discard" ? "abandoned" : "shipped", branch,
      branchDeleted, remoteBranchDeleted, worktreeRemoved, husk: bound.husk ?? null, pruned: true, notices, suggestion: params.suggestion ?? null };
  } catch (error) { return teardownRejection(error, cleanupStarted,
    bound?.husk === undefined ? params : { ...params, huskPath: bound.husk.worktreePath }); }
}
function teardownRejection(error: unknown, cleanupStarted: boolean, params: TeardownParams): Extract<TeardownResult, { status: "rejected" }> {
  return { status: "rejected", reason: error instanceof Error ? error.message : String(error),
    ...(error instanceof StoreRefusalError ? { refusal: error.refusal } : {}),
    ...(cleanupStarted ? { remedy: teardownRetryRemedy(params) } : {}) };
}
/** Describe what was already absent or remains after cleanup without selecting additional worktrees. */
async function reportRetirementReplay(ctx: Bound, generation: RetiringGeneration): Promise<string | null> {
  const branch = generation.localHead === null ? null : ctx.retiringBranch;
  if (branch === null && ctx.retiringBranch !== null) ctx.notices.push(`Local branch ${ctx.retiringBranch} was already absent.`);
  if (ctx.selectedHusk !== undefined) return branch;

  const readMarker = ctx.readMarker ?? readWorktreeMarker;
  for (const { path, primary, detached, folderPresent } of ctx.worktrees) {
    if (primary || !detached || !folderPresent) continue;
    // An unreadable marker cannot establish a notice or change the result of completed cleanup.
    const marker = await readMarker(path).catch(() => null);
    if (marker?.kind !== "present" || !nativeHuskOwnerMatches(marker.marker, ctx.evidence)) continue;
    const uid = teardownSubjectOperand({ kind: "owner", owner: ctx.evidence.record.reference.owner });
    ctx.notices.push(`Stamped husk remains at ${path}. From the primary checkout, run: arc teardown ${uid} --husk ${quoteShellArgument(path)}`);
  }
  return branch;
}
async function locked<T>(ctx: Bound, operation: () => Promise<T>): Promise<T> {
  const action = async () => { await ctx.evidence.revalidate(); return operation(); };
  return ctx.withWorkItemLock === undefined ? withWorktreeOperationLock({ exec: ctx.exec, cwd: ctx.cwd, operation: action }) : ctx.withWorkItemLock(action);
}
async function preflightRetiringHolder(ctx: TeardownContext, params: TeardownParams, worktrees: RegisteredWorktree[],
  links: readonly RetirementLink[], retiring: string | null): Promise<void> {
  if (params.huskPath !== undefined || !links.some((link) => link.linkedAs === "created" && workBranchName(link.ref) === retiring)) return;
  for (const holder of worktrees.filter((item) => item.branch === retiring)) {
    await refuseUnmarkedHolder(ctx, holder);
  }
}
/** A live linked holder needs an ARC ownership marker unless this teardown released it. */
async function refuseUnmarkedHolder(ctx: Pick<TeardownContext, "readMarker">, holder: RegisteredWorktree, releasedCheckout?: string): Promise<void> {
  if (holder.primary || !holder.folderPresent || (releasedCheckout !== undefined && resolve(holder.path) === resolve(releasedCheckout))) return;
  const marker = await (ctx.readMarker ?? readWorktreeMarker)(holder.path);
  if (marker.kind === "absent") throw new Error(`The teardown target has no ARC ownership marker: ${holder.path} holds `
    + `${holder.branch}, and ARC did not create it. Run git switch --detach from that checkout or remove it yourself, then retry teardown.`);
}
async function holdingCheckout(ctx: Bound): Promise<string | null> {
  const request = ownerHolderRequest(ctx.evidence.record);
  if (ctx.locusPorts !== undefined) {
    const result = await ctx.locusPorts.findHoldingCheckout(request);
    if (result.kind === "unbound") throw new Error(result.reason);
    return result.kind === "held" ? result.path : null;
  }
  const holders: Exclude<HoldingCheckoutResult, { kind: "none" }>[] = [];
  for (const item of ctx.worktrees) {
    const found = await retirementHolder(ctx, item.path, request);
    if (found.kind !== "none") holders.push(found);
  }
  if (holders.length > 1) throw new Error(`More than one checkout holds ${ctx.evidence.name}: ${holders.map(holder => holder.path).join(", ")}. ${holders.flatMap(holder => holder.kind === "unbound" ? [holder.reason] : []).join(" ")}`);
  const holder = holders[0];
  if (holder?.kind === "unbound") throw new Error(holder.reason);
  return holder?.path ?? null;
}
async function retirementHolder(ctx: Bound, path: string, request: ReturnType<typeof ownerHolderRequest>): Promise<HoldingCheckoutResult> {
  const marker = await (ctx.readMarker ?? readWorktreeMarker)(path);
  if (marker.kind === "malformed") throw new Error(`${marker.path}: ${marker.message}`);
  if (marker.kind !== "present" || marker.marker.husk !== undefined) return { kind: "none" };
  const ownership = decodeWorktreeMarkerOwnership(marker.marker);
  if (ownership.kind !== "current") throw new Error(`${resolveWorktreeMarkerPath(path)}: marker ownership is ${ownership.reason}. Inspect and repair its marker, then retry.`);
  if (ownership.subject.kind !== "work-unit") return { kind: "none" };
  if (ownership.subject.uid === request.uid) return { kind: "held", path };
  if (ownership.subject.uid !== undefined || ![request.names.current, ...request.names.former].includes(ownership.subject.name)) return { kind: "none" };
  const classified = await classifyUnboundMarker({ store: ctx.store, cwd: path, marker: marker.marker });
  if (classified.kind === "unreadable") throw new Error(classified.reason);
  return { kind: "unbound", path, exits: classified.exits, reason: classified.reason };
}

async function retainSelfHusk(ctx: Bound, path: string, invokingPath: string, marker: WorktreeMarker,
  selected?: SelectedStoreRetirementHusk): Promise<boolean> {
  const windowsFallback = ctx.selfTeardownMode === "remove" && (ctx.platform ?? process.platform) === "win32";
  if (!marker.spawnedByArc || resolve(path) === resolve(ctx.primaryPath)
    || !(ctx.selfTeardownMode === "husk" || windowsFallback) || !await isSelfTeardown(path, invokingPath)) return false;
  if (selected === undefined) {
    const retained = await createStoreSelfTeardownHusk({ ctx, path, primaryPath: ctx.primaryPath, evidence: ctx.evidence, baseOid: ctx.baseOid });
    ctx.husk = retained.husk;
    await releaseStoreTerminalHusk({ ctx, path, primaryPath: ctx.primaryPath, evidence: ctx.evidence, stamp: retained.stamp });
    const notice = await unlockTerminalHusk(ctx, path, retained.stamp);
    if (notice !== null) ctx.notices.push(notice);
  } else {
    await selected.revalidate();
    const stamp = marker.husk;
    if (stamp === undefined) throw new Error("The selected terminal stamp changed; inspect it and retry teardown.");
    ctx.husk = { worktreePath: path, subject: stamp.subject, branch: stamp.branch, stamped: true, outcome: "already-husked" };
    const notice = await unlockTerminalHusk(ctx, path, stamp);
    if (notice !== null) ctx.notices.push(notice);
  }
  if (windowsFallback) ctx.notices.push("Windows cannot remove the invoking shell's occupied directory; left a stamped husk instead.");
  return true;
}

async function releaseSelectedHusk(ctx: Bound, selected: SelectedStoreRetirementHusk): Promise<void> {
  await selected.revalidate();
  const marker = await (ctx.readMarker ?? readWorktreeMarker)(selected.path);
  if (marker.kind !== "present" || marker.marker.husk === undefined) throw new Error("The selected terminal stamp changed before projection release.");
  await releaseStoreTerminalHusk({ ctx, path: selected.path, primaryPath: ctx.primaryPath,
    evidence: ctx.evidence, stamp: marker.marker.husk, revalidateSelection: selected.revalidate });
}

/** a commit made while the checkout was on no branch goes with it, so base or a local branch has to hold it first */
async function requireHeldCommit(ctx: Bound, path: string): Promise<void> {
  // a checkout on a branch always passes, because that branch holds its commit
  const head = await localLifecycleTip(ctx.exec, path, "HEAD");
  if (head === null || await isHeldLocally(ctx.exec, head, ctx.baseOid)
    || await isLandedInBase(ctx.exec, head, ctx.baseOid, recordedLanding(ctx))) return;
  throw new Error(`The checkout at ${path} is on no branch, and ARC could not confirm that base or a local branch holds its commit ${head}. `
    + "Run git switch -c <name> in that checkout to keep it, then retry teardown.");
}

async function retireHolder(ctx: Bound, invokingPath: string, selected?: SelectedStoreRetirementHusk): Promise<string | null> {
  const path = selected?.path ?? await holdingCheckout(ctx);
  if (path === null) return null;
  const marker = await (ctx.readMarker ?? readWorktreeMarker)(path);
  if (marker.kind !== "present") throw new Error("The selected checkout claim changed before retirement.");
  const fs = ctx.worktreeFs ?? nodeReconcileWorkUnitWorktreeFs;
  if (await retainSelfHusk(ctx, path, invokingPath, marker.marker, selected)) return null;
  const revalidate = async () => { await ctx.evidence.revalidate(); await selected?.revalidate(); };
  const operation = async () => {
    if (!marker.marker.spawnedByArc || resolve(path) === resolve(ctx.primaryPath)) {
      const released = await releaseWorktreeCheckout({ exec: ctx.exec, checkoutPath: path, primaryWorktreePath: ctx.primaryPath, slots: ctx.projectionRemovalSlots });
      if (released.kind !== "released") throw new Error(describeRemovalRefusal(released.check));
      await removeWorktreeMarker(path, fs.removeFile?.bind(fs));
      ctx.releasedCheckout = path;
      ctx.notices.push(`Released checkout ${path}; its files were retained.`);
      return null;
    }
    // a selected husk's own evidence already covers its commit
    if (selected === undefined) await requireHeldCommit(ctx, path);
    const self = await isSelfTeardown(path, invokingPath);
    if (self) ctx.chdir(ctx.primaryPath);
    const removed = await removeWorktreeCheckout({ exec: ctx.exec, checkoutPath: path, primaryWorktreePath: ctx.primaryPath, slots: ctx.projectionRemovalSlots, folderExists: (target) => fs.directoryExists(target),
      // saving the checkout's files takes time, and a commit could be made in it meanwhile
      beforeRetire: () => selected === undefined ? requireHeldCommit(ctx, path) : selected.revalidate() });
    if (removed.kind === "refused") throw new Error(describeRemovalRefusal(removed.check));
    if (removed.kind === "failed") throw new Error(`Checkout removal failed at ${removed.step}: ${removed.detail}`);
    if (self) ctx.notices.push(`The invoking shell or agent session is now in a deleted directory; start any next command from ${ctx.primaryPath}.`);
    return path;
  };
  if (ctx.readTeardownSelection !== undefined && ctx.teardownWorktree !== undefined) {
    const chosen = await ctx.readTeardownSelection({ checkoutPath: path, subject: { kind: "work-unit", name: ctx.evidence.name, uid: ownerHolderRequest(ctx.evidence.record).uid } });
    if (chosen.kind !== "clear") throw new Error(chosen.message);
    let removed: string | null = null;
    await ctx.teardownWorktree.retire({ expectedSelection: chosen, revalidateLocal: revalidate,
      retireProjection: async () => { removed = await operation(); } });
    return removed;
  }
  return locked(ctx, async () => { await selected?.revalidate(); return operation(); });
}
async function reportAdopted(ctx: Bound, link: RetirementLink): Promise<void> {
  const branch = workBranchName(link.ref);
  if (!await mayRetireBranch(ctx, link)) return;
  const holder = ctx.worktrees.find((item) => item.branch === branch);
  ctx.notices.push(`Kept ${branch}: it was adopted from its owner.`);
  if (holder?.folderPresent === false) {
    const actions = missingRegistrationActions(holder.path, { lock: holder.locked });
    ctx.notices.push(...actions.map(({ text }) => `Owner cleanup: ${text}`));
  } else if (holder !== undefined) ctx.notices.push(`Owner cleanup: git switch ${ctx.baseBranch} (from ${holder.path}, or detach where base is occupied).`);
  ctx.notices.push(`Owner cleanup: git branch -D ${branch}`);
}
async function prepareCreatedBranch(ctx: Bound, branch: string): Promise<boolean> {
  const fs = ctx.worktreeFs ?? nodeReconcileWorkUnitWorktreeFs;
  if (ctx.selectedHusk === undefined) {
    const cleared = await clearMissingWorktreeRegistrations({ exec: ctx.exec, primaryWorktreePath: ctx.primaryPath, branch, folderExists: (path) => fs.directoryExists(path), slots: ctx.projectionRemovalSlots });
    if (cleared.kind === "refused") throw new Error(cleared.reason);
  }
  const scan = await (ctx.scanWorktrees ?? scanRegisteredWorktrees)(ctx.exec);
  if (!scan.ok) throw new Error(scan.message);
  for (const holder of scan.worktrees.filter((item) => item.branch === branch)) {
    if (ctx.selectedHusk !== undefined) { ctx.notices.push(`Kept ${branch}: another checkout holds it at ${holder.path}; its registration was retained.`); return false; }
    if (branch === ctx.retiringBranch) await refuseUnmarkedHolder(ctx, holder, ctx.releasedCheckout);
    const result = await returnRetiringCheckout({ exec: ctx.exec, checkoutPath: holder.path, branch, baseBranch: ctx.baseBranch,
      baseOid: ctx.baseOid, worktrees: scan.worktrees, folderExists: (path) => fs.directoryExists(path) });
    ctx.notices.push(result.notice);
    if (result.kind === "kept") return false;
  }
  return true;
}
const UNCONFIRMED_LANDING = "ARC could not confirm that its commits landed in base";
function recordedLanding(ctx: Bound): string | undefined { return ctx.evidence.record.links?.landingCommit?.sha; }
async function reapRetiringBranch(ctx: Bound, link: RetirementLink, generation: RetiringGeneration): Promise<{ local: boolean; remote: boolean }> {
  return locked(ctx, async () => {
    if (!await mayRetireBranch(ctx, link)) return { local: false, remote: false };
    const branch = workBranchName(link.ref);
    const local = await localLifecycleTip(ctx.exec, ctx.cwd, `refs/heads/${branch}`), tracking = await localLifecycleTip(ctx.exec, ctx.cwd, `refs/remotes/origin/${branch}`);
    if (local !== generation.localHead || tracking !== generation.trackingHead) throw new Error("The retiring branch ref generation changed; retry teardown.");
    const landed = tracking === null || await isLandedInBase(ctx.exec, tracking, ctx.baseOid, recordedLanding(ctx));
    if (ctx.evidence.rule === "landed" && local !== null) {
      if (!await isLandedInBase(ctx.exec, `refs/heads/${branch}`, ctx.baseOid, recordedLanding(ctx))) {
        ctx.notices.push(`Kept ${branch}: ${UNCONFIRMED_LANDING}; delete it by hand if its work is already there.`);
        return { local: false, remote: false };
      }
    }
    if (!await prepareCreatedBranch(ctx, branch)) return { local: false, remote: false };
    const remote = await reapRetiringRemote(ctx, branch, landed, generation.localHead);
    await ctx.evidence.revalidate();
    if (local !== null) await ctx.exec("git", ["update-ref", "-d", `refs/heads/${branch}`, local], { cwd: ctx.cwd });
    // A successful remote deletion may already prune its tracking ref; any surviving generation still uses the observed OID.
    if (tracking !== null && !remote.keepTracking && await localLifecycleTip(ctx.exec, ctx.cwd, `refs/remotes/origin/${branch}`) !== null) {
      await ctx.exec("git", ["update-ref", "-d", `refs/remotes/origin/${branch}`, tracking], { cwd: ctx.cwd });
    }
    return { local: local !== null, remote: remote.deleted };
  });
}
async function reapAdditionalBranch(ctx: Bound, link: RetirementLink, retiringContainer: RetiringGeneration["container"]): Promise<boolean> {
  if (!await mayRetireBranch(ctx, link)) return false;
  const branch = workBranchName(link.ref);
  if (ctx.execInput === undefined) throw new Error("Ref-set cleanup requires stdin-capable Git I/O; bind it and retry teardown.");
  const localHead = await localLifecycleTip(ctx.exec, ctx.cwd, `refs/heads/${branch}`), remoteTrackingHead = await localLifecycleTip(ctx.exec, ctx.cwd, `refs/remotes/origin/${branch}`);
  if (localHead === null && remoteTrackingHead === null) return false;
  const containers: { ref: string; oid: string }[] = [];
  for (const ref of [`refs/heads/${ctx.baseBranch}`, `refs/remotes/origin/${ctx.baseBranch}`]) { const oid = await localLifecycleTip(ctx.exec, ctx.cwd, ref); if (oid !== null) containers.push({ ref, oid }); }
  const result = await reapZeroDeltaBranch(ctx.exec, ctx.execInput, ctx.baseBranch, { branch, localHead, remoteTrackingHead, containers, retiringContainer,
    prepareCheckout: () => prepareCreatedBranch(ctx, branch),
    withWorkItemLock: (operation) => locked(ctx, operation) }, localHead ?? remoteTrackingHead, ctx.primaryPath);
  if (result.kind === "preserved") ctx.notices.push(`Kept ${branch}: ${result.reason}`);
  return result.kind === "preserved" && result.independentWork !== true;
}
async function hasOrigin(ctx: Bound): Promise<boolean> {
  const remotes = await ctx.exec("git", ["remote"], { cwd: ctx.cwd });
  return remotes.stdout.split(/\s+/u).includes("origin");
}
async function originUrls(ctx: Bound, flags: string[]): Promise<string[]> {
  // spaces around a URL name another repository, so only the final line ending is dropped
  const listed = await ctx.exec("git", ["remote", "get-url", ...flags, "origin"], { cwd: ctx.cwd, preserveOutput: true });
  return listed.stdout.replace(/\r?\n$/u, "").split(/\r?\n/u).filter((url) => url !== "");
}
async function pushesWhereItFetches(ctx: Bound): Promise<boolean> {
  const [fetchUrl] = await originUrls(ctx, []), pushUrls = await originUrls(ctx, ["--push", "--all"]);
  return pushUrls.length === 1 && pushUrls[0] === fetchUrl;
}
/** why origin's advertised state does not bind the landing proof to where a deletion goes, or null when it does */
async function unboundLanding(ctx: Bound): Promise<string | null> {
  // a pushurl or pushInsteadOf sends the deletion to another repository, whose branch can hold the same tip the lease expects
  if (!await pushesWhereItFetches(ctx)) return "origin does not push to exactly the one URL it fetches from, so its landing where the deletion would go is unproven; delete it there by hand once it has landed";
  // a fetch can exit cleanly without moving its tracking ref, and a linked checkout can fetch from another origin than this one
  if (await readAdvertisedTip(ctx.exec, "origin", ctx.baseBranch) !== ctx.baseOid) return `origin advertises a different ${ctx.baseBranch} from the base its landing was proved against; retry teardown`;
  return null;
}

function selectRetiringLinks(evidence: StoreRetirementEvidence, repository: string | undefined, notices: string[]) {
  const links = evidence.branches.filter((link) => repository === undefined || link.repository === repository);
  if (repository === undefined && new Set(links.map((link) => link.repository)).size > 1) throw new Error("Teardown requires repository identity for a retirement spanning repositories.");
  for (const link of evidence.branches.filter((item) => !links.includes(item))) notices.push(`Kept ${link.ref}: reap its link in repository ${link.repository}.`);
  const selected = selectWorkBranchLink({ links: { branches: links } }, { repository });
  if (selected.kind === "ambiguous") throw new Error(selected.reason);
  return { links, retiring: selected.kind === "none" ? null : workBranchName(selected.link.ref) };
}

async function readRetiringGeneration(ctx: Bound, retiring: string | null): Promise<RetiringGeneration> {
  if (retiring === null) return { localHead: null, trackingHead: null, container: null };
  const localHead = await localLifecycleTip(ctx.exec, ctx.primaryPath, `refs/heads/${retiring}`);
  const trackingHead = await localLifecycleTip(ctx.exec, ctx.primaryPath, `refs/remotes/origin/${retiring}`);
  // a landed end keeps what only origin's copy holds, because that copy can be gone after the next prune
  const container = localHead !== null ? { ref: `refs/heads/${retiring}`, oid: localHead }
    : trackingHead !== null && ctx.evidence.rule === "discard" ? { ref: `refs/remotes/origin/${retiring}`, oid: trackingHead } : null;
  return { localHead, trackingHead, container };
}

async function reapRetiringRemote(ctx: Bound, branch: string, landed: boolean, localHead: string | null): Promise<{ deleted: boolean; keepTracking: boolean }> {
  if (ctx.evidence.rule === "landed" && !landed) {
    ctx.notices.push(`Kept origin/${branch}: ${UNCONFIRMED_LANDING}.`);
    return { deleted: false, keepTracking: true };
  }
  if (!await hasOrigin(ctx)) return { deleted: false, keepTracking: false };
  // a base this run did not fetch can hold a merge origin's base lacks, which would close a change request that never landed
  if (ctx.evidence.rule === "landed" && !ctx.baseRefreshed) {
    ctx.notices.push(`Kept origin/${branch}: the ${ctx.baseBranch} base could not be refreshed from origin, so its landing there is unproven; retry teardown once origin answers.`);
    return { deleted: false, keepTracking: true };
  }
  const advertised = await readAdvertisedTip(ctx.exec, "origin", branch);
  if (advertised === null) return { deleted: false, keepTracking: false };
  const unbound = ctx.evidence.rule === "landed" ? await unboundLanding(ctx) : null;
  if (unbound !== null) {
    ctx.notices.push(`Kept origin/${branch}: ${unbound}.`);
    return { deleted: false, keepTracking: true };
  }
  const safe = ctx.evidence.rule === "discard" ? localHead !== null && await isContainedIn(ctx.exec, advertised, localHead)
    : await isLandedInBase(ctx.exec, advertised, ctx.baseOid, recordedLanding(ctx));
  if (!safe) {
    ctx.notices.push(`Kept origin/${branch}: ${ctx.evidence.rule === "discard"
      ? "its advertised tip is not contained in the retiring local branch" : UNCONFIRMED_LANDING}.`);
    return { deleted: false, keepTracking: true };
  }
  const result = await deleteRemoteBranch(ctx.exec, "origin", branch, advertised);
  if (result === "stale") throw new Error(`Remote ${branch} moved; retry teardown.`);
  return { deleted: result === "deleted", keepTracking: false };
}

function teardownRetryRemedy(params: TeardownParams): Remedy {
  return { text: "Complete the named repair or restore the physical boundary, then retry teardown.",
    argv: ["arc", "teardown", teardownSubjectOperand(params.subject), ...(params.huskPath === undefined ? [] : ["--husk", params.huskPath])] };
}

async function reapRetirementLinks(ctx: Bound, links: StoreRetirementEvidence["branches"], retiring: string | null, generation: RetiringGeneration) {
  let branchDeleted = false, remoteBranchDeleted = false;
  const createdRetiring = links.find((link) => link.linkedAs === "created" && workBranchName(link.ref) === retiring);
  const retiringReady = createdRetiring !== undefined && await mayRetireBranch(ctx, createdRetiring)
    && await locked(ctx, () => prepareCreatedBranch(ctx, workBranchName(createdRetiring.ref)));
  let additionalBlocked = false;
  for (const link of links) {
      const branch = workBranchName(link.ref);
      if (link.linkedAs === "adopted") { await reportAdopted(ctx, link); continue; }
      if (branch === retiring) continue;
      const blocked = await reapAdditionalBranch(ctx, link, generation.container);
      additionalBlocked = blocked || additionalBlocked;
    }
  if (additionalBlocked) throw new Error(`Additional branch cleanup remains blocked. The retiring refs were retained; repair the named checkout or ref observation and retry teardown. ${ctx.notices.join(" ")}`);
  if (createdRetiring !== undefined && retiringReady) {
    const reaped = await reapRetiringBranch(ctx, createdRetiring, generation);
    branchDeleted = reaped.local; remoteBranchDeleted = reaped.remote;
  }
  return { branchDeleted, remoteBranchDeleted };
}

async function mayRetireBranch(ctx: Bound, link: RetirementLink): Promise<boolean> {
  const lookup = await ctx.store.lookup({ kind: "ref", repository: link.repository, ref: link.ref });
  let reason: string;
  if (lookup.status === "refused") {
    if (lookup.refusal.code === "not-found") return true;
    const holders = lookup.refusal.code === "ambiguous-match"
      ? ` Holders: ${lookup.refusal.candidates.map(item => ownerLabel(item.owner)).join(", ")}.` : "";
    reason = `${lookup.refusal.condition}${holders} ${lookup.refusal.remedy.text}`;
  } else {
    if (sameOwner(lookup.result.reference.owner, ctx.evidence.record.reference.owner)) return true;
    const record = await ctx.store.read({ reference: lookup.result.reference });
    if (record.status === "ok" && record.result.placement?.kind === "completed") return true;
    reason = record.status === "refused" ? `Owner ${ownerLabel(lookup.result.reference.owner)} could not be checked: ${record.refusal.condition} ${record.refusal.remedy.text}`
      : `live holder ${ownerLabel(record.result.reference.owner)} still links it.`;
  }
  const branch = workBranchName(link.ref);
  ctx.notices.push(`Kept checkouts and registrations for ${branch}: ${reason}`,
    `Kept local branch ${branch}: ${reason}`, `Kept origin/${branch}: ${reason}`);
  return false;
}
function ownerLabel(owner: OwnerIdentity): string {
  return owner.type === "person" ? owner.name : owner.uid ?? owner.name;
}
