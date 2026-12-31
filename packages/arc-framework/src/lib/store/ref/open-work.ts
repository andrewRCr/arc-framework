/** every open item of the ref store, from the metadata of its live refs */
import { openWorkItem, type OpenWork } from "../open-work.js";
import type { StoreResult } from "../refusal.js";
import { readRefTips } from "./batch-read.js";
import { matchesFamilyRef } from "./codec.js";
import type { RefBackendContext } from "./context.js";
import { readLiveRefOwners } from "./live-owners.js";
import { restartOnVanishedStore } from "./repository.js";

/**
 * read every open design unit, cohort and Errand from one listing of the refs
 *
 * an ended item counts only once no live ref holds it, so the archive refs can change no answer and are never read.
 * @param context - the operation's context, or a session's, whose captured refs it then reads
 * @returns the open items, and each live item whose metadata could not be read
 */
export async function readRefOpenWork(context: RefBackendContext): Promise<StoreResult<OpenWork>> {
  return restartOnVanishedStore(context, async bound => {
    const live = await readLiveRefOwners(bound, await readRefTips(bound));
    if (live.status === "refused") return live;
    const { owners, unreadable } = live.result;
    return { status: "ok", result: {
      // an item without its primary record is what an abandoned one leaves behind
      items: owners.flatMap(({ primary, formerSlugs }) => primary && primary.placement?.kind !== "completed"
        ? [openWorkItem(primary.reference, formerSlugs)] : []),
      unread: [...unreadable].map(([ref, refusal]) => ({
        family: matchesFamilyRef(ref, "cohort") ? "cohort" : "work-item", uid: ref.slice(ref.lastIndexOf("/") + 1), refusal })),
    } };
  });
}
