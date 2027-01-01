/** put the run of the one Errand a checkout holds in short, for a session that starts or recovers there and for a person who asks */
import { deserializeTransientIdentityRecord } from "../errand/identity-record.js";
import { caughtErrorMessage } from "../errors.js";
import type { GitExec } from "../git/exec.js";
import { decodeWorktreeMarkerOwnership, readWorktreeMarker } from "../git/worktree-marker.js";
import type { Store } from "../store/contract.js";
import type { OwnerIdentity } from "../store/identity.js";
import type { StoreResult } from "../store/refusal.js";
import { readLevelFacts } from "./level-facts.js";
import { readAutonomyStanding } from "./read-standing.js";
import { composeRunSummary, showsRun, type RunSummary } from "./run-summary.js";

/** the checkout asked about, with the store and the identity its command goes by */
export interface RunSummarySource {
  readonly store: Pick<Store, "read" | "readMany" | "openWork" | "capabilities">;
  readonly checkoutRoot: string;
  readonly exec: GitExec;
  readonly identity: string | null;
}

/**
 * read the run of the open Errand that a checkout's own claim names. a checkout that holds none costs one read of its
 * marker. an Errand with neither a grant nor a log costs finding that out, which grows with the work that is open and not
 * with what is finished. no other work item's records are read, and nothing is written. it never throws, so that no
 * session start, recovery or status fails for it: what can't be read is named in the summary, which then releases nothing.
 * @returns the summary, or null where there is no open Errand here, or it has no grant and owes nothing
 */
export async function readRunSummary({ store, checkoutRoot, exec, identity }: RunSummarySource): Promise<RunSummary | null> {
  // state kept in the checkout itself has no place for a grant
  if (!store.capabilities.stateOffBranch) return null;
  try {
    const found = await findOpenErrand(store, checkoutRoot);
    if (found.status === "refused") return composeRunSummary({ unread: found.refusal });
    if (found.result === null) return null;
    const read = await readAutonomyStanding({ store, owner: found.result, checkoutRoot, exec, identity });
    if (read.status === "refused") return composeRunSummary({ unread: read.refusal });
    // most Errands have no run, and pay nothing more for that
    if (!showsRun(read.result)) return null;
    const here: GitExec = (command, args, options) => exec(command, args, { ...options, cwd: checkoutRoot });
    return composeRunSummary({ standing: read.result, settings: await readLevelFacts({ checkoutRoot, exec: here }, read.result.state) });
  } catch (error) {
    return composeRunSummary({ unread: { condition: caughtErrorMessage(error), remedy: { text: "Put that right, then run the same command again." } } });
  }
}

/**
 * find the open Errand whose claim the checkout holds. a command that acts on it refuses over a marker it can't read and
 * over a claim that is gone, which the locus shows in every checkout already. here both are no Errand. a checkout can
 * also outlast its Errand, which another clone has finished since, and then nothing is shown of it.
 */
async function findOpenErrand(store: RunSummarySource["store"], checkoutRoot: string): Promise<StoreResult<OwnerIdentity | null>> {
  const marker = await readWorktreeMarker(checkoutRoot), none = { status: "ok", result: null } as const;
  const held = marker.kind === "present" && marker.marker.husk === undefined ? decodeWorktreeMarkerOwnership(marker.marker) : null;
  if (held?.kind !== "current" || held.subject.kind !== "errand") return none;
  const { slug, claimId } = held.subject;
  // open work is read from live items alone, where a lookup of the claim would read each finished one too
  const open = await store.openWork?.();
  if (open === undefined) throw new Error("The store does not implement openWork");
  if (open.status === "refused") return open;
  const item = open.result.items.find(({ type, name }) => type === "errand" && name === slug), [unread] = open.result.unread;
  // an item that can't be read gives no name, so it can be this one
  if (item === undefined) return unread === undefined ? none : { status: "refused", refusal: unread.refusal };
  const primary = await store.read({ reference: item.reference });
  if (primary.status === "refused") return primary;
  const decoded = deserializeTransientIdentityRecord(primary.result.content, slug);
  return decoded.kind === "valid" && decoded.record.claimId !== claimId ? none : { status: "ok", result: primary.result.reference.owner };
}
