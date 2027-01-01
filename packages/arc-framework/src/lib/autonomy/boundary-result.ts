/** the result of `arc autonomy boundary`, which keeps what a person is shown apart from what the session does next and from what was written */
import { z } from "zod";
import { EntryIdSchema } from "../store/identity.js";
import { anErrand, errorShape, RecordedSchema, refusalShape, WaitingSchema } from "./log-result.js";

const operation = z.literal("autonomy-boundary"), text = z.string().min(1), command = z.array(text).min(1);
const answered = { operation, outcome: z.literal("answered"), ...anErrand, boundary: z.enum(["commit", "publish", "merge"]),
  /** what was written to the log, or null where nothing was. it is never shown to the person */
  recorded: RecordedSchema.nullable() };

/** one result of `arc autonomy boundary`. only a released act has a command, and only a stop has a text for the person */
export const AutonomyBoundaryResultSchema = z.discriminatedUnion("outcome", [
  z.discriminatedUnion("state", [
    z.strictObject({ ...answered, state: z.literal("continue"), stop: z.null(), report: z.literal(""),
      continuation: z.strictObject({ text, command, /** the JSON that goes to the command's stdin */ stdin: z.json().optional(), waiting: WaitingSchema.length(0),
        /** the generation that released the act, or null where the person's own approval did */
        grantGeneration: EntryIdSchema.nullable() }) }),
    z.strictObject({ ...answered, state: z.enum(["stop", "break-out"]),
      /** why the run waits. `entry` is the ID an answer names, or null where the log holds no such stop */
      stop: z.strictObject({ entry: EntryIdSchema.nullable(), reason: text,
        kind: z.enum(["progress", "design", "gate", "break-out", "suspension", "merge", "unread-log", "unread-grant", "decision-owed", "correction-owed"]) }),
      /** the one part to show the person, whole and unchanged. empty where only the session has something to do */
      report: z.string(), continuation: z.strictObject({ text, command: z.null(), waiting: WaitingSchema, grantGeneration: z.null() }) }),
  ]),
  z.strictObject({ operation, ...refusalShape }),
  errorShape("autonomy-boundary"),
]);
/** one result of `arc autonomy boundary` */
export type AutonomyBoundaryResult = z.infer<typeof AutonomyBoundaryResultSchema>;
