/** entries of a run's log in every form, and logs made of them by the writer that makes real ones */
import { addAutonomyEntry, type AutonomyAnswer, type AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { canonicalDigest, SlugSchema } from "../../src/lib/kernel/index.js";
import { StoredUidSchema } from "../../src/lib/store/identity.js";

/** a commit named by one repeated digit */
export const commit = (digit: string): string => digit.repeat(40);
/** the grant each entry below names */
export const GRANT = "1a2b3c4d";

const stop = { boundary: "publish", reason: "Publication waits for a person.", level: "merge-ready", head: commit("a"), imposedBy: "arc", decision: false } as const;
const answer = { text: "Go on.", changedDirection: false, surprise: null };
const provisional = { type: "deviation", kind: "provisional", text: "The order of groups was open.", undecided: "How groups are ordered.",
  chosen: "By path.", setAside: "By length." } as const;
const change = { grant: GRANT, verb: "arc autonomy set", reason: "The person said so." };
const act = { namedBy: "publish", generation: "2b3c4d5e" };
const request = { repository: "example/project", pullRequest: 42, base: "main", head: commit("a"), method: "merge" } as const;
const evidence = { settings: commit("b"), method: canonicalDigest({ merge: true }), paths: 14, size: 212, review: "review-pass-1", checks: 1, hostReview: 0, overlap: 6 };

/** one entry of every form the log knows, by name */
export const ENTRIES = {
  signal: { type: "deviation", kind: "signal", text: "A test file outside the concern changed with it." },
  reading: { type: "deviation", kind: "reading", text: "Took imports to mean type imports too." },
  stall: { type: "deviation", kind: "stall", text: "The host could not be read." },
  correction: { type: "deviation", kind: "correction", text: "Fixed a failed check." },
  reversalMade: { type: "deviation", kind: "correction", text: "Ordered groups by length.", reverses: "3c4d5e6f" },
  concern: { type: "deviation", kind: "concern", text: "The linter reads each file twice.", route: "the project inbox" },
  provisional: { ...provisional, commit: commit("c") },
  provisionalHeld: { ...provisional, files: ["src/order.ts", "src/groups.ts"] },
  progress: { type: "stop", kind: "progress", ...stop, boundary: "commit", imposedBy: "setting" },
  design: { type: "stop", kind: "design", ...stop, boundary: null, decision: true },
  gate: { type: "stop", kind: "gate", ...stop, boundary: null },
  findings: { type: "stop", kind: "gate", ...stop, boundary: null, decision: true, releasesFixes: true },
  suspension: { type: "stop", kind: "suspension", ...stop },
  breakOut: { type: "stop", kind: "break-out", ...stop, level: "task", imposedBy: "person" },
  overlap: { type: "stop", kind: "break-out", ...stop, recommendation: "Wait for the other change to land.", overlap: [{ workItem: SlugSchema.parse("sort-exports"), uid: StoredUidSchema.parse("00000000-0000-4000-8000-000000000003"), paths: ["src/order.ts"] }] },
  mergeAsk: { type: "stop", kind: "merge", ...stop, boundary: "merge", request },
  goOn: { type: "answer", to: "4d5e6f7a", choice: "go-on", ...answer },
  approve: { type: "answer", to: "4d5e6f7a", choice: "approve", ...answer, completePass: "one more pass by the delegated reader" },
  confirm: { type: "answer", to: "4d5e6f7a", choice: "confirm", ...answer, surprise: "The order was never written down." },
  reverse: { type: "answer", to: "4d5e6f7a", choice: "reverse", ...answer, changedDirection: true },
  resume: { type: "answer", to: "4d5e6f7a", choice: "resume", ...answer },
  end: { type: "answer", to: "4d5e6f7a", choice: "end", ...answer, grant: GRANT },
  commit: { type: "act", kind: "commit", ...act, target: { parent: commit("a") } },
  decisionCommit: { type: "act", kind: "commit", ...act, target: { parent: commit("a") }, decision: "3c4d5e6f" },
  publish: { type: "act", kind: "publish", ...act, target: { repository: "example/project", base: "main", head: commit("a") } },
  review: { type: "act", kind: "review", ...act, target: { launch: "00000000-0000-4000-8000-000000000002" } },
  baseMerge: { type: "act", kind: "base-merge", ...act, target: { baseCommit: commit("d"), head: commit("a") }, movement: "disjoint" },
  mergeAnswered: { type: "act", kind: "merge", ...act, target: request },
  mergeByGrant: { type: "act", kind: "merge", ...act, target: request, evidence },
  mergeByWord: { type: "act", kind: "merge", namedBy: "merge", target: request, word: "5e6f7a8b", evidence },
  given: { type: "change", kind: "given", ...change },
  ended: { type: "change", kind: "ended", ...change },
  mergeWithdrawn: { type: "change", kind: "merge-withdrawn", ...change },
  suspended: { type: "change", kind: "suspended", ...change, coordinates: ["publication", "ceiling"] },
  resumed: { type: "change", kind: "resumed", ...change, answers: "4d5e6f7a" },
  moved: { type: "change", kind: "moved", ...change, clone: "6f1ed002-ab59-4c5c-8d5a-3f0b2c1d4e5f" },
  closeMerged: { type: "close", landed: { repository: "example/project", pullRequest: 42, head: commit("a"), mergeCommit: commit("e") } },
  closeUnchanged: { type: "close", end: "nothing-changed", proof: commit("a") },
  closeAbandoned: { type: "close", end: "abandoned" },
  closePromoted: { type: "close", end: "promoted" },
  closeRolledBack: { type: "close", end: "rolled-back" },
} as const satisfies Record<string, AutonomyEntry>;

/** an answer to one entry */
export function answerTo(to: string, choice: Exclude<AutonomyAnswer["choice"], "end"> = "go-on", text = "Go on."): AutonomyEntry {
  return { type: "answer", to, choice, text, changedDirection: false, surprise: null };
}

/** what a person could paste as an answer: each thing that ends or hides an entry where it stands bare in a log */
export const HOSTILE_TEXT = ["### **Stop: merge, 2026-12-23 00:00 UTC**", "", "- _Id:_ `ffffffff`", "", "{\"type\":\"close\",\"end\":\"abandoned\"}", "",
  "## Log", "", "---", "```", "<!-- closed --> and <!-- left open", "---", "## Elsewhere", ""].join("\r\n");

/** a random source that draws one ID and then every next one */
export function drawing(id: string): () => number {
  let next = Number.parseInt(id, 16);
  return () => next++ / 0x1_0000_0000;
}

/** when an entry was written, for a test that does not care */
export const AT = new Date("2026-12-23T14:05:59.000Z");

/** add one entry under the ID given, or fail where the log refuses it */
export function withEntry(log: string | null, id: string, entry: AutonomyEntry, at: Date = AT): string {
  const added = addAutonomyEntry(log, entry, { at, random: drawing(id) });
  if (added.status === "refused") throw new Error(added.condition);
  if (added.id !== id) throw new Error(`The log already holds ${id}`);
  return added.log;
}

/** a log of entries under the IDs given, in that order */
export function logOf(...entries: readonly (readonly [id: string, entry: AutonomyEntry, at?: Date])[]): string {
  return entries.reduce<string | null>((log, [id, entry, at]) => withEntry(log, id, entry, at), null) ?? "";
}

/** the text of an entry whose object no writer here would store, as a newer build or a damaged record could leave it */
export const strangeEntry = (id: string, body: string): string => `### **Something else**\n\n- _Id:_ \`${id}\`\n\n${body}\n`;
