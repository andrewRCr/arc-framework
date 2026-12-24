/**
 * the next look a recorded verified fix continues to.
 *
 * the response names the lane's request at the reviewed head; the next look is entered at the fix head, so the
 * response resolves the lane there and names what that resolution names. A round that still has answers or criteria
 * fixes to write carries its reference into the next launch, where they are written once.
 *
 * @module
 */
import { z } from "zod";
import { reviewContinuation, ReviewContinuationSchema, type ReviewContinuation } from "./core/review-continuation.js";
import { FIX_ROUND_LIFETIME, fixHeadEntry, parseReviewFixRound } from "./core/review-fix-round.js";
import { LOCAL_PREPARE_ARGV } from "./core/review-local-continuations.js";
import { StandardReviewPolicyCommandRequestSchema } from "./policy/review-policy-driver.js";
import { continueAfterResolve } from "./review-resolve-continuations.js";

const RESOLVE_ARGV = ["arc", "review", "resolve", "-"] as const;
const HOSTED_REQUEST_ARGV = ["arc", "review", "hosted", "request", "-"] as const;
const LAUNCH_ARGV = ["arc", "review", "launch", "-"] as const;
const SIZING = "The sizedAt binding `arc review changeset resolve` with forLaunch returns at the fix head.";
const MARKS = "The author's criterion marks at the fix head.";

type Entry = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;

const PerformedResultSchema = z.looseObject({
  state: z.enum(["singleton-advanced", "singleton-current", "errand-advanced", "errand-current"]),
  payload: z.looseObject({ policyRequest: z.looseObject({}), fixHeadSha: z.string().min(1), fixRound: z.string().optional() }),
});
const ContinuedSchema = z.looseObject({ continuation: z.looseObject({ argv: z.array(z.string()), invariant: z.string(),
  stdin: z.looseObject({}).optional(), supply: z.array(z.looseObject({ path: z.array(z.string()), detail: z.string() })).optional() }),
});

const HostedReadSchema = z.looseObject({ laterRead: z.looseObject({ kind: z.literal("hosted") }) });

const sameArgv = (left: readonly string[], right: readonly string[]) => left.join(" ") === right.join(" ");

/** a round's answers and criteria fixes are written by the next launch, so only such a round travels into it */
function writesIntoLaunch(fixRound: string | undefined): fixRound is string {
  if (fixRound === undefined) return false;
  const round = parseReviewFixRound(fixRound);
  return round.answers !== undefined || round.criteria !== undefined;
}

function carryRound(next: z.infer<typeof ContinuedSchema>["continuation"], fixRound: string, fixHead: string): ReviewContinuation {
  const supply = (next.supply ?? []).filter(member => member.path.join(".") !== "launch");
  return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}. ${next.invariant}`,
    correction: "Run it with the fix round, which its launch records", argv: next.argv,
    stdin: { ...next.stdin, launch: { schemaVersion: 1, purpose: "follow-up", fixRound } },
    supply: [...supply, { path: ["launch", "marks"], detail: MARKS }, { path: ["launch", "sizedAt"], detail: SIZING }],
    reference: { value: fixRound, lifetime: FIX_ROUND_LIFETIME } });
}

/**
 * a published singleton's hosted read is requested at the published head, and publication still names the reviewed one.
 * the launch at the fix head records the round and owes the read there; it names the re-entry that moves publication.
 */
function launchAtFixHead(fixRound: string | undefined, fixHead: string): ReviewContinuation {
  return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}, and its read runs on the pull request.`,
    correction: "Launch at the fix head, which owes that read", argv: LAUNCH_ARGV,
    stdin: { schemaVersion: 1, purpose: "follow-up", ...(fixRound === undefined ? {} : { fixRound }) },
    supply: [{ path: ["sizedAt"], detail: SIZING }, { path: ["marks"], detail: MARKS }],
    ...(fixRound === undefined ? {} : { reference: { value: fixRound, lifetime: FIX_ROUND_LIFETIME } }) });
}

function resolveAtFixHead(entry: Entry, fixHead: string): ReviewContinuation {
  return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}.`,
    correction: "Resolve the lane at the fix head", argv: RESOLVE_ARGV, stdin: entry });
}

function nextLook(entry: Entry, resolved: unknown, fixRound: string | undefined, fixHead: string): ReviewContinuation {
  if (resolved === undefined) return resolveAtFixHead(entry, fixHead);
  const continued = ContinuedSchema.safeParse(resolved);
  const next = continued.success ? continued.data.continuation : undefined;
  if (next !== undefined && writesIntoLaunch(fixRound)
    && (sameArgv(next.argv, LOCAL_PREPARE_ARGV) || sameArgv(next.argv, HOSTED_REQUEST_ARGV))) {
    return carryRound(next, fixRound, fixHead);
  }
  if (next !== undefined) return ReviewContinuationSchema.parse(next);
  if (writesIntoLaunch(fixRound)) {
    // no read is owed at the fix head, so the re-marking alone is the launch that writes the round
    return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}, and no read is owed there.`,
      correction: "Record the re-marking with the fix round", argv: LAUNCH_ARGV,
      stdin: { schemaVersion: 1, purpose: "marks-only", fixRound },
      supply: [{ path: ["sizedAt"], detail: SIZING }, { path: ["marks"], detail: MARKS }],
      reference: { value: fixRound, lifetime: FIX_ROUND_LIFETIME } });
  }
  return resolveAtFixHead(entry, fixHead);
}

/** name the next look of a recorded verified fix by resolving the lane at its head */
export async function continueToNextLook(result: unknown, resolve: (entry: Entry) => Promise<unknown>): Promise<unknown> {
  const performed = PerformedResultSchema.safeParse(result);
  if (!performed.success) return result;
  const { state, payload: { policyRequest, fixHeadSha, fixRound } } = performed.data;
  const entry = StandardReviewPolicyCommandRequestSchema.parse(fixHeadEntry(policyRequest as Entry, fixHeadSha));
  // a refusal at the fix head is the resolve command's to name with its remedy, so the response names that command
  const resolved = await resolve(entry).then(raw => continueAfterResolve(entry, raw), () => undefined);
  const singleton = state === "singleton-advanced" || state === "singleton-current";
  return { ...performed.data, continuation: singleton && HostedReadSchema.safeParse(resolved).success
    ? launchAtFixHead(fixRound, fixHeadSha) : nextLook(entry, resolved, fixRound, fixHeadSha) } satisfies object;
}
