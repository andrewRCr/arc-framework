/** read everything a run's merge ask is composed from, apart from what the host said. the text is composed elsewhere */
import { readLocalReviewBaseTip } from "../../scripts/review-gate/hosts/local/repository-target.js";
import { readConfigSettings } from "../config/status-reader.js";
import { caughtErrorMessage } from "../errors.js";
import type { GitExec } from "../git/exec.js";
import { readLevelFacts } from "./level-facts.js";
import type { BranchMerge, MergeAskFacts, ReviewAccount } from "./merge-ask.js";
import { readMergeReview } from "./merge-review.js";
import { listedSources } from "./read-standing.js";
import type { OpenRunLog, RunLogInput } from "./run-log.js";
import { readRunOverlap } from "./run-overlap.js";
import { readAutonomySpan, type AutonomySpan } from "./span.js";

/** the run whose merge is asked about, as it was read for this call */
export interface MergeAskInput {
  readonly run: OpenRunLog;
  /** the call's own input, whose Git is held to the run's checkout */
  readonly input: RunLogInput;
  /** Git held to no checkout, since other work's are read too */
  readonly anywhere: GitExec;
  readonly head: string;
}

/** read review's account of the run at its head, or what keeps it from being read */
export async function readRunReview({ run: { errand }, input: { store, exec, checkoutRoot }, head }: MergeAskInput): Promise<ReviewAccount> {
  const { settings } = await readConfigSettings(checkoutRoot), sources = listedSources(settings["review.standard_sources"]);
  const unread = (detail: string): ReviewAccount => ({ answer: { by: "unread", detail }, looks: [] });
  if (sources === null) return unread("This project's review.standard_sources can't be read, so nothing says who reviews the change.");
  try { return await readMergeReview({ store, exec, checkoutRoot, errand, head, sources }); } catch (error) { return unread(caughtErrorMessage(error)); }
}

/** read the rest of the ask beside it: the whole run's commits with its merges, the base, and what could not be read of other work in flight */
export async function readMergeAskFacts({ run: { standing, text: log }, input, anywhere, head }: MergeAskInput, review: ReviewAccount): Promise<Omit<MergeAskFacts, "host">> {
  const { store, exec, checkoutRoot, identity } = input, { records: { grant } } = standing, { settings } = await readConfigSettings(checkoutRoot), baseBranch = settings["branch.base"];
  const [level, span, baseTip, { unsettled }] = await Promise.all([readLevelFacts(input, standing.state),
    // no stop is given, so that it reaches back to where the run started and not to the last answered stop
    readAutonomySpan({ exec, checkoutRoot, log: null, spanStart: grant.status === "whole" ? grant.grant.spanStart : null, baseBranch }),
    readLocalReviewBaseTip({ exec, cwd: checkoutRoot, baseRef: baseBranch.trim() }).catch(() => null), readRunOverlap({ store, exec: anywhere, checkoutRoot, identity, baseBranch, head })]);
  const [merges, older] = await Promise.all([listMerges(exec, span), countOlder(exec, span, baseTip)]);
  return { state: standing.state, level, log, span, review, baseTip, unsettled, merges, older };
}

/** list each merge the branch itself made since the run started, the oldest first */
async function listMerges(exec: GitExec, { to, range }: AutonomySpan): Promise<readonly BranchMerge[] | null> {
  if (range.start === null) return null;
  const { stdout } = await exec("git", ["rev-list", "--first-parent", "--merges", "--parents", "--reverse", `${range.from}..${to}`], { objectAccess: "local-only" });
  return stdout.split("\n").filter(line => line !== "").flatMap(line => {
    const [, head = "", ...brought] = line.trim().split(" ");
    return brought.map(commit => ({ head, brought: commit }));
  });
}

/** count the commits of the change that the run did not make, or null where this clone holds no base to tell them by */
async function countOlder(exec: GitExec, { range }: AutonomySpan, baseTip: string | null): Promise<number | null> {
  if (range.start === null || baseTip === null) return null;
  return Number((await exec("git", ["rev-list", "--count", range.from, `^${baseTip}`], { objectAccess: "local-only" })).stdout.trim());
}
