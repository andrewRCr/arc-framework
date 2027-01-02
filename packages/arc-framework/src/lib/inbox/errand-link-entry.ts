/** exact capture admission for a link into an ordinary open Errand */
import type { StoreRecord } from "../store/read.js";
import { listRecords } from "./decision.js";
import { readErrandAdoptionResume, type ErrandAdoption } from "./errand-adoption.js";
import { judgeErrandStartEntry, parseStartEntry, planErrandCapture, priorEndedErrand, readErrandStartRecords, refuseAvailableEntry, type ErrandEntryPlan } from "./errand-start-entry.js";
import type { EntryVerdict, LeftVerdict } from "./left-entry.js";
import { rowsInList } from "./listing.js";
import { readPrimaryList } from "./lists.js";
import { failure } from "./refusals.js";
import type { InboxContext } from "./types.js";

/** capture and companion planner for linking against the transition's primary */
export interface ErrandLinkAdmission extends ErrandAdoption {
  planCompanions?: (primary: StoreRecord | null) => Promise<EntryVerdict<ErrandEntryPlan>>;
  /** say why an Errand that names this entry as its origin is not linked to it; absent when the entry had already left its
   * inbox for that Errand, which is then linked already */
  refuseRecorded?: () => Promise<LeftVerdict>;
}

/** bind the link to its capture's version after the pull */
export async function prepareErrandLinkEntry(input: { slug: string; from: string; expectedVersion?: string },
  context: InboxContext): Promise<EntryVerdict<ErrandLinkAdmission>> {
  const named = parseStartEntry(input.from, { expectedVersion: input.expectedVersion });
  if (named.status === "refused") return named;
  const read = await readErrandStartRecords(named.result, context);
  if (read.status === "refused") return read;
  const checked = await judgeErrandStartEntry(named.result, read.result, context);
  if (checked.status === "refused") {
    const rows = rowsInList(read.result.source);
    if (checked.refusal.errand !== input.slug || input.expectedVersion !== undefined
      || rows.status !== "ok" || rows.result.some(({ id }) => id === named.result.id)) return checked;
    const resume = await readErrandAdoptionResume(input.slug, input.from, named.result.id, read.result.source, context);
    if (resume.status === "refused") return resume;
    return resume.result === null ? checked : { status: "ok", result: resume.result };
  }
  const prior = await priorEndedErrand(named.result, read.result, context);
  if (prior.status === "refused") return prior;
  const entry = { ...named.result, expectedVersion: checked.result.version };
  return { status: "ok", result: { origin: { title: input.from, sourceDigest: null, executeBound: false, version: checked.result.version },
    writes: [], ...prior.result, refuseRecorded: () => refuseAvailableEntry(entry, { command: "link", slug: input.slug }, context), planCompanions: primary => planErrandCapture(entry, context, async () => {
      if (primary === null) return failure("entry-gone", `Errand ${input.slug} is no longer available to link.`, "Read the open Errands and choose a destination.");
      const list = await readPrimaryList(input.slug, primary, context);
      return list.status === "refused" ? list : { status: "ok", result: { list: list.result, observed: listRecords(list.result) } };
    }, { command: "link" }) } };
}
