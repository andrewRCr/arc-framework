/** lists brought to a chosen size, and what a result says about those that are filling up */
import { PROJECTED_RECORD_MAX_BYTES } from "../../src/lib/store/limits.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { RecordReference } from "../../src/lib/store/identity.js";
import { saveList } from "./inbox-route.js";
import { success } from "./store/suite-tools.js";

/** the largest whole number of bytes that is not over 80% of the cap */
export const FILLING_LINE = Math.floor(PROJECTED_RECORD_MAX_BYTES * 0.8);

/** bring a list to exactly this many bytes by lengthening its first entry's prose, the word `Prose`; plain text only */
export function padded(content: string, bytes: number): string {
  if (!content.includes("Prose")) throw new Error("The list has no entry left to lengthen");
  return content.replace("Prose", "x".repeat(bytes - content.length + "Prose".length));
}

/** save a list at exactly this many bytes, as another session would */
export async function fillTo(store: Store, reference: RecordReference, bytes: number): Promise<void> {
  await saveList(store, reference, content => padded(content, bytes));
}

/** how large a list is as stored */
export async function storedBytes(store: Store, reference: RecordReference): Promise<number> {
  return Buffer.byteLength(success(await store.read({ reference })).content);
}

/** each list a result reports as filling up, with the size it gives, in order */
export function fillingIn(result: object): { list: string; bytes: number }[] {
  const warnings = "warnings" in result ? result.warnings as { code: string; reason: string }[] : [];
  return warnings.filter(({ code }) => code === "list-filling").map(({ reason }) => {
    const [, list, bytes] = /^The list (\S+) is \d+% full: it holds (\d+) of /u.exec(reason) ?? [];
    if (list === undefined) throw new Error(`Not a filling list: ${reason}`);
    return { list, bytes: Number(bytes) };
  });
}
