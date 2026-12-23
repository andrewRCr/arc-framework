/**
 * count the base's landings between the previous look and the launch a fix round wrote, from the stored launches and
 * the local history.
 *
 * a landing is one commit on the base's first-parent line, so a landing that put several commits on that line, as a
 * rebase merge does, counts each. it overlaps the change where the paths it changed against its first parent meet the
 * paths the change itself touches since its merge base with this look's base tip, compared as raw paths. the previous
 * look is the launch the owner recorded just before this one.
 *
 * @module
 */
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { GitExec } from "../../../lib/git/exec.js";
import { isGitProcessError } from "../../../lib/git/process-error.js";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { listReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import { parseReviewFixRound, type ReviewFixRound } from "../core/review-fix-round.js";
import { LocalPrepareEnvelopeSchema } from "../core/review-command-envelope.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import {
  observedFixRoundMerges, unavailableFixRoundMerges, type BaseMergesBetweenFixRounds, type FixRoundLaunchProducer,
} from "../core/fix-round-measure.js";

// past this many landings between two looks the scan stops, and the count says so rather than report part of it
const SCAN_LIMIT = 256;

type Range = { merges: string[] } | { unavailable: string };

/** the base tip a launch's look read the change against, or none where the launch admitted no read */
export function launchBaseTip(launch: ReviewLaunch): string | undefined {
  if (launch.codeRead?.kind === "local") return launch.codeRead.baseTipSha;
  if (launch.codeRead?.kind === "hosted") return launch.codeRead.admission.observation.baseTipSha;
  return "criteriaRead" in launch ? launch.criteriaRead?.baseTipSha : undefined;
}

function launchHead(launch: ReviewLaunch): string {
  return launch.binding.kind === "singleton" ? launch.binding.singleton.headSha : launch.binding.headSha;
}

/** the launch a round that travels into a launch wrote: the one holding its answers, or else its criteria fixes */
export function fixRoundLaunch(launches: readonly ReviewLaunch[], round: ReviewFixRound): ReviewLaunch | undefined {
  const { answers, criteria } = round;
  if (answers !== undefined) {
    return launches.find(launch => "postPublicationFixes" in launch && isDeepStrictEqual(launch.postPublicationFixes, answers));
  }
  if (criteria === undefined) return undefined;
  const fixed = [...criteria.findingIds].sort();
  return [...launches].reverse().find(launch => "criteriaFixWitness" in launch && launch.criteriaFixWitness?.pass === criteria.pass
    && isDeepStrictEqual([...launch.criteriaFixWitness.findingIds].sort(), fixed));
}

async function git(exec: GitExec, cwd: string, args: string[]): Promise<string> {
  return (await exec("git", args, { cwd, objectAccess: "local-only" })).stdout;
}

const nulPaths = (stdout: string): string[] => stdout.split("\0").map(path => path.replace(/^\n/u, "")).filter(path => path !== "");

/** each landing on the first-parent line in the range, with the paths it changed against its first parent */
function parseLandings(stdout: string): { oid: string; paths: string[] }[] {
  return stdout.split("\x01").filter(record => record !== "").map(record => {
    const end = record.indexOf("\0");
    return { oid: (end === -1 ? record : record.slice(0, end)).trim(), paths: end === -1 ? [] : nulPaths(record.slice(end + 1)) };
  });
}

async function contains(exec: GitExec, cwd: string, ancestor: string, descendant: string): Promise<boolean | undefined> {
  try {
    await git(exec, cwd, ["merge-base", "--is-ancestor", ancestor, descendant]);
    return true;
  } catch (error) {
    return isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1 ? false : undefined;
  }
}

/** the landings from one base tip to the next whose paths meet the change's own */
export async function readOverlappingLandings(exec: GitExec, cwd: string, range: { from: string; to: string; head: string }):
Promise<Range> {
  const { from, to, head } = range;
  if (from === to) return { merges: [] };
  const unreadable = { unavailable: `The range from ${from} to ${to}, or the change's paths at ${head}, cannot be read `
    + "from the local history." };
  const held = await contains(exec, cwd, from, to);
  if (held === false) return { unavailable: `The previous look's base tip ${from} is not in the history of this look's base tip ${to}.` };
  if (held === undefined) return unreadable;
  try {
    const own = new Set(nulPaths(await git(exec, cwd, ["diff", "--name-only", "-z", "--no-renames", `${to}...${head}`])));
    const landings = parseLandings(await git(exec, cwd, ["log", "--first-parent", "--diff-merges=first-parent", "--no-renames",
      "--name-only", "-z", "--format=%x01%H", `--max-count=${SCAN_LIMIT + 1}`, `${from}..${to}`]));
    if (landings.length > SCAN_LIMIT) return { unavailable: `More than ${SCAN_LIMIT} landings fall between the two looks' base tips.` };
    return { merges: landings.filter(landing => landing.paths.some(path => own.has(path))).map(landing => landing.oid) };
  } catch {
    return unreadable;
  }
}

/**
 * the count a fix round's launch carries, over the owner's launches in the order they were recorded
 *
 * @param input - the command's Git binding, and the command whose result carries the count
 * @param launches - the owner's launches, oldest first
 * @param current - the launch itself, or the fix round whose launch it is
 */
export async function countFixRoundBaseMerges(input: { exec: GitExec; cwd: string; producer: FixRoundLaunchProducer },
  launches: readonly ReviewLaunch[], current: { launchId: string } | { fixRound: string }): Promise<BaseMergesBetweenFixRounds> {
  const { exec, cwd, producer } = input;
  const launch = "launchId" in current ? launches.find(({ id }) => id === current.launchId)
    : fixRoundLaunch(launches, parseReviewFixRound(current.fixRound));
  if (launch === undefined) {
    return unavailableFixRoundMerges(producer, { previous: null, current: null }, "No stored launch holds this fix round.");
  }
  const previous = launches[launches.indexOf(launch) - 1];
  const ids = { previous: previous?.id ?? null, current: launch.id };
  if (previous === undefined) return unavailableFixRoundMerges(producer, ids, "No launch precedes this one, so no earlier look bounds the range.");
  const [from, to] = [launchBaseTip(previous), launchBaseTip(launch)];
  if (from === undefined || to === undefined) {
    return unavailableFixRoundMerges(producer, ids, `${from === undefined ? "The previous look's" : "This"} launch admitted no read, `
      + "so it records no base tip.");
  }
  const range = await readOverlappingLandings(exec, cwd, { from, to, head: launchHead(launch) });
  return "unavailable" in range ? unavailableFixRoundMerges(producer, ids, range.unavailable)
    : observedFixRoundMerges(producer, ids, { from, to, merges: range.merges });
}

/**
 * the count a fix round's launch carries, read from the owner's stored launches through the command's store binding
 *
 * @param input - the command's store and Git bindings, the owner, and the command whose result carries the count
 * @param current - the launch itself, or the fix round whose launch it is
 */
export async function readFixRoundBaseMerges(input: { store: Store; exec: GitExec; cwd: string; owner: OwnerIdentity;
  producer: FixRoundLaunchProducer }, current: { launchId: string } | { fixRound: string }): Promise<BaseMergesBetweenFixRounds> {
  const launches = (await listReviewLaunches(input.store, input.owner)).map(({ value }) => value);
  return countFixRoundBaseMerges(input, launches, current);
}

/**
 * the member a recording command's result adds where its request carried a fix round, read through its own bindings
 *
 * @param input - the command's bound store, live reads and Git, its checkout, the owner and the producer
 * @param fixRound - the round the request carried, if any
 * @param launchId - the launch the command recorded or found, where it names one
 */
export async function fixRoundMergesMember(input: { store: Store; reads?: { live: Store }; exec: GitExec; cwd: string;
  owner?: OwnerIdentity; producer: FixRoundLaunchProducer }, fixRound: string | undefined, launchId?: string):
Promise<{ baseMergesBetweenFixRounds?: BaseMergesBetweenFixRounds }> {
  const { owner } = input;
  if (fixRound === undefined || owner === undefined) return {};
  return { baseMergesBetweenFixRounds: await readFixRoundBaseMerges({ ...input, owner, store: input.reads?.live ?? input.store },
    launchId === undefined ? { fixRound } : { launchId }) };
}

const CarriedRoundSchema = z.looseObject({ launch: z.looseObject({ fixRound: z.string() }) });
type LocalPrepareEnvelope = z.infer<typeof LocalPrepareEnvelopeSchema>;

/**
 * a local preparation's result, with the count where the launch it admitted carried a fix round
 *
 * @param input - the preparation's bound invocation
 * @param request - the preparation's request
 * @param result - what the preparation returned, a replay of an earlier one included
 */
export async function withLocalFixRoundMerges(input: ReviewInvocationInput, request: unknown,
  result: LocalPrepareEnvelope): Promise<LocalPrepareEnvelope> {
  const carried = CarriedRoundSchema.safeParse(request);
  if (!carried.success || (result.state !== "ready" && result.state !== "review-complete")) return result;
  // the preparation's own bindings, resolved again only for a request that carried a round
  const bound = resolveReviewInvocation(input);
  const counted = await fixRoundMergesMember({ ...bound, cwd: input.cwd, owner: bound.workItem, producer: "arc review local prepare" },
    carried.data.launch.fixRound);
  return LocalPrepareEnvelopeSchema.parse({ ...result, payload: { ...result.payload, ...counted } });
}
