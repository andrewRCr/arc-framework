/**
 * count the base's landings between the previous look and the one a command recorded, from the stored launches and the
 * local history.
 *
 * a landing is one commit on the base's first-parent line, so a landing that put several commits on that line, as a
 * rebase merge does, counts each. it overlaps the change where the paths it changed against its first parent meet the
 * paths the change itself touches since its merge base with this look's base tip, compared as raw paths. the previous
 * look is the most recent earlier launch with a read's base tip and the same kind of binding.
 *
 * @module
 */
import { z } from "zod";
import type { GitExec } from "../../../lib/git/exec.js";
import { isGitProcessError } from "../../../lib/git/process-error.js";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { listReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import { LocalPrepareEnvelopeSchema } from "../core/review-command-envelope.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import {
  firstLookFixRoundMerges, observedFixRoundMerges, unavailableFixRoundMerges, type BaseMergesBetweenFixRounds,
  type FixRoundLaunchProducer,
} from "../core/fix-round-measure.js";

// past this many landings between two looks the scan stops, and the count says so rather than report part of it
const SCAN_LIMIT = 256;

type Range = { merges: string[] } | { unavailable: string };

/** the base tip a launch's look read the change against, or none where the launch admitted no read */
function launchBaseTip(launch: ReviewLaunch): string | undefined {
  if (launch.codeRead?.kind === "local") return launch.codeRead.baseTipSha;
  if (launch.codeRead?.kind === "hosted") return launch.codeRead.admission.observation.baseTipSha;
  return "criteriaRead" in launch ? launch.criteriaRead?.baseTipSha : undefined;
}

function launchHead(launch: ReviewLaunch): string {
  return launch.binding.kind === "singleton" ? launch.binding.singleton.headSha : launch.binding.headSha;
}

function previousRead(launches: readonly ReviewLaunch[], current: ReviewLaunch): { id: string; baseTipSha: string } | undefined {
  for (let index = launches.indexOf(current) - 1; index >= 0; index -= 1) {
    const launch = launches[index];
    if (launch?.binding.kind !== current.binding.kind) continue;
    const baseTipSha = launchBaseTip(launch);
    if (baseTipSha !== undefined) return { id: launch.id, baseTipSha };
  }
  return undefined;
}

/** what names the look a command recorded: its launch, the local read it admitted, or the hosted request it admitted */
type RecordedLook = { launchId: string } | { localRead: { operationId: string; evaluatorRequestId: string } }
  | { hostedAdmission: string };

/** the launch that holds a look, the latest where a replacement holds the same read */
function lookLaunch(launches: readonly ReviewLaunch[], look: RecordedLook): ReviewLaunch | undefined {
  if ("launchId" in look) return launches.find(({ id }) => id === look.launchId);
  return [...launches].reverse().find(({ codeRead }) => {
    if (codeRead === undefined) return false;
    // a read's request ID names its pass and retry, which the launch's own read states
    const { logicalPass } = codeRead;
    if ("localRead" in look) {
      return codeRead.kind === "local" && codeRead.requestId === reviewLaunchRequestId({ kind: "local", logicalPass,
        operationId: look.localRead.operationId, evaluatorRequestId: look.localRead.evaluatorRequestId,
        retryGeneration: codeRead.retryGeneration });
    }
    return codeRead.kind === "hosted" && codeRead.requestId === reviewLaunchRequestId({ kind: "hosted", logicalPass,
      hostedAdmissionId: look.hostedAdmission, retryGeneration: 0 });
  });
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
async function readOverlappingLandings(exec: GitExec, cwd: string, range: { from: string; to: string; head: string }):
Promise<Range> {
  const { from, to, head } = range;
  if (from === to) return { merges: [] };
  const unreadable = { unavailable: `The range from ${from} to ${to}, or the change's paths at ${head}, cannot be read `
    + "from the local history." };
  const held = await contains(exec, cwd, from, to);
  if (held === false) return { unavailable: `The previous look's base tip ${from} is not in the history of this look's base tip ${to}.` };
  if (held === undefined) return unreadable;
  try {
    const own = new Set(nulPaths(await git(exec, cwd, ["diff", "--name-only", "-z", "--no-renames",
      "--ignore-submodules=none", `${to}...${head}`])));
    const landings = parseLandings(await git(exec, cwd, ["log", "--first-parent", "--diff-merges=first-parent", "--no-renames",
      "--ignore-submodules=none", "--name-only", "-z", "--format=%x01%H", `--max-count=${SCAN_LIMIT + 1}`,
      `${from}..${to}`]));
    if (landings.length > SCAN_LIMIT) return { unavailable: `More than ${SCAN_LIMIT} landings fall between the two looks' base tips.` };
    return { merges: landings.filter(landing => landing.paths.some(path => own.has(path))).map(landing => landing.oid) };
  } catch {
    return unreadable;
  }
}

/**
 * the count a look carries, over the owner's launches in the order they were recorded
 *
 * @param input - the command's Git binding, and the command whose result carries the count
 * @param launches - the owner's launches, oldest first
 * @param look - what names the look the command recorded
 */
export async function countFixRoundBaseMerges(input: { exec: GitExec; cwd: string; producer: FixRoundLaunchProducer },
  launches: readonly ReviewLaunch[], look: RecordedLook): Promise<BaseMergesBetweenFixRounds> {
  const { exec, cwd, producer } = input;
  const launch = lookLaunch(launches, look);
  if (launch === undefined) {
    return unavailableFixRoundMerges(producer, { previous: null, current: null },
      "No stored launch holds this look, so it records no base tip.");
  }
  const previous = previousRead(launches, launch);
  const to = launchBaseTip(launch);
  const ids = { previous: previous?.id ?? null, current: launch.id };
  if (to === undefined) {
    return unavailableFixRoundMerges(producer, ids, "This launch admitted no read, so it records no base tip.");
  }
  if (previous === undefined) return firstLookFixRoundMerges(producer, launch.id);
  const from = previous.baseTipSha;
  const range = await readOverlappingLandings(exec, cwd, { from, to, head: launchHead(launch) });
  return "unavailable" in range ? unavailableFixRoundMerges(producer, ids, range.unavailable)
    : observedFixRoundMerges(producer, ids, { from, to, merges: range.merges });
}

/**
 * the member a recording command's result adds, read from the owner's stored launches through the command's own bindings
 *
 * @param input - the command's bound store, live reads and Git, its checkout, the owner and the producer
 * @param look - what names the look the command recorded
 */
export async function fixRoundMergesMember(input: { store: Store; reads?: { live: Store }; exec: GitExec; cwd: string;
  owner?: OwnerIdentity; producer: FixRoundLaunchProducer }, look: RecordedLook):
Promise<{ baseMergesBetweenFixRounds?: BaseMergesBetweenFixRounds }> {
  const { owner } = input;
  // a look with no owner records no launch, so no stored look precedes it
  if (owner === undefined) return {};
  // the live store, since the launch this command just wrote is not in a snapshot taken before it
  const launches = (await listReviewLaunches(input.reads?.live ?? input.store, owner)).map(({ value }) => value);
  return { baseMergesBetweenFixRounds: await countFixRoundBaseMerges(input, launches, look) };
}

const RequestedHostedLookSchema = z.looseObject({ state: z.literal("requested"),
  handle: z.looseObject({ admission: z.looseObject({ admissionId: z.string() }) }) });

/** the hosted look a request result admitted, or none where the request did not reach the host */
export function requestedHostedLook(result: unknown): RecordedLook | undefined {
  const requested = RequestedHostedLookSchema.safeParse(result);
  return requested.success ? { hostedAdmission: requested.data.handle.admission.admissionId } : undefined;
}

type LocalPrepareEnvelope = z.infer<typeof LocalPrepareEnvelopeSchema>;

/**
 * a local preparation's result, with the count where it admitted a read
 *
 * @param input - the preparation's bound invocation
 * @param result - what the preparation returned, a replay of an earlier one included
 */
export async function withLocalFixRoundMerges(input: ReviewInvocationInput, result: LocalPrepareEnvelope):
Promise<LocalPrepareEnvelope> {
  // a result that admitted no read here, an attested replay included, names no request to find its launch by
  if (result.state !== "ready") return result;
  const bound = resolveReviewInvocation(input);
  const { operationId, request } = result.payload;
  const counted = await fixRoundMergesMember({ ...bound, cwd: input.cwd, owner: bound.workItem, producer: "arc review local prepare" },
    { localRead: { operationId, evaluatorRequestId: request.requestId } });
  return LocalPrepareEnvelopeSchema.parse({ ...result, payload: { ...result.payload, ...counted } });
}
