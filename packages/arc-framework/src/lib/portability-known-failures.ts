/** the reviewed list of known Windows and macOS test failures that a whole-suite run is read against */
import { z } from "zod";

/** the list's file name, relative to the package root */
export const KNOWN_FAILURES_FILE = "portability-known-failures.json";

/** slugs of the shared fixes a known failure may wait on */
export const SHARED_FIX_CAUSES = [
  "posix-keyed-fake", "posix-root", "fake-program", "real-program", "path-spelling", "repository-file-parent",
  "restricted-path", "unreadable-acl", "linked-git-file",
] as const;

const CAPTURE_ID = /^[0-9a-f]{8}$/u;

function isSharedFix(cause: string): boolean {
  return (SHARED_FIX_CAUSES as readonly string[]).includes(cause);
}

const fileSchema = z.string().refine((file) => !file.includes("\\") && !/^[A-Za-z]:/u.test(file)
  && file.split("/").every((segment) => segment !== "" && segment !== "." && segment !== ".."),
{ message: "must be package-relative with / separators" });

const entrySchema = z.strictObject({
  platform: z.enum(["windows", "macos"]),
  file: fileSchema,
  kind: z.enum(["test", "suite", "file"]),
  name: z.string(),
  cause: z.union([z.literal("per-file"), z.string().regex(CAPTURE_ID), z.enum(SHARED_FIX_CAUSES)]),
  text: z.string().min(1).optional(),
}).refine(({ kind, name }) => kind === "file" ? name === "" : name !== "",
  { message: "a file's name is empty and a test's or suite's is not", path: ["name"] })
  .refine(({ kind, cause, text }) => text !== undefined || (kind === "test" && isSharedFix(cause)),
    { message: "text is required on every entry but a test's waiting on a shared fix", path: ["text"] });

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
    problems.push(...orderProblems(entries), ...repeatProblems(entries), ...sharedTaskProblems(entries));
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, entries };
}

/** the list is sorted by platform, file, kind, name and text, in code-unit order, an entry without text first */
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
  return [platform, file, kind, name, text ?? ""];
}

/** entries naming one test, suite or file tell their errors apart by text, so each of them needs one */
function sharedTaskProblems(entries: readonly KnownFailureEntry[]): string[] {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(taskKey(entry), (counts.get(taskKey(entry)) ?? 0) + 1);
  return entries.flatMap((entry, index) => entry.text === undefined && (counts.get(taskKey(entry)) ?? 0) > 1
    ? [`entry ${String(index + 1)}: text is required when several entries name the same ${entry.kind}`] : []);
}

function taskKey({ platform, file, kind, name }: KnownFailureEntry): string {
  return JSON.stringify([platform, file, kind, name]);
}

function issues(error: z.ZodError): string {
  return error.issues.map(({ path, message }) => path.length === 0 ? message : `${path.join(".")}: ${message}`)
    .join("; ");
}
