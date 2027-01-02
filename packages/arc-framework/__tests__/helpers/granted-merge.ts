/** a published Errand whose run was handed over, as it asks for its merge and brings its base in */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { approval, errand, resolveArgv, reviewedPath, standardReview, type Fixture } from "./errand-review-closure-e2e.js";
import { handOver, runLog } from "./granted-errand.js";
import { pullRequest, repository } from "./hosted-admission-e2e.js";
import { readResult } from "./review-closure-e2e.js";
import { suppliedInput, type Continuation } from "./review-continuation-walk.js";
import { withResultJson } from "./review-result-reading.js";

/** the settings of a project where a run can be given and a wait for checks asks often */
const SETTINGS = "autonomy.ceiling: merge-ready\nreview.checks_await_initial_poll_interval_seconds: 1\n";

/** an Errand with an open pull request, reviewed unless a case leaves that out, and no run yet */
export const publishedErrand = ({ reviewed = true, ...config }: { reviewed?: boolean; sources?: string } = {}): Promise<Fixture> =>
  errand(reviewed, undefined, undefined, false, 8, { extra: SETTINGS, ...config });

/** the same Errand with its run handed over, and the run's log */
export async function grantedMerge(options?: Parameters<typeof publishedErrand>[0]) {
  const f = await publishedErrand(options), generation = await handOver(f);
  return { f, generation, log: runLog(f) };
}
/** what `grantedMerge` gives */
export type GrantedMerge = Awaited<ReturnType<typeof grantedMerge>>;

/** the request that asks for the merge of a head */
export const mergeAsk = (headSha: string) => ({ schemaVersion: 1, errandAct: "merge", lane: "standard", frontlineActive: false, standardReview, completedPasses: 0,
  attempts: [], target: { repository, pullRequest, headSha } });
/** ask for the merge of a head */
export const askMerge = async (f: Fixture, headSha: string) => readResult(await f.cli([...resolveArgv, "--json"], mergeAsk(headSha)), 0);

/** run a printed command as it is printed, with the values it asks its caller for. an optional one is left out where no value is given */
export async function run(f: Fixture, printed: Continuation, values: Record<string, unknown> = {}, exit = 0) {
  expect(printed.argv[0]).toBe("arc");
  const supply = printed.supply?.filter(({ path, detail }) => Object.hasOwn(values, path.join(".")) || !detail.startsWith("An optional fact"));
  return readResult(await f.cli(withResultJson(printed.argv.slice(1)), suppliedInput({ ...printed, supply }, values)), exit);
}

/** land another version of the reviewed file on the base, which conflicts with the pull request's own */
export async function conflictOnBase(f: Fixture): Promise<string> {
  await f.git("switch", "--detach", f.base);
  await writeFile(join(f.cwd, reviewedPath), "export const value = false;\n");
  await f.git("add", reviewedPath);
  await f.git("commit", "-m", "Add the base's version of the reviewed file");
  await f.git("push", "origin", "HEAD:main");
  const base = await f.git("rev-parse", "HEAD");
  await f.git("switch", f.branch);
  return base;
}

/** ask for the merge, and start the base merge its answer names */
export async function startBaseMerge(f: Fixture, head = f.head) {
  const owed = await askMerge(f, head), { mergeMethod } = await approval(f, head);
  return { owed, started: await run(f, owed.continuation, { "request.mergeMethod": mergeMethod }) };
}

/** put the session's own resolution of the conflict in the checkout, without its commit */
export async function resolveByHand(f: Fixture): Promise<void> {
  await writeFile(join(f.cwd, reviewedPath), "export const value = Boolean(process.env.VALUE);\n");
  await f.git("add", reviewedPath);
}
/** log an ask of the session's own, or a break-out, and give its entry's ID with what goes before the person */
export async function noteStop(f: Pick<Fixture, "cli">, request: object, breakOut = false): Promise<{ entry: string; report: string }> {
  const noted = readResult(await f.cli(["autonomy", "note", "-", ...breakOut ? ["--break-out"] : [], "--json"], { schemaVersion: 1, ...request }), 0);
  const { recorded, report } = noted as { recorded: { entries: [{ id: string }] }; report: string };
  return { entry: recorded.entries[0].id, report };
}
/** commit the merge in progress as the person approved it, and give the new head */
export async function commitMerge(f: Fixture): Promise<string> {
  await f.git("commit", "-m", "Merge the base");
  return f.git("rev-parse", "HEAD");
}
