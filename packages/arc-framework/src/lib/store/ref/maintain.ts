/** Pack plumbing-only state repositories, trim the logs of ref moves, and report growth of permanent refs. */
import type { RefBackendContext } from "./context.js";
import type { StoreResult } from "../refusal.js";
import type { MaintainResult } from "../sync.js";
import { restartOnVanishedStore } from "./repository.js";
import { readRefTips } from "./batch-read.js";
import { STATE_TOKEN_REF } from "./manifest.js";
import { isCompletedGitFailure, isGitProcessError } from "../../git/process-error.js";

/** Measure captured permanent tips, omitting absent refs and other people's state. */
export async function maintainRefStore(context: RefBackendContext): Promise<StoreResult<MaintainResult>> {
  return restartOnVanishedStore(context, maintainBoundStore);
}

async function maintainBoundStore(context: RefBackendContext): Promise<StoreResult<MaintainResult>> {
  const tips = await readRefTips(context);
  await context.exec("git", ["maintenance", "run", "--auto"], { cwd: context.checkoutRoot, objectAccess: "local-only" });
  await expireStateLogs(context);
  const identity = await context.identity();
  const refs = [...identity ? [`refs/arc/user/${identity}/personal`, `refs/arc/user/${identity}/claims`] : [],
    "refs/arc/project/inbox", "refs/arc/project/registry"];
  const measurements: NonNullable<MaintainResult["measurements"]> = [];
  for (const ref of refs) {
    const tip = tips.get(ref);
    if (!tip) continue;
    const commits = await measure(context, ["--count", tip]);
    const diskBytes = await measure(context, ["--disk-usage", "--objects", tip]);
    measurements.push({ ref, commits, diskBytes });
  }
  return { status: "ok", result: { measurements } };
}

/** How many ref names one command line carries, well inside Windows' limit. */
const EXPIRE_BATCH = 100;

/**
 * Drop log entries past Git's configured age. Its automatic maintenance looks at `HEAD`'s log alone, so these logs would
 * otherwise grow by an entry a save. A transaction logs all it moves, the state's tracking refs and token included.
 * Retained history is passed over: its logs gain an entry only when a finished item is edited, and trimming them would
 * cost more with every item that finishes. The token's log goes whole: all it would do is keep old manifests from being
 * collected.
 */
async function expireStateLogs(context: RefBackendContext): Promise<void> {
  const options = { cwd: context.checkoutRoot, objectAccess: "local-only" as const };
  const logged = (await context.exec("git", ["reflog", "list"], options)).stdout.split(/\r?\n/u);
  const refs = logged.filter((ref) => /^refs\/(?:arc|arc-remotes\/[^/]+)\/(?!history\/)/u.test(ref) && ref !== STATE_TOKEN_REF);
  const trims = logged.includes(STATE_TOKEN_REF) ? [["--expire=now", "--expire-unreachable=now", STATE_TOKEN_REF]] : [];
  for (let start = 0; start < refs.length; start += EXPIRE_BATCH) trims.push(refs.slice(start, start + EXPIRE_BATCH));
  for (const trim of trims) {
    try { await context.exec("git", ["reflog", "expire", ...trim], options); }
    // an item that ended meanwhile took its log along; the others are still trimmed, and the next handoff tries again
    catch (error) { if (!isGitProcessError(error) || !isCompletedGitFailure(error)) throw error; }
  }
}

async function measure(context: RefBackendContext, args: string[]): Promise<number> {
  const { stdout } = await context.exec("git", ["rev-list", ...args], { cwd: context.checkoutRoot, objectAccess: "local-only" });
  const value = Number(stdout.trim());
  if (!/^\d+$/u.test(stdout.trim()) || !Number.isSafeInteger(value)) throw new Error("Git returned an invalid ref growth measurement");
  return value;
}
