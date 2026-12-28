/** Contain damaged publication endpoints while retaining independently publishable state. */

import type { FamilyId } from "../catalog.js";
import type { PublishOutcome, PullNotice } from "../sync.js";
import type { RefBackendContext } from "./context.js";
import type { RefPushListing } from "./push-listing.js";
import { refMovementFamilies, statePushFamilies } from "./push-families.js";
import { checkSyncRefTip } from "./sync-tip.js";
import { readUnpublishedRefBatches, expandRefBatchExclusion } from "./sync-batches.js";
import { holdLifecycleRef } from "./sync-lifecycle-holds.js";
import { rollbackRefusal } from "./rollback-refusal.js";
import { readHoldingTips, releaseSettledSaves } from "./rollback-settle.js";

/** Exclusions retain failure facts independently of the publishing loop's final measurements. */
export interface RefPushExclusion {
  listing: RefPushListing;
  failures: { families: FamilyId[]; failure: Extract<PublishOutcome, { status: "failed" }>["failure"] }[];
}

/** Hold back unusable captured trees and records with unsettled lost saves, without changing their tips or holding back healthy families. */
export async function excludeBrokenPushRefs(context: RefBackendContext, listing: RefPushListing,
  notices: readonly PullNotice[] = []): Promise<RefPushExclusion> {
  const seeds = notices.filter((notice) => notice.kind === "namespace-corrupt" || notice.kind === "end-pending" || notice.kind === "tracking-update-failed");
  const excluded = new Set(listing.pending), families = new Set<FamilyId>();
  for (const { ref } of seeds) holdLifecycleRef(excluded, ref);
  const refusals: { condition: string; remedy: { text: string } }[] = [
    ...seeds, ...pendingEndRefusals(listing.pending, seeds, notices),
    ...await holdRolledBackRefs(context, listing.lost, excluded),
  ];
  for (const { ref, next } of listing.changes) {
    if (!next) continue;
    const refusal = await checkSyncRefTip(context, ref, next);
    if (!refusal) continue;
    excluded.add(ref); refusals.push(refusal);
  }
  if (!excluded.size) return { listing, failures: [] };
  const batches = await readUnpublishedRefBatches(context, listing);
  if (batches.status === "refused") return { listing: { ...listing, changes: [] }, failures: [{
    families: statePushFamilies(await context.identity()), failure: { code: "refused", class: "terminal",
      message: "The push retained all unpublished refs because atomic batch membership is unavailable.",
      condition: batches.refusal.condition, remedy: batches.refusal.remedy },
  }] };
  const commits = batches.result;
  expandRefBatchExclusion(excluded, commits);
  for (const ref of excluded) for (const { revision, parent } of commits.get(ref) ?? []) {
    for (const family of await refMovementFamilies(context, ref, parent, revision)) families.add(family);
  }
  return { listing: { ...listing, changes: listing.changes.filter(({ ref }) => !excluded.has(ref)) },
    failures: families.size ? [{ families: [...families], failure: { code: "refused", class: "terminal",
      message: `The push excluded ${[...excluded].join(", ")}.`, condition: distinctLines(refusals.map(({ condition }) => condition)),
      remedy: { text: distinctLines(refusals.map(({ remedy }) => remedy.text)) } } }] : [] };
}

/** Say each reason once: every record a rollback holds back carries the whole report. */
function distinctLines(texts: readonly string[]): string { return [...new Set(texts)].join("\n"); }

/** Hold the records whose lost saves nobody has restored or set aside yet, whether or not the pull tried to write them. */
async function holdRolledBackRefs(context: RefBackendContext, pins: ReadonlyMap<string, string>,
  held: Set<string>): Promise<{ condition: string; remedy: { text: string } }[]> {
  if (pins.size === 0) return [];
  const lost = await releaseSettledSaves(context, pins, await readHoldingTips(context));
  if (lost.size === 0) return [];
  const refusal = await rollbackRefusal(context, lost);
  for (const ref of refusal.refs) holdLifecycleRef(held, ref);
  return [refusal];
}

/** Supply one reason for each pending seed that an existing ref-keyed seed does not already explain. */
function pendingEndRefusals(pending: ReadonlySet<string>, seeds: readonly { ref: string }[],
  notices: readonly PullNotice[]): { condition: string; remedy: { text: string } }[] {
  return [...pending].flatMap(ref => {
    const live = ref.replace("refs/arc/history/", "refs/arc/"), history = live.replace("refs/arc/", "refs/arc/history/");
    return seeds.some(notice => notice.ref === live || notice.ref === history) ? [] : [pendingEndRefusal(ref, notices)];
  });
}

/** Preserve a kept ref notice or item-keyed double end before the pending-history fallback. */
function pendingEndRefusal(ref: string, notices: readonly PullNotice[]): { condition: string; remedy: { text: string } } {
  const live = ref.replace("refs/arc/history/", "refs/arc/"), history = live.replace("refs/arc/", "refs/arc/history/");
  const family = live.startsWith("refs/arc/cohort/") ? "cohort" : "work-item", uid = live.split("/").at(-1);
  const related = notices.find(notice => "ref" in notice && (notice.ref === live || notice.ref === history));
  const ended = notices.find(notice => notice.kind === "ended-twice" && notice.item.type === family
    && "uid" in notice.item && notice.item.uid === uid);
  return related ?? ended ?? { condition: "The end record is present but the state remote has no retained history for this item.",
    remedy: { text: `Have a clone holding ${history} push it back to the state remote, then pull again.` } };
}
