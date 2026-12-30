/** read the Errand's own pull requests before any promotion mutation */

import { z } from "zod";

import { normalizeGitRejection } from "../git/process-error.js";
import type { GitExec } from "../git/exec.js";
import { quoteShellArgument } from "../release/commit-message-retry.js";
import { CommitShaSchema, type PromotionPull } from "../store/links.js";
import { resolveChangeRequestLifecycleConfiguration } from "./change-request-lifecycle.js";
import type { OrdinaryErrandRecord } from "./identity-transitions.js";
import type { PromotionFrameResult } from "./promote.js";

const PullSchema = z.object({
  number: z.number().int().positive(),
  url: z.url(),
  state: z.enum(["OPEN", "CLOSED", "MERGED"]),
  baseRefName: z.string().min(1),
  headRefName: z.string().min(1),
  headRefOid: CommitShaSchema,
  isCrossRepository: z.boolean(),
});
type Pull = z.infer<typeof PullSchema>;
export type PromotionPullCheck =
  | { kind: "ready"; closedChangeRequest: PromotionPull | null }
  | Extract<PromotionFrameResult, { kind: "refused" }>;

interface PullCheckOptions {
  readonly exec: GitExec;
  readonly cwd: string;
  readonly source: OrdinaryErrandRecord;
  readonly cut: string | undefined;
  readonly base: string;
  readonly retry: string;
  readonly recorded?: PromotionPull;
  readonly afterRoleWrite?: boolean;
}

const QUERY_LIMIT = 100;

/** read exact repository, head branch, and base, then prove the PR heads are preserved at the local cut */
export async function checkPromotionPull(options: PullCheckOptions): Promise<PromotionPullCheck> {
  const { source, cwd, base, exec } = options;
  try {
    const bound: GitExec = (command, args, effects) => exec(command, args, { ...effects, cwd });
    const configured = await resolveChangeRequestLifecycleConfiguration(bound, base, "origin", true);
    if (configured?.hostRef.toLowerCase() !== "github.com") {
      return source.state === "awaiting-merge" || options.recorded !== undefined
        ? unverifiable(options, "The retained pull request has no supported origin.",
        "Restore the GitHub origin recorded by the Errand, then retry") : ready(null);
    }
    if (source.state === "awaiting-merge" && (configured.repositoryRef !== source.changeRequest.repositoryRef
      || configured.hostRef !== source.changeRequest.hostRef || base !== source.changeRequest.baseRef)) {
      return unverifiable(options, "The retained pull request differs from the configured origin or base.",
        "Restore the origin and base recorded by the Errand, then retry");
    }
    if (source.state === "open" && options.recorded === undefined && !await hasTrackingRef(bound, source.branch)) return ready(null);
    const repository = `github.com/${configured.repositoryRef}`;
    const { stdout } = await bound("gh", [
      "pr", "list", "--repo", repository, "--state", "all", "--head", source.branch,
      "--limit", String(QUERY_LIMIT), "--json", "number,url,state,baseRefName,headRefName,headRefOid,isCrossRepository",
    ], { signal: AbortSignal.timeout(10_000) });
    const pulls = PullSchema.array().parse(JSON.parse(stdout));
    if (pulls.length >= QUERY_LIMIT) {
      return unverifiable(options, `GitHub returned at least ${QUERY_LIMIT} pull requests for '${source.branch}'.`,
        "Resolve the branch's pull-request history in GitHub before retrying");
    }
    const matches = pulls.filter(pull => !pull.isCrossRepository && pull.headRefName === source.branch && pull.baseRefName === base);
    if (new Set(matches.map(pull => pull.number)).size !== matches.length) {
      return unverifiable(options, "GitHub repeated a pull request number in the branch response.",
        "Verify the pull-request response and its repository coordinates, then retry");
    }
    for (const pull of matches) {
      const url = new URL(pull.url);
      if (url.origin !== "https://github.com"
        || url.pathname.toLowerCase() !== `/${configured.repositoryRef}/pull/${pull.number}`.toLowerCase()) {
        return unverifiable(options, `Pull request #${pull.number} returned a URL outside its requested repository.`,
          "Verify the origin and pull-request coordinates on GitHub, then retry");
      }
    }
    return await classifyPulls(options, bound, repository, matches);
  } catch (error) {
    const observed = (error instanceof Error ? error.message : String(error)).replace(/\s+/gu, " ").trim().slice(0, 1_024);
    return unverifiable(options, `Could not verify pull requests for '${source.branch}': ${observed}`,
      "Check GitHub connectivity, authentication, and the pull-request response, then retry");
  }
}

async function classifyPulls(options: PullCheckOptions, exec: GitExec, repository: string,
  pulls: readonly Pull[]): Promise<PromotionPullCheck> {
  const merged = pulls.find(pull => pull.state === "MERGED"
    && !(options.afterRoleWrite === true && options.recorded?.number === pull.number));
  if (merged !== undefined) {
    const next = mergedRemedy(options, merged);
    return { kind: "refused", reason: "change-request-unverifiable",
      message: `Pull request #${merged.number} (${merged.url}) already merged. ${next}` };
  }
  const open = pulls.filter(pull => pull.state === "OPEN");
  if (open.length > 1) {
    return unverifiable(options, `GitHub returned multiple open pull requests: ${open.map(pull => `#${pull.number}`).join(", ")}.`,
      "Resolve the duplicate open pull requests for the Errand branch, then retry");
  }
  for (const pull of pulls) {
    if (options.cut === undefined || !await preservesPullHead(exec, pull.headRefOid, options.cut)) {
      return unverifiable(options, `Pull request #${pull.number} head ${pull.headRefOid} is missing or outside ` +
        `the Errand's local branch '${options.source.branch}'${options.cut === undefined ? "" : ` at ${options.cut}`}.`,
      `Fetch and merge that pull request's work into '${options.source.branch}', then retry`);
    }
  }
  const bound = bindPull(options, pulls);
  if (bound.kind !== "ready") return bound;
  if (open[0] !== undefined) {
    const pull = open[0];
    return { kind: "refused", reason: "change-request-open", message: `Pull request #${pull.number} (${pull.url}) is open. ` +
      `Run gh pr close ${pull.number} --repo ${shellArgument(repository)}, then retry: ${options.retry}` };
  }
  return bound;
}

function mergedRemedy(options: PullCheckOptions, merged: Pull): string {
  if (options.afterRoleWrite) {
    return "The design-unit role was already written. Preserve both branches and reconcile the recorded promotion before continuing.";
  }
  const source = options.source;
  const preserve = source.state === "open" && options.cut !== merged.headRefOid
    ? `Preserve any local-only work on a separate branch and restore the Errand branch to merged head ${merged.headRefOid} first. `
    : "";
  return `${preserve}Run arc errand close ${shellArgument(source.slug)} and start the wider work as a new design unit.`;
}

function bindPull(options: PullCheckOptions, pulls: readonly Pull[]): PromotionPullCheck {
  const recorded = options.recorded;
  if (recorded !== undefined) {
    const exact = pulls.some(pull => pull.number === recorded.number && pull.url === recorded.url
      && pull.baseRefName === recorded.baseRef && pull.headRefOid === recorded.headSha);
    const seen = pulls.length === 0 ? "none" : pulls.map(pull => `#${pull.number} (${pull.state}, ${pull.headRefOid})`).join(", ");
    return exact ? ready(recorded) : unverifiable(options,
      `GitHub did not return the recorded pull request #${recorded.number} at head ${recorded.headSha} on base '${recorded.baseRef}'. Saw ${seen}.`,
      "Restore or reconcile those exact pull-request coordinates before retrying");
  }
  const source = options.source;
  const eligible = source.state === "awaiting-merge"
    ? pulls.filter(pull => pull.headRefOid === source.changeRequest.headSha) : pulls;
  const latest = eligible.reduce<Pull | null>((prior, pull) => prior === null || pull.number > prior.number ? pull : prior, null);
  if (source.state === "awaiting-merge" && latest === null) {
    return unverifiable(options, `No pull request matches the retained head ${source.changeRequest.headSha}.`,
      "Restore the retained pull-request coordinates on GitHub, then retry");
  }
  return ready(latest === null ? null
    : { number: latest.number, url: latest.url, baseRef: latest.baseRefName, headSha: latest.headRefOid });
}

async function hasTrackingRef(exec: GitExec, branch: string): Promise<boolean> {
  const args = ["show-ref", "--verify", "--quiet", `refs/remotes/origin/${branch}`];
  try {
    await exec("git", args);
    return true;
  } catch (error) {
    if (normalizeGitRejection(error, { command: "git", args }).exitCode === 1) return false;
    throw error;
  }
}

async function preservesPullHead(exec: GitExec, head: string, cut: string): Promise<boolean> {
  try {
    await exec("git", ["--no-replace-objects", "merge-base", "--is-ancestor", head, cut], { objectAccess: "local-only" });
    return true;
  } catch (error) {
    const failure = normalizeGitRejection(error, { command: "git", args: ["merge-base"] });
    if (failure.exitCode === 1 || failure.exitCode === 128) return false;
    throw error;
  }
}

function ready(closedChangeRequest: PromotionPull | null): PromotionPullCheck {
  return { kind: "ready", closedChangeRequest };
}

function unverifiable(options: PullCheckOptions, seen: string, remedy: string): PromotionPullCheck {
  return { kind: "refused", reason: "change-request-unverifiable", message: `${seen} ${remedy}: ${options.retry}` };
}

function shellArgument(value: string): string {
  return /^[A-Za-z0-9_./:@+-]+$/u.test(value) ? value : quoteShellArgument(value);
}

/** render the retry with the same promotion target and authority inputs */
export function promotionRetry(options: { slug: string; name: string; type: string; floor: string;
  priority?: string; class?: string; confirmForeignGeneration?: string; json?: boolean }): string {
  return ["arc", "errand", "promote", options.slug, "--name", options.name, "--type", options.type, "--floor", options.floor,
    ...(options.priority === undefined ? [] : ["--priority", options.priority]),
    ...(options.class === undefined ? [] : ["--class", options.class]),
    ...(options.confirmForeignGeneration === undefined ? [] : ["--confirm-foreign-generation", options.confirmForeignGeneration]),
    ...(options.json ? ["--json"] : [])].map(shellArgument).join(" ");
}
