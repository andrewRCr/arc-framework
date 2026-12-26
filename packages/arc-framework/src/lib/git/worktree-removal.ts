/** Read-only removal authorization and projection-aware checkout retirement. */
import { relative, resolve } from "node:path";
import { quoteShellArgument } from "../release/commit-message-retry.js";
import type { Remedy } from "../store/refusal.js";
import { findCheckoutsInside, folderExists, isUnreadableName, readChangedPaths, readHiddenEdits, removeCheckoutCommand, type HiddenEdits } from "./checkout-work.js";
import type { GitExec } from "./exec.js";
import { readWorktreeMarker, type WorktreeMarkerReadResult } from "./worktree-marker.js";
import { parseGitWorktreePorcelainZ, type GitWorktreePorcelainRecord } from "./worktree-porcelain.js";

/**
 * The exact lock reason the projection owns, as distinct from a lock anyone else sets. Git prints it in its refusal of a
 * plain removal, so it names the exits that remove such a checkout.
 */
export const PROJECTION_LOCK_REASON = "arc: remove with 'arc teardown' (work unit) or 'arc errand close|abandon|leave' (Errand)";
/** Projection hooks; dormant until the projection binds them. */
export interface ProjectionRemovalSlots {
  check: (checkout: string, disposition?: "remove" | "release") => Promise<{ kind: "passes" } | { kind: "would-refuse"; remedy: Remedy } | { kind: "unobservable"; detail: string }>;
  /** Repeat safely for the same checkout, including a terminal retry after release. */
  persist: (checkout: string) => Promise<{ kind: "persisted" } | { kind: "refused"; remedy: Remedy }>;
  /** Accept a stamped detached checkout; repeat safely after success or an ambiguous failure. */
  release: (checkout: string, isPrimary: boolean) => Promise<{ kind: "released" } | { kind: "refused"; remedy: Remedy }>;
  /** whether the checkout still holds a projection's index, its files or not; absent where none is ever laid */
  holds?: (checkout: string) => Promise<boolean>;
}
/** Default hooks preserve behavior before projection installation. */
export const passingProjectionRemovalSlots: ProjectionRemovalSlots = {
  check: () => Promise.resolve({ kind: "passes" }),
  persist: () => Promise.resolve({ kind: "persisted" }),
  release: () => Promise.resolve({ kind: "released" }),
};
/** changed and untracked files a checkout holds, with the edits among them that git status leaves out */
interface CheckoutWork { paths: readonly string[]; hidden?: readonly HiddenEdits[] }
/** Removal eligibility, preserving uncertainty and operator lock ownership. */
export type RemovalCheck =
  | { kind: "removable" } | { kind: "missing" }
  | { kind: "refused"; reason: "dirty" } & CheckoutWork
  /** paths lists the checkouts inside, innermost first; work names those that hold any of their own, unreadable those ARC can't tell about */
  | { kind: "refused"; reason: "nested-checkout"; paths: readonly string[]; work?: readonly { path: string; work: CheckoutWork }[];
      unreadable?: readonly { path: string; detail: string }[] }
  | { kind: "refused"; reason: "unobservable"; detail: string }
  | { kind: "refused"; reason: "locked"; path: string; lockReason: string | null; folderPresent: boolean }
  | { kind: "refused"; reason: "persist-would-refuse"; remedy: Remedy };
/** Git and folder boundaries for a removal decision. */
export interface WorktreeRemovalOptions {
  exec: GitExec;
  checkoutPath: string;
  disposition: "remove" | "release";
  check?: ProjectionRemovalSlots["check"];
  folderExists?: (path: string) => Promise<boolean>;
}
/** Check without mutation or locking. */
export async function checkWorktreeRemoval(options: WorktreeRemovalOptions): Promise<RemovalCheck> {
  try {
    if (options.disposition === "remove") {
      const present = await (options.folderExists ?? folderExists)(options.checkoutPath);
      const registrations = await readRegistrations(options.exec), registration = selectRegistration(registrations, options.checkoutPath);
      // before the lock, which its owner can clear without knowing what is inside
      const nested = present ? await findCheckoutsInside(registrations, registration?.path ?? options.checkoutPath, options.folderExists) : [];
      if (nested.length !== 0) return await refuseNestedCheckouts(options.exec, nested);
      if (registration?.locked !== undefined && registration.locked !== PROJECTION_LOCK_REASON) {
        return { kind: "refused", reason: "locked", path: options.checkoutPath, lockReason: registration.locked, folderPresent: present };
      }
      if (!present) return { kind: "missing" };
      const work = await readWork(options.exec, options.checkoutPath);
      if (work !== null) return { kind: "refused", reason: "dirty", ...work };
    }
    const projection = await (options.check ?? passingProjectionRemovalSlots.check)(options.checkoutPath, options.disposition);
    if (projection.kind === "would-refuse") return { kind: "refused", reason: "persist-would-refuse", remedy: projection.remedy };
    if (projection.kind === "unobservable") return { kind: "refused", reason: "unobservable", detail: projection.detail };
    return { kind: "removable" };
  } catch (error) { return { kind: "refused", reason: "unobservable", detail: message(error) }; }
}
async function readWork(exec: GitExec, checkoutPath: string): Promise<CheckoutWork | null> {
  const [changed, hidden] = await Promise.all([readChangedPaths(exec, checkoutPath), readHiddenEdits(exec, checkoutPath)]);
  const paths = [...new Set([...changed, ...hidden.flatMap((edits) => edits.paths)])];
  return paths.length === 0 ? null : { paths, ...(hidden.length === 0 ? {} : { hidden }) };
}
/** look into each checkout inside too, so the refusal never suggests a command that would delete work */
async function refuseNestedCheckouts(exec: GitExec, paths: readonly string[]): Promise<Extract<RemovalCheck, { reason: "nested-checkout" }>> {
  const read = await Promise.all(paths.map(async (path) => {
    if (isUnreadableName(path)) return { path, detail: UNREADABLE_CHECKOUT };
    // a failed look is still an answer: the checkout inside is there, whatever it holds
    try { return { path, work: await readWork(exec, path) }; }
    catch (error) { return { path, detail: `${message(error)}; save any work there by hand before you repair or remove it` }; }
  }));
  const work = read.flatMap((inner) => inner.work === undefined || inner.work === null ? [] : [{ path: inner.path, work: inner.work }]);
  const unreadable = read.flatMap((inner) => inner.detail === undefined ? [] : [{ path: inner.path, detail: inner.detail }]);
  return { kind: "refused", reason: "nested-checkout", paths, ...(work.length === 0 ? {} : { work }), ...(unreadable.length === 0 ? {} : { unreadable }) };
}
/** no command here, since one ARC printed could name another checkout's folder */
const UNREADABLE_CHECKOUT = "its name isn't valid UTF-8, so ARC can't tell which folder it is, or whether it is still there; "
  + "save any work there and remove it by hand, or run git worktree prune if its folder is gone";
/** Complete physical removal outcome. */
export type WorktreeRemovalResult =
  | { kind: "removed" } | { kind: "pruned" }
  | { kind: "refused"; check: Extract<RemovalCheck, { kind: "refused" }> }
  | { kind: "failed"; step: "persist" | "unlock" | "remove"; detail: string; remedy?: Remedy };
/** Inputs for a caller-authorized, caller-serialized retirement. */
export interface RemoveWorktreeCheckoutOptions extends Omit<WorktreeRemovalOptions, "disposition" | "check"> {
  primaryWorktreePath: string;
  slots?: ProjectionRemovalSlots;
  /** Spawn repair must never remove a checkout whose folder has returned. */
  onlyMissing?: boolean;
  /** Re-observe caller-owned generation and lifecycle authority after persistence and before retirement. */
  beforeRetire?: () => Promise<void>;
}
/** Remove exactly one checkout or stale registration. */
export async function removeWorktreeCheckout(options: RemoveWorktreeCheckoutOptions): Promise<WorktreeRemovalResult> {
  const slots = options.slots ?? passingProjectionRemovalSlots;
  let checked: GitWorktreePorcelainRecord | undefined;
  // read before the clean check, so a commit made at any point after that check is seen
  try { checked = await readRegistration(options.exec, options.checkoutPath); }
  catch (error) { return { kind: "refused", check: { kind: "refused", reason: "unobservable", detail: message(error) } }; }
  const check = await checkWorktreeRemoval({ ...options, disposition: "remove", check: slots.check });
  if (check.kind === "refused") return { kind: "refused", check };
  if (options.onlyMissing && (check.kind !== "missing" || await (options.folderExists ?? folderExists)(options.checkoutPath))) {
    return { kind: "failed", step: "remove", detail: `Checkout folder has returned at ${options.checkoutPath}; its registration was left intact.` };
  }
  let step: "persist" | "unlock" | "remove" = "persist";
  let unlocked = false;
  try {
    if (check.kind !== "missing") {
      const persisted = await slots.persist(options.checkoutPath);
      if (persisted.kind === "refused") return { kind: "failed", step, detail: persisted.remedy.text, remedy: persisted.remedy };
    }
    step = "unlock";
    const registration = await readRegistration(options.exec, options.checkoutPath);
    await options.beforeRetire?.();
    if (registration?.locked === PROJECTION_LOCK_REASON) {
      await options.exec("git", ["worktree", "unlock", options.checkoutPath], { cwd: options.primaryWorktreePath });
      unlocked = true;
    }
    step = "remove";
    await options.beforeRetire?.();
    const changed = await describeLateChange(options, checked);
    if (changed !== null) return await relock(options, unlocked, { kind: "failed", step, detail: changed });
    // last, because a missing folder had no files to save, so one that has returned since holds files nothing saved
    if (check.kind === "missing" && await (options.folderExists ?? folderExists)(options.checkoutPath)) {
      return await relock(options, unlocked, { kind: "failed", step,
        detail: `Checkout folder has returned at ${options.checkoutPath}; its registration was left intact.${options.onlyMissing ? "" : " Retry to save its files and remove it."}` });
    }
    // Git looks once more for changes itself, and must see untracked files the person's settings hide
    await options.exec("git", ["worktree", "remove", options.checkoutPath], { cwd: options.primaryWorktreePath, untrackedFiles: "shown" });
    return { kind: check.kind === "missing" ? "pruned" : "removed" };
  } catch (error) { return relock(options, unlocked, { kind: "failed", step, detail: message(error) }); }
}
/** why one last listing keeps the checkout: a commit made since the check that no branch holds, or a checkout now inside it */
async function describeLateChange(options: RemoveWorktreeCheckoutOptions, checked: GitWorktreePorcelainRecord | undefined): Promise<string | null> {
  const registrations = await readRegistrations(options.exec), current = selectRegistration(registrations, options.checkoutPath);
  const changed = describeCheckoutChange(options.checkoutPath, checked, current);
  if (changed !== null) return changed;
  const nested = await findCheckoutsInside(registrations, current?.path ?? options.checkoutPath, options.folderExists);
  return nested.length === 0 ? null : describeRemovalRefusal(await refuseNestedCheckouts(options.exec, nested));
}
/** why a checkout must stay after its check, with the steps that finish its removal, or null where it is unchanged */
function describeCheckoutChange(path: string, checked: GitWorktreePorcelainRecord | undefined, current: GitWorktreePorcelainRecord | undefined): string | null {
  if (checked === undefined || current === undefined) {
    return `Git no longer lists a checkout at ${path}, so ARC could not confirm its commit and kept it. Run git worktree list to find it, then retry.`;
  }
  if (current.head === checked.head) return null;
  const restore = checked.branch === null ? `git switch --detach ${checked.head}` : `git switch ${quoteShellArgument(checked.branch)}`;
  const steps = current.branch === null ? `Run git branch <name> ${current.head} to keep that commit, run ${restore} in that checkout, then retry.`
    : `Branch ${current.branch} holds that commit. ${current.branch === checked.branch ? "Retry." : `Run ${restore} in that checkout, then retry.`}`;
  return `The checkout at ${path} moved from commit ${checked.head} to ${current.head} while ARC was removing it, so ARC kept it. ${steps}`;
}
/** A retirement that unlocked the projection's lock and kept the checkout locks it again before it reports failing. */
async function relock(
  options: RemoveWorktreeCheckoutOptions, unlocked: boolean, failed: Extract<WorktreeRemovalResult, { kind: "failed" }>,
): Promise<WorktreeRemovalResult> {
  if (!unlocked) return failed;
  try {
    await options.exec("git", ["worktree", "lock", "--reason", PROJECTION_LOCK_REASON, options.checkoutPath], { cwd: options.primaryWorktreePath });
    return failed;
  } catch (error) {
    return { ...failed, detail: `${failed.detail}; locking the checkout again failed too (${message(error)}): `
      + `lock it with git worktree lock --reason ${quoteShellArgument(PROJECTION_LOCK_REASON)} ${quoteShellArgument(options.checkoutPath)}` };
  }
}
/** Persist a retained checkout before its caller touches its marker. */
export async function releaseWorktreeCheckout(options: RemoveWorktreeCheckoutOptions): Promise<{ kind: "released" } | { kind: "refused"; check: Extract<RemovalCheck, { kind: "refused" }> }> {
  const slots = options.slots ?? passingProjectionRemovalSlots;
  const check = await checkWorktreeRemoval({ ...options, disposition: "release", check: slots.check });
  if (check.kind === "refused") return { kind: "refused", check };
  const released = await slots.release(options.checkoutPath, resolve(options.checkoutPath) === resolve(options.primaryWorktreePath));
  return released.kind === "released" ? released : { kind: "refused", check: { kind: "refused", reason: "persist-would-refuse", remedy: released.remedy } };
}

/** What a spawn's lock left: the projection's lock, a lock another tool set first, or no lock. */
export type SpawnLock =
  | { kind: "locked" }
  | { kind: "kept"; lockReason: string | null }
  | { kind: "failed"; detail: string };
/**
 * Lock a checkout a verb spawned with the projection's reason, as the spawn's last step.
 * @param exec - Git boundary.
 * @param checkoutPath - A linked checkout the verb placed, never the primary or one claimed in place.
 * @returns Locked, already or now; kept under another tool's lock; or left unlocked because locking failed.
 */
export async function lockSpawnedCheckout(exec: GitExec, checkoutPath: string): Promise<SpawnLock> {
  try {
    const registration = await readRegistration(exec, checkoutPath);
    if (registration?.locked === PROJECTION_LOCK_REASON) return { kind: "locked" };
    if (registration?.locked !== undefined) return { kind: "kept", lockReason: registration.locked };
    await exec("git", ["worktree", "lock", "--reason", PROJECTION_LOCK_REASON, checkoutPath]);
    return { kind: "locked" };
  } catch (error) { return { kind: "failed", detail: message(error) }; }
}

/** Release only ARC's projection lock after the caller has proved a terminal husk. */
export async function unlockProjectionCheckout(exec: GitExec, checkoutPath: string): Promise<void> {
  const registration = await readRegistration(exec, checkoutPath);
  if (registration?.locked === undefined) return;
  if (registration.locked !== PROJECTION_LOCK_REASON) {
    throw new Error(`The husk is locked by another tool; its owner may run git worktree unlock ${quoteShellArgument(checkoutPath)}`);
  }
  await exec("git", ["worktree", "unlock", checkoutPath]);
}
/** The warning a spawn prints where its checkout lacks the projection's lock, or null where it carries it. */
export function describeSpawnLock(checkoutPath: string, lock: SpawnLock): string | null {
  switch (lock.kind) {
    case "locked": return null;
    case "kept": return `${checkoutPath} was already locked by another tool${lock.lockReason === null ? "" : ` (${lock.lockReason})`}; `
      + `ARC left that lock, so its exits refuse this checkout until that tool's owner runs git worktree unlock ${quoteShellArgument(checkoutPath)}`;
    case "failed": return `could not lock ${checkoutPath}: ${lock.detail}; `
      + `lock it with git worktree lock --reason ${quoteShellArgument(PROJECTION_LOCK_REASON)} ${quoteShellArgument(checkoutPath)}`;
  }
}

/** Human repairs for refused removal observations. */
export function describeRemovalRefusal(check: Extract<RemovalCheck, { kind: "refused" }>): string {
  switch (check.reason) {
    case "dirty": return `refusing to remove a dirty worktree; commit or discard changes: ${describeWork(check)}`;
    case "nested-checkout": return describeNestedCheckouts(check);
    case "unobservable": return `cannot observe worktree removal safety: ${check.detail}; retry the observation`;
    case "locked": return `worktree is locked${check.lockReason === null ? "" : ` (${check.lockReason})`}: ${check.path}; its owner may run git worktree unlock ${quoteShellArgument(check.path)}`;
    case "persist-would-refuse": return check.remedy.text;
  }
}

function describeWork(work: CheckoutWork): string {
  return [work.paths.join(", "), ...(work.hidden ?? []).map((edits) =>
    `git status leaves out ${edits.paths.join(", ")}, marked ${edits.mark}; to see the edits, run ${edits.showCommand}`)].join(". ");
}
/** what holds a removal back when other checkouts lie inside the one being removed, and how to clear it */
function describeNestedCheckouts(check: Extract<RemovalCheck, { reason: "nested-checkout" }>): string {
  const refused = `refusing to remove a checkout that holds another checkout: ${check.paths.join(", ")}`;
  const { work = [], unreadable = [] } = check;
  if (work.length === 0 && unreadable.length === 0) {
    return `${refused}; save any ignored files there, and any commit no branch holds, run ${check.paths.map(removeCheckoutCommand).join(" and ")}, then retry`;
  }
  // no removal command yet, not even for a checkout without work, since one that holds work can lie inside it
  return `${refused}; ${[...work.map((inner) => `commit or discard the changes in ${inner.path}: ${describeWork(inner.work)}`),
    ...unreadable.map(({ path, detail }) => `ARC can't tell what ${path} holds: ${detail}`)].join(". ")}. `
    + (unreadable.length === 0 ? "Then retry for the commands that remove what is inside" : "Then retry");
}
async function readRegistrations(exec: GitExec): Promise<GitWorktreePorcelainRecord[]> {
  return parseGitWorktreePorcelainZ((await exec("git", ["worktree", "list", "--porcelain", "-z"])).stdout);
}
async function readRegistration(exec: GitExec, path: string): Promise<GitWorktreePorcelainRecord | undefined> {
  return selectRegistration(await readRegistrations(exec), path);
}
function selectRegistration(registrations: readonly GitWorktreePorcelainRecord[], path: string): GitWorktreePorcelainRecord | undefined {
  // on Windows, Git and the caller can spell one path in different letter case, which relative ignores
  const matches = registrations.filter((entry) => relative(entry.path, path) === "");
  // names that differ only in bytes that aren't UTF-8 decode alike, and Git may remove the one ARC didn't read
  if (matches.length > 1) throw new Error(`Git lists more than one checkout as ${path}; rename one with git worktree move`);
  return matches[0];
}
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }

/** Check the checkout's marker-selected remove or retain disposition before lifecycle writes. */
export async function checkRetiringCheckout(options: Omit<WorktreeRemovalOptions, "disposition"> & { readMarker?: (path: string) => Promise<WorktreeMarkerReadResult> }): Promise<RemovalCheck> {
  try {
    const marker = await (options.readMarker ?? readWorktreeMarker)(options.checkoutPath);
    return await checkWorktreeRemoval({ ...options, disposition: marker.kind === "present" && !marker.marker.spawnedByArc ? "release" : "remove" });
  } catch (error) { return { kind: "refused", reason: "unobservable", detail: message(error) }; }
}

/** Clear only missing registrations obstructing a lifecycle spawn or branch checkout. */
export async function clearMissingWorktreeRegistrations(options: Omit<RemoveWorktreeCheckoutOptions, "checkoutPath"> & {
  targetPath?: string;
  branch?: string;
}): Promise<{ kind: "clear"; prunedPaths: string[] } | { kind: "refused"; reason: string }> {
  try {
    const { stdout } = await options.exec("git", ["worktree", "list", "--porcelain", "-z"]);
    const candidates = parseGitWorktreePorcelainZ(stdout).filter((entry) =>
      (options.targetPath !== undefined && resolve(entry.path) === resolve(options.targetPath))
      || (options.branch !== undefined && entry.branch === options.branch));
    const prunedPaths: string[] = [];
    for (const candidate of candidates) {
      if (await (options.folderExists ?? folderExists)(candidate.path)) continue;
      const result = await removeWorktreeCheckout({ ...options, checkoutPath: candidate.path, onlyMissing: true });
      if (result.kind === "refused") return { kind: "refused", reason: describeRemovalRefusal(result.check) };
      if (result.kind === "failed") return { kind: "refused", reason: `Stale worktree repair failed at ${result.step}: ${result.detail}` };
      prunedPaths.push(candidate.path);
    }
    return { kind: "clear", prunedPaths };
  } catch (error) { return { kind: "refused", reason: `Could not observe stale worktree registrations: ${message(error)}; retry.` }; }
}

/** Read the removal check's Git change evidence without locks or projection policy.
 * @param exec - Git boundary.
 * @param checkoutPath - Holding checkout to inspect.
 * @returns Changed paths, or the explicit observation failure.
 */
export async function readCheckoutChanges(exec: GitExec, checkoutPath: string): Promise<
  { kind: "known"; paths: string[] } | { kind: "unobservable"; detail: string }
> {
  try {
    return { kind: "known", paths: await readChangedPaths(exec, checkoutPath) };
  } catch (error) { return { kind: "unobservable", detail: message(error) }; }
}
