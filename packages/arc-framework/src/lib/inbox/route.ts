/** version-bound atomic entry routing over the shared mover and receipt grammar */
import { z } from "zod";
import { RemedySchema } from "../store/refusal.js";
import { SlugSchema } from "../kernel/index.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxWarning } from "./types.js";
import { resolveEntryList } from "./lists.js";
import { failure } from "./refusals.js";
import { acceptsEntries } from "./admission.js";
import { runDecision, type InboxDecision } from "./decision.js";
import { readEntryOptions, type EntryOptions } from "./entry-options.js";
import type { EntryRefusal } from "./left-entry.js";
import type { PreparedEntryMove } from "./mover.js";
import { insertDecision } from "./route-insert.js";
import { moveDecision, type MoveRequest } from "./route-move.js";
import { prepareTemplate, RouteTemplateSchema } from "./route-template.js";
import { routeStep } from "../store/pre-flip-steps.js";
/** move form fields, insert form stdin bytes, or a request for the destination section's template */
export interface RouteEntryInput { entryId?: string; from?: string; expectedVersion?: string; homeVersion?: string; to: string; section?: string; content?: string; template?: boolean;
  /** labels, an opening and a decision to write on the entry */
  options?: EntryOptions }
/** the registered route result never reports success for a refused batch */
export const RouteResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("route"), state: z.enum(["routed", "already-home"]), entryId: z.string(), destination: RoutingListSchema, carried: z.enum(["replaced", "cited"]).optional(),
    warnings: z.array(InboxWarningSchema).optional() }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("route"), state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema, foundVersion: z.string().optional(),
    home: RoutingListSchema.optional(), errand: z.string().optional(), provenance: z.unknown().optional() }),
  RouteTemplateSchema.extend({ schemaVersion: z.literal(1), mode: z.literal("route"), state: z.literal("template") }),
]);
/** versioned routing command result */
export type RouteResult = z.infer<typeof RouteResultSchema>;
/** move an observed entry, insert a new one from stdin, or print the destination section's template
 * @param input - source/version or inserted entry bytes, and destination
 * @param context - store, identity, clock and random source
 * @returns atomic move result or refusal
 */
export async function routeEntry(input: RouteEntryInput, context: InboxContext): Promise<RouteResult> {
  if (!context.store.capabilities.stateOffBranch) return routeRefusal({ code: "unsupported", condition: "arc route requires stateOffBranch capability.", remedy: { text: routeStep() } });
  if (!SlugSchema.safeParse(context.identity).success) return routeRefusal({ code: "identity-missing", condition: "Routing requires a valid ARC identity.", remedy: { text: "Configure your ARC identity, then retry." } });
  if (input.template === true) return printTemplate(input, context);
  return input.entryId === undefined ? insertEntry(input, context) : moveEntry(input, context);
}

async function printTemplate(input: RouteEntryInput, context: InboxContext): Promise<RouteResult> {
  const destination = await resolveEntryList(input.to, context);
  if (destination.status === "refused") return routeRefusal(destination.refusal);
  const admission = acceptsEntries(destination.result);
  if (admission.status === "refused") return routeRefusal(admission.refusal);
  const supplied = [input.entryId, input.from, input.expectedVersion, input.homeVersion, input.content, ...Object.values(input.options ?? {})].some((value) => value !== undefined);
  const printed = prepareTemplate({ supplied, ...(input.section === undefined ? {} : { section: input.section }) }, destination.result);
  return printed.status === "refused" ? routeRefusal(printed.refusal) : { schemaVersion: 1, mode: "route", state: "template", ...printed.result };
}

async function insertEntry({ to, section, content, from, expectedVersion, homeVersion, options = {} }: RouteEntryInput, context: InboxContext): Promise<RouteResult> {
  if (from !== undefined || expectedVersion !== undefined || homeVersion !== undefined || !content?.trim()) return routeRefusal(failure("invalid-input", "Insertion needs entry bytes on stdin and no --from, --expected-version or --home-version.", "Use arc route --to <destination> with one entry on stdin.").refusal);
  const asked = readEntryOptions(options);
  if (asked.status === "refused") return routeRefusal(asked.refusal);
  const settled = await runRoute(insertDecision({ to, content, options: asked.result, ...(section === undefined ? {} : { section }) }, context), context);
  return settled.status === "refused" ? routeRefusal(settled.refusal) : routed(settled.result);
}

async function moveEntry({ entryId, from, expectedVersion, homeVersion, to, section, options = {} }: RouteEntryInput, context: InboxContext): Promise<RouteResult> {
  if (from === undefined || expectedVersion === undefined || !/^[0-9a-f]{8}$/u.test(entryId ?? "")) return routeRefusal(failure("invalid-input", "A move requires an entry ID, --from, and --expected-version.", "List the source with arc inbox <list>, then pass the ID and version it reports.").refusal);
  const asked = readEntryOptions(options);
  if (asked.status === "refused") return routeRefusal(asked.refusal);
  const request: MoveRequest = { options: asked.result, list: from, id: entryId ?? "", expectedVersion, to, ...(section === undefined ? {} : { section }),
    ...(homeVersion === undefined ? {} : { homeVersion }) };
  const settled = await runRoute(moveDecision(request, context), context);
  if (settled.status === "refused") return routeRefusal(settled.refusal);
  return settled.result.state === "routed" ? routed(settled.result.plan, settled.result.warnings) : { schemaVersion: 1, mode: "route", ...settled.result };
}

/** run a decision that names one entry or none, so whatever is left is the whole answer */
async function runRoute<Entry, Records, Passed, Result>(decision: InboxDecision<Entry, Records, Passed, Result>,
  { store }: InboxContext): Promise<{ status: "refused"; refusal: EntryRefusal } | Extract<InboxOutcome<Result>, { status: "ok" }>> {
  const settled = await runDecision(decision, { store, provenance: () => ({ verb: "route", lifecycleAction: "route" }) });
  if (settled.status === "refused") return settled;
  const { left: [left], written } = settled.result;
  if (left !== undefined) return { status: "refused", refusal: left.refusal };
  if (written === null) throw new Error("a decision that leaves nothing has a result");
  return { status: "ok", result: written.result };
}

function routed(plan: PreparedEntryMove, warnings: readonly InboxWarning[] = []): RouteResult {
  return { schemaVersion: 1, mode: "route", state: "routed", entryId: plan.entryId, destination: plan.destination,
    ...(plan.carried === undefined ? {} : { carried: plan.carried }), ...(warnings.length === 0 ? {} : { warnings: [...warnings] }) };
}

function routeRefusal({ code, condition, remedy, foundVersion, home, errand, provenance }: EntryRefusal): RouteResult {
  return { schemaVersion: 1, mode: "route", state: "refused", code, reason: condition, remedy,
    ...(foundVersion === undefined ? {} : { foundVersion }), ...(home === undefined ? {} : { home }),
    ...(errand === undefined ? {} : { errand }), ...(provenance === undefined ? {} : { provenance }) };
}
