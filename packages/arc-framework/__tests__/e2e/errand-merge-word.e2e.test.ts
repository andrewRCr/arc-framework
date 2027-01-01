/** an approval of an Errand's merge given ahead, run through the built command line from its offer to its end, and the same run with the step off */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readErrandLog } from "../../src/lib/merge-word/errand-log-read.js";
import { giveInput } from "../../src/lib/merge-word/give-step.js";
import { readWordOffer } from "../../src/lib/merge-word/offer.js";
import { findStandingWord } from "../../src/lib/merge-word/standing-word.js";
import { passingReads } from "../fixtures/merge-word-offer.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { allowing, BRANCH, cloneOf, errandCheckout, IDENTITY, ON, reachesRemote, SLUG } from "../helpers/merge-word-checkout.js";
import { readGitStarts } from "../helpers/store/measure-cli.js";
import { readStoreRecord } from "../helpers/store/seed-store.js";
import { runArc, runArcWithStdin } from "./helpers.js";

/** five runs of the command line, and the checkout they are made in */
const RUN_LIMIT = 6 * CALL_LIMIT;
const command = (...args: readonly string[]) => ["arc", "errand", "merge-word", ...args, "--json"];
const ASK_AT_GATE = command("ask", SLUG, "--at", "change-gate"), ASK_OTHER = command("ask", SLUG, "--at", "other"), WITHDRAW = command("withdraw", SLUG);

/** a step as a result prints it: the command, and what it reads from stdin */
interface Step { readonly argv: readonly string[]; readonly stdin?: unknown }
interface Answer { readonly state: string; readonly ending?: string | null; readonly word?: string; readonly give?: Step }

/** the host's answers as a program that the command line finds first, and that writes down each thing it is asked */
async function installHost(directory: string, asked: string): Promise<string> {
  const endpoints = ["graphql", "repos/owner/repo", "repos/owner/repo/branches/main", "repos/owner/repo/rules/branches/main"];
  const answers = Object.fromEntries(await Promise.all(endpoints.map(async endpoint => [endpoint, (await allowing(["api", endpoint])).stdout] as const)));
  return writeFakeProgram(directory, "gh", { runtime: "node", basePath: process.env.PATH ?? "", body: `
const args = process.argv.slice(2), endpoint = args[1] === "graphql" ? "graphql" : String(args.at(-1)).split("?")[0];
require("node:fs").appendFileSync(${JSON.stringify(asked)}, endpoint + "\\n");
const answer = ${JSON.stringify(answers)}[endpoint];
if (answer === undefined) { console.error("Unexpected GitHub request: " + args.join(" ")); process.exit(1); }
process.stdout.write(answer);
` });
}

/** an Errand's checkout with work in it that is not committed yet, and the command line there, with every Git and host call it makes written down */
async function errandAtItsGate(baseConfig: string) {
  const checkout = await errandCheckout(baseConfig), { cwd, git } = checkout;
  const records = join(cwd, ".git", "fixture-calls"), trace = join(records, "git.jsonl"), asked = join(records, "host");
  await mkdir(records);
  await Promise.all([trace, asked].map(file => writeFile(file, "")));
  const env = { PATH: await installHost(records, asked), GIT_TRACE2_EVENT: trace, GIT_TRACE2_PARENT_SID: undefined };
  await checkout.write("src/imports.ts", "export {};\n");
  return { ...checkout,
    run: async ({ argv: [program, ...args], stdin }: Step): Promise<Answer> => {
      expect(program).toBe("arc");
      const { stdout, stderr, exitCode } = await (stdin === undefined ? runArc(args, cwd, { env }) : runArcWithStdin(args, cwd, JSON.stringify(stdin), { env }));
      expect(exitCode, `${stdout}${stderr}`).toBe(0);
      return JSON.parse(stdout) as Answer;
    },
    /** the log as the store holds it, and whether an approval in it stands for a merge of the branch as it is now */
    readLog: async () => {
      const { content, conflicts } = await readStoreRecord(cwd, IDENTITY, checkout.log), log = readErrandLog(content), head = await git("rev-parse", BRANCH);
      if (log.status !== "read") throw new Error(log.reason);
      return { content, head, entries: log.entries, standing: findStandingWord({ log, conflicted: conflicts.length > 0, clone: await cloneOf(cwd), merge: { head, branch: BRANCH, base: "main" } }) };
    },
    gitCalls: async () => (await readGitStarts(trace)).map(({ argv }) => argv),
    hostCalls: async () => (await readFile(asked, "utf8")).split("\n").filter(Boolean),
    /** every ref that holds state or follows a remote, without the scratch ref that any command leaves */
    stateRefs: async () => (await git("for-each-ref", "refs/arc", "refs/remotes")).split("\n").filter(line => !line.includes("refs/arc/tmp/")) };
}

it("takes an offered approval to the head its answer leaves, where a later ask ends it and a withdrawal says so", async () => {
  const errand = await errandAtItsGate(ON), { run, readLog } = errand;
  const offer = await run({ argv: ASK_AT_GATE }), asked = await readLog();
  expect(offer.state).toBe("offered");
  expect(asked).toMatchObject({ entries: [{ entry: "ending", id: offer.ending }], standing: { status: "none", failed: ["no-word"] } });
  // an offer asks the host, so this also shows that the command line reaches the stand-in, and that it writes down what it is asked
  expect(await errand.hostCalls()).toContain("repos/owner/repo/branches/main");

  await errand.commit();
  expect((await readLog()).content).toBe(asked.content);
  const give = offer.give ?? { argv: [] }, given = await run(give), held = await readLog();
  expect(held.head).not.toBe(asked.head);
  expect(given).toMatchObject({ state: "written", head: held.head });
  expect(held.entries).toMatchObject([{ id: offer.ending }, { entry: "word", id: given.word, head: held.head, branch: BRANCH, base: "main", endings: [offer.ending] }]);
  expect(held.standing).toMatchObject({ status: "stands", word: { id: given.word } });

  const later = await run({ argv: ASK_OTHER }), ended = await readLog();
  expect(later).toMatchObject({ state: "not-offered", code: "other-ask" });
  expect(ended.entries.slice(2)).toMatchObject([{ entry: "ending", id: later.ending }]);
  expect(ended.standing).toEqual({ status: "none", failed: ["unlisted-ending"] });
  expect(await run(give)).toMatchObject({ state: "not-written", code: "unlisted-ending" });
  expect((await readLog()).content).toBe(ended.content);

  const withdrawn = await run({ argv: WITHDRAW }), last = await readLog();
  expect(withdrawn).toMatchObject({ state: "withdrawn", mayStillLand: "no", heldElsewhere: false,
    detail: "Every approval of this Errand's merge that this copy of the repository has read is taken back." });
  expect(last.entries.map(({ id }) => id)).toEqual([offer.ending, given.word, later.ending, withdrawn.ending]);
  expect(last.standing).toEqual({ status: "none", failed: ["unlisted-ending"] });
}, RUN_LIMIT);

it("leaves no log, fetches nothing and asks the host nothing in the same run where the base branch has the step off", async () => {
  const errand = await errandAtItsGate(ON.replace("given_ahead: true", "given_ahead: false")), { run } = errand, before = await errand.stateRefs();
  // nothing is offered here, so the step is the one that an offer to this Errand would have printed
  const offer = await readWordOffer(SLUG, passingReads(null));
  if (offer.status !== "offered") throw new Error(offer.reason);
  const give = { argv: command("give", SLUG, "-"), stdin: giveInput("change-gate", offer, ["11111111"]) };

  expect(await run({ argv: ASK_AT_GATE })).toMatchObject({ state: "not-offered", code: "step-off", ending: null });
  await errand.commit();
  expect(await run(give)).toMatchObject({ state: "not-written", code: "step-off" });
  expect(await run({ argv: ASK_OTHER })).toMatchObject({ state: "not-offered", code: "other-ask", ending: null });
  expect(await run(give)).toMatchObject({ state: "not-written", code: "step-off" });
  expect(await run({ argv: WITHDRAW })).toMatchObject({ state: "nothing-to-withdraw", code: "step-off" });

  expect(await errand.holdsLog()).toBe(false);
  expect(await errand.stateRefs()).toEqual(before);
  const gitCalls = await errand.gitCalls();
  // a trace that lacks even the read of the base branch's copy would show nothing by holding no fetch
  expect(gitCalls.filter(args => args.some(arg => arg.includes("refs/remotes/origin/main")))).not.toEqual([]);
  expect(gitCalls.filter(reachesRemote)).toEqual([]);
  expect(await errand.hostCalls()).toEqual([]);
}, RUN_LIMIT);
