/**
 * the run of a full Errand from its change gate to its merge in which the person is asked for both, and each call that
 * run sends to a remote or to the host.
 *
 * a build that knows no merge given ahead can run it too, which is how the calls it is compared with were recorded.
 *
 * @module
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { writeFakeProgram } from "./fake-program.js";
import { fullErrand, reviewAndPublish, type ErrandFixture, type ErrandSession } from "./landing-errand.js";
import { validatedMergeMethod } from "./landing-reads.js";
import { readGitStarts } from "./store/measure-cli.js";

/** each call, in a form that two runs share, with how often it was made */
export type CountedCalls = Record<string, number>;

const REMOTE_COMMANDS = ["fetch", "ls-remote", "pull", "push", "clone"];

/** name a call without what differs from one run to the next, and a GraphQL query by what it asks for */
function nameCall({ cwd, origin, branch }: ErrandFixture, program: string, args: readonly string[]): string {
  return [program, ...args].map(arg => arg.startsWith("query=") ? `query=${[...new Set(arg.match(/\b[a-z]\w+(?=[({])/gu))].join(" ")}` : arg).join(" ")
    .replaceAll(origin, "<origin>").replaceAll(cwd, "<clone>").replaceAll(branch, "<branch>").replaceAll("\\", "/")
    .replace(/(?<=refs\/arc\/tmp\/[\w-]+\/)[\w-]+/gu, "<scratch>")
    .replace(/\b(?:[0-9a-f]{64}|[0-9a-f]{40}|[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/gu, "<id>");
}

/** write down each call the command line makes in an Errand's landing */
async function recordCalls(f: ErrandFixture) {
  const directory = join(f.cwd, ".git", "recorded-calls"), trace = join(directory, "git.jsonl"), asked = join(directory, "host.jsonl");
  await mkdir(directory);
  await Promise.all([trace, asked].map(file => writeFile(file, "")));
  const PATH = await writeFakeProgram(directory, "gh", { runtime: "node", basePath: f.env.PATH, body: `
require("node:fs").appendFileSync(${JSON.stringify(asked)}, JSON.stringify(process.argv.slice(2)) + "\\n");
require(${JSON.stringify(join(f.cwd, ".git", "opening-host", "gh"))});
` });
  return {
    env: { PATH, GIT_TRACE2_EVENT: trace, GIT_TRACE2_PARENT_SID: undefined },
    counted: async (): Promise<CountedCalls> => {
      const git = (await readGitStarts(trace)).map(({ argv }) => argv.slice(1)).filter(args => args.some(arg => REMOTE_COMMANDS.includes(arg)));
      const host = (await readFile(asked, "utf8")).split("\n").filter(Boolean).map(line => JSON.parse(line) as string[]);
      const counts: CountedCalls = {};
      const named = [...git.map(args => nameCall(f, "git", args)), ...host.map(args => nameCall(f, "gh", args))];
      for (const call of named.sort()) counts[call] = (counts[call] ?? 0) + 1;
      return counts;
    },
  };
}

/**
 * land an Errand whose person is asked for its change and for its merge, in a project that says nothing of a merge given ahead
 * @param beside - what the session runs beside it: before it shows an ask, and before it merges
 */
export async function landByAsking(beside: (d: ErrandSession, at: "change gate" | "merge ask" | "merge") => Promise<void> = async () => {}) {
  const f = await fullErrand({ settings: "merge.lock: draft\n", withoutReviewer: true, interlocks: { commit: "on-workflow", push: "on-workflow" } });
  await f.host.control({ check: "SUCCESS" });
  const calls = await recordCalls(f), d = f.session(calls.env);
  await beside(d, "change gate");
  const head = await d.approveChange("fix: land the fix"), act = await d.act("merge", await reviewAndPublish(d));
  expect(act, JSON.stringify(act)).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
  await beside(d, "merge ask");
  const mergeMethod = await validatedMergeMethod(d);
  await beside(d, "merge");
  expect(await d.next(act, { mergeMethod })).toMatchObject({ state: "merged", nextAction: "complete" });
  expect(await f.host.sent()).toEqual([{ act: "ready" }, { act: "merge", head, method: "merge" }]);
  return { f, calls: await calls.counted() };
}
