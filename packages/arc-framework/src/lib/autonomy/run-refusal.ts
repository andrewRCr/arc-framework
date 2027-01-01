/** why a command can't give, resume, move or end a run here, and how to go on, in words every one of them shares */
import type { GitExec } from "../git/exec.js";
import type { Remedy, StoreRefusal } from "../store/refusal.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import type { ErrandInHand, HeldErrand } from "./errand-in-hand.js";
import type { AutonomyStanding } from "./standing.js";

/** why nothing was done, and how to go on */
export interface RunRefusal { readonly outcome: "refused"; readonly reason: string; readonly condition: string; readonly remedy: Remedy; readonly errand: HeldErrand | null }

/** where a level applies, which each refusal to give one says */
export const WHERE_LEVELS_APPLY = "A level applies to an open Errand, in a project with branch.protection: full and autonomy.ceiling: merge-ready.";

/** how a run comes here from another clone, for a refusal that has no checkout to print the steps for */
export const BRING_THE_RUN_HERE = "To bring it here, run arc autonomy set merge-ready in this checkout, which prints each step in order and ends with arc autonomy set merge-ready --move.";

/** refuse, with a remedy of plain words */
export function refuse(reason: string, condition: string, remedy: string, errand: HeldErrand | null = null): RunRefusal {
  return { outcome: "refused", reason, condition, remedy: { text: remedy }, errand };
}

/** pass on what the store refused, under its own code */
export function refuseForStore({ code, condition, remedy }: StoreRefusal, errand: HeldErrand): RunRefusal {
  return { outcome: "refused", reason: code, condition, remedy, errand };
}

const IN_HAND = {
  "design-unit": "A design unit keeps the stops it has.",
  "no-errand": "Run this from the checkout of an open Errand, which arc errand open gives.",
  "other-owner": "Only the Errand's owner can hand over its run.",
  "other-branch": "Check out the Errand's branch, then retry.",
} as const;

/** refuse a command that acts on the checkout's Errand, where there is none to act on */
export function refuseWithoutErrand({ because, condition }: Extract<ErrandInHand, { status: "none" }>): RunRefusal {
  return refuse(because, condition, `${WHERE_LEVELS_APPLY} ${IN_HAND[because]}`);
}

/** refuse a move where there is no Errand here to move one to, with each step that brings it here in its order */
export function refuseMoveWithoutErrand(found: Extract<ErrandInHand, { status: "none" }>): RunRefusal {
  if (found.because !== "no-errand") return refuseWithoutErrand(found);
  return refuse(found.because, found.condition, [`${WHERE_LEVELS_APPLY} To bring a run here from the clone that has it, run in this order:`,
    "1. git fetch origin <branch>:<branch>, where that clone pushed the Errand's branch. An open finds only a local branch, and starts a new one without it.",
    "2. arc errand open <slug>", "3. arc autonomy set merge-ready --move, in the checkout which that gives."].join("\n"));
}

/**
 * refuse to give or resume a run that another clone has, and print how it comes here. the Errand is open in this checkout
 * already, on its branch, so no open is among the steps and the branch can't be fetched into
 * @param checkout.exec - bound to the checkout
 */
export async function refuseElsewhere(errand: HeldErrand, clone: string, checkout: { readonly exec: GitExec; readonly baseBranch: string }): Promise<RunRefusal> {
  const { slug, branch } = errand.record;
  // a branch that an open started here has no commit of its own yet. the base may have moved since the other clone started
  // from it, and then a pull can't bring that clone's commits down
  const bring = await countOwnCommits(checkout) === 0 ? `git fetch origin ${branch} && git reset --keep FETCH_HEAD` : `git pull --ff-only origin ${branch}`;
  return refuse("other-clone", `A grant stands on Errand ${slug}, and it runs in the clone ${clone} and not in this one.`, [
    `Go on with the run there. Or leave the Errand there with arc errand leave ${slug}, and its run comes along when it is next resumed here. `
      + "To take it over without that, once the person says that clone is finished with it, run here in this order:",
    `1. ${bring}, where that clone pushed the branch`, "2. arc autonomy set merge-ready --move"].join("\n"), errand);
}

/** how many commits the checkout's branch has that the base does not, or null where there is no base to compare with */
async function countOwnCommits({ exec, baseBranch }: { readonly exec: GitExec; readonly baseBranch: string }): Promise<number | null> {
  try { return Number((await exec("git", ["rev-list", "--count", "HEAD", `^refs/heads/${baseBranch}`], { objectAccess: "local-only" })).stdout.trim()); }
  catch { return null; }
}

/** refuse a write that hands over authority, since a record it was decided from has changed. one is never made again by itself */
export function refuseChanged(errand: HeldErrand): RunRefusal {
  return refuse("records-changed", `The autonomy grant of Errand ${errand.record.slug} or its log changed while this ran, so nothing was written.`, "Run the same command again.", errand);
}

/** refuse to build on a grant, or on a log, that this build can't read whole. a grant on its own can still be ended */
export function refuseUnreadable(standing: AutonomyStanding, errand: HeldErrand): RunRefusal | null {
  if (standing.state === "unreadable") return { outcome: "refused", reason: "grant-unreadable", condition: standing.condition, remedy: standing.remedy, errand };
  const { owed } = standing;
  return owed.status === "whole" ? null : refuse("log-unreadable", `The autonomy log of Errand ${errand.record.slug} holds ${owed.unknown.length === 1 ? "an entry" : `${owed.unknown.length} entries`} `
    + `that this version of ARC does not know: ${owed.unknown.map(({ id }) => id ?? "one with no ID").join(", ")}.`, unreadRecordRemedy("the autonomy log"), errand);
}
