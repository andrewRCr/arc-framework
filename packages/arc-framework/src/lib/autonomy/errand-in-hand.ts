/** find the one Errand a checkout holds for the identity working in it, or say what is there instead */
import { readReviewCheckoutErrandSelection, type ReviewCheckoutErrand } from "../../scripts/review-gate/hosts/local/review-errand.js";
import { getCurrentBranch, type GitExec } from "../git/exec.js";
import { decodeWorktreeMarkerOwnership, readWorktreeMarker } from "../git/worktree-marker.js";
import type { Store } from "../store/contract.js";
import type { OwnerIdentity } from "../store/identity.js";

/** the checkout's Errand with its record, or why a command that acts on one has none to act on */
export type ErrandInHand =
  | { readonly status: "held"; readonly owner: OwnerIdentity; /** the work item's own ID, which outlives a claim */ readonly uid: string; readonly record: ReviewCheckoutErrand }
  | { readonly status: "none"; readonly because: "design-unit" | "no-errand" | "other-owner" | "other-branch"; readonly condition: string };
/** an Errand that a checkout holds */
export type HeldErrand = Extract<ErrandInHand, { status: "held" }>;

/**
 * find the Errand that a checkout's own claim names, whoever owns it and whichever branch is checked out. a stored claim
 * that can't be read, or that contradicts the checkout's, is thrown with its remedy
 */
export async function readClaimedErrand({ store, checkoutRoot }: { store: Store; checkoutRoot: string }): Promise<ErrandInHand> {
  const marker = await readWorktreeMarker(checkoutRoot);
  const held = marker.kind === "present" && marker.marker.husk === undefined ? decodeWorktreeMarkerOwnership(marker.marker) : null;
  if (held?.kind === "current" && held.subject.kind === "work-unit")
    return { status: "none", because: "design-unit", condition: `This checkout holds the design unit ${held.subject.name}, and no Errand.` };
  const selected = await readReviewCheckoutErrandSelection({ cwd: checkoutRoot, store });
  if (selected === null) return { status: "none", because: "no-errand", condition: "This checkout holds no open Errand." };
  const { record, workItem } = selected;
  if (workItem.type === "person" || workItem.uid === undefined) throw new Error(`The record of Errand ${record.slug} has no UID`);
  return { status: "held", owner: workItem, uid: workItem.uid, record };
}

/**
 * find the Errand that a checkout's own claim names, where the identity owns it and its branch is checked out
 * @param input.exec - bound to the checkout
 */
export async function readErrandInHand({ exec, identity, ...checkout }:
  { store: Store; checkoutRoot: string; exec: GitExec; identity: string }): Promise<ErrandInHand> {
  const found = await readClaimedErrand(checkout);
  if (found.status === "none") return found;
  const { record } = found;
  if (record.owner !== identity) return { status: "none", because: "other-owner",
    condition: `Errand ${record.slug} ${record.owner === undefined ? "names no owner" : `belongs to ${record.owner}`}, and the identity here is ${identity}.` };
  const branch = await getCurrentBranch(exec);
  if (branch !== record.branch) return { status: "none", because: "other-branch",
    condition: `This checkout is ${branch === null ? "on no branch" : `on ${branch}`}, and Errand ${record.slug} is worked on ${record.branch}.` };
  return found;
}
