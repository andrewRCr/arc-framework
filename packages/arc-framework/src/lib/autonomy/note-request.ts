/** what a session asks to have logged: the two JSON requests of `arc autonomy note`, and the log entry each becomes */
import { z } from "zod";
import { SlugSchema, type KernelRegistry } from "../kernel/index.js";
import { EntryIdSchema } from "../store/identity.js";
import type { AutonomyEntry, AutonomyStop, WorkOverlap } from "../store/kinds/autonomy-log/index.js";

/** the registered name of the request for everything but a break-out */
export const AUTONOMY_NOTE_REQUEST_SCHEMA_ID = "autonomy-note-request";
/** the registered name of the request that raises a break-out */
export const AUTONOMY_BREAK_OUT_REQUEST_SCHEMA_ID = "autonomy-break-out-request";

const schemaVersion = z.literal(1), text = z.string().trim().min(1);
const PROVISIONAL_PLACE = "Give the commit that holds the decision, or while it is not committed yet the files that do, and not both.";

/** one thing to log: how a signal was read, a correction, a stall, a concern, a provisional decision, or an ask that no boundary makes */
export const AutonomyNoteRequestSchema = z.discriminatedUnion("kind", [
  z.strictObject({ schemaVersion, kind: z.enum(["signal", "reading", "stall"]), text }),
  z.strictObject({ schemaVersion, kind: z.literal("correction"), text,
    reverses: EntryIdSchema.optional().describe("The entry ID of the decision that a person reversed, where this carries that out.") }),
  z.strictObject({ schemaVersion, kind: z.literal("concern"), text, route: text.describe("Where the concern should go. Nothing is routed before a person agrees.") }),
  z.strictObject({ schemaVersion, kind: z.literal("provisional"), text: text.describe("The point in one sentence, which heads it in the next report."),
    undecided: text, chosen: text, setAside: text, commit: z.string().regex(/^[0-9a-f]{7,64}$/u).optional(), files: z.array(text).min(1).optional() })
    .refine(({ commit, files }) => (commit === undefined) !== (files === undefined), PROVISIONAL_PLACE).describe(PROVISIONAL_PLACE),
  z.strictObject({ schemaVersion, kind: z.literal("ask"), stop: z.enum(["progress", "design", "gate"]), reason: text,
    imposedBy: z.enum(["setting", "person", "arc"]), decision: z.boolean().describe("Whether the ask has the person decide something."),
    releasesFixes: z.literal(true).optional().describe("Give this where the ask says that a yes releases the fixes it names, as an ask for a review's findings does.") }),
]);
/** one thing to log */
export type AutonomyNoteRequest = z.infer<typeof AutonomyNoteRequestSchema>;

/** what stops the run at every level, with what the session recommends, and for an overlap each other work item with the paths it changes too */
export const AutonomyBreakOutRequestSchema = z.strictObject({ schemaVersion, found: text, recommendation: text,
  overlap: z.array(z.strictObject({ workItem: SlugSchema, paths: z.array(text).min(1) })).min(1).optional()
    .describe("Each file by its own path. An answer covers the paths named here and no others, and a folder stands for no file in it.") });
/** a break-out to raise */
export type AutonomyBreakOutRequest = z.infer<typeof AutonomyBreakOutRequestSchema>;

/** register both requests, so that each can be looked up by its name */
export function registerAutonomyNoteSchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(AutonomyNoteRequestSchema, { id: AUTONOMY_NOTE_REQUEST_SCHEMA_ID, version: 1, migrationPosture: "strict-current", authored: "request" });
  registry.register(AutonomyBreakOutRequestSchema, { id: AUTONOMY_BREAK_OUT_REQUEST_SCHEMA_ID, version: 1, migrationPosture: "strict-current", authored: "request" });
  return registry;
}

/** a note that stops nothing */
export type AutonomyDeviationRequest = Exclude<AutonomyNoteRequest, { kind: "ask" }>;
/** a request that stops the run until a person answers */
export type AutonomyAskRequest = Extract<AutonomyNoteRequest, { kind: "ask" }> | AutonomyBreakOutRequest;

/**
 * the log entry of a note that stops nothing
 * @param commit - the whole ID of the commit a provisional decision names, or null where the request names none
 */
export function deviationOf(request: AutonomyDeviationRequest, commit: string | null): AutonomyEntry {
  const type = "deviation" as const;
  switch (request.kind) {
    case "concern": return { type, kind: request.kind, text: request.text, route: request.route };
    case "correction": return { type, kind: request.kind, text: request.text, ...request.reverses === undefined ? {} : { reverses: request.reverses } };
    case "provisional": {
      const { kind, text, undecided, chosen, setAside, files } = request, decision = { type, kind, text, undecided, chosen, setAside };
      if (commit !== null) return { ...decision, commit };
      if (files === undefined) throw new Error("A provisional decision names its commit or its files");
      return { ...decision, files };
    }
    case "signal": case "reading": case "stall": return { type, kind: request.kind, text: request.text };
  }
}

/**
 * the log entry of an ask or a break-out, where the run stands now. neither comes from a boundary
 * @param overlap - the other work that a break-out names, identified as far as it can be
 */
export function stopOf(request: AutonomyAskRequest, { level, head }: Pick<AutonomyStop, "level" | "head">, overlap: readonly WorkOverlap[] = []): AutonomyStop {
  const stop = { type: "stop", boundary: null, level, head } as const;
  if ("kind" in request) return { ...stop, kind: request.stop, reason: request.reason, imposedBy: request.imposedBy, decision: request.decision,
    ...request.releasesFixes === undefined ? {} : { releasesFixes: request.releasesFixes } };
  // ARC has these stop at every level, and the person decides how the work goes on
  return { ...stop, kind: "break-out", reason: request.found, recommendation: request.recommendation, imposedBy: "arc", decision: true,
    ...overlap.length === 0 ? {} : { overlap: [...overlap] } };
}
