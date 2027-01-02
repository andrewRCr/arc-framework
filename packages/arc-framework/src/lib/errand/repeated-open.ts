/** the result of a start that is run again in the checkout its Errand already has */
import { projectLocusIdentity } from "./identity-record.js";
import type { OpenOrdinaryErrandDependencies } from "./open.js";
import { createErrandOperationResult, type ErrandOperationResult } from "./operation-result.js";

/**
 * find the Errand of a repeated start open in the checkout that runs it. an open from there is otherwise refused, since the
 * checkout has an Errand, and a session that lost the first result would be told to leave the one it started.
 * @returns the result of an open that had nothing left to do, or null where the Errand is not open here
 */
export async function findOpenHere(slug: string, { readFrame, readIdentity }: Pick<OpenOrdinaryErrandDependencies, "readFrame" | "readIdentity">): Promise<ErrandOperationResult | null> {
  const { entering } = await readFrame(), row = entering.kind === "selected" ? entering.row : null;
  if (row?.kind !== "transient" || row.subject.kind !== "errand" || row.subject.key !== slug) return null;
  const read = await readIdentity(), record = read.kind === "ready" ? read.record : null;
  if (record?.kind !== "errand" || record.purpose !== "errand" || record.state !== "open" || record.claimId !== row.subject.claimId) return null;
  const { checkout: { path, primary }, parentCheckoutPath } = row, origin = record.origin === "inbox" ? record : null;
  return createErrandOperationResult({ outcome: "idempotent", operation: "errand-open", allocation: { kind: primary ? "primary" : "spawned", checkoutPath: path },
    subject: { kind: "errand", key: slug, claimId: record.claimId }, ...parentCheckoutPath === null ? {} : { parentCheckoutPath }, identity: projectLocusIdentity(record),
    originEntry: origin?.originEntry ?? null, originEntrySourceDigest: origin?.originEntrySourceDigest ?? null,
    nextOffer: null, recommendedPromptText: `This start has opened Errand '${slug}' already, and ${path} has it. Go on with it there.` });
}
