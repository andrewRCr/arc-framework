/** the `arc autonomy` commands that write and show a run's log: each reads its input, calls the library and prints one result */
import { z } from "zod";
import { answerOnRun, type AnswerRefusal, type AnswerResult } from "../lib/autonomy/answer.js";
import type { AutonomyBoundaryResult } from "../lib/autonomy/boundary-result.js";
import type { HeldErrand } from "../lib/autonomy/errand-in-hand.js";
import { describeAutonomyLevel } from "../lib/autonomy/level-rule.js";
import { kindOf } from "../lib/autonomy/log-entries.js";
import { AutonomyAnswerResultSchema, AutonomyNoteResultSchema, AutonomyShowResultSchema, type AutonomyAnswerResult, type AutonomyNoteResult, type AutonomyShowResult } from "../lib/autonomy/log-result.js";
import { noteOnRun, type NoteResult } from "../lib/autonomy/note.js";
import { AUTONOMY_BREAK_OUT_REQUEST_SCHEMA_ID, AUTONOMY_NOTE_REQUEST_SCHEMA_ID, AutonomyBreakOutRequestSchema, AutonomyNoteRequestSchema } from "../lib/autonomy/note-request.js";
import { FIX_ASK_ANSWERS, listWaiting, type WaitingEntry } from "../lib/autonomy/offered-answers.js";
import type { RunLogInput } from "../lib/autonomy/run-log.js";
import { composeRunRecord } from "../lib/autonomy/show-text.js";
import { readRunRecord, type RunRecord } from "../lib/autonomy/show.js";
import { knownFacts } from "../lib/autonomy/standing.js";
import { declareCliOperandSite, declareCliOptionSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { caughtErrorMessage } from "../lib/errors.js";
import { resolveIdentity } from "../lib/git/index.js";
import { createUserIOContext } from "../lib/io-context.js";
import { lookupKernelSchema } from "../lib/kernel/schema/generate.js";
import { EntryIdSchema } from "../lib/store/identity.js";
import type { Remedy } from "../lib/store/refusal.js";
import { StoreImportedError } from "../lib/store/store-imported.js";
import { createProductionSchemaRegistry } from "../production-schema-registry.js";
import { commandLine } from "../scripts/integration/spine-refusal.js";
import { readInboxCommandInput } from "./inbox-runtime.js";
import { openDefaultStore } from "./lifecycle-shared.js";
import { preCutoverBuildSealed } from "./pre-cutover-seal.js";
import { requireArcProjectRoot } from "./shared.js";
import { inboxStdinSites } from "./store-command-input.js";

/** the options of `arc autonomy note` as the command line gives them */
export interface AutonomyNoteOptions { readonly breakOut?: boolean; readonly schema?: boolean; readonly json?: boolean }
/** the options of `arc autonomy answer` as the command line gives them */
export interface AutonomyAnswerOptions { readonly words?: string; readonly changedDirection?: boolean; readonly surprise?: string; readonly completePass?: string; readonly json?: boolean }
/** the options of `arc autonomy show` as the command line gives them */
export interface AutonomyShowOptions { readonly json?: boolean }

/** the input of `arc autonomy note`, checked */
export const AutonomyNoteInputSchema = z.strictObject({ input: z.string().trim().min(1).optional(), breakOut: z.boolean().optional(), schema: z.boolean().optional(), json: z.boolean().optional() })
  .refine(({ input, schema }) => (input === undefined) === (schema === true), "Provide exactly one JSON request file, - for stdin, or --schema.");
/** the input of `arc autonomy answer`, checked. the entry says which choices it takes, so any word passes here */
export const AutonomyAnswerInputSchema = z.strictObject({
  entry: EntryIdSchema,
  choice: z.string().trim().min(1),
  words: z.string().trim().min(1, "Give the person's own words, or - to read them from stdin."),
  changedDirection: z.boolean().optional(),
  surprise: z.string().trim().min(1).optional(),
  completePass: z.string().trim().min(1).optional(),
  json: z.boolean().optional(),
});
/** the input of `arc autonomy show`, checked */
export const AutonomyShowInputSchema = z.strictObject({ workItem: z.string().trim().min(1).optional(), json: z.boolean().optional() });

/** the input schema of each of these commands */
export const autonomyLogCommandInputRegistrations = [
  { commandPath: "autonomy note", schema: AutonomyNoteInputSchema, schemaFields: { "operand.input": "input", "option.break-out": "breakOut", "option.schema": "schema", "option.json": "json" } },
  { commandPath: "autonomy answer", schema: AutonomyAnswerInputSchema, schemaFields: { "operand.entry": "entry", "operand.choice": "choice", "option.words": "words",
    "option.changed-direction": "changedDirection", "option.surprise": "surprise", "option.complete-pass": "completePass", "option.json": "json" } },
  { commandPath: "autonomy show", schema: AutonomyShowInputSchema, schemaFields: { "operand.work-item": "workItem", "option.json": "json" } },
] as const satisfies readonly CommandInputRegistration[];

/** what every site of these commands shares */
export const owned = { schemaOwnership: "owned", cancellation: "not-applicable", subprocess: "none" } as const;
/** how `--json` is declared */
export const jsonSite = declareCliOptionSite("json", { ...owned, acquisition: "machine-mode", schemaField: "json",
  automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] }, mutationBoundary: "output selection" });
/** declare an option that can be left out */
export const optionSite = (name: string, schemaField: string, syntax: string, mutationBoundary: string) => declareCliOptionSite(name, { ...owned, acquisition: "optional", schemaField,
  automation: { noInput: "preserve-absent", flags: [syntax], acceptedSyntax: [syntax] }, mutationBoundary });
/** declare an operand that has to be there */
export const operandSite = (name: string, schemaField: string, mutationBoundary: string) => declareCliOperandSite(name, { ...owned, acquisition: "parser-required", schemaField,
  automation: { noInput: "require-explicit", flags: [], acceptedSyntax: [`<${name}>`] }, mutationBoundary });
/** how each of these commands takes its input where nobody is there to ask */
export const autonomyLogCommandInputPolicyDeclarations = [
  { commandPath: "autonomy note", aliases: [], sites: [
    declareCliOperandSite("input", { ...owned, acquisition: "optional", schemaField: "input", subprocess: "explicit-stdin",
      automation: { noInput: "preserve-absent", flags: [], acceptedSyntax: ["<file>", "-"] }, mutationBoundary: "autonomy log entry" }),
    optionSite("break-out", "breakOut", "--break-out", "autonomy request form"), optionSite("schema", "schema", "--schema", "output selection"), jsonSite, ...inboxStdinSites,
  ] },
  { commandPath: "autonomy answer", aliases: [], sites: [
    operandSite("entry", "entry", "autonomy answer"), operandSite("choice", "choice", "autonomy answer"),
    declareCliOptionSite("words", { ...owned, acquisition: "parser-required", schemaField: "words", subprocess: "explicit-stdin",
      automation: { noInput: "require-explicit", flags: ["--words <text>"], acceptedSyntax: ["--words <text>", "--words -"] }, mutationBoundary: "autonomy answer" }),
    optionSite("changed-direction", "changedDirection", "--changed-direction", "autonomy answer"), optionSite("surprise", "surprise", "--surprise <text>", "autonomy answer"),
    optionSite("complete-pass", "completePass", "--complete-pass <text>", "autonomy answer"), jsonSite, ...inboxStdinSites,
  ] },
  { commandPath: "autonomy show", aliases: [], sites: [
    declareCliOperandSite("work-item", { ...owned, acquisition: "optional", schemaField: "workItem",
      automation: { noInput: "preserve-absent", flags: [], acceptedSyntax: ["<work-item>"] }, mutationBoundary: "output selection" }), jsonSite,
  ] },
] satisfies readonly CommandInputDeclaration[];

/** the members that name an Errand, for a result that has none */
export const NO_ERRAND = { subject: null, checkoutPath: null, generation: null } as const;
type Stage = "input" | "identity" | "handler";
/** what went wrong before the library was asked: where, or what refused */
export type Fault = { readonly fault: Stage; readonly message: string } | { readonly fault: "refused"; readonly reason: string; readonly condition: string; readonly remedy: Remedy };

/** open the run's log for a write, or say what stands in the way before any Errand is looked for */
export async function openInput(root: string, context: InteractionContext | undefined): Promise<RunLogInput | Fault> {
  if (await preCutoverBuildSealed(root)) return { fault: "refused", reason: "store-imported", condition: "This build of ARC can no longer change this checkout's state.", remedy: { text: new StoreImportedError().message } };
  const { exec } = createUserIOContext(context?.subprocess), identity = await resolveIdentity({ exec });
  if (!identity) return { fault: "identity", message: "No identity resolved. Set arc.identity, then retry." };
  return { store: openDefaultStore(root, exec), checkoutRoot: root, exec, identity, now: () => new Date(), random: Math.random };
}

/**
 * log one thing a session did or has to ask about, or print the schema of its request
 * @param input - the file that holds the request, or `-` for stdin
 */
export async function handleAutonomyNote(input: string | undefined, options: AutonomyNoteOptions, context?: InteractionContext): Promise<void> {
  const json = options.json === true, parsed = AutonomyNoteInputSchema.safeParse({ input, ...options });
  if (!parsed.success) { emitNote(noteFault({ fault: "input", message: z.prettifyError(parsed.error) }), json); return; }
  const { input: file, breakOut } = parsed.data;
  if (file === undefined) { printRequestSchema(breakOut === true ? AUTONOMY_BREAK_OUT_REQUEST_SCHEMA_ID : AUTONOMY_NOTE_REQUEST_SCHEMA_ID); return; }
  const root = requireArcProjectRoot();
  if (root === null) return;
  emitNote(await logNote(root, file, breakOut === true, context).catch((error: unknown) => noteFault({ fault: "handler", message: caughtErrorMessage(error) })), json);
}

/** print a request's registered schema as JSON */
export function printRequestSchema(id: string): void {
  const registered = lookupKernelSchema(createProductionSchemaRegistry(), id);
  if (registered.status !== "found") throw new Error(`The request schema ${id} is not registered`);
  process.stdout.write(`${JSON.stringify({ rootId: registered.schema.$id, schemas: { [id]: registered.schema } })}\n`);
}

async function logNote(root: string, file: string, breakOut: boolean, context?: InteractionContext): Promise<AutonomyNoteResult> {
  let request: unknown;
  try { request = JSON.parse(await readInboxCommandInput(file)); }
  catch (error) { return noteFault({ fault: "input", message: `The request can't be read as JSON: ${caughtErrorMessage(error)}` }); }
  const parsed = (breakOut ? AutonomyBreakOutRequestSchema : AutonomyNoteRequestSchema).safeParse(request);
  if (!parsed.success) return noteFault({ fault: "input", message: `${z.prettifyError(parsed.error)}\nThe form is printed by arc autonomy note ${breakOut ? "--break-out " : ""}--schema.` });
  const opened = await openInput(root, context);
  return "fault" in opened ? noteFault(opened) : describeNote(await noteOnRun(opened, parsed.data), root, { breakOut, asksForFixes: "kind" in parsed.data && parsed.data.kind === "ask" && parsed.data.releasesFixes === true });
}

function describeNote(noted: NoteResult, root: string, { breakOut, asksForFixes }: { readonly breakOut: boolean; readonly asksForFixes: boolean }): AutonomyNoteResult {
  const operation = "autonomy-note";
  if (noted.outcome === "refused") { const { errand, ...refusal } = noted; return { operation, ...errandOf(errand, root), ...refusal }; }
  const { errand, entry, kind, report, waiting } = noted, asks = waiting.length > 0;
  return { operation, outcome: "noted", ...heldErrandOf(errand, root), report, recorded: { entries: [{ id: entry, ...kind }], grant: null },
    continuation: asks ? { text: `${breakOut ? "Show the person the report whole and unchanged." : "Show the person the report whole and unchanged, and put the ask you compose below it."} ${RECORD}${asksForFixes ? ` ${FIX_ASK_ANSWERS}` : ""}${
      waiting.length > 1 ? " One reply can answer more than one of these." : ""}`, waiting: printed(waiting), grantGeneration: null } : null };
}
const RECORD = "Before you act on what they say, record it: run the command for their choice, with their own words on stdin. Nothing is released before then.";

/**
 * record what a person said to a stop or a provisional decision
 * @param entry - the ID of that stop or decision
 * @param choice - the choice they made
 */
export async function handleAutonomyAnswer(entry: string, choice: string, options: AutonomyAnswerOptions, context?: InteractionContext): Promise<void> {
  const json = options.json === true, parsed = AutonomyAnswerInputSchema.safeParse({ entry, choice, ...options });
  if (!parsed.success) { emitAnswer(answerFault({ fault: "input", message: z.prettifyError(parsed.error) }), json); return; }
  const root = requireArcProjectRoot();
  if (root === null) return;
  emitAnswer(await logAnswer(root, parsed.data, context).catch((error: unknown) => answerFault({ fault: "handler", message: caughtErrorMessage(error) })), json);
}

async function logAnswer(root: string, input: z.infer<typeof AutonomyAnswerInputSchema>, context?: InteractionContext): Promise<AutonomyAnswerResult> {
  const words = (input.words === "-" ? await readInboxCommandInput("-") : input.words).trim();
  if (words === "") return answerFault({ fault: "input", message: "The person's words are empty, so there is nothing to record." });
  const opened = await openInput(root, context);
  if ("fault" in opened) return answerFault(opened);
  return describeAnswer(await answerOnRun(opened, { entry: input.entry, choice: input.choice, words, changedDirection: input.changedDirection === true,
    surprise: input.surprise ?? null, completePass: input.completePass ?? null }), root);
}

function describeAnswer(given: AnswerResult, root: string): AutonomyAnswerResult {
  const operation = "autonomy-answer";
  if (given.outcome === "refused") return { operation, ...refusedAnswer(given, root) };
  const { errand, written, grant, next, waiting, generation } = given;
  return { operation, outcome: "answered", ...heldErrandOf(errand, root), report: "", continuation: { text: next, waiting: printed(waiting), grantGeneration: generation },
    recorded: { entries: written.map(entry => ({ id: entry.id, type: entry.type, kind: kindOf(entry) })), grant } };
}

function refusedAnswer({ errand, offered, answered, waiting, ...refusal }: AnswerRefusal, root: string) {
  return { ...errandOf(errand, root), ...refusal, ...offered === undefined ? {} : { offered: offered.map(({ choice, command }) => ({ choice, command: [...command] })) },
    ...answered === undefined ? {} : { answered: answered.map(said => ({ id: said.id, choice: said.choice, text: said.text, changedDirection: said.changedDirection, surprise: said.surprise,
      ...said.completePass === undefined ? {} : { completePass: said.completePass }, ..."grant" in said ? { grant: said.grant } : {} })) }, ...waiting === undefined ? {} : { waiting: printed(waiting) } };
}

/**
 * show the whole record of a work item's run
 * @param workItem - its slug or UID, or nothing for the Errand of this checkout
 */
export async function handleAutonomyShow(workItem: string | undefined, options: AutonomyShowOptions, context?: InteractionContext): Promise<void> {
  const json = options.json === true, operation = "autonomy-show", parsed = AutonomyShowInputSchema.safeParse({ workItem, ...options });
  const failed = (stage: Stage, message: string): AutonomyShowResult => ({ operation, outcome: "error", error: { code: `locus.${operation}.${stage}`, message } });
  if (!parsed.success) { emitShow(failed("input", z.prettifyError(parsed.error)), json); return; }
  const root = requireArcProjectRoot();
  if (root === null) return;
  const read = async (): Promise<AutonomyShowResult> => {
    const { exec } = createUserIOContext(context?.subprocess), identity = await resolveIdentity({ exec });
    const shown = await readRunRecord({ store: openDefaultStore(root, exec), checkoutRoot: root, exec, identity: identity ?? null, workItem: parsed.data.workItem ?? null });
    return shown.outcome === "refused" ? { operation, ...shown } : { operation, outcome: "shown", ...projectRecord(shown), report: composeRunRecord(shown) };
  };
  emitShow(await read().catch((error: unknown) => failed("handler", caughtErrorMessage(error))), json);
}

/** the same record as data, with every stored version of the grant and every entry of the log */
function projectRecord({ workItem, level, standing, grantText, otherVersions, log }: RunRecord): Omit<Extract<AutonomyShowResult, { outcome: "shown" }>, "operation" | "outcome" | "report"> {
  const { records: { grant }, owed, run } = standing, standingText = grantText ?? "";
  const own = grant.status === "none" ? [] : [{ ...grant, text: standingText }];
  return { workItem, level: level === null ? null : describeAutonomyLevel(level),
    grant: { state: standing.state, run,
      ...standing.state === "none" ? { because: standing.because } : {},
      ...standing.state === "suspended" ? { changed: [...standing.changed], suspensions: standing.logged.map(({ id }) => id) } : {},
      ...standing.state === "in-conflict" || standing.state === "unreadable" ? { condition: standing.condition, remedy: standing.remedy } : {},
      versions: [...own, ...otherVersions].map(each => each.status === "whole" ? { status: each.status, grant: each.grant } : { status: each.status, condition: each.condition, text: each.text }) },
    log: { waiting: workItem.finished ? [] : printed(listWaiting(knownFacts(owed))),
      entries: log.map(({ id, at, entry, grant: of, text }) => ({ id, at, entry: entry === null ? null : { ...entry }, ...of === undefined ? {} : { grant: of }, ...entry === null ? { text } : {} })) } };
}

/** what waits for an answer, as a result holds it */
export const printed = (waiting: readonly WaitingEntry[]) => waiting.map(({ entry, about, recommendation, answers }) => ({ entry, about, ...recommendation === undefined ? {} : { recommendation }, answers: answers.map(({ choice, command }) => ({ choice, command: [...command] })) }));

/** the members that name the Errand a checkout holds */
export function heldErrandOf({ record: { slug, claimId } }: HeldErrand, checkoutPath: string) {
  return { subject: { kind: "errand" as const, slug, claimId }, checkoutPath, generation: `errand-v1/${slug}/${claimId}` };
}
/** the same, where there may be none */
export function errandOf(errand: HeldErrand | null, checkoutPath: string) { return errand === null ? NO_ERRAND : heldErrandOf(errand, checkoutPath); }

function noteFault(fault: Fault): AutonomyNoteResult { return { operation: "autonomy-note", ...NO_ERRAND, ...describeFault("autonomy-note", fault) }; }
function answerFault(fault: Fault): AutonomyAnswerResult { return { operation: "autonomy-answer", ...NO_ERRAND, ...describeFault("autonomy-answer", fault) }; }
/** a fault as the members of a result */
export function describeFault<Operation extends string>(operation: Operation, fault: Fault) {
  if (fault.fault === "refused") { const { fault: outcome, ...refusal } = fault; return { outcome, ...refusal }; }
  const code: `locus.${Operation}.${Stage}` = `locus.${operation}.${fault.fault}`;
  return { outcome: "error" as const, error: { code, message: fault.message } };
}

function emitNote(result: AutonomyNoteResult, json: boolean): void {
  const checked = AutonomyNoteResultSchema.parse(result);
  print(checked, json, checked.outcome === "noted" ? readWritten(checked) : null);
}
function emitAnswer(result: AutonomyAnswerResult, json: boolean): void {
  const checked = AutonomyAnswerResultSchema.parse(result);
  if (checked.outcome === "answered") { print(checked, json, readWritten(checked)); return; }
  print(checked, json, null, checked.outcome === "error" ? [] : [
    ...(checked.answered ?? []).map(({ id, choice, text }) => `The answer it has, ${id}: ${choice}. In the person's words: ${JSON.stringify(text)}`),
    ...(checked.offered ?? []).map(({ command }) => `- ${commandLine({ argv: command })}`), ...readWaiting(checked.waiting ?? [])]);
}
function emitShow(result: AutonomyShowResult, json: boolean): void {
  const checked = AutonomyShowResultSchema.parse(result);
  print(checked, json, checked.outcome === "shown" ? checked.report : null);
}

/** a written result in words, with a label on each part, since only the first is the person's */
function readWritten({ report, continuation, recorded: { entries, grant } }: Pick<Extract<AutonomyNoteResult, { outcome: "noted" }>, "report" | "continuation" | "recorded">): string {
  return [
    ...report === "" ? [] : [`For the person, whole and unchanged:\n\n${report}`],
    ...continuation === null ? [] : [[`For this session: ${continuation.text}`, ...readWaiting(continuation.waiting)].join("\n")],
    readRecorded({ entries, grant }),
  ].join("\n\n");
}

/** what was written, in words */
export function readRecorded({ entries, grant }: Extract<AutonomyNoteResult, { outcome: "noted" }>["recorded"]): string {
  return `Recorded: ${entries.map(({ id, type, kind }) => `${id} (${type}: ${kind})`).join(", ")}${grant === null ? "" : `, and the grant ${grant.id} now has the generation ${grant.generation}`}`;
}

/** what waits for an answer, in words, with the command for each answer */
export function readWaiting(waiting: readonly { readonly entry: string; readonly about: string; readonly recommendation?: string | undefined; readonly answers: readonly { readonly command: string[] }[] }[]): string[] {
  return waiting.flatMap(({ entry, about, recommendation, answers }) => [`- ${entry}: ${about.replace(/\s+/gu, " ")}`,
    ...recommendation === undefined ? [] : [`  Recommended: ${recommendation.replace(/\s+/gu, " ")}`], ...answers.map(({ command }) => `  ${commandLine({ argv: command })}`)]);
}

/** print one result: its JSON, or what is read in its place. only one that did what was asked exits with 0 */
export function print(result: AutonomyNoteResult | AutonomyAnswerResult | AutonomyShowResult | AutonomyBoundaryResult, json: boolean, reading: string | null, more: readonly string[] = []): void {
  const failure = result.outcome === "refused" ? `${result.condition} ${result.remedy.text}` : result.outcome === "error" ? `${result.error.message} Correct this, then retry.` : "";
  (json || reading !== null ? process.stdout : process.stderr).write(`${json ? JSON.stringify(result) : reading ?? [failure, ...more].join("\n")}\n`);
  process.exitCode = reading === null ? 1 : 0;
}
