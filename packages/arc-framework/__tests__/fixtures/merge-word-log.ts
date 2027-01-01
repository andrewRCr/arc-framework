/** the entries that record a merge, in every form, and Errand logs made of them by the writer that makes real ones */
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";

/** a commit named by one repeated digit */
export const commitOf = (digit: string): string => digit.repeat(40);
/** the clone that wrote an entry, and another clone */
export const CLONE = "6f1ed002-ab59-4c5c-8d5a-3f0b2c1d4e5f", OTHER_CLONE = "0c9be1d4-77a2-4f0e-9b1c-5d2e3f4a5b6c";
/** the longest branch name a host takes */
export const LONGEST_BRANCH = `release/${"b".repeat(236)}`;

const target = { repository: "example/project", pullRequest: 42, base: "main", head: commitOf("a"), method: "merge" } as const;
const evidence = { settings: commitOf("b"), method: canonicalDigest({ merge: true }), paths: 14, size: 212, review: "review-pass-1", checks: 1, hostReview: 0, overlap: 6 };
const word = { type: "merge-word", entry: "word", clone: CLONE, head: commitOf("a"), branch: "chore/tidy-imports", base: "main", method: "merge",
  policy: canonicalDigest({ allowed: ["merge"] }), terms: canonicalDigest({ terms: 1 }), endings: ["1a2b3c4d"] } as const;

/** one entry of every form this build's log knows, by name */
export const MERGE_ENTRIES = {
  word: { ...word, endings: [...word.endings] },
  ending: { type: "merge-word", entry: "ending", clone: CLONE },
  mergeByWord: { type: "act", kind: "merge", namedBy: "arc review resolve", target, word: "5e6f7a8b", evidence },
  mergeByGrant: { type: "act", kind: "merge", namedBy: "arc review resolve", target, generation: "2b3c4d5e", evidence },
  mergeAnswered: { type: "act", kind: "merge", namedBy: "arc errand merge", target, generation: "2b3c4d5e" },
  landed: { type: "close", landed: { repository: "example/project", pullRequest: 42, head: commitOf("a"), mergeCommit: commitOf("e") } },
} satisfies Record<string, AutonomyEntry>;

/** when an entry was written, for a test that does not care */
export const WRITTEN_AT = new Date("2026-12-23T14:05:59.000Z");

/** a random source whose first draw is the ID given, and each later draw the next one up */
export function drawingFrom(id: string): () => number {
  let next = Number.parseInt(id, 16);
  return () => next++ / 0x1_0000_0000;
}

/** add one entry under the ID given, or fail where the log refuses it */
export function withLogged(log: string | null, id: string, entry: AutonomyEntry, title?: string): string {
  const added = addAutonomyEntry(log, entry, { at: WRITTEN_AT, random: drawingFrom(id), ...(title === undefined ? {} : { title }) });
  if (added.status === "refused") throw new Error(added.condition);
  if (added.id !== id) throw new Error(`The log already holds ${id}`);
  return added.log;
}

/** a log of entries under the IDs given, in that order */
export function errandLog(...entries: readonly (readonly [id: string, entry: AutonomyEntry])[]): string {
  return entries.reduce<string | null>((log, [id, entry]) => withLogged(log, id, entry), null) ?? "";
}

/** the text of an entry that no writer here would store, as a newer build or a damaged record could leave it */
export const foreignEntry = (id: string, body: string): string => `### **Something else**\n\n- _Id:_ \`${id}\`\n\n${body}\n`;
