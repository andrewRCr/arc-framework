/** version-bound atomic entry routing over the shared mover and receipt grammar */
import { z } from "zod";
import { RemedySchema } from "../store/refusal.js";
import { SlugSchema } from "../kernel/index.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { InboxWarningSchema, type InboxContext, type InboxRefusal, type InboxWarning } from "./types.js";
import { resolveEntryList } from "./lists.js";
import { failure } from "./refusals.js";
import { acceptsEntries } from "./admission.js";
import { areasIn, unlistedAreaWarnings } from "./area-warnings.js";
import { runDecision, type InboxDecision } from "./decision.js";
import { addDecision } from "./direction-add.js";
import { namesDirection, type DirectionName } from "./direction-name.js";
import { readPlace, refusePlace, type PlaceOptions } from "./direction-place.js";
import { refuseDirectionMove } from "./direction-refusals.js";
import { directionTemplate } from "./direction-template.js";
import { readEntryOptions, refuseEntryOptions, type EntryOptions } from "./entry-options.js";
import type { EntryRefusal } from "./left-entry.js";
import { leftEntryResult } from "./entry-set-result.js";
import { insertDecision } from "./route-insert.js";
import { moveDecision, type MovedEntry } from "./route-move.js";
import type { MoveRequest } from "./route-place.js";
import { RouteSetResultSchema } from "./route-request.js";
import { prepareTemplate, RouteTemplateSchema } from "./route-template.js";
import { fillingListWarnings } from "../store/filling-lists.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../store/limits.js";
import type { BatchResult } from "../store/write.js";
import { routeStep } from "../store/pre-flip-steps.js";
/** move form fields, insert form stdin bytes, or a request for the destination section's template */
export interface RouteEntryInput { entryId?: string; from?: string; expectedVersion?: string; homeVersion?: string; to: string; section?: string; content?: string; template?: boolean;
  /** labels, an opening and a decision to write on the entry */
  options?: EntryOptions;
  /** where a new item goes in a direction document */
  place?: PlaceOptions }
/** the registered route result never reports success for a refused batch */
export const RouteResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("route"), state: z.enum(["routed", "already-home"]), entryId: z.string(), destination: RoutingListSchema, carried: z.enum(["replaced", "cited"]).optional(),
    warnings: z.array(InboxWarningSchema).optional() }),
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("route"), state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema, foundVersion: z.string().optional(),
    home: RoutingListSchema.optional(), errand: z.string().optional(), provenance: z.unknown().optional() }),
  RouteSetResultSchema,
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
  const unavailable = refuseContext(context);
  if (unavailable !== null) return unavailable;
  if (input.template === true) return printTemplate(input, context);
  return input.entryId === undefined ? insertEntry(input, context) : moveEntry(input, context);
}

function refuseContext({ store, identity }: InboxContext): RouteResult | null {
  if (!store.capabilities.stateOffBranch) return routeRefusal({ code: "unsupported", condition: "arc route requires stateOffBranch capability.", remedy: { text: routeStep() } });
  return SlugSchema.safeParse(identity).success ? null : routeRefusal({ code: "identity-missing", condition: "Routing requires a valid ARC identity.", remedy: { text: "Configure your ARC identity, then retry." } });
}

async function printTemplate(input: RouteEntryInput, context: InboxContext): Promise<RouteResult> {
  const supplied = [input.entryId, input.from, input.expectedVersion, input.homeVersion, input.content, ...Object.values(input.options ?? {}), ...Object.values(input.place ?? {})].some((value) => value !== undefined);
  if (namesDirection(input.to)) return printed(directionTemplate(input.to, supplied || input.section !== undefined));
  const destination = await resolveEntryList(input.to, context);
  if (destination.status === "refused") return routeRefusal(destination.refusal);
  const admission = acceptsEntries(destination.result);
  if (admission.status === "refused") return routeRefusal(admission.refusal);
  return printed(prepareTemplate({ supplied, ...(input.section === undefined ? {} : { section: input.section }) }, destination.result));
}

function printed(template: ReturnType<typeof prepareTemplate>): RouteResult {
  return template.status === "refused" ? routeRefusal(template.refusal) : { schemaVersion: 1, mode: "route", state: "template", ...template.result };
}

async function insertEntry({ to, section, content, from, expectedVersion, homeVersion, options = {}, place = {} }: RouteEntryInput, context: InboxContext): Promise<RouteResult> {
  if (from !== undefined || expectedVersion !== undefined || homeVersion !== undefined || !content?.trim()) return routeRefusal(failure("invalid-input", "Insertion needs entry bytes on stdin and no --from, --expected-version or --home-version.", "Use arc route --to <destination> with one entry on stdin.").refusal);
  if (namesDirection(to)) return addItem({ to, content, options, place, section }, context);
  const unplaced = refusePlace(to, place), asked = unplaced ?? readEntryOptions(options);
  if (asked.status === "refused") return routeRefusal(asked.refusal);
  const settled = await runRoute(insertDecision({ to, content, options: asked.result, ...(section === undefined ? {} : { section }) }, context), context);
  if (settled.status === "refused") return routeRefusal(settled.refusal);
  const areas = asked.result.area === undefined ? areasIn(content) : [asked.result.area];
  return routed({ ...settled.result, state: "routed" }, [...settled.result.warnings, ...await unlistedAreaWarnings(areas, context), ...fillingListWarnings(settled.batch)]);
}

async function addItem({ to, content, options = {}, place = {}, section }: RouteEntryInput & { to: DirectionName; content: string }, context: InboxContext): Promise<RouteResult> {
  const others = refuseEntryOptions(to, { ...options, section }), asked = others ?? readPlace(to, place);
  if (asked.status === "refused") return routeRefusal(asked.refusal);
  const settled = await runRoute(addDecision({ to, content, place: asked.result }, context), context);
  return settled.status === "refused" ? routeRefusal(settled.refusal) : routed({ ...settled.result, state: "routed" }, fillingListWarnings(settled.batch));
}

async function moveEntry({ entryId, from, expectedVersion, homeVersion, to, section, options = {}, place = {} }: RouteEntryInput, context: InboxContext): Promise<RouteResult> {
  const misplaced = refuseDirectionMove({ id: entryId, from, to, section, expectedVersion });
  if (misplaced !== null) return routeRefusal(misplaced.refusal);
  if (from === undefined || expectedVersion === undefined || !/^[0-9a-f]{8}$/u.test(entryId ?? "")) return routeRefusal(failure("invalid-input", "A move requires an entry ID, --from, and --expected-version.", "List the source with arc inbox <list>, then pass the ID and version it reports.").refusal);
  const unplaced = refusePlace(to, place);
  if (unplaced !== null) return routeRefusal(unplaced.refusal);
  const request: MoveRequest = { options, list: from, id: entryId ?? "", expectedVersion, to, ...(section === undefined ? {} : { section }),
    ...(homeVersion === undefined ? {} : { homeVersion }) };
  const settled = await runRoute(moveDecision([request], context), context);
  if (settled.status === "refused") return routeRefusal(settled.refusal);
  const moved = settled.result.moved.get(request);
  if (moved === undefined) throw new Error(`${request.list}:${request.id} was neither moved nor left`);
  return routed(moved, [...settled.result.warnings, ...await unlistedAreaWarnings([options.area], context), ...fillingListWarnings(settled.batch)]);
}

/** move the entries named, in one write and in the order given. each that cannot move is left where it is and named, and
 * the rest land.
 * @param moves - each entry once
 * @param context - store, identity, clock and random source
 */
export async function routeEntries(moves: readonly MoveRequest[], context: InboxContext): Promise<RouteResult> {
  const unavailable = refuseContext(context);
  if (unavailable !== null) return unavailable;
  const settled = await runDecision(moveDecision(moves, context), { store: context.store, provenance: () => PROVENANCE });
  if (settled.status === "refused") return routeRefusal(explainSizeCap(settled.refusal));
  const { left, written } = settled.result;
  const entries = moves.map(move => {
    const moved = written?.result.moved.get(move), stayed = left.find(({ entry }) => entry === move);
    if (stayed !== undefined) return leftEntryResult(move, stayed.refusal);
    if (moved === undefined) throw new Error(`${move.list}:${move.id} was neither moved nor left`);
    const { state, ...place } = moved;
    return { id: move.id, list: move.list, outcome: state, ...place };
  });
  const areas = moves.filter(move => written?.result.moved.has(move)).map(({ options }) => options.area);
  const warnings = [...written?.result.warnings ?? [], ...await unlistedAreaWarnings(areas, context), ...fillingListWarnings(written?.batch)];
  return { schemaVersion: 1, mode: "route", state: "settled", entries, ...(warnings.length === 0 ? {} : { warnings }) };
}

/** say what to do about a list that the moves together would make too large, which the store knows only as a record */
function explainSizeCap(refusal: InboxRefusal): InboxRefusal {
  const evidence = refusal.provenance;
  if (evidence === undefined || !("code" in evidence) || evidence.code !== "record-malformed" || evidence.rule !== "store.size-cap" || evidence.reference === undefined) return refusal;
  const { kind, owner } = evidence.reference;
  const list = kind === "personal/inbox" ? "your personal inbox" : kind === "project-inbox/inbox" ? "the project inbox" : `the list of ${owner.name}`;
  return { ...refusal, condition: `The moves would take ${list} past ${PROJECTED_RECORD_MAX_BYTES} bytes, the most one list can hold. Nothing was written.`,
    remedy: { text: "Name fewer moves to that list, or take entries out of it first, then retry." } };
}

const PROVENANCE = { verb: "route", lifecycleAction: "route" };

/** run a decision that names one entry or none, so whatever is left is the whole answer */
async function runRoute<Entry, Records, Passed, Result>(decision: InboxDecision<Entry, Records, Passed, Result>,
  { store }: InboxContext): Promise<{ status: "refused"; refusal: EntryRefusal } | { status: "ok"; result: Result; batch: BatchResult | null }> {
  const settled = await runDecision(decision, { store, provenance: () => PROVENANCE });
  if (settled.status === "refused") return settled;
  const { left: [left], written } = settled.result;
  if (left !== undefined) return { status: "refused", refusal: left.refusal };
  if (written === null) throw new Error("a decision that leaves nothing has a result");
  return { status: "ok", ...written };
}

function routed({ state, entryId, destination, carried }: Omit<MovedEntry, "version">, warnings: readonly InboxWarning[] = []): RouteResult {
  return { schemaVersion: 1, mode: "route", state, entryId, destination, ...(carried === undefined ? {} : { carried }), ...(warnings.length === 0 ? {} : { warnings: [...warnings] }) };
}

function routeRefusal({ code, condition, remedy, foundVersion, home, errand, provenance }: EntryRefusal): RouteResult {
  return { schemaVersion: 1, mode: "route", state: "refused", code, reason: condition, remedy,
    ...(foundVersion === undefined ? {} : { foundVersion }), ...(home === undefined ? {} : { home }),
    ...(errand === undefined ? {} : { errand }), ...(provenance === undefined ? {} : { provenance }) };
}
