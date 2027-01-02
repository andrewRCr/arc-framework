/** what a review command prints for an Errand's granted run: the generation the grant is in force with, and a stop's ask */
import { z } from "zod";

/** the generation a command read, on its result and on each request that result prints. it is absent where no grant releases anything here */
export const AutonomyGenerationShape = {
  autonomyGeneration: z.string().trim().min(1).optional()
    .describe("The generation of the grant this Errand runs under, as the result that named this act gave it. Leave it out where no grant stands."),
};

/** the stop a command logged on the run, where review's own answer asks for a person */
export const ReviewBreakOutSchema = z.strictObject({
  entry: z.string().min(1).describe("The ID of the stop in the run's log, which the person's answer names"),
  ask: z.string().min(1).describe("The whole ask, to show the person unchanged"),
  unowedAfter: z.string().min(1).optional().describe("Given where the stop is for a complete pass that the review policy does not owe: the producer ID of the settled look it would follow"),
});
export type ReviewBreakOut = z.infer<typeof ReviewBreakOutSchema>;
/** the member that carries a stop's ask */
export const ReviewBreakOutShape = { breakOut: ReviewBreakOutSchema.optional() };

const MEMBER = "autonomyGeneration";

/** each command that takes the generation on stdin, as a printed step names it */
const TAKES_GENERATION: ReadonlySet<string> = new Set([
  "resolve", "respond", "reduce", "stop", "local prepare", "local attest", "local resume", "local cancel",
  "hosted request", "hosted await", "hosted settle",
].map(path => `arc review ${path} -`));
const OPENS_CHANGE_REQUEST = ["arc", "review", "change-request", "open"] as const;

type Members = Readonly<Record<string, unknown>>;
const isMembers = (value: unknown): value is Members => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * take the generation out of a request, wherever a caller put it.
 *
 * review stores and compares parts of what it is given, and a generation is only the caller's: a run that was resumed has
 * another by now, and the same approved response still has to be recognised.
 */
export function withoutGeneration<Request>(request: Request): Request {
  return strip(request) as Request;
}

function strip(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strip);
  if (!isMembers(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== MEMBER).map(([name, member]) => [name, strip(member)]));
}

/** give a result the generation its command read, and hand it on in each request the result prints */
export function withGeneration(result: unknown, generation: string | undefined): unknown {
  if (generation === undefined || !isMembers(result)) return result;
  return { ...stampMembers(result, generation), [MEMBER]: generation };
}

/** a printed result as its own schema knows it, without what the command stamped on it and on its action */
export function withoutPrintedGeneration({ [MEMBER]: generation, ...result }: Members): Members {
  void generation;
  if (!isMembers(result.action)) return result;
  const { [MEMBER]: handed, ...action } = result.action;
  void handed;
  return { ...result, action };
}

/** hand the generation on in each step that a result or a refusal prints, leaving the rest of it as it is */
export function stampSteps(result: unknown, generation: string | undefined): unknown {
  return generation === undefined || !isMembers(result) ? result : stampMembers(result, generation);
}

function stampMembers(result: Members, generation: string): Members {
  return Object.fromEntries(Object.entries(result).map(([name, member]) => [name, isMembers(member) ? stampStep(name, member, generation) : member]));
}

function stampStep(name: string, member: Members, generation: string): Members {
  // an action is the next command's whole input, beside the step that carries the same
  if (name === "action") return { ...member, [MEMBER]: generation };
  const { argv, stdin, remedy } = member;
  if (member.kind === "remedy" && isMembers(remedy)) return { ...member, remedy: stampStep("remedy", remedy, generation) };
  return Array.isArray(argv) && isMembers(stdin) && takesGeneration(argv, stdin) ? { ...member, stdin: { ...stdin, [MEMBER]: generation } } : member;
}

function takesGeneration(argv: readonly unknown[], stdin: Members): boolean {
  // one command line takes an approved merge, which names no kind, a base merge to start, and a conflict to go on from. a grant is asked about the first two alone
  if (argv.slice(0, 3).join(" ") === "arc errand merge") return stdin.kind === undefined || stdin.kind === "reconcile-base";
  return TAKES_GENERATION.has(argv.join(" ")) || OPENS_CHANGE_REQUEST.every((word, index) => argv[index] === word);
}
