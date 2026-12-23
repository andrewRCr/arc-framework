/** the reviewed list of known Windows and macOS test failures that a whole-suite run is read against */
import { z } from "zod";

/** the list's file name, relative to the package root */
export const KNOWN_FAILURES_FILE = "portability-known-failures.json";

const CAPTURE_ID = /^[0-9a-f]{8}$/u;

const fileSchema = z.string().refine((file) => !file.includes("\\") && !/^[A-Za-z]:/u.test(file)
  && file.split("/").every((segment) => segment !== "" && segment !== "." && segment !== ".."),
{ message: "must be package-relative with / separators" });

const entrySchema = z.strictObject({
  platform: z.enum(["windows", "macos"]),
  file: fileSchema,
  kind: z.enum(["test", "suite", "file"]),
  name: z.string(),
  cause: z.union([z.literal("per-file"), z.string().regex(CAPTURE_ID)]),
  text: z.string().regex(/\S/u, { message: "must hold a non-blank character" }),
}).refine(({ kind, name }) => kind === "file" ? name === "" : name !== "",
  { message: "a file's name is empty and a test's or suite's is not", path: ["name"] });

/** one known failure on one platform */
export type KnownFailureEntry = z.infer<typeof entrySchema>;

/** a list read whole, or every problem that keeps it from being read */
export type KnownFailuresReading =
  | { readonly ok: true; readonly entries: readonly KnownFailureEntry[] }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * read and validate the known-failures list
 * @param text - the list file's content
 */
export function readKnownFailures(text: string): KnownFailuresReading {
  let parsed: unknown;
  try { parsed = JSON.parse(text); }
  catch (error) { return { ok: false, problems: [`does not parse as JSON: ${(error as Error).message}`] }; }
  const list = z.strictObject({ entries: z.array(z.unknown()) }).safeParse(parsed);
  if (!list.success) return { ok: false, problems: [`is not an object holding only an entries array: ${issues(list.error)}`] };
  const problems: string[] = [];
  const entries: KnownFailureEntry[] = [];
  list.data.entries.forEach((value, index) => {
    const entry = entrySchema.safeParse(value);
    if (entry.success) entries.push(entry.data);
    else problems.push(`entry ${String(index + 1)}: ${issues(entry.error)}`);
  });
  if (problems.length === 0) {
    problems.push(...orderProblems(entries), ...repeatProblems(entries));
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, entries };
}

/** the list is sorted by platform, file, kind, name and text, in code-unit order */
function orderProblems(entries: readonly KnownFailureEntry[]): string[] {
  return entries.flatMap((entry, index) => {
    const previous = entries[index - 1];
    return previous !== undefined && compareEntries(previous, entry) > 0
      ? [`entry ${String(index + 1)}: out of order; sort by platform, file, kind, name and text`] : [];
  });
}

/** no two entries share platform, file, kind, name and text */
function repeatProblems(entries: readonly KnownFailureEntry[]): string[] {
  const first = new Map<string, number>();
  return entries.flatMap((entry, index) => {
    const key = JSON.stringify(sortKey(entry));
    const earlier = first.get(key);
    if (earlier === undefined) first.set(key, index);
    return earlier === undefined ? [] : [`entry ${String(index + 1)}: repeats entry ${String(earlier + 1)}`];
  });
}

function compareEntries(left: KnownFailureEntry, right: KnownFailureEntry): number {
  const leftKey = sortKey(left);
  const rightKey = sortKey(right);
  for (const [index, value] of leftKey.entries()) {
    const other = rightKey[index] ?? "";
    if (value !== other) return value < other ? -1 : 1;
  }
  return 0;
}

function sortKey({ platform, file, kind, name, text }: KnownFailureEntry): string[] {
  return [platform, file, kind, name, text];
}

function issues(error: z.ZodError): string {
  return error.issues.map(({ path, message }) => path.length === 0 ? message : `${path.join(".")}: ${message}`)
    .join("; ");
}
