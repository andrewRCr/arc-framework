/**
 * the command line a review result's next action runs, with its input.
 *
 * a result whose next action is not terminal names the command that advances it, in the shape the
 * spine's remedies use: the argv and, where the command reads standard input, the exact JSON it takes.
 * where part of that input is a judgment only the caller holds, such as an evaluator's result or an
 * Owner's answer, the continuation names the members the caller adds; where the input is too large or
 * too private to echo, it names an opaque reference and how long that reference holds. One that waits on an
 * Owner's decision names the judgment the caller adds and carries the ask's reference where the command takes one.
 *
 * @module
 */
import { z } from "zod";
import { SpineRemedySchema, renderRemedyArgument } from "../../integration/spine-refusal.js";
import { AutonomyGenerationShape, withoutPrintedGeneration } from "./run-fields.js";

/** a stdin member the caller adds before running the continuation */
export const ReviewContinuationSupplySchema = z.strictObject({
  /** the member's path within the carried stdin */
  path: z.array(z.string().min(1)).min(1),
  /** what the member holds and who decides it */
  detail: z.string().min(1),
});
export type ReviewContinuationSupply = z.infer<typeof ReviewContinuationSupplySchema>;

/** an opaque reference the command line carries in place of input it does not echo */
export const ReviewContinuationReferenceSchema = z.strictObject({
  value: z.string().min(1),
  /** what ends the reference, after which the command refuses it */
  lifetime: z.string().min(1),
});

export const ReviewContinuationSchema = SpineRemedySchema.extend({
  supply: z.array(ReviewContinuationSupplySchema).min(1).optional(),
  reference: ReviewContinuationReferenceSchema.optional(),
  choiceCondition: z.string().min(1).optional().describe("When this command is an alternative the Owner chooses"),
  awaits: z.literal("owner-decision").optional()
    .describe("The continuation waits on the Owner's decision, which its caller obtains before running it"),
}).superRefine((continuation, context) => {
  if (continuation.supply !== undefined && continuation.stdin === undefined) {
    context.addIssue({ code: "custom", path: ["supply"], message: "supplied members belong to a carried stdin request" });
  }
  if (continuation.awaits === "owner-decision" && continuation.supply === undefined) {
    context.addIssue({ code: "custom", path: ["awaits"],
      message: "an Owner's decision names the judgment the caller adds" });
  }
  const reference = continuation.reference?.value;
  if (reference !== undefined && !continuation.argv.includes(reference)
    && !JSON.stringify(continuation.stdin ?? null).includes(JSON.stringify(reference))) {
    context.addIssue({ code: "custom", path: ["reference"], message: "the reference must appear in the command line or its input" });
  }
});
export type ReviewContinuation = z.infer<typeof ReviewContinuationSchema>;

/** compose one continuation and its render-verbatim text */
export function reviewContinuation(input: {
  invariant: string;
  correction: string;
  argv: readonly string[];
  stdin?: unknown;
  supply?: readonly ReviewContinuationSupply[];
  reference?: z.infer<typeof ReviewContinuationReferenceSchema>;
  awaits?: "owner-decision";
}): ReviewContinuation {
  const { invariant, correction, argv, stdin, supply, reference, awaits } = input;
  const carried = stdin === undefined ? "" : " with the carried stdin request";
  const members = (supply ?? []).map(member => member.path.join("."));
  const last = members.pop();
  const adding = last === undefined ? "" : `, adding ${members.length === 0 ? last : `${members.join(", ")} and ${last}`}`;
  return ReviewContinuationSchema.parse({
    invariant,
    text: `${invariant} ${correction}${carried}${adding}: \`${argv.map(renderRemedyArgument).join(" ")}\`.`,
    argv: [...argv],
    // the carried input is what the command reads as JSON, so members a parse left undefined drop as they would print
    ...(stdin === undefined ? {} : { stdin: JSON.parse(JSON.stringify(stdin)) as unknown }),
    ...(supply === undefined || supply.length === 0 ? {} : { supply: [...supply] }),
    ...(reference === undefined ? {} : { reference }),
    ...(awaits === undefined ? {} : { awaits }),
  });
}

/** next actions after which the command's caller has nothing left to run */
export const TERMINAL_NEXT_ACTIONS: ReadonlySet<string> = new Set(["none", "stop", "complete"]);

type ResultArm = z.ZodObject;

/** the object arms of a command result union, in declaration order */
export function commandResultArms(schema: z.ZodType): ResultArm[] {
  if (schema instanceof z.ZodUnion) return (schema.options as readonly z.ZodType[]).flatMap(commandResultArms);
  if (schema instanceof z.ZodObject) return [schema];
  throw new Error("A command result must be a union of object arms.");
}

/** the literal next actions one arm can name, or null where it names none */
export function armNextActions(arm: ResultArm): readonly string[] | null {
  const member: unknown = arm.shape.nextAction;
  if (member instanceof z.ZodLiteral) return [...member.values].map(String);
  if (member instanceof z.ZodEnum) return member.options.map(String);
  return null;
}

/** the literal states one arm can name */
export function armStates(arm: ResultArm): readonly string[] {
  const member: unknown = arm.shape.state;
  if (member instanceof z.ZodLiteral) return [...member.values].map(String);
  return member instanceof z.ZodEnum ? member.options.map(String) : [];
}

function requires(arm: ResultArm, member: string): boolean {
  const schema: unknown = arm.shape[member];
  return schema instanceof z.ZodType && !schema.safeParse(undefined).success;
}

function continuedArms(arm: ResultArm, kept: ReadonlySet<string>): ResultArm[] {
  const actions = armNextActions(arm);
  // an arm that already names its remedy carries the same command line and input
  if (actions === null || "continuation" in arm.shape || requires(arm, "remedy") || armStates(arm).some(state => kept.has(state))) {
    return [arm];
  }
  const ordinary = actions.filter(action => !TERMINAL_NEXT_ACTIONS.has(action)
    && !armStates(arm).some(state => kept.has(`${state} ${action}`)));
  if (ordinary.length === 0) return [arm];
  const terminal = actions.filter(action => !ordinary.includes(action));
  const named = (values: string[]) => values.length === 1 ? z.literal(values[0] ?? "") : z.enum(values as [string, ...string[]]);
  return [
    ...(terminal.length === 0 ? [] : [arm.safeExtend({ nextAction: named(terminal) })]),
    arm.safeExtend({ nextAction: named(ordinary), continuation: ReviewContinuationSchema }),
  ];
}

/** a command result whose ordinary arms carry their continuation */
export type ContinuedResult<Result> = (Result | (Result & { continuation: ReviewContinuation })) & { autonomyGeneration?: string };

/** whether a result's next action leaves its caller a command to run */
export function isOrdinaryResult(result: unknown): result is { nextAction: string } {
  if (typeof result !== "object" || result === null || !("nextAction" in result)) return false;
  return typeof result.nextAction === "string" && !TERMINAL_NEXT_ACTIONS.has(result.nextAction) && !("continuation" in result);
}

/**
 * add the continuation an ordinary result names, from the request it answered.
 *
 * a terminal result, one that already carries its continuation, and one the inner schema does not recognize pass
 * through unchanged, so the printed schema reports anything left uncontinued.
 */
export function continueResult<Result>(inner: z.ZodType<Result>,
  // the handler runner has already parsed the request against the command's own schema
  name: (request: never, result: Result) => ReviewContinuation | undefined) {
  return (request: unknown, raw: unknown): unknown => {
    if (!isOrdinaryResult(raw)) return raw;
    const parsed = inner.safeParse(raw);
    const continuation = parsed.success ? name(request as never, parsed.data) : undefined;
    return continuation === undefined ? raw : { ...raw, continuation };
  };
}

/** a printed arm with the generation on it, and on the action that is the next command's whole input */
function carriesGeneration(arm: z.ZodObject): z.ZodObject {
  const { action } = arm.shape;
  return arm.safeExtend({ ...AutonomyGenerationShape, ...(action instanceof z.ZodType ? { action: takesGeneration(action) } : {}) });
}

function takesGeneration(action: z.ZodType): z.ZodType {
  if (action instanceof z.ZodReadonly) return takesGeneration(action.unwrap() as z.ZodType).readonly();
  return action instanceof z.ZodObject && !Object.hasOwn(action.shape, "autonomyGeneration") ? action.safeExtend(AutonomyGenerationShape) : action;
}

/**
 * the command-layer form of a result union: every arm whose next action is not terminal requires its continuation.
 *
 * the inner result stays as it is wherever another result embeds it; only what the command prints gains the
 * continuation, and the original schema still checks everything else about the printed result. A kept state, or a
 * kept `state nextAction` pair, prints as it did: one only another vehicle's own route reaches, which names its next
 * command in its own members, or one whose next request no single command line carries. Every arm can also carry the
 * generation of the grant the command read, which no embedded result does.
 */
export function continuedResultSchema<Schema extends z.ZodType>(original: Schema,
  options: { kept?: readonly string[] } = {}): z.ZodType<ContinuedResult<z.output<Schema>>> {
  const kept = new Set(options.kept ?? []);
  const arms = commandResultArms(original).flatMap(arm => continuedArms(arm, kept)).map(carriesGeneration);
  const [first, second, ...rest] = arms;
  if (first === undefined || second === undefined) throw new Error("A command result needs at least two arms.");
  return z.union([first, second, ...rest]).superRefine((value, context) => {
    const printed = withoutPrintedGeneration(value);
    if (original.safeParse(printed).success) return;
    const { continuation, ...inner } = printed;
    void continuation;
    const checked = original.safeParse(inner);
    for (const issue of checked.error?.issues ?? []) context.addIssue({ ...issue, code: "custom", message: issue.message });
  }) as unknown as z.ZodType<ContinuedResult<z.output<Schema>>>;
}
