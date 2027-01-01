/** the `arc autonomy` commands: each reads its input, calls the library and prints one result */
import { z } from "zod";
import { endErrandGrant, type EndResult } from "../lib/autonomy/end.js";
import { raiseEntryGrants, withdrawEntryGrants, type EntriesRaiseResult, type EntriesWithdrawResult } from "../lib/autonomy/entry-grants.js";
import type { HeldErrand } from "../lib/autonomy/errand-in-hand.js";
import type { AutonomyLogFacts, AutonomyLogReading } from "../lib/autonomy/log-reading.js";
import { raiseErrandGrant, type RaiseInput, type RaiseResult } from "../lib/autonomy/raise.js";
import { knownFacts } from "../lib/autonomy/standing.js";
import { AutonomyEntriesResultSchema, AutonomySetResultSchema, type AutonomyEntriesResult, type AutonomySetResult } from "../lib/autonomy/set-result.js";
import { declareCliOperandSite, declareCliOptionSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";
import { caughtErrorMessage } from "../lib/errors.js";
import { resolveIdentity } from "../lib/git/index.js";
import { createUserIOContext } from "../lib/io-context.js";
import type { Remedy } from "../lib/store/refusal.js";
import { StoreImportedError } from "../lib/store/store-imported.js";
import { readInboxCommandInput } from "./inbox-runtime.js";
import { openDefaultStore } from "./lifecycle-shared.js";
import { preCutoverBuildSealed } from "./pre-cutover-seal.js";
import { requireArcProjectRoot } from "./shared.js";
import { inboxStdinSites } from "./store-command-input.js";

/** the options of `arc autonomy set` as the command line gives them */
export interface AutonomySetOptions { readonly entries?: readonly string[]; readonly plan?: string; readonly reviewSource?: string; readonly move?: boolean; readonly confirm?: string; readonly json?: boolean }

/** the input of `arc autonomy set`, checked. an ID that is no digest is only one that matches nothing */
export const AutonomySetInputSchema = z.strictObject({
  level: z.enum(["merge-ready", "task"]),
  entries: z.array(z.string().trim().min(1)).min(1).optional(),
  plan: z.string().trim().min(1, "Name a file that holds the plan, or - for stdin.").optional(),
  reviewSource: z.string().trim().min(1).optional(),
  move: z.boolean().optional(),
  confirm: z.string().trim().min(1).optional(),
  json: z.boolean().optional(),
}).refine(({ level, plan, reviewSource, move, confirm }) => level !== "task" || [plan, reviewSource, move, confirm].every(given => given === undefined),
  "arc autonomy set task ends a run, or takes an approval back, as it is. It takes no plan, no reviewer, no move and no ID. Run it with none of them.")
  .refine(({ entries, plan, move }) => entries === undefined || [plan, move].every(given => given === undefined),
    "An entry has no plan and runs in no clone until it starts. Run --entries with no --plan and no --move.");

/** the input schema of each `arc autonomy` command */
export const autonomyCommandInputRegistrations = [{
  commandPath: "autonomy set", schema: AutonomySetInputSchema,
  schemaFields: { "operand.level": "level", "option.entries": "entries", "option.plan": "plan", "option.review-source": "reviewSource", "option.move": "move", "option.confirm": "confirm", "option.json": "json" },
}] as const satisfies readonly CommandInputRegistration[];

const owned = { schemaOwnership: "owned", cancellation: "not-applicable", subprocess: "none" } as const;
/** how each `arc autonomy` command takes its input where nobody is there to ask */
export const autonomyCommandInputPolicyDeclarations = [{
  commandPath: "autonomy set", aliases: [], sites: [
    declareCliOperandSite("level", { ...owned, acquisition: "parser-required", schemaField: "level",
      automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["<level>"] }, mutationBoundary: "autonomy level selection" }),
    declareCliOptionSite("entries", { ...owned, acquisition: "optional", schemaField: "entries",
      automation: { noInput: "preserve-absent", flags: ["--entries <ids...>"], acceptedSyntax: ["--entries <ids...>"] }, mutationBoundary: "autonomy entry selection" }),
    declareCliOptionSite("plan", { ...owned, acquisition: "optional", schemaField: "plan", subprocess: "explicit-stdin",
      automation: { noInput: "preserve-absent", flags: ["--plan <file>"], acceptedSyntax: ["--plan <file>", "--plan -"] }, mutationBoundary: "autonomy confirmation text" }),
    declareCliOptionSite("review-source", { ...owned, acquisition: "optional", schemaField: "reviewSource",
      automation: { noInput: "preserve-absent", flags: ["--review-source <id>"], acceptedSyntax: ["--review-source <id>"] }, mutationBoundary: "autonomy confirmation text" }),
    declareCliOptionSite("move", { ...owned, acquisition: "optional", schemaField: "move",
      automation: { noInput: "preserve-absent", flags: ["--move"], acceptedSyntax: ["--move"] }, mutationBoundary: "autonomy confirmation text" }),
    declareCliOptionSite("confirm", { ...owned, acquisition: "protected-confirmation", schemaField: "confirm",
      automation: { noInput: "require-authority", flags: ["--confirm <id>"], acceptedSyntax: ["--confirm <id>"] }, mutationBoundary: "autonomy grant write" }),
    declareCliOptionSite("json", { ...owned, acquisition: "machine-mode", schemaField: "json",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] }, mutationBoundary: "output selection" }),
    ...inboxStdinSites,
  ],
}] satisfies readonly CommandInputDeclaration[];

const NO_ERRAND = { operation: "autonomy-set", subject: null, checkoutPath: null, generation: null } as const;

/**
 * give, resume, move or end the run of the Errand this checkout holds, or approve entries of the person's own queue and take that back
 * @param level - the level asked for
 */
export async function handleAutonomySet(level: string, options: AutonomySetOptions, context?: InteractionContext): Promise<void> {
  const json = options.json === true, parsed = AutonomySetInputSchema.safeParse({ level, ...options });
  if (!parsed.success) { emit(failed("input", z.prettifyError(parsed.error)), json); return; }
  const root = requireArcProjectRoot();
  if (root === null) return;
  emit(await setLevel(root, parsed.data, context).catch((error: unknown) => failed("handler", caughtErrorMessage(error))), json);
}

type SetInput = z.infer<typeof AutonomySetInputSchema>;
type SetResult = AutonomySetResult | AutonomyEntriesResult;

async function setLevel(root: string, input: SetInput, context?: InteractionContext): Promise<SetResult> {
  if (await preCutoverBuildSealed(root)) return refused("store-imported", "This build of ARC can no longer change this checkout's state.", { text: new StoreImportedError().message });
  const { exec } = createUserIOContext(context?.subprocess), identity = await resolveIdentity({ exec });
  if (!identity) return failed("identity", "No identity resolved. Set arc.identity, then retry.");
  const run = { store: openDefaultStore(root, exec), checkoutRoot: root, identity, now: () => new Date(), random: Math.random };
  const { entries } = input;
  if (entries !== undefined) return input.level === "task" ? describeWithdrawal(await withdrawEntryGrants({ ...run, entries }))
    : describeApproval(await raiseEntryGrants({ ...run, exec, entries, reviewSource: input.reviewSource ?? null, confirm: input.confirm ?? null }), { ...input, entries });
  return input.level === "task" ? describeEnd(await endErrandGrant(run), root) : setMergeReady({ ...run, exec }, input);
}

async function setMergeReady(run: Pick<RaiseInput, "store" | "checkoutRoot" | "exec" | "identity" | "now" | "random">, input: SetInput): Promise<AutonomySetResult> {
  const plan = input.plan === undefined ? null : await readInboxCommandInput(input.plan);
  if (plan?.trim() === "") return failed("input", "The plan is empty. Give its text, or leave --plan out.");
  const raised = await raiseErrandGrant({ ...run, plan, reviewSource: input.reviewSource ?? null, move: input.move === true, confirm: input.confirm ?? null });
  return describeRaise(raised, run.checkoutRoot, input);
}

function describeEnd(ended: EndResult, checkoutPath: string): AutonomySetResult {
  if (ended.outcome === "refused") return refused(ended.reason, ended.condition, ended.remedy, ended.errand === null ? undefined : errandOf(ended.errand, checkoutPath));
  const { record: { slug } } = ended.errand, errand = { operation: "autonomy-set" as const, ...errandOf(ended.errand, checkoutPath), owed: countOwed(ended.owed) };
  if (ended.outcome === "none-stands") return { ...errand, outcome: "idempotent", recommendedPromptText: `No grant stands on Errand ${slug}, so there was none to end and nothing was written.${sayOwed(errand.owed)}` };
  const { grants, run } = ended;
  return { ...errand, outcome: "applied", change: "ended", grants: [...grants], run, recommendedPromptText: `The run of Errand ${slug} has ended, and the Errand keeps the stops it has without a grant.${
    run.here ? "" : ` It ran in the clone ${run.clone}, which learns of this at its next sync, once this clone has synced too. Until then that clone can go on.`}${sayOwed(errand.owed)}` };
}

/** count what is owed by the entries this build knows, and the entries it can't read */
function countOwed(reading: AutonomyLogReading): { stops: number; decisions: number; unread: number } {
  const { unansweredStops, owedDecisions }: AutonomyLogFacts = knownFacts(reading);
  return { stops: unansweredStops.length, decisions: owedDecisions.length, unread: reading.status === "whole" ? 0 : reading.unknown.length };
}

function sayOwed({ stops, decisions, unread }: ReturnType<typeof countOwed>): string {
  const still = stops + decisions === 0 ? "" : ` It still owes an answer to ${stops} ${stops === 1 ? "stop" : "stops"} and ${decisions} provisional ${decisions === 1 ? "decision" : "decisions"}, which this does not settle.`;
  return unread === 0 ? still : `${still} This version of ARC can't read ${unread === 1 ? "an entry" : `${unread} entries`} of its log, which can hold more. Update ARC to see.`;
}

function describeRaise(raised: RaiseResult, checkoutPath: string, input: SetInput): AutonomySetResult {
  if (raised.outcome === "refused") return refused(raised.reason, raised.condition, raised.remedy, raised.errand === null ? undefined : errandOf(raised.errand, checkoutPath));
  const errand = { operation: "autonomy-set" as const, ...errandOf(raised.errand, checkoutPath) };
  if (raised.outcome === "confirmation-required") {
    // the plan alone keeps the stops the Errand has with no run, so a run that stands has to end
    const question = describeQuestion(raised, input), alone = input.plan === undefined || !raised.stands ? "" : `\n\nIf they approve the plan alone, run: ${["arc", "autonomy", "set", "task", ...input.json === true ? ["--json"] : []].join(" ")}`;
    return { ...errand, ...question, recommendedPromptText: question.recommendedPromptText + alone, destructiveEffect: "hand over publication and review spend for this Errand" };
  }
  const { slug } = raised.errand.record, { grant: { id, level, clone, generation, spanStart } } = raised, grant = { id, level, clone, generation, spanStart };
  const owed = countOwed({ status: "whole", ...raised.owed }), applied = { ...errand, outcome: "applied" as const, grant, owed };
  if (raised.outcome === "resumed") return { ...applied, change: "resumed", answered: { suspensions: [...raised.suspensions], stops: [...raised.stops] },
    recommendedPromptText: `The run of Errand ${slug} goes on under the grant it has.${sayOwed(owed)}` };
  const { replaced, movedFrom } = raised;
  if (movedFrom !== null && replaced !== null) return { ...applied, change: "moved", replaced, from: movedFrom,
    recommendedPromptText: `The run of Errand ${slug} is in this clone now, and goes on to the merge ask. The clone ${movedFrom} learns of this at its next sync, once this clone has synced too.${sayOwed(owed)}` };
  return { ...applied, change: "given", replaced, recommendedPromptText: `Errand ${slug} has its grant for a run to the merge ask.${sayOwed(owed)}` };
}

/** the question as it is printed, with the call to make on a yes, for an Errand and for queue entries alike */
function describeQuestion({ because, confirmation, preflight }: Pick<Extract<RaiseResult, { outcome: "confirmation-required" }>, "because" | "confirmation" | "preflight">, input: SetInput) {
  const why = because === "records-changed" ? `Nothing was written: ${input.entries === undefined ? "the Errand's grant or its log" : "the queue or an approval of one of its entries"} changed while this ran. ` : BECAUSE[because];
  return { outcome: "confirmation-required" as const, because, confirmation, preflight: { commands: [...preflight.commands], unusable: [...preflight.unusable], text: preflight.text },
    recommendedPromptText: `${why}Show the person the confirmation's text whole and unchanged, with the pre-flight beside it. On their explicit yes to that text${
      input.plan === "-" ? ", with the same plan on stdin" : ""}, run: ${retry(input, confirmation.id)}` };
}

const BECAUSE = {
  "not-answered": "",
  "text-changed": "Nothing was written: the ID given is not for this text. Something it covers has changed since, or the ID was for other work. ",
} as const;

function describeApproval(raised: EntriesRaiseResult, input: SetInput & { readonly entries: string[] }): SetResult {
  if (raised.outcome === "refused") return refused(raised.reason, raised.condition, raised.remedy);
  if (raised.outcome === "confirmation-required") return { ...NO_ERRAND, ...describeQuestion(raised, input), entries: input.entries, replaces: [...raised.replaces],
    destructiveEffect: "hand over publication and review spend for each of these entries" };
  const grants = raised.grants.map(({ id, level, source: [{ entry, version }] }) => ({ entry, version, id, level })), replaced = [...raised.replaced];
  return { ...NO_ERRAND, outcome: "applied", change: "approved", grants, replaced, recommendedPromptText: [
    `${grants.length === 1 ? "This queued entry has its grant" : "These queued entries have their grants"} for a run to the merge ask:`,
    grants.map(({ entry, version, id, level }) => `- Entry ${entry} at version ${version}: grant ${id}, ${level}`).join("\n"),
    ...replaced.length === 0 ? [] : [`This replaced what stood on ${nameEntries(replaced)}.`]].join("\n\n") };
}

function describeWithdrawal(taken: EntriesWithdrawResult): SetResult {
  if (taken.outcome === "refused") return refused(taken.reason, taken.condition, taken.remedy);
  const withdrawn = [...taken.withdrawn], without = [...taken.without];
  if (withdrawn.length === 0) return { ...NO_ERRAND, outcome: "idempotent", without, recommendedPromptText: `No approval stood on ${nameEntries(without)}, so there was none to take back and nothing was written.` };
  return { ...NO_ERRAND, outcome: "applied", change: "withdrawn", withdrawn, without, recommendedPromptText: `The approval of ${nameEntries(withdrawn)} is taken back. An entry that is queued keeps its place.${
    without.length === 0 ? "" : ` No approval stood on ${nameEntries(without)}.`}` };
}

function nameEntries(ids: readonly string[]): string { return `${ids.length === 1 ? "entry" : "entries"} ${ids.join(", ")}`; }

function retry({ level, entries, plan, reviewSource, move, json }: SetInput, id: string): string {
  const words = ["arc", "autonomy", "set", level, ...entries === undefined ? [] : ["--entries", ...entries], ...plan === undefined ? [] : ["--plan", plan], ...reviewSource === undefined ? [] : ["--review-source", reviewSource],
    ...move === true ? ["--move"] : [], "--confirm", id, ...json === true ? ["--json"] : []];
  return words.map(word => /^[A-Za-z0-9_./:@+-]+$/u.test(word) ? word : `'${word.replaceAll("'", `'"'"'`)}'`).join(" ");
}

function errandOf({ record: { slug, claimId } }: HeldErrand, checkoutPath: string) {
  return { subject: { kind: "errand" as const, slug, claimId }, checkoutPath, generation: `errand-v1/${slug}/${claimId}` };
}

function refused(reason: string, condition: string, remedy: Remedy, errand?: ReturnType<typeof errandOf>): AutonomySetResult {
  return { ...NO_ERRAND, ...errand, outcome: "refused", reason, condition, remedy, recommendedPromptText: `${condition} ${remedy.text}` };
}

function failed(stage: "input" | "identity" | "handler", message: string): AutonomySetResult {
  return { ...NO_ERRAND, outcome: "error", error: { code: `locus.autonomy-set.${stage}`, message }, recommendedPromptText: `${message} Correct this, then retry.` };
}

const PrintedSchema = z.union([AutonomySetResultSchema, AutonomyEntriesResultSchema]);

/** print one result: its JSON, or what a person reads. as with the Errand commands, one that was applied or had nothing left to do exits with 0 */
function emit(result: SetResult, json: boolean): void {
  const checked = PrintedSchema.parse(result), applied = checked.outcome === "applied" || checked.outcome === "idempotent";
  const reading = checked.outcome === "confirmation-required" ? [checked.confirmation.text, "---", checked.preflight.text, checked.recommendedPromptText].join("\n\n") : checked.recommendedPromptText;
  (json || applied ? process.stdout : process.stderr).write(`${json ? JSON.stringify(checked) : reading}\n`);
  process.exitCode = applied ? 0 : 1;
}
