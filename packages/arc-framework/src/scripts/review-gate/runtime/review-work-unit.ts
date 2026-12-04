/** Review work-unit selection retains repository occupancy and exact native primary identities. */
import { resolveActiveWu, type WuResolution } from "../../../lib/release/wu-resolution.js";
import { readReviewWorkUnitByRef } from "../../../lib/store/review-work-unit.js";
import { readWorkUnit } from "../../../lib/store/lifecycle-write.js";
import { unwrapReviewRecordResult } from "../../../lib/store/kinds/review/access-shared.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationContext } from "./invocation.js";
import type { StoreRecord } from "../../../lib/store/read.js";

/** Keep repository occupancy selection before the flip and use reverse branch lookup on a native store. */
export async function resolveReviewActiveWu(options: ReviewInvocationInput): Promise<WuResolution> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  if (!input.store.capabilities.stateOffBranch) return resolveActiveWu(input);
  const branch = (await input.exec("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: input.cwd })).stdout.trim();
  const selected = await readReviewWorkUnitByRef(input, branch);
  return selected === null ? { status: "none" }
    : { status: "resolved", name: selected.name, path: selected.path, branch: selected.branch };
}

/**
 * Retain the named work unit's exact native primary, preserving absence and an already supplied selection of that work
 * unit. Carry metadata when selection reads it, including when a UID now holds the named work unit after a rename.
 */
export async function resolveNamedReviewWorkUnitInvocation(options: ReviewInvocationInput,
  name: string): Promise<ReviewInvocationInput & ReviewInvocationContext & { readonly workUnitMeta?: StoreRecord }> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const selected = input.workItem;
  if (!input.store.capabilities.stateOffBranch || selected?.name === name) return input;
  const read = await readWorkUnit(input.store, name, selected);
  const meta = read.status === "refused" && read.refusal.code === "not-found" ? undefined : unwrapReviewRecordResult(input.store, read);
  if (selected !== undefined && meta?.reference.owner.name !== name) {
    throw new ReviewOwnerSelectionError("invalid-input", `The selected work item \`${selected.name}\` is not work unit \`${name}\`.`,
      { text: `Name work unit \`${selected.name}\`, or run the command from \`${name}\`'s checkout.` });
  }
  return meta === undefined ? input : { ...input, workItem: meta.reference.owner, workUnitMeta: meta };
}
