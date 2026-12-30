/** make many random merges in several processes, and print what they did, what they put to the test and what they broke.
 * from the repository root: `node --import tsx <this file> [merges] [processes] [first seed]` */
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { addTally, describeTally, emptyTally, mergeAtRandom, type Tally } from "./random-merge.js";

const PART = "part";

function wholeNumber(text: string | undefined, otherwise: number): number {
  if (text === undefined) return otherwise;
  if (!/^[1-9]\d*$/u.test(text)) throw new Error(`Give the merges, the processes and the first seed as whole numbers from 1 up, not ${JSON.stringify(text)}`);
  return Number(text);
}

/** have a process of its own make some of the merges */
function inProcess(first: number, count: number): Promise<Tally> {
  return new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), [PART, String(first), String(count)]);
    let tally: Tally | undefined;
    child.once("message", message => { tally = message as Tally; });
    child.once("error", reject);
    child.once("exit", code => {
      if (tally === undefined) reject(new Error(`The process for ${count} merges from seed ${first} ended with ${code ?? "a signal"} and no figures`));
      else resolve(tally);
    });
  });
}

async function runAll(merges: number, processes: number, first: number): Promise<void> {
  const each = Math.ceil(merges / processes), parts: Promise<Tally>[] = [];
  for (let done = 0; done < merges; done += each) parts.push(inProcess(first + done, Math.min(each, merges - done)));
  const sum = emptyTally();
  for (const tally of await Promise.all(parts)) addTally(sum, tally);
  for (const report of new Set(Object.values(sum.reports))) console.log(`${report}\n`);
  console.log(`Seeds ${first} to ${first + merges - 1}, in ${parts.length} processes\n${describeTally(sum)}`);
  if (Object.keys(sum.broken).length > 0) process.exitCode = 1;
}

const [one, two, three] = process.argv.slice(2);
if (one === PART) process.send?.(mergeAtRandom({ first: wholeNumber(two, 1), count: wholeNumber(three, 1), goOn: true }));
else await runAll(wholeNumber(one, 1_000_000), wholeNumber(two, Math.max(1, Math.floor(availableParallelism() / 2))), wholeNumber(three, 1));
