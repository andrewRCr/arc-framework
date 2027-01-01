/** the `arc autonomy` commands: each reads its input, calls the library and prints one result */
import { z } from "zod";
import { raiseErrandGrant, type RaiseResult } from "../lib/autonomy/raise.js";
import { AutonomySetResultSchema, type AutonomySetResult } from "../lib/autonomy/set-result.js";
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
export interface AutonomySetOptions { readonly plan?: string; readonly reviewSource?: string; readonly confirm?: string; readonly json?: boolean }

/** the input of `arc autonomy set`, checked. an ID that is no digest is only one that matches nothing */
export const AutonomySetInputSchema = z.strictObject({
  level: z.enum(["merge-ready", "task"]),
  plan: z.string().trim().min(1, "Name a file that holds the plan, or - for stdin.").optional(),
  reviewSource: z.string().trim().min(1).optional(),
  confirm: z.string().trim().min(1).optional(),
  json: z.boolean().optional(),
});

/** the input schema of each `arc autonomy` command */
export const autonomyCommandInputRegistrations = [{
  commandPath: "autonomy set", schema: AutonomySetInputSchema,
  schemaFields: { "operand.level": "level", "option.plan": "plan", "option.review-source": "reviewSource", "option.confirm": "confirm", "option.json": "json" },
}] as const satisfies readonly CommandInputRegistration[];

const owned = { schemaOwnership: "owned", cancellation: "not-applicable", subprocess: "none" } as const;
/** how each `arc autonomy` command takes its input where nobody is there to ask */
export const autonomyCommandInputPolicyDeclarations = [{
  commandPath: "autonomy set", aliases: [], sites: [
    declareCliOperandSite("level", { ...owned, acquisition: "parser-required", schemaField: "level",
      automation: { noInput: "require-explicit", flags: [], acceptedSyntax: ["<level>"] }, mutationBoundary: "autonomy level selection" }),
    declareCliOptionSite("plan", { ...owned, acquisition: "optional", schemaField: "plan", subprocess: "explicit-stdin",
      automation: { noInput: "preserve-absent", flags: ["--plan <file>"], acceptedSyntax: ["--plan <file>", "--plan -"] }, mutationBoundary: "autonomy confirmation text" }),
    declareCliOptionSite("review-source", { ...owned, acquisition: "optional", schemaField: "reviewSource",
      automation: { noInput: "preserve-absent", flags: ["--review-source <id>"], acceptedSyntax: ["--review-source <id>"] }, mutationBoundary: "autonomy confirmation text" }),
    declareCliOptionSite("confirm", { ...owned, acquisition: "protected-confirmation", schemaField: "confirm",
      automation: { noInput: "require-authority", flags: ["--confirm <id>"], acceptedSyntax: ["--confirm <id>"] }, mutationBoundary: "autonomy grant write" }),
    declareCliOptionSite("json", { ...owned, acquisition: "machine-mode", schemaField: "json",
      automation: { noInput: "same", flags: ["--json"], acceptedSyntax: [] }, mutationBoundary: "output selection" }),
    ...inboxStdinSites,
  ],
}] satisfies readonly CommandInputDeclaration[];

const NO_ERRAND = { operation: "autonomy-set", subject: null, checkoutPath: null, generation: null } as const;

/**
 * ask for a run of the Errand this checkout holds, or give it on an answer to the exact text
 * @param level - the level asked for
 */
export async function handleAutonomySet(level: string, options: AutonomySetOptions, context?: InteractionContext): Promise<void> {
  const json = options.json === true, parsed = AutonomySetInputSchema.safeParse({ level, ...options });
  if (!parsed.success) { emit(failed("input", z.prettifyError(parsed.error)), json); return; }
  if (parsed.data.level === "task") {
    emit(refused("level-not-built", "This version of ARC can give a grant and can't end one yet, so it takes no arc autonomy set task.",
      { text: "Ask for a run with arc autonomy set merge-ready." }), json);
    return;
  }
  const root = requireArcProjectRoot();
  if (root === null) return;
  emit(await setMergeReady(root, parsed.data, context).catch((error: unknown) => failed("handler", caughtErrorMessage(error))), json);
}

async function setMergeReady(root: string, input: z.infer<typeof AutonomySetInputSchema>, context?: InteractionContext): Promise<AutonomySetResult> {
  if (await preCutoverBuildSealed(root)) return refused("store-imported", "This build of ARC can no longer change this checkout's state.", { text: new StoreImportedError().message });
  const { exec } = createUserIOContext(context?.subprocess), identity = await resolveIdentity({ exec });
  if (!identity) return failed("identity", "No identity resolved. Set arc.identity, then retry.");
  const store = openDefaultStore(root, exec);
  const plan = input.plan === undefined ? null : await readInboxCommandInput(input.plan);
  if (plan?.trim() === "") return failed("input", "The plan is empty. Give its text, or leave --plan out.");
  const raised = await raiseErrandGrant({ store, checkoutRoot: root, exec, identity, plan, reviewSource: input.reviewSource ?? null, confirm: input.confirm ?? null,
    now: () => new Date(), random: Math.random });
  return describeRaise(raised, root, input);
}

function describeRaise(raised: RaiseResult, checkoutPath: string, input: z.infer<typeof AutonomySetInputSchema>): AutonomySetResult {
  if (raised.outcome === "refused") return refused(raised.reason, raised.condition, raised.remedy, raised.errand === null ? undefined : errandOf(raised.errand, checkoutPath));
  const errand = { operation: "autonomy-set" as const, ...errandOf(raised.errand, checkoutPath) };
  if (raised.outcome === "applied") {
    const { grant: { id, level, clone, generation, spanStart }, replaced, owed } = raised, stops = owed.unansweredStops.length, decisions = owed.owedDecisions.length;
    return { ...errand, outcome: "applied", grant: { id, level, clone, generation, spanStart }, replaced, owed: { stops, decisions },
      recommendedPromptText: `Errand ${raised.errand.record.slug} has its grant for a run to the merge ask.${stops + decisions === 0 ? ""
        : ` It still owes an answer to ${stops} ${stops === 1 ? "stop" : "stops"} and ${decisions} provisional ${decisions === 1 ? "decision" : "decisions"}, which the grant does not settle.`}` };
  }
  const { because, confirmation, preflight } = raised;
  return { ...errand, outcome: "confirmation-required", because, destructiveEffect: "hand over publication and review spend for this Errand", confirmation,
    preflight: { commands: [...preflight.commands], unusable: [...preflight.unusable], text: preflight.text },
    recommendedPromptText: `${BECAUSE[because]}Show the person the confirmation's text whole and unchanged, with the pre-flight beside it. On their explicit yes to that text${
      input.plan === "-" ? ", with the same plan on stdin" : ""}, run: ${retry(input, confirmation.id)}` };
}

const BECAUSE = {
  "not-answered": "",
  "text-changed": "Nothing was written: the ID given is not for this text. Something it covers has changed since, or the ID was for other work. ",
  "records-changed": "Nothing was written: the Errand's grant or its log changed while this ran. ",
} as const;

function retry({ level, plan, reviewSource, json }: z.infer<typeof AutonomySetInputSchema>, id: string): string {
  const words = ["arc", "autonomy", "set", level, ...plan === undefined ? [] : ["--plan", plan], ...reviewSource === undefined ? [] : ["--review-source", reviewSource],
    "--confirm", id, ...json === true ? ["--json"] : []];
  return words.map(word => /^[A-Za-z0-9_./:@+-]+$/u.test(word) ? word : `'${word.replaceAll("'", `'"'"'`)}'`).join(" ");
}

function errandOf({ record: { slug, claimId } }: NonNullable<Extract<RaiseResult, { outcome: "refused" }>["errand"]>, checkoutPath: string) {
  return { subject: { kind: "errand" as const, slug, claimId }, checkoutPath, generation: `errand-v1/${slug}/${claimId}` };
}

function refused(reason: string, condition: string, remedy: Remedy, errand?: ReturnType<typeof errandOf>): AutonomySetResult {
  return { ...NO_ERRAND, ...errand, outcome: "refused", reason, condition, remedy, recommendedPromptText: `${condition} ${remedy.text}` };
}

function failed(stage: "input" | "identity" | "handler", message: string): AutonomySetResult {
  return { ...NO_ERRAND, outcome: "error", error: { code: `locus.autonomy-set.${stage}`, message }, recommendedPromptText: `${message} Correct this, then retry.` };
}

/** print one result: its JSON, or what a person reads. as with the Errand commands, only one that was applied exits with 0 */
function emit(result: AutonomySetResult, json: boolean): void {
  const checked = AutonomySetResultSchema.parse(result), applied = checked.outcome === "applied";
  const reading = checked.outcome === "confirmation-required" ? [checked.confirmation.text, "---", checked.preflight.text, checked.recommendedPromptText].join("\n\n") : checked.recommendedPromptText;
  (json || applied ? process.stdout : process.stderr).write(`${json ? JSON.stringify(checked) : reading}\n`);
  process.exitCode = applied ? 0 : 1;
}
