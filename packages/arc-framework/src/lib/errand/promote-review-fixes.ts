/** transfer the Owner's answer about unfinished review work in the promotion meta */
import type { Store } from "../store/contract.js";
import type { OwnerIdentity } from "../store/identity.js";
import { createReviewResponsePort } from "../store/kinds/review/evidence-root-selection/responses.js";
import { listLiveReviewLaunches } from "../store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId } from "../store/kinds/review/launch/request-id.js";
import { readStopsWithFixWithdrawals, stopNamesCodeFixSet } from "../store/kinds/review/decision/accepted-stop.js";
import type { OrdinaryErrandRecord } from "./identity-transitions.js";

import { PromotionFixSelectionSchema, type PromotionFixSelection, type PromotionOutstandingFix } from "./promotion-result.js";

export type PromotionFixFlags = { keepFixes?: string; withdrawFixes?: string };

const actionPrefix = " Errand review fixes ";
const emptySelection: PromotionFixSelection = { keptFixes: [], withdrawnFixes: [] };

/** name the transferred work and preserve the full answer in this same field for recovery */
export function promotionFixNextAction(action: string, fixes: PromotionFixSelection): string {
  return fixes.keptFixes.length + fixes.withdrawnFixes.length === 0 ? action : action + actionPrefix + JSON.stringify(fixes);
}

/** recover the answer from the original promotion write */
export function readPromotionFixSelection(action: string | null): PromotionFixSelection {
  const at = action?.indexOf(actionPrefix) ?? -1;
  return at < 0 || action === null ? emptySelection
    : PromotionFixSelectionSchema.parse(JSON.parse(action.slice(at + actionPrefix.length)));
}

/** collect the outstanding approved code fixes for the exact Errand claim */
export async function readPromotionOutstandingFixes(input: { store: Store; owner: OwnerIdentity; repositoryId: string },
  source: OrdinaryErrandRecord): Promise<PromotionOutstandingFix[]> {
  const { store, owner, repositoryId } = input;
  const launches = (await listLiveReviewLaunches(store, owner)).map(({ value }) => value)
    .filter(launch => launch.repositoryId === repositoryId);
  const requests = new Set<string>(launches.flatMap(launch => launch.codeRead === undefined ? [] : [launch.codeRead.requestId]));
  if (requests.size === 0) return [];
  const [{ evidence, outcomes }, stops] = await Promise.all([
    createReviewResponsePort(store, owner).list(), readStopsWithFixWithdrawals(input),
  ]);
  const producers = new Set(outcomes.filter(({ value }) => requests.has(reviewOutcomeLaunchRequestId(value) ?? ""))
    .map(({ value }) => value.attemptId));
  return evidence.flatMap(({ value }) => {
    const { binding, dispositionSet: set } = value;
    if (value.performance !== undefined || value.successorDispositionSetId !== null || !producers.has(set.producerId)
      || binding?.kind !== "errand" || binding.errand.claimId !== source.claimId
      || binding.errand.key !== source.slug || binding.errand.branch !== source.branch) return [];
    const fixes = set.findings.filter(finding => finding.disposition === "fix");
    const ids = fixes.map(fix => fix.findingId);
    if (stops.some(stop => stopNamesCodeFixSet(stop, "withdrawals", set.dispositionSetId, ids))) return [];
    return fixes.map(fix => ({ id: fix.findingId, title: fix.title ?? null, location: fix.locus,
      read: { kind: "code" as const, producerId: set.producerId } }));
  });
}

function parseIds(value: string | undefined): string[] | undefined {
  try { return PromotionFixSelectionSchema.shape.keptFixes.parse(JSON.parse(value ?? "[]")); }
  catch { return undefined; }
}

/** require a complete partition of the approved work before any promotion writes */
export function resolvePromotionFixSelection(outstanding: readonly PromotionOutstandingFix[], flags: PromotionFixFlags, retry: string):
{ kind: "ready"; fixes: PromotionFixSelection } | { kind: "refused"; message: string } {
  const supplied = flags.keepFixes !== undefined || flags.withdrawFixes !== undefined;
  if (outstanding.length === 0) {
    return supplied ? { kind: "refused", message: `No approved fixes are outstanding. Omit both fix flags and retry: ${retry}` }
      : { kind: "ready", fixes: emptySelection };
  }
  const keptFixes = parseIds(flags.keepFixes);
  const withdrawnFixes = parseIds(flags.withdrawFixes);
  const names = new Set(outstanding.map(fix => fix.id));
  if (keptFixes !== undefined && withdrawnFixes !== undefined) {
    const chosen = [...keptFixes, ...withdrawnFixes];
    const exact = names.size === outstanding.length && chosen.length === names.size
      && new Set(chosen).size === names.size && chosen.every(id => names.has(id));
    if (exact) return { kind: "ready", fixes: { keptFixes, withdrawnFixes } };
  }
  const list = outstanding.map(fix => `- ${JSON.stringify(fix.id)} ${fix.title ?? "(no title recorded)"} at ${fix.location} (code read ${fix.read.producerId})`);
  const remedy = names.size !== outstanding.length
    ? "More than one approved fix has the same ID. Finish or withdraw those fixes through their original reviews, then retry."
    : "Use JSON arrays of finding IDs (use '[]' for an empty list). Include every listed ID exactly once.";
  return { kind: "refused", message: ["Approved fixes are outstanding.", ...list, remedy,
    `Retry: ${retry} --keep-fixes <ids> --withdraw-fixes <ids>`].join("\n") };
}
