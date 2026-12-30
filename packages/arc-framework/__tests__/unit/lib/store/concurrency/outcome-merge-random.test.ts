/** the promises of a merge of direction documents, over documents that nobody thought to write a case for */
import { describe, expect, it } from "vitest";
import { COUNT_VARIABLE, describeTally, mergeAtRandom, SEED_VARIABLE, type Merge } from "../../../../helpers/store/outcome-merge/random-merge.js";

// a seed takes about half a millisecond, merged both ways round and checked
const FEW = 2000;

function wholeNumber(name: string): number | undefined {
  const value = process.env[name];
  if (value === undefined || value === "") return undefined;
  if (!/^[1-9]\d*$/u.test(value)) throw new Error(`${name} takes a whole number from 1 up, and has ${JSON.stringify(value)}`);
  return Number(value);
}

const alone = wholeNumber(SEED_VARIABLE), asked = wholeNumber(COUNT_VARIABLE), run = alone === undefined ? { first: 1, count: asked ?? FEW } : { first: alone, count: 1 };

function atMost(figures: Readonly<Record<string, number>>, most: number): string[] {
  return Object.entries(figures).filter(([, number]) => number <= most).map(([name, number]) => `${name}: ${number}`);
}

describe("random merges of two changed copies", () => {
  it("reach every kind of base and change, and documents that show a rule of the confirmation missing or a comment cut open", () => {
    const keepsOne: Merge = ({ current }) => ({ content: current, conflicts: [] });
    const { bases, edits, rules, comments } = mergeAtRandom({ first: 1, count: FEW, merge: keepsOne, goOn: true });
    expect([...atMost(bases, 200), ...atMost(edits, 50), ...atMost(rules, 20), ...atMost({ comments }, 100)]).toEqual([]);
  });

  it(`keep every promise (${run.count.toLocaleString("en-US")} from seed ${run.first})`, { timeout: 20_000 + run.count * 5 }, () => {
    const tally = mergeAtRandom(run), [report] = Object.values(tally.reports);
    if (asked !== undefined) console.log(describeTally(tally));
    if (report !== undefined) expect.fail(report);
    // a promise that no merge put to the test has not been checked
    if (run.count >= FEW) expect(atMost(tally.tested, 0)).toEqual([]);
  });
});
