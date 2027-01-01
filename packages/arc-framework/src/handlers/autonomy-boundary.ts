/** `arc autonomy boundary`: reads the request, asks the library and prints one result */
import { z } from "zod";
import { askBoundary, type BoundaryAnswer } from "../lib/autonomy/boundary.js";
import { AUTONOMY_BOUNDARY_REQUEST_SCHEMA_ID, AutonomyBoundaryRequestSchema, type AutonomyBoundaryRequest } from "../lib/autonomy/boundary-request.js";
import { AutonomyBoundaryResultSchema, type AutonomyBoundaryResult } from "../lib/autonomy/boundary-result.js";
import { declareCliOperandSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { caughtErrorMessage } from "../lib/errors.js";
import { commandLine } from "../scripts/integration/spine-refusal.js";
import { describeFault, errandOf, heldErrandOf, jsonSite, NO_ERRAND, openInput, operandSite, optionSite, owned, print, printed, printRequestSchema, readRecorded, readWaiting, type Fault } from "./autonomy-log.js";
import { readInboxCommandInput } from "./inbox-runtime.js";
import { requireArcProjectRoot } from "./shared.js";
import { inboxStdinSites } from "./store-command-input.js";

/** the options of `arc autonomy boundary` as the command line gives them */
export interface AutonomyBoundaryOptions { readonly schema?: boolean; readonly json?: boolean }

/** the input of `arc autonomy boundary`, checked */
export const AutonomyBoundaryInputSchema = z.strictObject({
  boundary: z.enum(["commit", "publish", "merge"]), input: z.string().trim().min(1).optional(), schema: z.boolean().optional(), json: z.boolean().optional(),
}).refine(({ input, schema }) => input === undefined || schema !== true, "Give a JSON request file or - for stdin, or --schema, and not both.");

/** the input schema of this command */
export const autonomyBoundaryCommandInputRegistrations = [
  { commandPath: "autonomy boundary", schema: AutonomyBoundaryInputSchema, schemaFields: { "operand.boundary": "boundary", "operand.input": "input", "option.schema": "schema", "option.json": "json" } },
] as const satisfies readonly CommandInputRegistration[];
/** how this command takes its input where nobody is there to ask */
export const autonomyBoundaryCommandInputPolicyDeclarations = [
  { commandPath: "autonomy boundary", aliases: [], sites: [
    operandSite("boundary", "boundary", "autonomy log entry"),
    declareCliOperandSite("input", { ...owned, acquisition: "optional", schemaField: "input", subprocess: "explicit-stdin",
      automation: { noInput: "preserve-absent", flags: [], acceptedSyntax: ["<file>", "-"] }, mutationBoundary: "autonomy log entry" }),
    optionSite("schema", "schema", "--schema", "output selection"), jsonSite, ...inboxStdinSites,
  ] },
] satisfies readonly CommandInputDeclaration[];

/**
 * ask whether the run in hand may commit, publish or merge now, or print the schema of the request
 * @param boundary - `commit`, `publish` or `merge`
 * @param input - the file that holds the request, `-` for stdin, or nothing where there is nothing to hand over
 */
export async function handleAutonomyBoundary(boundary: string, input: string | undefined, options: AutonomyBoundaryOptions, context?: InteractionContext): Promise<void> {
  const json = options.json === true, parsed = AutonomyBoundaryInputSchema.safeParse({ boundary, input, ...options });
  if (!parsed.success) { emit(faultOf({ fault: "input", message: z.prettifyError(parsed.error) }), json); return; }
  if (parsed.data.schema === true) { printRequestSchema(AUTONOMY_BOUNDARY_REQUEST_SCHEMA_ID); return; }
  const root = requireArcProjectRoot();
  if (root === null) return;
  emit(await ask(root, parsed.data, context).catch((error: unknown) => faultOf({ fault: "handler", message: caughtErrorMessage(error) })), json);
}

async function ask(root: string, { boundary, input }: z.infer<typeof AutonomyBoundaryInputSchema>, context?: InteractionContext): Promise<AutonomyBoundaryResult> {
  const request = await readRequest(input);
  if ("fault" in request) return faultOf(request);
  const opened = await openInput(root, context);
  return "fault" in opened ? faultOf(opened) : describe(await askBoundary(opened, boundary, request), boundary, root);
}

async function readRequest(file: string | undefined): Promise<AutonomyBoundaryRequest | Fault> {
  if (file === undefined) return { schemaVersion: 1 };
  let request: unknown;
  try { request = JSON.parse(await readInboxCommandInput(file)); }
  catch (error) { return { fault: "input", message: `The request can't be read as JSON: ${caughtErrorMessage(error)}` }; }
  const parsed = AutonomyBoundaryRequestSchema.safeParse(request);
  return parsed.success ? parsed.data : { fault: "input", message: `${z.prettifyError(parsed.error)}\nThe form is printed by arc autonomy boundary commit --schema.` };
}

function describe(answer: BoundaryAnswer, boundary: z.infer<typeof AutonomyBoundaryInputSchema>["boundary"], root: string): AutonomyBoundaryResult {
  const operation = "autonomy-boundary";
  if (answer.outcome === "refused") { const { outcome, reason, condition, remedy, errand } = answer; return { operation, outcome, reason, condition, remedy, ...errandOf(errand, root) }; }
  const { errand, state, stop, report, next: { text, command, waiting, generation }, written } = answer;
  const { argv, stdin } = command ?? { argv: null, stdin: undefined };
  // the result's own schema holds each state to the members it can have
  return AutonomyBoundaryResultSchema.parse({ operation, outcome: "answered", ...heldErrandOf(errand, root), boundary, state, stop, report,
    continuation: { text, command: argv, ...stdin === undefined ? {} : { stdin }, waiting: printed(waiting), grantGeneration: generation },
    recorded: written.length === 0 ? null : { entries: written, grant: null } });
}

function faultOf(fault: Fault): AutonomyBoundaryResult { return { operation: "autonomy-boundary", ...NO_ERRAND, ...describeFault("autonomy-boundary", fault) }; }

function emit(result: AutonomyBoundaryResult, json: boolean): void {
  const checked = AutonomyBoundaryResultSchema.parse(result);
  print(checked, json, checked.outcome === "answered" ? read(checked) : null);
}

/** an answer in words, with a label on each part, since only the first is the person's */
function read({ state, report, continuation: { text, command, waiting, ...rest }, recorded }: Extract<AutonomyBoundaryResult, { outcome: "answered" }>): string {
  const stdin = "stdin" in rest ? rest.stdin : undefined;
  return [
    ...report === "" ? [] : [`For the person, whole and unchanged:\n\n${report}`],
    [`For this session: ${state}. ${text}`, ...command === null ? [] : [commandLine({ argv: command, ...stdin === undefined ? {} : { stdin } })], ...readWaiting(waiting)].join("\n"),
    ...recorded === null ? [] : [readRecorded(recorded)],
  ].join("\n\n");
}
