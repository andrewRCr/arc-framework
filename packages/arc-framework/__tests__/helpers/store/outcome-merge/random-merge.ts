/** many random merges, each checked against every promise, and what they put to the test */
import { mergeEntryText } from "../../../../src/lib/store/concurrency/entry-merge.js";
import type { MergeTextInput, MergeTextResult } from "../../../../src/lib/store/concurrency/line-merge.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { BASE_KINDS, randomCase, type MergeCase } from "./cases.js";
import { checkEitherSide, checkMerge, CHECKS, EITHER_SIDE } from "./checks.js";
import { rulesShown } from "./confirmation-checks.js";
import { EDIT_NAMES } from "./documents.js";
import { readDocument, type ReadDocument } from "./reading.js";

/** the environment variable that runs one seed alone */
export const SEED_VARIABLE = "ARC_DIRECTION_MERGE_SEED";
/** the environment variable that says how many merges to make */
export const COUNT_VARIABLE = "ARC_DIRECTION_MERGES";
/** the name under which a merge that throws is counted */
export const GIVES_A_RESULT = "the merge gives a result";

/** a merge of one document's three versions */
export type Merge = (input: MergeTextInput) => MergeTextResult;
/** how often each thing happened, by its name */
export type Figures = Record<string, number>;
/** what a run of merges did. it is plain data, so that one process can hand it to another. */
export interface Tally {
  merges: number;
  bases: Figures;
  edits: Figures;
  /** merges that would show each of three rules of the confirmation missing */
  rules: Figures;
  /** merges in which both copies changed text of no item, apart, that has a comment over several lines in some version */
  comments: number;
  /** merges that put each promise to the test, and that broke it */
  tested: Figures;
  broken: Figures;
  /** the first merge that broke each promise, written out with everything it broke */
  reports: Record<string, string>;
}
/** which merges to make: one for each seed from `first` on */
export interface Run {
  readonly first: number;
  readonly count: number;
  /** the merge to try, the one the store uses when it is left out */
  readonly merge?: Merge;
  /** go on after a broken promise, to count them all */
  readonly goOn?: boolean;
}

const record = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "direction.md");
const CURRENT = { actor: "current", time: "2026-10-01T00:00:00Z" }, INCOMING = { actor: "incoming", time: "2026-10-01T01:00:00Z" };

/** merge two copies as the store does
 * @param input - the base and the copies, with the record they belong to
 */
export const storeMerge: Merge = input => mergeEntryText(input, DIRECTION_CONFIG);

/** give a merge its input
 * @param merge - the merge to make
 * @param base - the base it gets
 * @param current - the copy it is told is current
 * @param incoming - the other copy
 */
export function made(merge: Merge, base: string, current: string, incoming: string): MergeTextResult {
  return merge({ record, baseVersion: null, base, current, incoming, currentLabel: CURRENT, incomingLabel: INCOMING });
}

/** whether a merge by lines meets a comment over several lines that both copies may have changed */
function meetsComment({ base, current, incoming }: Record<"base" | "current" | "incoming", ReadDocument>): boolean {
  const texts = [base, current, incoming].map(({ top, last = "" }) => `${top}\n\n${last}`);
  return new Set(texts).size === texts.length && texts.some(text => /<!--(?:(?!-->)[\s\S])*\n/u.test(text));
}

function zeros(names: readonly string[]): Figures { return Object.fromEntries(names.map(name => [name, 0])); }

function count(figures: Figures, name: string, more = 1): void { figures[name] = (figures[name] ?? 0) + more; }

/** start a tally in which every name stands at zero, so that what never happened shows */
export function emptyTally(): Tally {
  return { merges: 0, bases: zeros(BASE_KINDS), edits: zeros(EDIT_NAMES), rules: zeros(["bothChanged", "cameBack", "oneChanged"]), comments: 0, tested: zeros([...Object.keys(CHECKS), EITHER_SIDE]), broken: {}, reports: {} };
}

/** add what one run did to a tally of several */
export function addTally(sum: Tally, more: Tally): void {
  sum.merges += more.merges;
  sum.comments += more.comments;
  for (const part of ["bases", "edits", "rules", "tested", "broken"] as const) for (const [name, number] of Object.entries(more[part])) count(sum[part], name, number);
  sum.reports = { ...more.reports, ...sum.reports };
}

function framed(name: string, text: string): string { return `----- ${name} -----\n${text}`; }

function report(seed: number, { baseKind, base, current, incoming, edits }: MergeCase, faults: readonly string[], results: readonly { name: string; text: string }[]): string {
  return [`Seed ${seed}, base: ${baseKind}`, ...faults.map(fault => `  ${fault}`), `  current: ${edits.current.join(", ")}`, `  incoming: ${edits.incoming.join(", ")}`,
    framed("base", base), framed("current", current), framed("incoming", incoming), ...results.map(({ name, text }) => framed(name, text)), "-----", `Run it alone with ${SEED_VARIABLE}=${seed}`].join("\n");
}

/** the text of what a merge gave, for a report */
function resultText({ content, conflicts }: MergeTextResult, name: string): { name: string; text: string }[] {
  return [{ name, text: content }, ...(conflicts.length === 0 ? [] : [{ name: `conflicts of the ${name}`, text: `${JSON.stringify(conflicts, undefined, 1)}\n` }])];
}

/** check one merge and the same one with its copies exchanged, and tell whether it kept every promise */
function runSeed(seed: number, merge: Merge, tally: Tally): boolean {
  const drawn = randomCase(seed), [base, current, incoming] = [readDocument(drawn.base), readDocument(drawn.current), readDocument(drawn.incoming)];
  tally.merges += 1;
  count(tally.bases, drawn.baseKind);
  for (const name of [...drawn.edits.current, ...drawn.edits.incoming]) count(tally.edits, name);
  for (const [rule, shows] of Object.entries(rulesShown({ base, current, incoming }))) if (shows === true) count(tally.rules, rule);
  if (meetsComment({ base, current, incoming })) tally.comments += 1;
  const broken = (faults: ReadonlyMap<string, readonly string[]>, results: readonly { name: string; text: string }[]): void => {
    const text = report(seed, drawn, [...faults].flatMap(([name, each]) => each.map(fault => `${name}: ${fault}`)), results);
    for (const name of faults.keys()) { count(tally.broken, name); tally.reports[name] ??= text; }
  };
  let out: MergeTextResult, exchanged: MergeTextResult;
  try {
    out = made(merge, drawn.base, drawn.current, drawn.incoming);
    exchanged = made(merge, drawn.base, drawn.incoming, drawn.current);
  } catch (error) {
    broken(new Map([[GIVES_A_RESULT, [String(error)]]]), []);
    return false;
  }
  const checked = { rightBase: drawn.baseKind === "right", base, current, incoming, result: readDocument(out.content), conflicts: out.conflicts }, findings = checkMerge(checked);
  // copies with one text leave nothing to exchange
  if (drawn.current !== drawn.incoming) findings.set(EITHER_SIDE, checkEitherSide(checked, { result: readDocument(exchanged.content), conflicts: exchanged.conflicts }));
  const faults = new Map<string, readonly string[]>();
  for (const [name, finding] of findings) {
    if (finding !== undefined) count(tally.tested, name);
    if (finding !== undefined && finding.length > 0) faults.set(name, finding);
  }
  if (faults.size > 0) broken(faults, [...resultText(out, "result"), ...(faults.has(EITHER_SIDE) ? resultText(exchanged, "result with the copies exchanged") : [])]);
  return faults.size === 0;
}

/** make random merges and check each one
 * @param run - which ones, and with which merge
 * @returns what they did. it stops at the first merge that breaks a promise, unless it is told to go on.
 */
export function mergeAtRandom({ first, count: seeds, merge = storeMerge, goOn = false }: Run): Tally {
  const tally = emptyTally();
  for (let seed = first; seed < first + seeds; seed += 1) if (!runSeed(seed, merge, tally) && !goOn) break;
  return tally;
}

/** write a tally out as a table for a reader */
export function describeTally({ merges, bases, edits, rules, comments, tested, broken }: Tally): string {
  const width = Math.max(...[edits, tested].flatMap(figures => Object.keys(figures).map(name => name.length))) + 2;
  const rows = (title: string, figures: Figures): string[] => ["", title, ...Object.entries(figures).map(([name, number]) => `  ${name.padEnd(width)}${number.toLocaleString("en-US").padStart(12)}`)];
  return [`${merges.toLocaleString("en-US")} merges, each made both ways round`, ...rows("Bases", bases), ...rows("Changes in the copies", edits),
    ...rows("Merges that show a rule of the confirmation missing", { "both copies changed the order": rules.bothChanged ?? 0, "an item came back": rules.cameBack ?? 0, "one copy changed the order": rules.oneChanged ?? 0 }),
    ...rows("Merges of other text by lines", { "both copies changed it, with a comment over several lines": comments }),
    ...rows("Merges that put a promise to the test", tested), ...(Object.keys(broken).length === 0 ? ["", "No promise was broken"] : rows("Merges that broke a promise", broken))].join("\n");
}
