/** a request that names several entries, given as JSON */
import type { z } from "zod";
import { failure } from "./refusals.js";
import type { InboxOutcome } from "./types.js";

/** read a JSON request against its command's schema
 * @param content - the request's text
 * @param schema - what the command takes
 * @param shape - the request's shape in words, for the remedy
 * @returns the request, or an `invalid-input` refusal that names each field at fault
 */
export function readEntryRequest<Schema extends z.ZodType>(content: string, schema: Schema, shape: string): InboxOutcome<z.output<Schema>> {
  let given: unknown;
  try { given = JSON.parse(content); }
  catch (error) { return refuseRequest(`The request is not JSON: ${error instanceof Error ? error.message : String(error)}`, shape); }
  return checkEntryRequest(given, schema, shape);
}

/** check what a request gives against its command's schema
 * @param given - the request, or one entry of it, as read
 * @param schema - what the command takes
 * @param shape - the same in words, for the remedy
 * @returns what was given, or an `invalid-input` refusal that names each field at fault
 */
export function checkEntryRequest<Schema extends z.ZodType>(given: unknown, schema: Schema, shape: string): InboxOutcome<z.output<Schema>> {
  const parsed = schema.safeParse(given);
  return parsed.success ? { status: "ok", result: parsed.data }
    : refuseRequest(parsed.error.issues.map(({ path, message }) => `${path.length === 0 ? "the request" : path.join(".")}: ${message}`).join("; "), shape);
}

function refuseRequest(condition: string, shape: string): ReturnType<typeof failure> {
  return failure("invalid-input", condition, `Nothing was written. Give ${shape}, then retry.`);
}
